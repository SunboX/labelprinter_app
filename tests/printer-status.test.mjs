// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ErrorCodes, Job, MediaType, Page, Resolution, Status, StatusCodes } from 'labelprinterkit-web/src/index.mjs'
import { AppRuntimeConfig } from '../src/AppRuntimeConfig.mjs'
import { Media } from '../src/PrinterMedia.mjs'

const printers = AppRuntimeConfig.createPrinterMap()

/** Builds one Brother 32-byte status block, including the status and phase fields. */
function frame(status = StatusCodes.STATUS_REPLY, { width = 12, type = 1, error = 0, phase = 0, number = 0 } = {}) {
    const bytes = new Uint8Array(32)
    bytes.set([0x80, 0x20, 0x42, 0x30])
    bytes.set([error & 255, error >> 8, width, type], 8)
    bytes.set([status, phase, 0, number], 18)
    return bytes
}

/** Makes a short one- or two-page job without requiring a DOM canvas. */
function createJob({ media = Media.W12, resolution = Resolution.LOW, count = 1 } = {}) {
    const job = new Job(media, { resolution })
    const bitmap = new Uint8Array(Math.ceil(media.printArea / 8) * 64)
    for (let index = 0; index < count; index += 1) {
        job.addPage(new Page(bitmap, media.printArea, 64, resolution))
    }
    return job
}

/** Simulates a bidirectional transport and records frame consumption at each write. */
function transport(...replies) {
    return {
        replies,
        writes: [],
        /** Records how many replies have yet to be consumed at each point. */
        async write(data) {
            this.writes.push({ data, remaining: this.replies.length })
        },
        /** Fails immediately on any unnecessary read, including after single-notification CUBE prints. */
        async read(count) {
            const data = this.replies.shift()
            assert.ok(data, 'Unexpected read')
            assert.ok(data.length <= count)
            return data
        }
    }
}

describe('Brother status and tape checks', () => {
    it('never hides an explicit error on a matching width, including 36 mm and existing toolkit profiles', async () => {
        for (const [id, media] of [
            ['P700', Media.W12],
            ['E560BT', Media.W12],
            ['P900W', Media.W36]
        ]) {
            for (const error of [ErrorCodes.REPLACE_MEDIA, 0]) {
                const bytes = frame(StatusCodes.ERROR_OCCURRED, { width: media.width, error })
                const backend = transport()
                backend.getStatus = async () => new Status(bytes)
                await assert.rejects(new printers[id](backend).print(createJob({ media })))
                assert.equal(backend.writes.length, 0)
            }
        }
    })

    it('keeps stale notifications out of the next preflight and accepts fragmented status blocks', async () => {
        const reply = frame()
        const backend = transport(frame(StatusCodes.PHASE_CHANGE, { width: 18 }), reply.slice(0, 7), reply.slice(7))
        await new printers.D410(backend).print(createJob())
        assert.equal(backend.replies.length, 0)
        assert.equal(backend.writes.at(-1).data[0], 0x1a)
    })

    it('stops before sending raster data when a printer is busy, switched off or sends a malformed frame', async () => {
        const malformed = frame()
        malformed[0] = 0x11
        for (const reply of [frame(0, { phase: 1 }), frame(0, { number: 1 }), frame(4), malformed]) {
            const backend = transport(reply)
            await assert.rejects(new printers.D410(backend).print(createJob()), { code: 'PRINTER_NOT_READY' })
            assert.ok(!backend.writes.some(({ data }) => data[0] === 0x47))
        }
    })

    it('uses the loaded non-laminated tape in the media-type field when the printer validates it', async () => {
        for (const id of ['P710BT', 'E550W', 'P750W']) {
            const tape = { type: MediaType.NON_LAMINATED_TAPE }
            const backend = transport(frame(0, tape), frame(1, tape), frame(6, tape))
            const resolution = id === 'P710BT' ? Resolution.LOW : Resolution.HIGH
            await new printers[id](backend).print(createJob({ resolution }))
            const header = backend.writes.find(({ data }) => data[2] === 0x7a)
            assert.equal(header.data[4], tape.type)
        }
    })

    it('refuses high resolution on incompatible loaded tape for the models that require laminated tape', async () => {
        for (const id of ['E510', 'E560BT', 'P900', 'P900W', 'P950NW']) {
            const backend = transport(frame(0, { type: MediaType.NON_LAMINATED_TAPE }))
            const job = createJob({ resolution: Resolution.HIGH })
            await assert.rejects(new printers[id](backend).print(job), { code: 'HIGH_REQUIRES_LAMINATED_TAPE' })
            assert.ok(!backend.writes.some(({ data }) => data[0] === 0x47))
        }
    })

    it('sets the media-type validation flag for high resolution when network status is unavailable', async () => {
        const backend = transport()
        backend.getStatus = async () => null
        await new printers.P900W(backend).print(createJob({ resolution: Resolution.HIGH }))
        const header = backend.writes.find(({ data }) => data[2] === 0x7a)
        assert.equal(header.data[3] & 0x02, 0x02)
        assert.equal(header.data[4], 0x09)
    })

    it('stops for an extended hardware error even if the basic error bits are clear', async () => {
        for (const [id, code] of [
            ['E310BT', 0x27],
            ['P900W', 0x1d],
            ['P910BT', 0x21]
        ]) {
            const reply = frame()
            reply[7] = code
            const backend = transport(reply)
            await assert.rejects(new printers[id](backend).print(createJob()), { code: 'PRINTER_NOT_READY' })
            assert.ok(!backend.writes.some(({ data }) => data[0] === 0x47))
        }
    })
})

describe('Brother print completion', () => {
    it('waits for the ready phase after each completed page, without polling during the job', async () => {
        const notifications = [frame(6, { phase: 1 }), frame(1), frame(5), frame(6, { number: 1 }), frame(6)]
        for (const id of ['P710BT', 'P900W', 'P910BT', 'E560BT', 'E550W', 'P750W', '9500PC']) {
            const backend = transport(frame(), ...notifications, ...notifications)
            const resolution = ['E550W', 'P750W'].includes(id) ? Resolution.HIGH : Resolution.LOW
            await new printers[id](backend).print(createJob({ count: 2, resolution }))
            const requests = backend.writes.filter(({ data }) => data[2] === 0x53)
            assert.equal(requests.length, 1, id)
            const firstEnd = backend.writes.findIndex(({ data }) => data[0] === 0x0c)
            assert.equal(backend.writes[firstEnd + 1].remaining, notifications.length, id)
            assert.equal(backend.replies.length, 0, id)
        }
    })

    it('lets the P300BT finish with the completion notification alone', async () => {
        const backend = transport(frame(), frame(1))
        await new printers.P300BT(backend).print(createJob())
        assert.equal(backend.replies.length, 0)
    })

    it('accepts both completion notifications on the PT-9500PC when its ready phase arrives first', async () => {
        const backend = transport(frame(), frame(6, { phase: 1 }), frame(6), frame(1))
        await new printers['9500PC'](backend).print(createJob())
        assert.equal(backend.replies.length, 0)
    })

    it('fails on error or power-off notifications, even after the completion notification', async () => {
        for (const reply of [frame(2, { error: ErrorCodes.REPLACE_MEDIA }), frame(2), frame(4)]) {
            const backend = transport(frame(), frame(1), reply)
            await assert.rejects(new printers.P710BT(backend).print(createJob()))
            assert.equal(backend.replies.length, 0)
        }
    })

    it('ends a stalled read and closes the transport at the preflight or page deadline', async (context) => {
        context.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
        for (const preflight of [true, false]) {
            const started = Promise.withResolvers()
            const response = Promise.withResolvers()
            const backend = transport()
            let first = true
            let closed = false
            backend.read = async () => {
                if (!preflight && first) {
                    first = false
                    return frame()
                }
                started.resolve()
                return response.promise
            }
            backend.close = async () => {
                closed = true
            }
            const result = new printers.P300BT(backend).print(createJob())
            await started.promise
            context.mock.timers.tick(preflight ? 15000 : 125000)
            response.resolve(frame(1))
            await assert.rejects(result, { code: 'PRINTER_STATUS_TIMEOUT' })
            assert.ok(closed)
        }
    })
})
