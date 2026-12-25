// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { readCssBundle } from './CssBundleUtils.mjs'

const css = await readCssBundle('src/style.css')

/**
 * Returns the rules of a media query.
 * @param {string} query
 * @returns {string}
 */
function readMedia(query) {
    const blocks = css.split(`@media (${query}) {`).slice(1)
    // The closing brace of the block is the first one at the start of a line.
    return blocks.map((block) => block.slice(0, block.search(/^}/m))).join('\n')
}

describe('narrow windows', () => {
    it('show one column that never becomes wider than the window', () => {
        const rules = readMedia('max-width: 1280px')
        assert.match(rules, /\.main-grid \{\s*grid-template-columns: minmax\(0, 1fr\);/)
        assert.match(rules, /\.canvas-wrap \{\s*--preview-layout: compact;/)
        assert.match(readMedia('max-width: 800px'), /\.topbar \{\s*flex-wrap: wrap;/)
    })

    it('pass the layout on to the preview', async () => {
        const source = await readFile('src/ui/PreviewRendererRender.mjs', 'utf8')
        assert.match(source, /getPropertyValue\?\.\('--preview-layout'\)\.trim\(\) === 'compact'/)
        assert.match(source, /computePreviewMetrics\([^)]*isCompact\s*\)/)
    })

    it('let the preview become narrower again after a phone was turned', () => {
        // The ruler and the preview have fixed widths, which would otherwise hold the column open.
        assert.match(css, /\.stage \{[^}]*grid-template-columns: minmax\(0, 1fr\);/)
        for (const row of ['ruler-bar', 'stage-body']) {
            assert.match(css, new RegExp(`\\.${row} \\{[^}]*grid-template-columns: 36px minmax\\(0, 1fr\\);`))
        }
    })

    it('keep the chosen printer settings readable on small phones', () => {
        const phone = readMedia('max-width: 430px')
        assert.match(phone, /select \{\s*padding-inline: 6px;/)
        assert.match(phone, /\.media-section \{\s*grid-template-columns: minmax\(0, 5fr\) minmax\(0, 8fr\);/)
        assert.match(phone, /\.objects-actions > button \{\s*padding-inline: 4px;/)
        assert.match(readMedia('max-width: 350px'), /\.media-section \{\s*grid-template-columns: minmax\(0, 1fr\);/)
    })

    it('keep iOS from zooming into fields', () => {
        assert.match(readMedia('pointer: coarse'), /select,\s*input,\s*textarea,[^{]*\{\s*font-size: 16px;/)
    })

    it('let a finger grab the handles of the selected object from outside', async () => {
        const source = await readFile('src/ui/PreviewRendererInteractions.mjs', 'utf8')
        assert.match(readMedia('pointer: coarse'), /\.preview-hitbox\[data-resizable='true'\]::before,[^{]*\{[^}]*inset: -12px;/)
        assert.match(source, /element\.dataset\.resizable = String\(selected && this\._selectedItemIds\.size === 1\)/)
    })

    it('show the legal pages and the question about analytics across the whole width', () => {
        const rules = readMedia('max-width: 800px')
        assert.match(rules, /\.analytics-consent \{[^}]*width: calc\(100vw - 20px\);/)
        assert.match(rules, /\.legal-dialog \{[^}]*width: 100vw;/)
    })
})

describe('layout while the editor starts', () => {
    it('reserves the space of the first object card and the preview', async () => {
        const html = await readFile('src/index.html', 'utf8')
        assert.match(html, /<div class="items" data-items>\s*<div class="item-card item-card-placeholder" aria-hidden="true"><\/div>/)
        assert.match(html, /<canvas data-preview width="1" height="1">/)
        assert.match(css, /\.item-card-placeholder \{[^}]*height: \d+px;/)
        assert.match(css, /\.stage \{[^}]*container-type: inline-size;/)
        assert.match(css, /\.stage-body \{[^}]*min-height: min\(630px,/)
    })
})
