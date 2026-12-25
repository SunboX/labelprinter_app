// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { afterEach, describe, it } from 'node:test'
import { LegalDocuments } from '../src/legal/LegalDocuments.mjs'
import { LegalLanguageController } from '../src/legal/LegalLanguageController.mjs'
import { LegalPages } from '../tools/LegalPages.mjs'

const pages = await LegalPages.build()
const seller = JSON.parse(await readFile('src/legal/seller.json', 'utf8'))
const originalWindow = globalThis.window

describe('legal pages', () => {
    it('provides complete texts in both languages that link to each other', () => {
        assert.deepEqual([...pages.keys()], ['/impressum.html', '/terms.html', '/refunds.html', '/privacy.html'])
        for (const [address, html] of pages) {
            assert.match(html, /<section lang="de"[^>]*>\s*<h2>/, address)
            assert.match(html, /<section lang="en"[^>]*>\s*<h2>/, address)
            assert.doesNotMatch(html, /\{\{|undefined|\[object/, address)
            for (const target of pages.keys()) assert.ok(html.includes(`<a href="${target}" data-legal-document`), address)
        }
        for (const { de, en, slug } of LegalDocuments.all()) {
            const count = (text, pattern) => (text.match(pattern) || []).length
            for (const pattern of [/<h2>/g, /<p>/g, /<a /g, /\{\{seller\}\}/g]) {
                assert.equal(count(de, pattern), count(en, pattern), `${slug} ${pattern}`)
            }
        }
    })

    it('names the operator, and the VAT ID only in the legal notice', () => {
        for (const [address, html] of pages) {
            for (const value of [seller.legalName, seller.businessName, seller.address.street, seller.email, seller.phone]) {
                assert.ok(html.includes(value), `${address} ${value}`)
            }
            assert.equal(html.includes(seller.vatId), address === '/impressum.html', address)
        }
    })

    it('describes what the app does with data', async () => {
        const privacy = pages.get('/privacy.html')
        for (const subject of [
            'OpenAI',
            'Google Fonts',
            'analytics.andrefiedler.de',
            'PT-E550W',
            'labelprinter-app.analytics-consent.v1'
        ]) {
            assert.ok(privacy.includes(subject), subject)
        }
        // The app is free. Texts about orders or subscriptions would be wrong here.
        assert.match(pages.get('/refunds.html'), /keine Bestellung, keine Zahlung, kein Abo und kein Konto/)
        const { STORAGE_KEY } = (await import('../src/legal/AnalyticsConsent.mjs')).AnalyticsConsent
        assert.ok(privacy.includes(STORAGE_KEY))
    })

    it('opens other websites in a new tab, because they cannot be shown inside the dialog', () => {
        for (const [address, html] of pages) {
            for (const [link] of html.matchAll(/<a href="https:[^>]+>/g)) assert.match(link, /target="_blank" rel="noreferrer"/, address)
        }
    })

    it('escapes the address of the operator', () => {
        const html = LegalPages.render(LegalDocuments.all()[0], { ...seller, businessName: '<b>Schmidt & Söhne</b>' })
        assert.ok(html.includes('&lt;b&gt;Schmidt &amp; Söhne&lt;/b&gt;'))
        assert.ok(!html.includes('<b>Schmidt'))
    })

    it('is linked from the editor and listed for search engines', async () => {
        const html = await readFile('src/index.html', 'utf8')
        const sitemap = await readFile('src/sitemap.xml', 'utf8')
        const footer = html.slice(html.indexOf('<footer'))
        for (const address of pages.keys()) {
            assert.ok(footer.includes(`<a href="${address}" data-legal-document`), address)
            assert.ok(sitemap.includes(`<loc>https://labelprinter.app${address}</loc>`), address)
        }
        assert.match(html, /<dialog class="legal-dialog"[^>]+data-legal-dialog>/)
        assert.match(html, /<p class="muted small assistant-privacy">[\s\S]+?<a href="\/privacy\.html" data-legal-document/)
    })
})

/**
 * Creates the parts of a legal page that depend on the language.
 * @param {string} hash
 * @returns {Record<string, any>}
 */
function createPage(hash) {
    const copies = ['de', 'en'].map((legalLanguageCopy) => ({ dataset: { legalLanguageCopy }, hidden: false }))
    const buttons = ['de', 'en'].map((legalLanguage) =>
        Object.assign(new EventTarget(), {
            dataset: { legalLanguage },
            /** Remembers the state for screen readers. */
            setAttribute(name, value) {
                this[name] = value
            }
        })
    )
    const controls = { hidden: true, querySelectorAll: () => buttons }
    const heading = { dataset: { titleDe: 'Impressum', titleEn: 'Legal notice' }, textContent: '' }
    const link = { hash: '' }
    const document = {
        documentElement: { lang: 'de' },
        title: '',
        querySelector: (selector) => (selector === '[data-legal-title]' ? heading : controls),
        querySelectorAll: (selector) =>
            ({ '[data-legal-language-copy]': copies, '[data-legal-language]': buttons, 'a[data-legal-document]': [link] })[selector]
    }
    globalThis.window = {
        location: { search: '' },
        navigator: { language: 'en-US' },
        localStorage: { getItem: () => null }
    }
    new LegalLanguageController(document, { location: { hash } }).initialize()
    return { document, copies, buttons, controls, heading, link }
}

describe('language of a legal page', () => {
    afterEach(() => {
        globalThis.window = originalWindow
    })

    it('shows the requested language and keeps it for the other pages', () => {
        const { document, copies, buttons, controls, heading, link } = createPage('#de')
        assert.deepEqual(
            copies.map((copy) => copy.hidden),
            [false, true]
        )
        assert.equal(controls.hidden, false)
        assert.equal(link.hash, 'de')
        buttons[1].dispatchEvent(new Event('click'))
        assert.deepEqual(
            copies.map((copy) => copy.hidden),
            [true, false]
        )
        assert.deepEqual(
            buttons.map((button) => button['aria-pressed']),
            ['false', 'true']
        )
        assert.equal(document.documentElement.lang, 'en')
        assert.equal(document.title, 'Legal notice | Labelprinter App')
        assert.equal(heading.textContent, 'Legal notice')
        assert.equal(link.hash, 'en')
    })

    it('otherwise uses the language of the editor', () => {
        assert.equal(createPage('').document.documentElement.lang, 'en')
        assert.equal(createPage('#content').document.documentElement.lang, 'en')
    })
})
