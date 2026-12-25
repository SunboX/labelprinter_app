// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('keeps the centralized analytics tracker out of the page until the visitor agrees', async () => {
    const html = await readFile('src/index.html', 'utf8')
    const main = await readFile('src/main.mjs', 'utf8')

    assert.doesNotMatch(html, /analytics\.andrefiedler\.de/)
    assert.doesNotMatch(main, /tracker/i)
    assert.match(html, /<script type="module" src="\.\/legal\/main\.mjs"><\/script>/)
})

test('asks with two equal answers and offers the settings in the footer', async () => {
    const html = await readFile('src/index.html', 'utf8')

    assert.match(html, /<section class="analytics-consent"[^>]+data-analytics-consent hidden>/)
    assert.match(
        html,
        /<div class="analytics-actions">\s*<button type="button" data-analytics-decline [^>]+>[^<]+<\/button>\s*<button type="button" data-analytics-accept /
    )
    assert.match(html.slice(html.indexOf('<footer')), /<button type="button" data-analytics-settings /)
})

test('getting started docs include analytics site registration values', async () => {
    const docs = await readFile('docs/getting-started.md', 'utf8')

    assert.match(docs, /https:\/\/analytics\.andrefiedler\.de\/tracker\.js/)
    assert.match(docs, /labelprinter_app/)
    assert.match(docs, /analytics_sites/)
})
