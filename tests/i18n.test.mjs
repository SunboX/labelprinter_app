// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { I18n } from '../src/I18n.mjs'

const originalWindow = global.window
const originalDocument = global.document
const originalFetch = global.fetch

/**
 * Creates a fake DOM node for translation tests.
 * @param {Record<string, string>} attrs
 * @returns {{ textContent: string, title: string, placeholder: string, getAttribute: Function, setAttribute: Function }}
 */
function createNode(attrs) {
    const attributes = { ...attrs }
    return {
        textContent: '',
        title: '',
        placeholder: '',
        getAttribute(name) {
            return attributes[name] || null
        },
        setAttribute(name, value) {
            attributes[name] = String(value)
        }
    }
}

/**
 * Lists the keys and the texts of a translation catalog.
 * @param {Record<string, any>} branch
 * @param {string} [prefix='']
 * @returns {Array<[string, unknown]>}
 */
function flatten(branch, prefix = '') {
    return Object.entries(branch).flatMap(([key, value]) =>
        value && typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [[prefix + key, value]]
    )
}

describe('i18n', () => {
    let requests

    beforeEach(() => {
        requests = []
        const store = new Map()
        global.window = {
            location: { search: '' },
            navigator: { language: 'de-DE' },
            localStorage: {
                getItem(key) {
                    return store.has(key) ? store.get(key) : null
                },
                setItem(key, value) {
                    store.set(key, String(value))
                }
            }
        }
        global.document = {
            documentElement: { lang: 'en' },
            querySelectorAll() {
                return []
            }
        }
        global.fetch = async (url) => {
            const locale = String(url).includes('/de.json') ? 'de' : 'en'
            requests.push(locale)
            return {
                ok: true,
                async json() {
                    if (locale === 'de') {
                        return {
                            app: { title: 'Labeldrucker App' },
                            message: { hello: 'Hallo {{name}}' }
                        }
                    }
                    return {
                        app: { title: 'Labelprinter App' },
                        message: { hello: 'Hello {{name}}' }
                    }
                }
            }
        }
    })

    afterEach(() => {
        global.window = originalWindow
        global.document = originalDocument
        global.fetch = originalFetch
        delete globalThis.labelprinterCatalogs
    })

    it('detects locale and interpolates translated messages', async () => {
        const i18n = new I18n()
        await i18n.init()

        assert.equal(i18n.locale, 'de')
        assert.equal(global.document.documentElement.lang, 'de')
        assert.equal(i18n.t('app.title'), 'Labeldrucker App')
        assert.equal(i18n.t('message.hello', { name: 'Alex' }), 'Hallo Alex')
    })

    it('applies data-i18n and attribute translations', async () => {
        const textNode = createNode({ 'data-i18n': 'app.title' })
        const titleNode = createNode({ 'data-i18n-title': 'app.title' })
        const placeholderNode = createNode({ 'data-i18n-placeholder': 'app.title' })
        const ariaNode = createNode({ 'data-i18n-aria-label': 'app.title' })

        global.document.querySelectorAll = (selector) => {
            if (selector === '[data-i18n]') return [textNode]
            if (selector === '[data-i18n-title]') return [titleNode]
            if (selector === '[data-i18n-placeholder]') return [placeholderNode]
            if (selector === '[data-i18n-aria-label]') return [ariaNode]
            return []
        }

        const i18n = new I18n()
        await i18n.init()
        await i18n.loadLocale('en')
        i18n.setLocale('en')
        i18n.applyTranslations(global.document)

        assert.equal(textNode.textContent, 'Labelprinter App')
        assert.equal(titleNode.title, 'Labelprinter App')
        assert.equal(placeholderNode.placeholder, 'Labelprinter App')
        assert.equal(ariaNode.getAttribute('aria-label'), 'Labelprinter App')
    })

    it('starts with the catalog of the visitor and fetches the others later', async () => {
        const i18n = new I18n()
        await i18n.init()
        assert.deepEqual(requests, ['de'])
        await i18n.loadRemainingLocales()
        assert.deepEqual(requests, ['de', 'en'])
    })

    it('continues the request that the page has started before the app arrived', async () => {
        const started = I18n.startLoading('de')
        await new I18n().init()
        await started
        assert.deepEqual(requests, ['de'])
    })

    it('falls back to English and repeats a failed request later', async () => {
        const answer = global.fetch
        global.fetch = async (url) => (url.includes('/de.json') ? { ok: false, status: 503 } : answer(url))
        const i18n = new I18n()
        await i18n.init()
        assert.equal(i18n.locale, 'en')
        assert.equal(i18n.t('app.title'), 'Labelprinter App')
        global.fetch = answer
        await i18n.loadLocale('de')
        i18n.setLocale('de')
        assert.equal(i18n.t('app.title'), 'Labeldrucker App')
    })

    it('leaves nodes alone that already show the right text', () => {
        let writes = 0
        const node = createNode({ 'data-i18n': 'app.title' })
        Object.defineProperty(node, 'textContent', { get: () => 'Labeldrucker App', set: () => (writes += 1) })
        const root = { querySelectorAll: (selector) => (selector === '[data-i18n]' ? [node] : []) }
        I18n.applyTexts(root, () => 'Labeldrucker App')
        I18n.applyTexts(root, () => undefined)
        assert.equal(writes, 0)
        I18n.applyTexts(root, () => 'Labelprinter App')
        assert.equal(writes, 1)
    })

    it('offers every text in every language', async () => {
        const [english, german] = await Promise.all(
            ['en', 'de'].map(async (locale) => new Map(flatten(JSON.parse(await readFile(`src/i18n/${locale}.json`, 'utf8')))))
        )
        assert.deepEqual([...german.keys()].sort(), [...english.keys()].sort())
        for (const [key, text] of [...english, ...german]) assert.ok(text, key)
        const html = await readFile('src/index.html', 'utf8')
        for (const [, key] of html.matchAll(/data-i18n(?:-[a-z-]+)?="([\w.]+)"/g)) assert.ok(english.has(key), key)
    })
})
