// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { ItemsScrollIndicatorUtils } from '../src/ui/ItemsScrollIndicatorUtils.mjs'

const source = fs.readFileSync(path.join(process.cwd(), 'src/ui/ItemsEditor.mjs'), 'utf8')

/**
 * Reveals a card in a list that is visible from 100 to 400 px.
 * @param {number} top
 * @param {number} bottom
 * @returns {number} How far the list scrolls.
 */
function reveal(top, bottom) {
    let distance = 0
    const list = {
        getBoundingClientRect: () => ({ top: 100, bottom: 400 }),
        scrollBy: (options) => (distance = options.top)
    }
    ItemsScrollIndicatorUtils.reveal(list, { getBoundingClientRect: () => ({ top, bottom }) })
    return distance
}

describe('items editor selection syncing', () => {
    it('shows the selected item card when selection changes from preview', () => {
        assert.match(source, /setSelectedItemIds\(itemIds\)/)
        assert.match(source, /querySelectorAll\('\.item-card'\)/)
        assert.match(source, /candidate\.dataset\.itemId === firstSelectedItemId/)
        assert.match(source, /ItemsScrollIndicatorUtils\.reveal\(this\.els\.items, card\)/)
    })

    it('scrolls the list as far as needed', () => {
        assert.equal(reveal(-500, -300), -600)
        assert.equal(reveal(350, 450), 50)
        assert.equal(reveal(300, 1000), 200, 'a card larger than the list starts at the top')
        assert.equal(reveal(150, 350), 0)
        assert.equal(reveal(0, 900), 0, 'a card that fills the list stays in place')
    })

    it('never scrolls the page away from the label that is being edited', () => {
        assert.doesNotMatch(source, /scrollIntoView/)
    })
})
