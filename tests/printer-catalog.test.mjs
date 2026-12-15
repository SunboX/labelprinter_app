// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Job, Media, Page, Resolution, Status } from 'labelprinterkit-web/src/index.mjs'
import { AppRuntimeConfig } from '../src/AppRuntimeConfig.mjs'
import { ProjectIoUtils } from '../src/ProjectIoUtils.mjs'

const printers = AppRuntimeConfig.createPrinterMap()

/**
 * Records the actual command stream from the app's printer map, including the media compatibility wrapper.
 * @param {string} id
 * @param {object} [options]
 */
async function capture(id, { media = Media.W12, resolution = Resolution.LOW, count = 1, loaded = media.width, length = 320 } = {}) {
    const writes = []
    const bytes = new Uint8Array(32)
    bytes[10] = loaded
    bytes[11] = media.mediaType
    const backend = {
        getStatus: async () => new Status(bytes),
        write: async (data) => writes.push(Array.from(data))
    }
    const job = new Job(media, { resolution })
    const bitmap = new Uint8Array(Math.ceil(media.printArea / 8) * length).fill(255)
    for (let i = 0; i < count; i += 1) {
        job.addPage(new Page(bitmap, media.printArea, length, resolution))
    }
    await new printers[id](backend).print(job)
    return {
        writes,
        lines: writes.filter(([first]) => first === 0x47),
        commands: (code) => writes.filter(([first, second, third]) => first === 0x1b && second === 0x69 && third === code)
    }
}

/** Expand a recorded PackBits raster to inspect its actual head alignment. */
function unpack(line) {
    const raw = []
    assert.equal(line.length, line[1] + 3)
    for (let i = 3; i < line.length;) {
        const tag = line[i++]
        if (tag < 128) {
            raw.push(...line.slice(i, i + tag + 1))
            i += tag + 1
        } else {
            raw.push(...Array(257 - tag).fill(line[i++]))
        }
    }
    return raw.flatMap((byte) => byte.toString(2).padStart(8, '0')).join('')
}

describe('Brother P-touch printer profiles', () => {
    it('keeps Bluetooth Classic and the selected model when a project is loaded', () => {
        const base = AppRuntimeConfig.createDefaultState(() => 'item')
        const payload = ProjectIoUtils.buildProjectPayload({ ...base, backend: 'serial', printer: 'P300BT' })
        const { state } = ProjectIoUtils.normalizeProjectState(payload, base)
        assert.equal(state.backend, 'serial')
        assert.equal(state.printer, 'P300BT')
    })

    it('sends a complete raster count and omits the unsupported cut interval on the CUBE Plus', async () => {
        const { commands, lines, writes } = await capture('P710BT', { count: 2 })
        assert.deepEqual(
            commands(0x7a).map((cmd) => cmd.slice(5)),
            [
                [12, 0, 64, 1, 0, 0, 0, 0],
                [12, 0, 64, 1, 0, 0, 1, 0]
            ]
        )
        assert.equal(commands(0x41).length, 0)
        assert.equal(commands(0x4d)[0][3], 0x40)
        assert.equal(lines.length, 640)
        assert.deepEqual(
            writes.filter((cmd) => cmd.length === 1),
            [[12], [26]]
        )
    })

    it('drives the manual cutter CUBE in standard mode without automatic cutting', async () => {
        const { commands } = await capture('P300BT')
        assert.equal(commands(0x4d)[0][3], 0)
        assert.equal(commands(0x41).length, 0)
    })

    it('encodes E-series final page, laminated high resolution and 360 physical lines per inch', async () => {
        const { commands, lines } = await capture('E560BT', { count: 3, resolution: Resolution.HIGH })
        assert.deepEqual(
            commands(0x7a).map((cmd) => cmd[11]),
            [0, 1, 2]
        )
        assert.deepEqual(commands(0x7a)[0].slice(4, 11), [9, 12, 0, 104, 1, 0, 0])
        assert.equal(commands(0x4b)[0][3], 0x48)
        assert.deepEqual(commands(0x64)[0].slice(3), [28, 0])
        assert.equal(lines.length, 1080)
    })

    it('uses 16 raw bytes per line on the D-series and only cuts automatically on equipped models', async () => {
        for (const id of ['D410', 'D450', 'D460BT', 'D610BT']) {
            const { commands, lines } = await capture(id)
            assert.deepEqual(lines[0].slice(0, 3), [0x47, 16, 0])
            assert.equal(lines[0].length, 19)
            assert.equal(commands(0x7a)[0][11], id === 'D450' ? 0 : 2)
            assert.equal(commands(0x4d)[0]?.[3] || 0, id === 'D610BT' ? 64 : 0)
        }
    })

    it('selects legacy raster mode and distinguishes PackBits from raw data', async () => {
        for (const id of ['18R', '2420PC', '2450DX', '2600', '2610', 'D600', '1230PC', '2430PC', '2700', '2710', '2730']) {
            const { commands, writes, lines } = await capture(id)
            assert.deepEqual(commands(0x52), [[27, 105, 82, 1]])
            assert.equal(commands(0x7a).length, 0)
            const packed = ['18R', '2420PC', '2450DX', '2600', '2610', 'D600'].includes(id)
            assert.equal(
                writes.some((cmd) => cmd[0] === 0x4d && cmd[1] === 2),
                packed
            )
            if (id === '1230PC') {
                assert.deepEqual(lines[0].slice(3), [0, 0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 0, 0, 0, 0])
            }
        }
    })

    it('retains the tape-width preflight on new profiles', async () => {
        await assert.rejects(capture('E310BT', { loaded: 18 }), { code: 'MEDIA_MISMATCH' })
    })
})

describe('other P-touch print head sizes', () => {
    it('sends 14-byte PackBits rasters to the compact legacy models', async () => {
        for (const id of ['1500PC', '1950', '1960', '2300', '2310']) {
            const { lines } = await capture(id, { media: Media.W18 })
            assert.equal(unpack(lines[0]), '1'.repeat(112))
        }
    })

    it('maps the editor to the offset 560-pin print head and doubles the feed at 360 dpi', async () => {
        const { Media: appMedia } = await import('../src/PrinterMedia.mjs')
        for (const id of ['P900', 'P900W', 'P950NW', 'P910BT', 'E920BT']) {
            const { lines, commands } = await capture(id, { media: appMedia.W36 })
            assert.equal(lines.length, 640)
            assert.equal(unpack(lines[0]), '0'.repeat(61) + '1'.repeat(454) + '0'.repeat(45))
            assert.deepEqual(commands(0x7a)[0].slice(3), [0x84, 0, 36, 0, 128, 2, 0, 0, 2, 0])
        }
    })
})

describe('profile selection and physical output', () => {
    it('sends high resolution with the correct feed on both existing wireless printers', async () => {
        for (const id of ['P750W', 'E550W']) {
            const { lines, commands } = await capture(id, { resolution: Resolution.HIGH })
            assert.equal(lines.length, 360)
            assert.equal(commands(0x4b)[0][3], 0x48)
        }
    })
})

describe('other regional and 360 dpi models', () => {
    it('sends 48-byte lines with the dedicated print information command only where supported', async () => {
        for (const id of ['3600', '9200DX', '9300PC', '9500PC', '9600', '9700PC', '9800PCN']) {
            const { commands, lines } = await capture(id, { media: Media.W12 })
            assert.equal(unpack(lines[0]), '0'.repeat(117) + '1'.repeat(150) + '0'.repeat(117))
            assert.equal(lines.length, 640)
            assert.equal(commands(0x7a).length, 0)
            if (['9500PC', '9700PC', '9800PCN'].includes(id)) {
                assert.deepEqual(commands(0x63)[0].slice(3), [0x84, 0, 12, 0, 0])
            } else {
                assert.equal(commands(0x63).length, 0)
            }
        }
    })

    it('limits the additional portable units to 18 mm and keeps the D/E800 tape profiles distinct from tube printers', async () => {
        const { PrinterCatalog } = await import('../src/PrinterCatalog.mjs')
        for (const id of ['18N', '2100', '2110']) {
            assert.ok(PrinterCatalog.supportsMedia(id, 'W18'))
            assert.ok(!PrinterCatalog.supportsMedia(id, 'W24'))
        }
        for (const id of ['D800W', 'E800T', 'E800TK', 'E800W', 'E850TKW']) {
            const { lines } = await capture(id)
            assert.equal(unpack(lines[0]).length, 560)
            assert.ok(PrinterCatalog.supportsMedia(id, 'W36'))
            assert.equal(PrinterCatalog.supportsBackend(id, 'net'), id.endsWith('W'))
        }
    })
})

describe('printer capabilities in the editor', () => {
    it('reports the same pin geometry that the raster encoder actually writes', async () => {
        const { PrinterCatalog } = await import('../src/PrinterCatalog.mjs')
        for (const id of ['P300BT', 'P710BT', 'E310BT', 'P900W', '9500PC', '1500PC']) {
            const { lines } = await capture(id, { length: 64 })
            const { printArea, lmargin, rmargin } = PrinterCatalog.getGeometry(id, Media.W12, 'LOW')
            assert.equal(unpack(lines[0]), '0'.repeat(rmargin) + '1'.repeat(printArea) + '0'.repeat(lmargin))
        }
    })

    it('builds a complete job with a matching tape at every offered width and resolution', async () => {
        const { PrinterCatalog } = await import('../src/PrinterCatalog.mjs')
        const { Media: appMedia } = await import('../src/PrinterMedia.mjs')
        for (const { id } of PrinterCatalog.models) {
            for (const media of Object.values(appMedia)) {
                if (!PrinterCatalog.supportsMedia(id, media.id)) continue
                for (const resolution of Object.values(Resolution)) {
                    if (!PrinterCatalog.supportsResolution(id, resolution.id)) continue
                    const { writes, lines } = await capture(id, { media, resolution, length: resolution.minLength })
                    assert.deepEqual(writes.at(-1), [26], id)
                    assert.ok(lines.length >= resolution.minLength, id)
                    assert.ok(
                        lines.every((line) => line.length === line[1] + 3 && line[2] === 0),
                        id
                    )
                }
            }
        }
    })
})
