// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { WebNetworkBackend } from 'labelprinterkit-web/src/index.mjs'
import { NetworkPrinterPanel } from '../src/ui/NetworkPrinterPanel.mjs'

const STORAGE_KEY = 'labelprinter.app.network.printer.v1'

/**
 * Creates an in-memory Storage stand-in.
 * @param {Record<string, string>} [initial={}]
 * @returns {{ getItem: Function, setItem: Function, removeItem: Function, data: Map<string, string> }}
 */
function createStorage(initial = {}) {
    const data = new Map(Object.entries(initial))
    return {
        data,
        getItem: (key) => (data.has(key) ? data.get(key) : null),
        setItem: (key, value) => data.set(key, String(value)),
        removeItem: (key) => data.delete(key)
    }
}

/**
 * Creates a fake element that records listeners and attributes.
 * @returns {Record<string, any>}
 */
function createElement() {
    const listeners = {}
    const attributes = {}
    return {
        value: '',
        hidden: false,
        disabled: false,
        textContent: '',
        dataset: {},
        listeners,
        addEventListener(type, callback) {
            listeners[type] = callback
        },
        set href(value) {
            attributes.href = value
        },
        get href() {
            return attributes.href
        },
        removeAttribute(name) {
            delete attributes[name]
        }
    }
}

/**
 * Backend stand-in: real address rules, scripted connection checks.
 * @param {Array<object | Error | Promise<object>>} probeResults
 * @returns {{ backendClass: object, probes: string[] }}
 */
function createBackendClass(probeResults = []) {
    const probes = []
    const queue = [...probeResults]
    return {
        probes,
        backendClass: {
            normalizeHost: (host) => WebNetworkBackend.normalizeHost(host),
            resolveWebInterfaceUrl: (host) => WebNetworkBackend.resolveWebInterfaceUrl(host),
            async probe({ host }) {
                probes.push(host)
                const next = queue.length ? queue.shift() : { reachable: true, permission: 'granted' }
                if (next instanceof Error) throw next
                return next
            }
        }
    }
}

/**
 * Builds a panel with fake elements.
 * @param {{ storage?: object, probeResults?: Array<any>, host?: string, networkStatus?: object }} [options={}]
 * @returns {{ panel: NetworkPrinterPanel, els: Record<string, any>, state: object, statuses: Array<{ text: string, type: string }>, probes: string[], storage: object }}
 */
function createHarness(options = {}) {
    const els = {
        networkFields: createElement(),
        networkHint: createElement(),
        networkHost: createElement(),
        networkDirectHost: createElement(),
        networkCheck: createElement(),
        networkSetup: createElement(),
        networkStatus: createElement(),
        networkWebLink: createElement(),
        networkInfo: createElement()
    }
    els.networkDirectHost.textContent = '192.168.118.1'
    const state = { network: { host: options.host || '' } }
    const statuses = []
    const storage = 'storage' in options ? options.storage : createStorage()
    const { backendClass, probes } = createBackendClass(options.probeResults)
    const panel = new NetworkPrinterPanel(
        els,
        state,
        (key, params = {}) => [key, params.host, params.width, params.display, params.state].filter(Boolean).join('|'),
        (text, type) => statuses.push({ text, type }),
        { backendClass, storage, networkStatus: options.networkStatus }
    )
    panel.bind()
    return { panel, els, state, statuses, probes, storage }
}

describe('network printer panel', () => {
    it('shows its fields only while Wi-Fi / LAN is selected', () => {
        const { panel, els } = createHarness()

        panel.setActive(false)
        assert.equal(els.networkFields.hidden, true)
        assert.equal(els.networkHint.hidden, false)

        panel.setActive(true)
        assert.equal(els.networkFields.hidden, false)
        assert.equal(els.networkHint.hidden, true)
    })

    it('starts without an address: nothing to check, no link', () => {
        const { panel, els, probes } = createHarness()
        panel.setActive(true)

        assert.equal(els.networkHost.value, '')
        assert.equal(els.networkCheck.disabled, true)
        assert.equal(els.networkCheck.textContent, 'network.check')
        assert.equal(els.networkWebLink.hidden, true)
        assert.equal(els.networkWebLink.href, undefined)
        assert.equal(els.networkInfo.hidden, true)
        assert.deepEqual(probes, [])
    })

    it('takes over a typed address, remembers it and checks the connection', async () => {
        const { panel, els, state, statuses, probes, storage } = createHarness()
        panel.setActive(true)

        els.networkHost.value = ' HTTP://192.168.0.50/general/status.html '
        await els.networkHost.listeners.change()

        assert.equal(state.network.host, '192.168.0.50')
        assert.equal(els.networkHost.value, '192.168.0.50')
        assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)), { host: '192.168.0.50' })
        assert.deepEqual(probes, ['192.168.0.50'])
        assert.equal(els.networkInfo.hidden, false)
        assert.equal(els.networkInfo.textContent, 'network.reachable|192.168.0.50')
        assert.equal(els.networkInfo.dataset.type, 'success')
        assert.deepEqual(statuses.at(-1), { text: 'network.reachable|192.168.0.50', type: 'success' })
        assert.equal(els.networkWebLink.hidden, false)
        assert.equal(els.networkWebLink.href, 'http://192.168.0.50/')
        assert.equal(els.networkCheck.disabled, false)
    })

    it('selects and checks the direct Wi-Fi address immediately and allows a retry after the check', async () => {
        const { panel, els, state, statuses, probes, storage } = createHarness({
            probeResults: [{ reachable: false }, { reachable: true }]
        })
        panel.setActive(true)
        assert.equal(els.networkDirectHost.disabled, false)

        const first = els.networkDirectHost.listeners.click()
        assert.equal(state.network.host, '192.168.118.1')
        assert.equal(els.networkHost.value, '192.168.118.1')
        assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)), { host: '192.168.118.1' })
        assert.equal(els.networkWebLink.hidden, false)
        assert.equal(els.networkWebLink.href, 'http://192.168.118.1/')
        assert.deepEqual(probes, ['192.168.118.1'])
        assert.equal(els.networkDirectHost.disabled, true)
        assert.equal(els.networkCheck.disabled, true)

        await first
        assert.equal(els.networkDirectHost.disabled, false)
        assert.equal(els.networkInfo.textContent, 'network.unreachable|192.168.118.1')
        assert.deepEqual(statuses, [{ text: 'network.unreachable|192.168.118.1', type: 'error' }])

        await els.networkDirectHost.listeners.click()
        assert.deepEqual(probes, ['192.168.118.1', '192.168.118.1'])
        assert.equal(els.networkDirectHost.disabled, false)
        assert.equal(els.networkInfo.textContent, 'network.reachable|192.168.118.1')
        assert.deepEqual(statuses.at(-1), { text: 'network.reachable|192.168.118.1', type: 'success' })
    })

    it('checks only the chosen IP when replacing a draft and then leaving the field', async () => {
        const { panel, els, probes } = createHarness()
        panel.setActive(true)
        els.networkHost.value = '192.168.0.50'
        els.networkHost.matches = (selector) => selector === ':focus'
        let prevented = false
        els.networkDirectHost.listeners.mousedown({ button: 0, preventDefault: () => (prevented = true) })
        assert.equal(prevented, true)
        assert.deepEqual(probes, [])

        await els.networkDirectHost.listeners.click()
        assert.equal(els.networkHost.value, '192.168.118.1')
        await els.networkHost.listeners.change()
        assert.deepEqual(probes, ['192.168.118.1'])
    })

    it('can switch to direct Wi-Fi during another check and ignores the old result', async () => {
        let finishPrevious
        const previous = new Promise((resolve) => {
            finishPrevious = resolve
        })
        const { panel, els, state, statuses, probes } = createHarness({ probeResults: [previous, { reachable: true }] })
        panel.setActive(true)
        els.networkHost.value = '192.168.0.50'
        const first = els.networkHost.listeners.change()
        assert.equal(els.networkCheck.disabled, true)
        assert.equal(els.networkDirectHost.disabled, false)

        await els.networkDirectHost.listeners.click()
        finishPrevious({ reachable: false })
        await first

        assert.deepEqual(probes, ['192.168.0.50', '192.168.118.1'])
        assert.equal(state.network.host, '192.168.118.1')
        assert.equal(els.networkHost.value, '192.168.118.1')
        assert.equal(els.networkInfo.textContent, 'network.reachable|192.168.118.1')
        assert.deepEqual(statuses, [{ text: 'network.reachable|192.168.118.1', type: 'success' }])
    })

    it('restores the remembered address on the next visit without contacting it', () => {
        const storage = createStorage({ [STORAGE_KEY]: JSON.stringify({ host: 'brw0123456789ab.local' }) })
        const { panel, els, state, probes } = createHarness({ storage })
        panel.setActive(true)

        assert.equal(state.network.host, 'brw0123456789ab.local')
        assert.equal(els.networkHost.value, 'brw0123456789ab.local')
        assert.equal(els.networkWebLink.href, 'http://brw0123456789ab.local/')
        assert.deepEqual(probes, [], 'no request leaves the browser before the user asks for one')
    })

    it('ignores remembered data that is not a usable address', () => {
        for (const stored of [
            '{broken',
            JSON.stringify({ host: 'javascript:alert(1)' }),
            JSON.stringify({ host: 42 }),
            JSON.stringify(null)
        ]) {
            const { state, els, panel } = createHarness({ storage: createStorage({ [STORAGE_KEY]: stored }) })
            panel.setActive(true)
            assert.equal(state.network.host, '', stored)
            assert.equal(els.networkWebLink.hidden, true, stored)
        }
    })

    it('rejects an address that cannot be used and keeps it in the field for correction', async () => {
        const storage = createStorage({ [STORAGE_KEY]: JSON.stringify({ host: '192.168.0.50' }) })
        const { panel, els, state, statuses, probes } = createHarness({ storage })
        panel.setActive(true)

        els.networkHost.value = '192.168.0.50:9100/x y'
        await els.networkHost.listeners.change()

        assert.equal(state.network.host, '', 'a rejected address must not stay selected for printing')
        assert.equal(storage.getItem(STORAGE_KEY), null)
        assert.equal(els.networkHost.value, '192.168.0.50:9100/x y')
        assert.equal(els.networkInfo.dataset.type, 'error')
        assert.equal(els.networkInfo.textContent, 'network.errorHostInvalid|192.168.0.50:9100/x y')
        assert.equal(statuses.at(-1).type, 'error')
        assert.equal(els.networkWebLink.hidden, true)
        assert.equal(els.networkCheck.disabled, true)
        assert.deepEqual(probes, [])
    })

    it('forgets the address when the field is cleared', async () => {
        const { panel, els, state, storage } = createHarness()
        panel.setActive(true)
        await panel.selectHost('192.168.0.50')
        assert.ok(storage.getItem(STORAGE_KEY))

        els.networkHost.value = '   '
        await els.networkHost.listeners.change()

        assert.equal(state.network.host, '')
        assert.equal(storage.getItem(STORAGE_KEY), null)
        assert.equal(els.networkInfo.hidden, true)
        assert.equal(els.networkWebLink.hidden, true)
    })

    it('reports an address nothing answers at, and a blocked browser permission', async () => {
        const { panel, els, statuses } = createHarness({
            probeResults: [
                { reachable: false, permission: 'unsupported' },
                { reachable: false, permission: 'denied', blocked: true },
                new Error('unexpected')
            ]
        })
        panel.setActive(true)

        await panel.selectHost('192.168.0.50')
        assert.equal(els.networkInfo.textContent, 'network.unreachable|192.168.0.50')
        assert.equal(els.networkInfo.dataset.type, 'error')

        await els.networkCheck.listeners.click()
        assert.equal(els.networkInfo.textContent, 'network.errorAccessBlocked|192.168.0.50')

        await els.networkCheck.listeners.click()
        assert.equal(els.networkInfo.textContent, 'network.unreachable|192.168.0.50')
        assert.deepEqual(
            statuses.map((status) => status.type),
            ['error', 'error', 'error']
        )
    })

    it('names the browser as the reason if it never lets this page reach a printer', async (context) => {
        const originalLocation = globalThis.location
        context.after(() => (globalThis.location = originalLocation))
        globalThis.location = { protocol: 'https:' }
        const probeResults = [{ reachable: false, blocked: false }, { reachable: true }]
        const { panel, els, statuses } = createHarness({ host: '192.168.0.50', probeResults })
        await panel.checkConnection()
        assert.equal(els.networkInfo.textContent, 'print.browserUnsupportedNetwork')
        assert.deepEqual(statuses.at(-1), { text: 'print.browserUnsupportedNetwork', type: 'error' })
        // Some browsers let visitors lift the block for a page.
        await panel.checkConnection()
        assert.deepEqual(statuses.at(-1), { text: 'network.reachable|192.168.0.50', type: 'success' })
    })

    it('shows that a check is running and does not start a second one', async () => {
        let finishProbe
        const pending = new Promise((resolve) => {
            finishProbe = resolve
        })
        const { panel, els, probes } = createHarness({ host: '192.168.0.50', probeResults: [pending] })
        panel.setActive(true)

        const firstCheck = panel.checkConnection()
        await Promise.resolve()
        assert.equal(els.networkCheck.disabled, true)
        assert.equal(els.networkCheck.textContent, 'network.checking')
        await panel.checkConnection()
        assert.deepEqual(probes, ['192.168.0.50'])

        finishProbe({ reachable: true, permission: 'granted' })
        await firstCheck
        assert.equal(els.networkCheck.disabled, false)
        assert.equal(els.networkCheck.textContent, 'network.check')
        assert.equal(els.networkInfo.dataset.type, 'success')
    })

    it('drops the result of a check when the address changed in the meantime', async () => {
        let finishFirst
        const first = new Promise((resolve) => {
            finishFirst = resolve
        })
        const { panel, els, state, probes } = createHarness({ probeResults: [first, { reachable: false, permission: 'unsupported' }] })
        panel.setActive(true)

        const firstSelection = panel.selectHost('192.168.0.50')
        await Promise.resolve()
        await panel.selectHost('192.168.0.51')
        finishFirst({ reachable: true, permission: 'granted' })
        await firstSelection

        assert.equal(state.network.host, '192.168.0.51')
        assert.deepEqual(probes, ['192.168.0.50', '192.168.0.51'])
        assert.equal(els.networkInfo.textContent, 'network.unreachable|192.168.0.51')
        assert.equal(els.networkCheck.disabled, false)
    })

    it('remembers the printer model used over the network next to the address', async () => {
        const { panel, storage } = createHarness()
        assert.equal(panel.rememberedPrinter, '')

        await panel.selectHost('192.168.0.50')
        panel.rememberPrinter('E550W')

        assert.equal(panel.rememberedPrinter, 'E550W')
        assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)), { host: '192.168.0.50', printer: 'E550W' })
    })

    it('works without storage', async () => {
        const { panel, state } = createHarness({ storage: null })
        panel.setActive(true)
        await panel.selectHost('192.168.0.50')
        assert.equal(state.network.host, '192.168.0.50')
    })
})

describe('PT-E550W status extension in the sidebar', () => {
    const host = 'printer.local'
    const sample = {
        htmlAt: Date.now(),
        wsdAt: Date.now(),
        display: 'READY',
        level: 'ok',
        media: 'Not Empty',
        mediaName: '9mm(0.35")',
        width: 9,
        state: 'Idle',
        reason: 'None',
        queued: 0
    }

    it('replaces manual results with the latest preflight only for the selected printer', () => {
        const { panel, els, state } = createHarness({ host })
        state.printer = 'E550W'
        panel.setActive(true)
        panel.showPrintCheck(host, { sample })
        assert.equal(els.networkInfo.textContent, 'network.measurement|9|READY|Idle')
        panel.showPrintCheck('other.local', { error: 'print.networkMismatch' })
        assert.equal(els.networkInfo.dataset.type, 'success')
        panel.showPrintCheck(host, { error: 'print.networkMismatch' })
        assert.equal(els.networkInfo.dataset.type, 'error')
        assert.equal(els.networkInfo.textContent, 'print.networkMismatch')
        panel.showPrintCheck(host, { manual: true })
        assert.equal(els.networkInfo.hidden, true)
    })

    it('can read a newly typed host directly without an extra reachability request', async () => {
        const reads = []
        const networkStatus = {
            async read(address) {
                reads.push(address)
                return { host, status: 'ready', sample }
            }
        }
        const { panel, els, state, probes } = createHarness({ networkStatus })
        state.printer = 'E550W'
        panel.setActive(true)
        assert.equal(els.networkStatus.disabled, true)
        els.networkHost.value = 'http://printer.local/'
        els.networkHost.listeners.input()
        assert.equal(els.networkStatus.disabled, false)
        await els.networkStatus.listeners.click()
        await els.networkHost.listeners.change()
        assert.equal(els.networkHost.value, host)
        assert.equal(state.network.host, host)
        assert.deepEqual(reads, [host])
        assert.deepEqual(probes, [])

        els.networkHost.value = 'not a host'
        els.networkHost.listeners.input()
        await els.networkStatus.listeners.click()
        assert.equal(state.network.host, '')
        assert.equal(els.networkStatus.disabled, true)
        assert.deepEqual(reads, [host])
    })

    it('only reads on demand for the network E550W and never treats the reading as a print', async () => {
        const reads = []
        const networkStatus = {
            async read(address) {
                reads.push(address)
                return { host, status: 'ready', sample }
            }
        }
        const { panel, els, state, storage, probes } = createHarness({ host, networkStatus })
        state.printer = 'E550W'
        panel.setActive(false)
        assert.equal(els.networkSetup.hidden, true)
        assert.equal(els.networkStatus.hidden, true)
        await els.networkStatus.listeners.click()
        state.printer = 'P750W'
        panel.setActive(true)
        assert.equal(els.networkSetup.hidden, true)
        assert.equal(els.networkStatus.hidden, true)
        await els.networkStatus.listeners.click()
        state.printer = 'E550W'
        panel.setActive(true)
        assert.equal(els.networkSetup.hidden, false)
        assert.equal(els.networkStatus.hidden, false)
        assert.deepEqual(reads, [])
        await els.networkStatus.listeners.click()
        assert.deepEqual(reads, [host])
        assert.deepEqual(probes, [])
        assert.equal(els.networkInfo.textContent, 'network.measurement|9|READY|Idle')
        assert.equal(els.networkInfo.dataset.type, 'success')
        assert.equal(storage.getItem(STORAGE_KEY), null)
        state.printer = 'P750W'
        panel.setActive(true)
        assert.equal(els.networkInfo.hidden, true)
    })

    it('distinguishes an empty printer reporting READY from an open cover and setup or transport issues', async () => {
        const results = [
            [{ status: 'ready', host, sample: { ...sample, media: 'Empty', mediaName: 'No Tape', width: null } }, 'print.networkEmpty'],
            [{ status: 'ready', host, sample: { ...sample, display: 'COVER OPEN', state: 'Stopped', reason: 'DoorOpen' } }, 'print.networkCoverOpen'],
            [{ status: 'unavailable' }, 'network.unavailable'],
            [{ status: 'unconfigured' }, 'network.unconfigured'],
            [{ status: 'denied' }, 'print.networkAccessDenied'],
            [{ status: 'busy' }, 'network.busy'],
            [{ status: 'error' }, 'network.failed'],
            [{ status: 'ready', host: 'different.local', sample }, 'network.failed']
        ]
        for (const [result, expected] of results) {
            const { panel, els, state } = createHarness({ host, networkStatus: { read: async () => result } })
            state.printer = 'E550W'
            panel.setActive(true)
            await els.networkStatus.listeners.click()
            assert.equal(els.networkInfo.textContent.split('|')[0], expected)
            assert.equal(els.networkInfo.dataset.type, 'error')
        }
    })

    it('ignores a late response after editing the host or switching the model or backend', async () => {
        for (const change of ['host', 'model', 'backend']) {
            let finish
            let reads = 0
            const networkStatus = {
                read() {
                    reads += 1
                    return new Promise((resolve) => (finish = resolve))
                }
            }
            const { panel, els, state, statuses } = createHarness({ host, networkStatus })
            state.printer = 'E550W'
            panel.setActive(true)
            const reading = els.networkStatus.listeners.click()
            assert.equal(els.networkStatus.disabled, true)
            assert.equal(els.networkStatus.textContent, 'network.reading')
            const duplicate = els.networkStatus.listeners.click()
            assert.equal(reads, 1)
            await duplicate
            if (change === 'host') {
                els.networkHost.value = 'draft'
                els.networkHost.listeners.input()
            } else if (change === 'model') {
                state.printer = 'P750W'
                panel.setActive(true)
            } else {
                panel.setActive(false)
            }
            finish({ host, status: 'ready', sample })
            await reading
            assert.deepEqual(statuses, [])
            assert.equal(els.networkInfo.hidden, true)
            if (change === 'host') {
                assert.equal(els.networkHost.value, 'draft')
            }
        }
    })
})
