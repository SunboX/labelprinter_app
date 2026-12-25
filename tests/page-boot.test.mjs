// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { PageBoot } from '../src/PageBoot.mjs'

const originals = { window: globalThis.window, fetch: globalThis.fetch }

/**
 * Creates the page while it is still being received.
 * @returns {Record<string, any>}
 */
function createRuntime() {
    const print = { textContent: 'Print', getAttribute: () => 'toolbar.print' }
    const untranslated = { textContent: 'WebUSB', getAttribute: () => 'unknown.key' }
    const select = { value: 'en' }
    const document = {
        documentElement: { lang: 'en', style: { visibility: '' } },
        querySelector: () => select,
        querySelectorAll: (selector) => (selector === '[data-i18n]' ? [print, untranslated] : [])
    }
    return { document, print, untranslated, select }
}

describe('page boot', () => {
    let requests

    beforeEach(() => {
        requests = []
        globalThis.window = {
            location: { search: '' },
            navigator: { language: 'de-DE' },
            localStorage: { getItem: () => null }
        }
        globalThis.fetch = async (url) => {
            requests.push(url)
            return { ok: true, json: async () => ({}) }
        }
    })

    afterEach(() => {
        Object.assign(globalThis, originals)
        delete globalThis.labelprinterCatalogs
    })

    it('shows the page in German from the first paint on and requests the catalog early', () => {
        const runtime = createRuntime()
        const root = runtime.document.documentElement
        PageBoot.start({ de: { 'toolbar.print': 'Drucken' } }, runtime)
        assert.equal(requests.length, 1)
        assert.match(requests[0], /de\.json$/)
        assert.equal(root.lang, 'de')
        assert.equal(root.style.visibility, 'hidden')
        runtime.translatePage()
        assert.equal(runtime.print.textContent, 'Drucken')
        assert.equal(runtime.untranslated.textContent, 'WebUSB')
        assert.equal(runtime.select.value, 'de')
        assert.equal(root.style.visibility, '')
    })

    it('leaves the English page as it is', () => {
        globalThis.window.navigator.language = 'fr-FR'
        const runtime = createRuntime()
        PageBoot.start({ de: { 'toolbar.print': 'Drucken' } }, runtime)
        assert.match(requests[0], /en\.json$/)
        assert.equal(runtime.translatePage, undefined)
        assert.equal(runtime.document.documentElement.style.visibility, '')
    })
})
