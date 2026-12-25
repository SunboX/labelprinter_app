// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { FontFamilyUtils } from '../src/FontFamilyUtils.mjs'
import { ItemsEditor } from '../src/ui/ItemsEditor.mjs'

describe('font-family-utils', () => {
    it('normalizes font names and keeps preferred family first', () => {
        const families = FontFamilyUtils.normalizeFontFamilies(
            [' Helvetica ', 'arial', 'Arial', 'Monaco'],
            'Barlow'
        )
        assert.deepEqual(families, ['Barlow', 'arial', 'Helvetica', 'Monaco'])
    })

    it('returns fallback families when local font API is unavailable', async () => {
        const families = await FontFamilyUtils.listInstalledFontFamilies({})
        assert.ok(families.includes('Barlow'))
        assert.ok(families.includes('Arial'))
    })

    it('returns detected local families when queryLocalFonts succeeds', async () => {
        const families = await FontFamilyUtils.listInstalledFontFamilies({
            async queryLocalFonts() {
                return [{ family: 'Zeta Sans' }, { family: 'Alpha Serif' }, { family: 'Zeta Sans' }]
            }
        })

        assert.deepEqual(families, ['Alpha Serif', 'Zeta Sans'])
    })

    it('extracts and resolves Google Font URLs from link markup', () => {
        const url = FontFamilyUtils.resolveGoogleFontStylesheetUrl(
            '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;700&display=swap">'
        )
        assert.equal(url, 'https://fonts.googleapis.com/css2?family=Roboto:wght@400;700&display=swap')
    })

    it('parses Google Font families from css2 URL parameters', () => {
        const families = FontFamilyUtils.parseGoogleFontFamiliesFromUrl(
            'https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;700&family=Roboto+Mono:wght@500'
        )
        assert.deepEqual(families, ['Open Sans', 'Roboto Mono'])
    })

    it('rejects non-Google stylesheet URLs', () => {
        assert.throws(
            () => FontFamilyUtils.resolveGoogleFontStylesheetUrl('https://example.com/css?family=Roboto'),
            /fonts\.googleapis\.com/i
        )
    })

    it('returns alreadyLoaded when a matching stylesheet link exists', async () => {
        const existingUrl = 'https://fonts.googleapis.com/css2?family=Roboto'
        const existingLink = {
            dataset: { googleFontUrl: existingUrl, googleFontReady: 'true' },
            sheet: {},
            addEventListener() {},
            removeEventListener() {}
        }
        const fakeDocument = {
            head: {},
            querySelectorAll() {
                return [existingLink]
            }
        }

        const result = await FontFamilyUtils.loadGoogleFontLink(existingUrl, fakeDocument, {
            href: 'http://localhost:3000/'
        })
        assert.equal(result.alreadyLoaded, true)
        assert.deepEqual(result.families, ['Roboto'])
    })

    it('bounds saved font loading on printer Wi-Fi and retries failed links after reconnection', async (context) => {
        context.mock.timers.enable({ apis: ['setTimeout'] })
        const originalDocument = globalThis.document
        const originalWindow = globalThis.window
        context.after(() => {
            globalThis.document = originalDocument
            globalThis.window = originalWindow
        })
        const links = new Set()
        globalThis.window = { location: { href: 'https://labelprinter.app/' } }
        globalThis.document = Object.assign(new EventTarget(), {
            head: { appendChild: (link) => links.add(link) },
            querySelectorAll: () => links,
            /** Provide load/error events without sending external requests. */
            createElement() {
                const link = new EventTarget()
                link.dataset = {}
                link.remove = () => links.delete(link)
                return link
            }
        })

        const urls = ['Roboto', 'Inter', 'Lato'].map((name) => `https://fonts.googleapis.com/css2?family=${name}`)
        const state = { customFontLinks: [...urls] }
        const editor = new ItemsEditor({}, state)
        const loading = editor.loadGoogleFontLinks(state.customFontLinks)
        assert.equal(links.size, 3)
        const [loaded, failed] = links
        loaded.dispatchEvent(new Event('load'))
        failed.dispatchEvent(new Event('error'))
        context.mock.timers.tick(2000)
        await loading
        assert.deepEqual([...links], [loaded])
        assert.deepEqual(state.customFontLinks, urls)
        assert.ok(editor.fontFamilies.includes('Roboto'))
        assert.ok(!editor.fontFamilies.includes('Inter'))
        assert.ok(!editor.fontFamilies.includes('Lato'))

        const retry = editor.loadGoogleFontLinks(state.customFontLinks)
        assert.equal(links.size, 3)
        for (const link of links) {
            link.dispatchEvent(new Event('load'))
        }
        await retry
        assert.ok(editor.fontFamilies.includes('Inter'))
        assert.ok(editor.fontFamilies.includes('Lato'))
        assert.deepEqual(state.customFontLinks, urls)
    })

    it('parses persisted Google font links from localStorage payloads', () => {
        const parsedLinks = FontFamilyUtils.parsePersistedGoogleFontLinks(
            '["https://fonts.googleapis.com/css2?family=Roboto"," https://fonts.googleapis.com/css2?family=Roboto "]'
        )
        assert.deepEqual(parsedLinks, ['https://fonts.googleapis.com/css2?family=Roboto'])
        assert.match(FontFamilyUtils.GOOGLE_FONT_LINKS_STORAGE_KEY, /google-font-links/i)
    })

    it('returns an empty list for invalid persisted font payloads', () => {
        assert.deepEqual(FontFamilyUtils.parsePersistedGoogleFontLinks('not-json'), [])
        assert.deepEqual(FontFamilyUtils.parsePersistedGoogleFontLinks({}), [])
    })
})

describe('font names in CSS values', () => {
    it('quotes names that are not valid on their own', () => {
        assert.equal(FontFamilyUtils.toCssName('Press Start 2P'), '"Press Start 2P"')
        assert.equal(FontFamilyUtils.toCssName('Source Sans 3'), '"Source Sans 3"')
    })

    it('keeps simple names, lists and quoted names as they are', () => {
        for (const name of ['Barlow', 'Open Sans', 'Arial, sans-serif', '"Exo 2"']) {
            assert.equal(FontFamilyUtils.toCssName(name), name)
        }
        assert.equal(FontFamilyUtils.toCssName(''), 'sans-serif')
    })
})
