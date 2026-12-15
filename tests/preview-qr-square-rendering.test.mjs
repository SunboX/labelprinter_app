// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createCanvas } from 'canvas'
import { Label, Resolution } from 'labelprinterkit-web/src/index.mjs'
import { PTouchRasterPage } from '../src/PTouchRasterPage.mjs'
import { PrinterCatalog } from '../src/PrinterCatalog.mjs'
import { Media } from '../src/PrinterMedia.mjs'
import { PreviewRenderer } from '../src/ui/PreviewRenderer.mjs'

/**
 * Measures the printed extent of a solid QR tile on the physical head and feed axes.
 * Uncompressed lines isolate geometry from PackBits encoding.
 * @param {object} state
 */
function measurePrintedTile(state) {
    const { printer, media, orientation, resolution } = state
    const model = PrinterCatalog.models.find(({ id }) => id === printer)
    const tape = Media[media]
    const res = Resolution[resolution]
    const [headDpi, feedDpi] = PrinterCatalog.getDpi(printer, resolution)
    const horizontal = orientation === 'horizontal'
    const canvas = createCanvas(horizontal ? 320 : tape.printArea, horizontal ? tape.printArea : 320)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const size = tape.printArea
    const qrCanvas = createCanvas(size, size)
    qrCanvas.getContext('2d').fillRect(0, 0, size, size)
    const renderer = new PreviewRenderer(
        {},
        state,
        () => {},
        (key) => key
    )
    renderer._renderQrFlowBlock({
        ctx,
        block: { ref: { type: 'qr', rotation: 90 }, qrSize: size, qrCanvas, span: size },
        flowCursor: 2,
        feedPadStart: 2,
        canvas,
        isHorizontal: horizontal,
        layoutItems: []
    })
    const rotated = createCanvas(320, tape.printArea)
    const target = rotated.getContext('2d')
    if (!horizontal) {
        target.translate(0, tape.printArea)
        target.rotate(-Math.PI / 2)
    }
    target.drawImage(canvas, 0, 0)
    const raster = new PTouchRasterPage({ ...model, raw: true }, tape, new Label(res, { render: () => rotated }))
    const counts = Array.from(raster.commands(), (line) => {
        const bits = Array.from(line.slice(3), (byte) => byte.toString(2)).join('')
        return bits.replaceAll('0', '').length
    })
    return { cross: Math.max(...counts) / headDpi, feed: counts.filter(Boolean).length / feedDpi }
}

describe('preview qr rendering', () => {
    for (const [printer, media, resolution] of [
        ['P710BT', 'W12', 'LOW'],
        ['P300BT', 'W12', 'LOW'],
        ['E560BT', 'W24', 'HIGH'],
        ['P900W', 'W12', 'HIGH'],
        ['9500PC', 'W36', 'LOW']
    ]) {
        it(`keeps QR modules square on ${printer} ${media} ${resolution} in both orientations`, () => {
            for (const orientation of ['horizontal', 'vertical']) {
                const { cross, feed } = measurePrintedTile({ printer, media, resolution, orientation })
                assert.ok(cross > 0 && Math.abs(cross - feed) <= 2 / 180, `${orientation} ${cross} × ${feed} in`)
            }
        })
    }
})
