// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { FontReadiness } from '../src/FontReadiness.mjs'

/** A font set of a page: known web fonts are missing until they have been loaded. */
class PageFonts {
    loaded = new Set()

    /** @param {string[]} families @param {{ neverAnswers?: boolean }} [options={}] */
    constructor(families, { neverAnswers = false } = {}) {
        this.families = families
        this.neverAnswers = neverAnswers
    }

    /** Lists the web fonts like a browser does. */
    *[Symbol.iterator]() {
        for (const family of this.families) yield { family: `"${family}"` }
    }

    /** @param {string} font @returns {boolean} */
    check(font) {
        if (font.includes('invalid')) throw new SyntaxError(font)
        return !this.families.some((family) => font.includes(family) && !this.loaded.has(family))
    }

    /** @param {string} font @returns {Promise<void>} */
    async load(font) {
        if (this.neverAnswers) await new Promise(() => {})
        this.families.filter((family) => font.includes(family)).forEach((family) => this.loaded.add(family))
    }
}

const items = [
    { type: 'text', text: 'Hallo {{name}}', fontFamily: 'Press Start 2P', textBold: true },
    { type: 'qr', data: 'https://labelprinter.app/' },
    { type: 'text', text: 'Zwei', fontFamily: 'Arial', textItalic: true }
]

describe('font readiness', () => {
    it('asks for the final text in exactly the font that the canvas uses', () => {
        assert.deepEqual(FontReadiness.collectUsages(items, { name: 'André' }), [
            { font: '700 16px "Press Start 2P"', text: 'Hallo André' },
            { font: 'italic 16px Arial', text: 'Zwei' }
        ])
        assert.deepEqual(FontReadiness.collectUsages(undefined), [])
    })

    it('loads missing web fonts and reports that a new drawing is needed', async () => {
        const fonts = new PageFonts(['Press Start 2P'])
        const usages = FontReadiness.collectUsages(items)
        assert.equal(FontReadiness.findMissing(usages, fonts).length, 1)
        assert.equal(await FontReadiness.load(usages, undefined, fonts), true)
        assert.equal(await FontReadiness.load(usages, undefined, fonts), false)
    })

    it('does not wait forever for a font server', async () => {
        const fonts = new PageFonts(['Press Start 2P'], { neverAnswers: true })
        assert.equal(await FontReadiness.load(FontReadiness.collectUsages(items), 5, fonts), false)
    })

    it('ignores invalid names and browsers without a font set', async () => {
        assert.deepEqual(FontReadiness.findMissing([{ font: 'invalid', text: 'a' }], new PageFonts([])), [])
        assert.deepEqual(FontReadiness.findMissing([{ font: '16px Barlow', text: 'a' }], undefined), [])
        assert.equal(await FontReadiness.load([{ font: '16px Barlow', text: 'a' }], 5, null), false)
    })

    it('recognizes texts that a worker cannot draw', () => {
        assert.equal(FontReadiness.usesWebFont(items, new PageFonts(['Press Start 2P'])), true)
        assert.equal(FontReadiness.usesWebFont(items, new PageFonts(['Barlow'])), false)
        assert.equal(FontReadiness.usesWebFont(items, undefined), false)
    })
})
