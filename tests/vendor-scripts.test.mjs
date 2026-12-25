// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { VendorScripts } from '../src/VendorScripts.mjs'

/**
 * Creates a page that collects the scripts added to it.
 * @returns {{ document: any, scripts: Array<EventTarget & { src: string }> }}
 */
function createPage() {
    const scripts = []
    const createElement = () => Object.assign(new EventTarget(), { src: '', remove: () => scripts.pop() })
    return { scripts, document: { createElement, head: { append: (script) => scripts.push(script) } } }
}

describe('vendor scripts', () => {
    it('requests a library once, even for simultaneous uses', async () => {
        const page = createPage()
        const uses = [VendorScripts.load('qrCode', page), VendorScripts.load('qrCode', page)]
        assert.equal(page.scripts.length, 1)
        assert.equal(page.scripts[0].src, '/node_modules/qrcode/build/qrcode.js')
        page.QRCode = {}
        page.scripts[0].dispatchEvent(new Event('load'))
        await Promise.all(uses)
        await VendorScripts.load('qrCode', page)
        assert.equal(page.scripts.length, 1)
        assert.equal(VendorScripts.isLoaded('qrCode', page), true)
        assert.equal(VendorScripts.isLoaded('barcode', page), false)
    })

    it('can repeat a failed download', async () => {
        const page = createPage()
        const failed = VendorScripts.load('interact', page)
        page.scripts[0].dispatchEvent(new Event('error'))
        await assert.rejects(failed, /Could not load .*interact/)
        assert.equal(page.scripts.length, 0)
        const repeated = VendorScripts.load('interact', page)
        page.scripts[0].dispatchEvent(new Event('load'))
        await repeated
    })
})
