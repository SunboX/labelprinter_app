// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { GenericPrinter, MediaType, PhaseTypes, Status, StatusCodes } from 'labelprinterkit-web/src/index.mjs'
import { PTouchRasterPage } from './PTouchRasterPage.mjs'

const STATUS_TIMEOUT_MS = 10000
// Long labels and manual cutting may take much longer than a status query.
const PAGE_TIMEOUT_MS = 120000
// Byte 7 is reserved on older models. Only interpret documented extended errors.
const EXTENDED_ERRORS = {
    industrial: [0x21, 0x27],
    wide: [0x10, 0x1d, 0x1e, 0x21]
}

/** P-touch variants of the toolkit's raster protocol, using its job, media, status and transport APIs. */
export class PTouchRasterPrinter extends GenericPrinter {
    #model

    /**
     * The same requirement drives the UI hint and direct printer status checks.
     * @param {object} model
     * @param {string} resolutionId
     */
    static requiresLaminatedTape(model, resolutionId) {
        return Boolean(model?.high && resolutionId === 'HIGH' && ['wide', 'industrial'].includes(model.family))
    }

    /**
     * Binds a model to the single-argument printer constructor expected by the app.
     * @param {object} model
     */
    static forModel(model) {
        return class extends PTouchRasterPrinter {
            /** @param {object} backend */
            constructor(backend) {
                super(backend, model)
            }

            /** Whether a network backend can address this model. */
            static get hasNetworkInterface() {
                return Boolean(model.network)
            }
        }
    }

    /**
     * @param {object} backend
     * @param {object} model
     */
    constructor(backend, model) {
        super(backend)
        this.#model = model
    }

    /**
     * Writes one ESC i command with its parameters.
     * @param {number} code
     * @param {...number} params
     */
    async #control(code, ...params) {
        await this.backend.write(Uint8Array.of(0x1b, 0x69, code, ...params))
    }

    /** Invalidates any partial command before initialization and the first status query. */
    async reset() {
        const { family } = this.#model
        const count = family === 'mini' ? 64 : ['wide', 'industrial'].includes(family) ? 200 : 100
        await this.backend.write(new Uint8Array(count))
        await this.backend.write(Uint8Array.of(0x1b, 0x40))
        if (family === 'mini') {
            await this.#control(0x61, 1)
        }
    }

    /**
     * Reads a 32-byte status, allowing fragmented Bluetooth notifications. All reads
     * for the current page share one deadline, including cooling and cut notifications.
     * @param {number} deadline
     * @returns {Promise<Status>}
     */
    async #readStatus(deadline) {
        const bytes = new Uint8Array(32)
        const timeoutError = Object.assign(new Error('Printer status timed out.'), { code: 'PRINTER_STATUS_TIMEOUT' })
        let offset = 0
        while (offset < bytes.length) {
            const remaining = deadline - Date.now()
            if (remaining <= 0) throw timeoutError
            let timer
            const timeout = new Promise((_, reject) => {
                timer = setTimeout(() => reject(timeoutError), remaining)
            })
            try {
                const chunk = await Promise.race([this.backend.read(bytes.length - offset, remaining), timeout])
                if (!chunk?.length || chunk.length > bytes.length - offset) {
                    throw Object.assign(new Error('Invalid printer status.'), { code: 'PRINTER_NOT_READY' })
                }
                bytes.set(chunk, offset)
                offset += chunk.length
            } catch (error) {
                if (error === timeoutError) {
                    // A pending USB/BLE read must not steal the next print's status reply.
                    Promise.resolve()
                        .then(() => this.backend.close?.())
                        .catch(() => {})
                }
                throw error
            } finally {
                clearTimeout(timer)
            }
        }
        if (bytes[0] !== 0x80 || bytes[1] !== 0x20) {
            throw Object.assign(new Error('Invalid printer status.'), { code: 'PRINTER_NOT_READY' })
        }
        const reply = new Status(bytes)
        if (reply.ready() && EXTENDED_ERRORS[this.#model.family]?.includes(bytes[7])) {
            throw Object.assign(new Error('Printer reported an extended error.'), { code: 'PRINTER_NOT_READY' })
        }
        return reply
    }

    /** Waits for the requested status, discarding success notifications from a previous print. */
    async getStatus() {
        if (typeof this.backend.getStatus === 'function') return super.getStatus()
        await this.reset()
        await this.#control(0x53)
        const deadline = Date.now() + STATUS_TIMEOUT_MS
        while (true) {
            const reply = await this.#readStatus(deadline)
            if (reply.status === StatusCodes.STATUS_REPLY || reply.status === StatusCodes.TURNED_OFF || !reply.ready()) {
                return reply
            }
        }
    }

    /**
     * ESC i z has ten parameters. Page numbering, media type and flags differ by generation.
     * @param {object} job
     * @param {number} index
     * @param {number} length
     * @param {number} loadedType
     */
    async #printInformation(job, index, length, loadedType) {
        const { family, oldInfo } = this.#model
        const high = job.resolution.id === 'HIGH'
        const mini = family === 'mini'
        const classic = family === 'cube' || family === 'wireless'
        // PI_KIND (bit 1) lets the printer check the required laminated tape even over a one-way network connection.
        const flags = mini ? 0xc4 : classic || high ? 0x86 : family === 'desktop' ? 0 : 0x84
        const type = mini || classic ? loadedType : high ? 9 : 0
        const final = !classic && !mini && !oldInfo && index === job.pages.length - 1
        const page = final ? 2 : index && !mini ? 1 : 0
        const params = Uint8Array.of(flags, type, job.media.width, 0, 0, 0, 0, 0, page, 0)
        new DataView(params.buffer).setUint32(4, length, true)
        await this.#control(0x7a, ...params)
    }

    /**
     * Chooses the entry command, cutter, margins and raster encoding for this page.
     * @param {object} job
     * @param {number} index
     * @param {number} length
     * @param {number} loadedType
     */
    async #configure(job, index, length, loadedType) {
        const { family, id, manual, raw, serial } = this.#model
        const cut = !manual && job.autoCut
        const high = job.resolution.id === 'HIGH'
        const mode = (cut ? 0x40 : 0) | (job.mirrorPrinting ? 0x80 : 0)
        const advanced = (job.chain ? 0 : 8) | (high ? 0x40 : 0)
        if (family === 'professional') {
            // These printers have a five-parameter ESC i c header, before the first page only.
            if (index > 0) return
            if (!this.#model.legacyEntry) {
                await this.#control(0x61, 1)
                if (id === '9700PC' && this.backend.device?.transferIn) {
                    // This USB model replies to the mode change before accepting more output.
                    this._assertStatus(await this.#readStatus(Date.now() + STATUS_TIMEOUT_MS), job)
                }
            }
            await this.#control(0x63, 0x84, 0, job.media.width, 0, 0)
            await this.#control(0x4d, mode)
            await this.#control(0x4b, advanced)
            await this.#control(0x64, high ? 28 : 14, 0)
            await this.backend.write(Uint8Array.of(0x4d, 2))
            if (this.#model.legacyEntry) await this.#control(0x52, 1)
            return
        }
        if (family === 'legacy') {
            if (!raw) await this.backend.write(Uint8Array.of(0x4d, 2))
            await this.#control(0x52, 1)
            if (!manual) await this.#control(0x4d, mode)
            return
        }

        if (family !== 'mini') {
            await this.#control(id === 'D410' || id === 'D450' ? 0x52 : 0x61, 1)
        }
        if (family === 'cube' || family === 'industrial' || (family === 'wide' && serial)) {
            await this.#control(0x21, 0)
        }
        await this.#printInformation(job, index, length, loadedType)
        if (family === 'mini') await this.#control(0x4b, advanced)
        await this.#control(0x4d, mode)
        if (cut && ['industrial', 'wide', 'wireless'].includes(family)) {
            await this.#control(0x41, job.cutEach)
        }
        if (family !== 'mini') await this.#control(0x4b, advanced)
        if (family === 'industrial') {
            await this.#control(0x70, 1)
            await this.#control(0x4c, 0, 1, 1)
            await this.#control(0x43, 1, 255, 255, 255)
        }
        await this.#control(0x64, family === 'mini' ? 0 : high ? 28 : 14, 0)
        await this.backend.write(Uint8Array.of(0x4d, raw ? 0 : 2))
    }

    /**
     * Checks printer readiness and tape compatibility before printing. Network backends
     * flush on getStatus(). Never send a trailing status command to a legacy printer.
     * @param {import('labelprinterkit-web/src/index.mjs').Job} job
     */
    async print(job) {
        const { family, min = 4, max = 24, high } = this.#model
        if (job.media.width < min || job.media.width > max || (!high && job.resolution.id === 'HIGH')) {
            throw new Error('Unsupported tape width or resolution')
        }
        // Preserve the toolkit's hardware-tested normal mode on E550W/P750W, including network framing.
        if (family === 'wireless' && job.resolution.id === 'LOW') {
            return super.print(job)
        }
        const status = await this.getStatus()
        this._assertStatus(status, job)
        if (status && (status.printing || status.phaseNumber !== 0)) {
            throw Object.assign(new Error('Printer is busy.'), { code: 'PRINTER_NOT_READY' })
        }
        if (
            status &&
            PTouchRasterPrinter.requiresLaminatedTape(this.#model, job.resolution.id) &&
            status.mediaType !== MediaType.LAMINATED_TAPE
        ) {
            throw Object.assign(new Error('High resolution requires laminated tape.'), {
                code: 'HIGH_REQUIRES_LAMINATED_TAPE'
            })
        }
        const automaticStatus = this.#model.legacyEntry || ['wide', 'mini', 'industrial', 'cube', 'wireless'].includes(family)
        await this.reset()
        for (const [index, page] of job.pages.entries()) {
            const raster = new PTouchRasterPage(this.#model, job.media, page)
            await this.#configure(job, index, raster.length, status?.mediaType ?? job.media.mediaType)
            for (const command of raster.commands()) {
                await this.backend.write(command)
            }
            const last = index === job.pages.length - 1
            await this.backend.write(Uint8Array.of(last ? 0x1a : 0x0c))
            if (!this.backend.getStatus && automaticStatus) {
                await this.#waitForPage(job)
            }
        }
        if (typeof this.backend.getStatus === 'function') {
            this._assertStatus(await this.backend.getStatus(), job)
        }
    }

    /**
     * A status query during printing can abort a job. Read automatic notifications instead.
     * @param {object} job
     */
    async #waitForPage(job) {
        const deadline = Date.now() + PAGE_TIMEOUT_MS
        let completed = false
        let ready = false
        while (true) {
            const reply = await this.#readStatus(deadline)
            this._assertStatus(reply, job)
            if (reply.status === StatusCodes.PRINTING_DONE) {
                if (this.#model.family === 'mini') return
                completed = true
            }
            // Wait for "Waiting to receive" as well. The PT-9500PC can report this phase first.
            if (reply.status === StatusCodes.PHASE_CHANGE && (completed || this.#model.legacyEntry)) {
                ready = reply.phase === PhaseTypes.EDITING && reply.phaseNumber === 0
            }
            if (completed && ready) return
        }
    }
}
