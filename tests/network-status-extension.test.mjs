// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Device } from '../browser-extension/Device.mjs'
import { PrinterAccess } from '../browser-extension/PrinterAccess.mjs'

const host = '192.168.118.1'
const app = 'https://www.labelprinter.app'
const request = { type: 'labelprinter.status.v1', action: 'read', host, printer: 'E550W' }
let generation = 0

/** Model only the status fields used on the PT-E550W, including its empty-but-ready state. */
function html(width, display = 'READY', model = 'PT-E550W') {
    const level = display === 'READY' ? 'Ok' : 'Error'
    const name = width ? String(width) + 'mm' : 'No Tape'
    return `<div id="modelName"><h1>Brother ${model}</h1></div>
        <div id="moni_data"><span class="moni${level}">${display}</span></div>
        <dt>Emulation</dt><dd>Raster</dd>
        <dt>Media Status</dt><dd>${width ? 'Not Empty' : 'Empty'}</dd>
        <dt>Media Type</dt><dd>${name}</dd>`
}

/** Return a WS-Print sample with an additional field that must stay private. */
function soap(state = 'Idle', reason = 'None') {
    return `<wprt:PrinterState>${state}</wprt:PrinterState>
        <wprt:PrinterPrimaryStateReason>${reason}</wprt:PrinterPrimaryStateReason>
        <wprt:QueuedJobCount>0</wprt:QueuedJobCount>
        <wprt:DeviceId>private</wprt:DeviceId>`
}

/** In-memory browser with fresh listener registrations each time the worker starts. No network or browser access. */
async function setup(t) {
    const originalChrome = globalThis.chrome
    const originalFetch = globalThis.fetch
    t.after(() => {
        if (originalChrome === undefined) {
            delete globalThis.chrome
        } else {
            globalThis.chrome = originalChrome
        }
        globalThis.fetch = originalFetch
    })

    const permissions = new Set()
    const storage = {}
    const calls = []
    const listeners = {}
    const event = (name) => ({ addListener: (listener) => (listeners[name] = listener) })
    globalThis.chrome = {
        runtime: {
            id: 'test',
            getURL: (file) => 'chrome-extension://test/' + file,
            onMessageExternal: event('external'),
            onMessage: event('internal')
        },
        action: { onClicked: event('action') },
        permissions: {
            contains: ({ origins }) => permissions.has(origins[0]),
            request: ({ origins }) => Boolean(permissions.add(origins[0])),
            remove: async ({ origins }) => {
                const removed = permissions.delete(origins[0])
                if (removed) {
                    await listeners.removed({ origins })
                }
                return removed
            },
            onRemoved: event('removed')
        },
        storage: {
            local: {
                get: (name) => ({ [name]: storage[name] }),
                set: (value) => Object.assign(storage, value),
                remove: (name) => delete storage[name]
            }
        }
    }

    const browser = {
        calls,
        html: html(18),
        soap: soap(),
        restart: () => import('../browser-extension/Worker.mjs?start=' + ++generation),
        send: (message = {}, sender = {}) =>
            new Promise((resolve) => {
                const source = { frameId: 0, origin: app, url: app + '/', ...sender }
                if (!listeners.external({ ...request, ...message }, source, resolve)) {
                    resolve(undefined)
                }
            }),
        manual: () =>
            new Promise((resolve) => {
                const source = { frameId: 0, id: chrome.runtime.id, url: chrome.runtime.getURL('monitor.html') }
                const accepted = listeners.internal({ type: 'read', host }, source, resolve)
                assert.equal(accepted, true)
            })
    }
    globalThis.fetch = async (url, init) => {
        calls.push({ url, init })
        const body = await (init.method === 'POST' ? browser.soap : browser.html)
        return new Response(body, { status: body ? 200 : 404 })
    }
    await browser.restart()
    return browser
}

describe('PT-E550W browser extension', () => {
    it('does not let the app turn a manual read permission into automatic access', async (t) => {
        const browser = await setup(t)
        const manual = Device.permission(host)
        await chrome.permissions.request(manual)
        assert.deepEqual(await browser.send(), { status: 'unconfigured', host })
        assert.equal(browser.calls.length, 0)
        assert.equal((await browser.manual()).sample.width, 18)
        assert.deepEqual(await browser.send({ action: 'check' }), { status: 'unconfigured', host })
        assert.equal(browser.calls.length, 2)
    })

    it('limits requests to exact trusted top-level origins, printer, command and canonical host', async (t) => {
        const browser = await setup(t)
        await PrinterAccess.enable(host)
        for (const origin of [app, 'https://labelprinter.app', 'http://localhost:3000', 'http://127.0.0.1:3000']) {
            const answer = await browser.send({ action: 'check' }, { origin, url: origin + '/src/' })
            assert.deepEqual(answer, { status: 'ready', host })
        }
        for (const origin of [
            'https://labelprinter.app:8080',
            'http://localhost:3001',
            'https://other.labelprinter.app',
            'http://labelprinter.app'
        ]) {
            assert.equal(await browser.send({}, { origin, url: origin + '/' }), undefined)
        }
        for (const source of [{ id: 'third-party' }, { frameId: 2 }, { url: 'https://www.labelprinter.app.invalid/' }]) {
            assert.equal(await browser.send({}, source), undefined)
        }
        for (const message of [{ action: 'enable' }, { type: 'read' }, { printer: 'P750W' }, { type: 'pt-e550w.snapshot.v1' }]) {
            assert.equal(await browser.send(message), undefined)
        }
        for (const invalid of [
            '',
            null,
            123,
            '198.51.100.1',
            '127.0.0.1',
            '012.0.0.1',
            host + '/path',
            host + ':9100',
            'x.local.invalid'
        ]) {
            assert.equal(await browser.send({ host: invalid }), undefined)
        }
        assert.equal(browser.calls.length, 0)
    })

    it('restores a single approved target after worker restart without disclosing it to a different target', async (t) => {
        const browser = await setup(t)
        assert.equal(await PrinterAccess.enable(host), true)
        await browser.restart()
        assert.deepEqual(await browser.send({ action: 'check' }), { status: 'ready', host })
        const other = 'printer.local'
        assert.deepEqual(await browser.send({ host: other }), { status: 'unconfigured', host: other })
        await PrinterAccess.enable(other)
        assert.deepEqual(await browser.send(), { status: 'unconfigured', host })
        assert.equal(await chrome.permissions.contains(Device.permission(host)), false)
        assert.deepEqual(await browser.send({ host: other, action: 'check' }), { status: 'ready', host: other })
        assert.equal(await PrinterAccess.forget(other), true)
        assert.deepEqual(await browser.send({ host: other }), { status: 'unconfigured', host: other })
        assert.equal(browser.calls.length, 0)
    })

    it('always reads both fixed endpoints for a fresh measurement, including after a tape change', async (t) => {
        const browser = await setup(t)
        await PrinterAccess.enable(host)
        const first = await browser.send({ url: 'http://other.local/', body: 'ignored' })
        assert.equal(first.status, 'ready')
        assert.equal(first.host, host)
        assert.equal(first.sample.width, 18)
        assert.equal(first.sample.state, 'Idle')
        assert.equal(first.sample.queued, 0)
        assert.ok(first.sample.startedAt <= first.sample.htmlAt && first.sample.htmlAt <= first.sample.wsdAt)
        assert.ok(!JSON.stringify(first).includes('private'))
        browser.html = html(9)
        assert.equal((await browser.send()).sample.width, 9)
        browser.html = html(null)
        const empty = await browser.send()
        assert.equal(empty.sample.display, 'READY')
        assert.equal(empty.sample.media, 'Empty')
        assert.equal(empty.sample.width, null)
        browser.html = html(null, 'COVER OPEN')
        browser.soap = soap('Stopped', 'DoorOpen')
        const opened = await browser.send()
        assert.equal(opened.sample.display, 'COVER OPEN')
        assert.equal(opened.sample.reason, 'DoorOpen')
        assert.equal(browser.calls.length, 8)
        for (const [i, { url, init }] of browser.calls.entries()) {
            const path = i % 2 ? '/WebServices/PrinterService' : '/general/status.html'
            assert.equal(url, 'http://' + host + ':80' + path)
            assert.equal(init.method ?? 'GET', i % 2 ? 'POST' : 'GET')
            assert.equal(init.cache, 'no-store')
            assert.equal(init.credentials, 'omit')
            assert.equal(init.redirect, 'error')
            if (i % 2) {
                assert.match(init.body, /<wprt:GetPrinterElementsRequest>/)
                assert.doesNotMatch(init.body, /ignored/)
            }
        }
    })

    it('fails closed on a malformed or wrong printer page and preserves HTML if WS-Print fails', async (t) => {
        const browser = await setup(t)
        await PrinterAccess.enable(host)
        for (const page of [html(18, 'READY', 'PT-P750W'), '<html>Sign in</html>', html(18) + ' '.repeat(131072), null]) {
            browser.html = page
            assert.deepEqual(await browser.send(), { status: 'error', host })
        }
        assert.equal(browser.calls.length, 4)
        browser.html = html(9)
        browser.soap = null
        const { sample } = await browser.send()
        assert.equal(sample.width, 9)
        assert.equal(sample.state, null)
        assert.equal(sample.wsdAt, null)
    })

    it('stops before the second request if access is revoked while reading HTML', async (t) => {
        const browser = await setup(t)
        await PrinterAccess.enable(host)
        const pending = Promise.withResolvers()
        browser.html = pending.promise
        const read = browser.send()
        await new Promise((resolve) => setImmediate(resolve))
        assert.equal(browser.calls.length, 1)
        await PrinterAccess.forget(host)
        pending.resolve(html(18))
        assert.deepEqual(await read, { status: 'unconfigured', host })
        assert.equal(browser.calls.length, 1)
    })

    it('refuses concurrent reads and suppresses results revoked during a measurement', async (t) => {
        const browser = await setup(t)
        await PrinterAccess.enable(host)
        const pending = Promise.withResolvers()
        browser.soap = pending.promise
        const read = browser.send()
        await new Promise((resolve) => setImmediate(resolve))
        assert.equal(browser.calls.length, 2)
        assert.deepEqual(await browser.send(), { status: 'busy', host })
        assert.ok((await browser.manual()).error)
        await chrome.permissions.remove(Device.permission(host))
        pending.resolve(soap())
        assert.deepEqual(await read, { status: 'denied', host })
        await chrome.permissions.request(Device.permission(host))
        assert.deepEqual(await browser.send(), { status: 'denied', host })
        assert.equal(browser.calls.length, 2)
    })
})
