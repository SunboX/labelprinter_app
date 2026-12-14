// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { WebNetworkBackend, WebNetworkError } from 'labelprinterkit-web/src/index.mjs'
import { NetworkPrinterMessageUtils } from '../src/NetworkPrinterMessageUtils.mjs'

/**
 * Loads a locale file and returns a translate function with `{{param}}` interpolation.
 * @param {string} locale
 * @returns {Promise<(key: string, params?: Record<string, string | number>) => string>}
 */
async function loadTranslate(locale) {
    const messages = JSON.parse(await readFile(new URL(`../src/i18n/${locale}.json`, import.meta.url), 'utf8'))
    return (key, params = {}) => {
        const template = key.split('.').reduce((node, part) => node?.[part], messages)
        assert.equal(typeof template, 'string', `missing ${locale} text for ${key}`)
        return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, name) => String(params[name] ?? ''))
    }
}

describe('network printer messages', () => {
    it('recognizes errors of the browser network backend only', () => {
        assert.equal(NetworkPrinterMessageUtils.isNetworkError(new WebNetworkError('PRINTER_UNREACHABLE', 'x')), true)
        assert.equal(NetworkPrinterMessageUtils.isNetworkError(new Error('x')), false)
        assert.equal(NetworkPrinterMessageUtils.isNetworkError({ code: 'MEDIA_MISMATCH' }), false)
        assert.equal(NetworkPrinterMessageUtils.isNetworkError(null), false)
    })

    it('has a text in both languages for every error the backend can raise', async () => {
        const codes = ['INVALID_HOST', 'ACCESS_BLOCKED', 'PRINTER_UNREACHABLE', 'UNEXPECTED_RESPONSE', 'CONNECTION_LOST']
        for (const locale of ['en', 'de']) {
            const translate = await loadTranslate(locale)
            const texts = codes.map((code) =>
                NetworkPrinterMessageUtils.describeError(new WebNetworkError(code, 'raw toolkit text'), translate, '192.168.0.50')
            )
            assert.equal(new Set(texts).size, codes.length, `${locale}: every code has its own text`)
            texts.forEach((text) => assert.doesNotMatch(text, /raw toolkit text|\{\{/))
        }
    })

    it('names the address in the messages that are about one printer', async () => {
        const translate = await loadTranslate('en')
        const unreachable = NetworkPrinterMessageUtils.describeError(
            new WebNetworkError('PRINTER_UNREACHABLE', 'x'),
            translate,
            '192.168.0.50'
        )
        assert.match(unreachable, /192\.168\.0\.50/)
        assert.match(unreachable, /142/)

        let invalid
        try {
            WebNetworkBackend.normalizeHost('not a host')
        } catch (error) {
            invalid = error
        }
        assert.match(
            NetworkPrinterMessageUtils.describeError(invalid, translate, 'not a host'),
            /"not a host" is not a valid printer address/
        )
    })

    it('falls back to the raw message for unknown errors', async () => {
        const translate = await loadTranslate('en')
        assert.equal(NetworkPrinterMessageUtils.describeError(new WebNetworkError('SOMETHING_NEW', 'raw text'), translate), 'raw text')
        assert.equal(NetworkPrinterMessageUtils.describeError({}, translate), 'Failed to print')
    })

    it('describes the outcome of a connection check', async () => {
        const translate = await loadTranslate('de')
        const describe = (result) => NetworkPrinterMessageUtils.describeProbe(result, translate, '192.168.0.50')

        assert.deepEqual(describe({ reachable: true, permission: 'granted', blocked: false }), {
            text: 'Unter 192.168.0.50 antwortet ein Gerät.',
            type: 'success'
        })

        const unreachable = describe({ reachable: false, permission: 'unsupported', blocked: false })
        assert.equal(unreachable.type, 'error')
        assert.match(unreachable.text, /192\.168\.0\.50 antwortet nichts/)

        // A request the browser blocked is explained by the denied permission.
        const denied = describe({ reachable: false, permission: 'denied', blocked: true })
        assert.equal(denied.type, 'error')
        assert.match(denied.text, /verweigert/)

        // Embedded browsers report "denied" although the request passes: what answered counts.
        assert.equal(describe({ reachable: true, permission: 'denied', blocked: false }).type, 'success')
        assert.match(describe({ reachable: false, permission: 'denied', blocked: false }).text, /antwortet nichts/)
        assert.equal(describe(null).type, 'error')
    })
})
