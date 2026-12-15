// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { packbitsEncode } from 'labelprinterkit-web/src/index.mjs'

// Printable pins, not the physical tape width. See the raster line tables in the Brother references.
const STANDARD = { 4: 24, 6: 32, 9: 50, 12: 70, 18: 112, 24: 128 }
const WIDE = { 4: 48, 6: 64, 9: 106, 12: 150, 18: 234, 24: 320, 36: 454 }

/** Maps the editor's one-bit pages to fixed-width Brother print heads. */
export class PTouchRasterPage {
    #page
    #raw
    #pins
    #start
    #width
    #feedLength

    /**
     * Physical print area and blank pins in a transmitted line, excluding editor byte padding.
     * @param {object} model
     * @param {object} media
     */
    static getGeometry(model, media) {
        const pins = model.pins || (model.family === 'wide' ? 560 : 128)
        const wide = pins >= 384
        const available = (wide ? WIDE : STANDARD)[media.width]
        const printArea = Math.min(available, model.printable || pins, media.printArea * (wide ? 2 : 1))
        // Lines start on the right. Brother numbers the 560-pin head from this edge, centred on pin 288.
        const rmargin = (pins === 560 ? 288 : pins / 2) - Math.floor(printArea / 2)
        return { printArea, lmargin: pins - rmargin - printArea, rmargin }
    }

    /**
     * @param {object} model
     * @param {object} media
     * @param {import('labelprinterkit-web/src/index.mjs').Page} page
     */
    constructor(model, media, page) {
        this.#page = page
        this.#raw = model.raw
        const { printArea, lmargin, rmargin } = PTouchRasterPage.getGeometry(model, media)
        this.#pins = lmargin + printArea + rmargin
        this.#width = printArea
        this.#start = rmargin
        const wide = this.#pins >= 384
        const scale = wide ? 2 : 1
        const high = page.resolution.id === 'HIGH'
        const feedDpi = 180 * scale * (high ? 2 : 1)
        this.#feedLength = Math.round((page.length * feedDpi) / page.resolution.dots[1])
        const minimum = wide ? 57 : model.family === 'industrial' ? 34 : 31
        this.length = Math.max(this.#feedLength, minimum * (high ? 2 : 1))
    }

    /**
     * Centre on full pixels, excluding byte padding. Preserve thin strokes when fitting narrow tapes.
     * @param {number} index
     * @returns {Uint8Array}
     */
    #line(index) {
        const bytes = new Uint8Array(this.#pins / 8)
        if (index >= this.#feedLength) return bytes
        const { width, length, bitmap } = this.#page
        const row = Math.floor((index * length) / this.#feedLength) * Math.ceil(width / 8)
        for (let source = 0; source < width; source += 1) {
            if (!(bitmap[row + (source >> 3)] & (0x80 >> (source & 7)))) continue
            const first = Math.floor((source * this.#width) / width)
            const end = Math.max(first + 1, Math.floor(((source + 1) * this.#width) / width))
            for (let offset = first; offset < end; offset += 1) {
                const pin = this.#start + offset
                bytes[pin >> 3] |= 0x80 >> (pin & 7)
            }
        }
        return bytes
    }

    /** Yields complete G commands. The printer limits PackBits to one extra byte per line. */
    *commands() {
        for (let index = 0; index < this.length; index += 1) {
            const line = this.#line(index)
            let data = this.#raw ? line : packbitsEncode(line)
            if (data.length > line.length + 1) {
                data = Uint8Array.of(line.length - 1, ...line)
            }
            yield Uint8Array.of(0x47, data.length, 0, ...data)
        }
    }
}
