// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { BrowserPrintSupport } from '../src/BrowserPrintSupport.mjs'

/** Reads the target address space of a request like Chrome and Edge. */
class ChromeRequest {
    /**
     * @param {string} _url
     * @param {{ targetAddressSpace?: string }} init
     */
    constructor(_url, { targetAddressSpace }) {
        this.targetAddressSpace = targetAddressSpace ?? 'unknown'
    }
}

/** Ignores options it does not know like Safari and Firefox. */
class OtherRequest {}

const https = { protocol: 'https:' }
const chrome = { navigator: { usb: {}, bluetooth: {}, serial: {} }, Request: ChromeRequest }
const safari = { navigator: {}, Request: OtherRequest }

/**
 * Returns the obstacles as text keys.
 * @param {string} backend
 * @param {{ navigator: object, Request: any }} browser
 * @param {object} [location=https]
 * @returns {string | null}
 */
function findObstacle(backend, browser, location = https) {
    const translate = (key, params) => [key, params?.connection].filter(Boolean).join('|')
    return BrowserPrintSupport.findObstacle(backend, translate, { ...browser, location })
}

describe('printing support of the browser', () => {
    it('finds no obstacle in Chrome and Edge', () => {
        for (const backend of ['usb', 'ble', 'serial', 'net']) {
            assert.equal(findObstacle(backend, chrome), null, backend)
        }
    })

    it('knows that Safari reaches neither USB and Bluetooth devices nor printers in the network of an HTTPS page', () => {
        assert.equal(findObstacle('usb', safari), 'print.browserUnsupported|USB')
        assert.equal(findObstacle('ble', safari), 'print.browserUnsupported|Bluetooth')
        assert.equal(findObstacle('net', safari), 'print.browserUnsupportedNetwork')
    })

    it('does not mistake the permission for the local network for access to it', () => {
        const permissions = { query: async () => ({ state: 'granted' }) }
        assert.equal(findObstacle('net', { ...safari, navigator: { permissions } }), 'print.browserUnsupportedNetwork')
    })

    it('does not blame the browser for the network of an HTTP page', () => {
        assert.equal(findObstacle('net', safari, { protocol: 'http:' }), null)
    })

    it('says in both languages where the label can be printed', async () => {
        for (const locale of ['de', 'en']) {
            const { print } = JSON.parse(await readFile(new URL(`../src/i18n/${locale}.json`, import.meta.url), 'utf8'))
            for (const key of ['browserUnsupported', 'browserUnsupportedNetwork', 'serialUnavailable']) {
                assert.match(print[key], /Chrome (oder|or) Edge/, `${locale} ${key}`)
            }
            assert.match(print.browserUnsupported, /\{\{connection\}\}/)
            assert.match(print.browserUnsupportedNetwork, /HTTPS/)
            assert.match(print.browserUnsupportedNetwork, /142/)
        }
    })
})
