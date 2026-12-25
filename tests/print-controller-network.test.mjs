// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { E550W, Media, Resolution, WebNetworkBackend, WebNetworkError } from 'labelprinterkit-web/src/index.mjs'
import { NetworkPrinterPreferences } from '../src/NetworkPrinterPreferences.mjs'
import { PrintController } from '../src/ui/PrintController.mjs'

const PREAMBLE_BYTES = 0x10000

/**
 * Waits for a number of milliseconds.
 * @param {number} ms
 * @returns {Promise<void>}
 */
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Loads the English texts and returns a translate function with `{{param}}` interpolation.
 * @returns {Promise<(key: string, params?: Record<string, string | number>) => string>}
 */
async function loadTranslate() {
    const messages = JSON.parse(await readFile(new URL('../src/i18n/en.json', import.meta.url), 'utf8'))
    return (key, params = {}) => {
        const template = key.split('.').reduce((node, part) => node?.[part], messages)
        return typeof template === 'string'
            ? template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, name) => String(params[name] ?? ''))
            : key
    }
}

/**
 * Creates a preview renderer stub with a blank label of the given media.
 * @param {object} media
 * @returns {{ buildCanvasFromState: () => Promise<object> }}
 */
function createPreviewRenderer(media) {
    const width = Resolution.LOW.minLength
    const height = media.printArea
    const data = new Uint8ClampedArray(width * height * 4).fill(255)
    const canvas = { width, height, getContext: () => ({ getImageData: () => ({ width, height, data }) }) }
    return {
        async buildCanvasFromState() {
            return { media, res: Resolution.LOW, printCanvas: { render: () => canvas } }
        }
    }
}

/**
 * A fetch stand-in that behaves like a raw print port: it takes the request and never answers.
 * @returns {{ fetch: Function, requests: Array<{ url: string, init: object, aborted: boolean }> }}
 */
function createSilentPort() {
    const requests = []
    return {
        requests,
        fetch: (url, init = {}) =>
            new Promise((_resolve, reject) => {
                const request = { url: String(url), init, aborted: false }
                requests.push(request)
                init.signal?.addEventListener('abort', () => {
                    request.aborted = true
                    reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
                })
            })
    }
}

/**
 * Builds the toolkit's browser backend with an injected fetch and short timings.
 * @param {Function} fetchStub
 * @param {Array<object>} created collects the options the controller passes in
 * @returns {Function}
 */
function createBackendClass(fetchStub, created = []) {
    return class TestNetworkBackend extends WebNetworkBackend {
        /**
         * @param {object} options
         */
        constructor(options) {
            created.push(options)
            super({ ...options, fetch: fetchStub, permissions: null, acceptMs: 20, holdBaseMs: 60, holdPerLineMs: 0, holdPerPageMs: 0 })
        }
    }
}

/**
 * Creates an in-memory Storage stand-in.
 * @returns {{ getItem: Function, setItem: Function, removeItem: Function }}
 */
function createStorage() {
    const data = new Map()
    return {
        getItem: (key) => (data.has(key) ? data.get(key) : null),
        setItem: (key, value) => data.set(key, String(value)),
        removeItem: (key) => data.delete(key)
    }
}

/**
 * Creates a PrintController wired to a network backend class.
 * @param {{ networkBackendClass: Function, host?: string, translate: Function, media?: string, backend?: string, answers?: boolean[], preferences?: NetworkPrinterPreferences, networkStatus?: object, networkFetch?: Function, onNetworkCheck?: Function }} options
 * @returns {{ controller: PrintController, els: { print: { disabled: boolean } }, state: object, statusUpdates: Array<{ text: string, type: string }>, questions: string[], preferences: NetworkPrinterPreferences }}
 */
function createHarness({
    networkBackendClass,
    host = '192.168.0.50',
    translate,
    media = 'W18',
    backend = 'net',
    answers = [],
    preferences,
    networkStatus,
    networkFetch,
    onNetworkCheck
}) {
    const els = { print: { disabled: false } }
    const statusUpdates = []
    const questions = []
    const state = { media, backend, printer: 'E550W', ble: {}, network: { host } }
    const networkPreferences = preferences || new NetworkPrinterPreferences(createStorage())
    networkPreferences.setHost(host.trim())
    const previewRenderer = {
        // The label follows the width setting, like the real renderer.
        buildCanvasFromState: () => createPreviewRenderer(Media[state.media]).buildCanvasFromState()
    }
    const controller = new PrintController(
        els,
        state,
        { E550W },
        previewRenderer,
        (text, type = 'info') => statusUpdates.push({ text, type }),
        translate,
        {
            networkBackendClass,
            networkPreferences,
            networkStatus,
            networkFetch,
            onNetworkCheck,
            confirm: (message) => {
                questions.push(message)
                return answers.length ? answers.shift() : true
            }
        }
    )
    return { controller, els, state, statusUpdates, questions, preferences: networkPreferences }
}

/**
 * Runs a print while keeping expected error logging out of the test output.
 * @param {PrintController} controller
 * @returns {Promise<void>}
 */
async function printQuietly(controller) {
    const originalConsoleError = console.error
    console.error = () => {}
    try {
        await controller.print([{}])
    } finally {
        console.error = originalConsoleError
    }
}

describe('print-controller network printing', () => {
    it('sends the label straight to the printer address, without a device chooser or a server', async () => {
        const port = createSilentPort()
        const created = []
        const translate = await loadTranslate()
        const { controller, els, statusUpdates } = createHarness({
            networkBackendClass: createBackendClass(port.fetch, created),
            translate
        })

        await controller.print([{}])

        assert.equal(created.length, 1)
        assert.equal(created[0].host, '192.168.0.50')
        assert.equal(port.requests.length, 1)
        const [request] = port.requests
        assert.equal(request.url, 'http://192.168.0.50:9100/')
        assert.equal(request.init.method, 'POST')
        assert.equal(request.init.mode, 'no-cors')

        // The body is the NUL preamble followed by a complete raster job.
        const body = request.init.body
        assert.ok(body.slice(0, PREAMBLE_BYTES).every((byte) => byte === 0))
        assert.deepEqual(
            Array.from(body.slice(PREAMBLE_BYTES + 100, PREAMBLE_BYTES + 102)),
            [0x1b, 0x40],
            'initialize follows the invalidate run'
        )
        assert.equal(body.at(-1), 0x1a, 'the job ends with print and feed')

        assert.deepEqual(
            statusUpdates.map((update) => update.type),
            ['info', 'info', 'success']
        )
        assert.equal(statusUpdates[1].text, 'Sending the print job to 192.168.0.50...')
        // The app gets no answer from the printer, so the message says what to look for.
        assert.match(
            statusUpdates[2].text,
            /^Print job for 18 mm tape sent to 192\.168\.0\.50\. If no label comes out, look at the printer display/
        )
        assert.equal(els.print.disabled, false)

        await sleep(100)
        assert.equal(request.aborted, true, 'the connection is released for the next job')
    })

    it('asks for the printer address before anything is sent', async () => {
        const port = createSilentPort()
        const translate = await loadTranslate()
        const { controller, statusUpdates } = createHarness({ networkBackendClass: createBackendClass(port.fetch), host: '  ', translate })

        await printQuietly(controller)

        assert.equal(port.requests.length, 0)
        assert.deepEqual(statusUpdates.at(-1), { text: 'Enter the address of the network printer first.', type: 'error' })
    })

    it('explains an unreachable printer in the language of the app', async () => {
        const translate = await loadTranslate()
        const failing = async () => {
            throw new TypeError('Failed to fetch')
        }
        const { controller, els, statusUpdates } = createHarness({ networkBackendClass: createBackendClass(failing), translate })

        await printQuietly(controller)

        const last = statusUpdates.at(-1)
        assert.equal(last.type, 'error')
        assert.match(last.text, /^The printer at 192\.168\.0\.50 cannot be reached/)
        assert.equal(els.print.disabled, false)
    })

    it('names the browser as the reason if it never lets an HTTPS page reach a printer', async (context) => {
        const originalLocation = globalThis.location
        context.after(() => (globalThis.location = originalLocation))
        const translate = await loadTranslate()
        const page = { protocol: 'https:', hostname: 'www.example.com' }
        // Firefox knows the permission for the local network and blocks the request regardless of it.
        for (const state of ['prompt', 'granted', 'denied']) {
            const BlockedBackend = class extends WebNetworkBackend {
                /**
                 * @param {object} options
                 */
                constructor(options) {
                    super({
                        ...options,
                        fetch: async () => {
                            throw new TypeError('Load failed')
                        },
                        permissions: { query: async () => ({ state }) },
                        location: page,
                        acceptMs: 20,
                        holdBaseMs: 60
                    })
                }
            }
            const { controller, statusUpdates } = createHarness({ networkBackendClass: BlockedBackend, translate })
            globalThis.location = page

            await printQuietly(controller)

            assert.equal(statusUpdates.at(-1).type, 'error')
            assert.match(statusUpdates.at(-1).text, /^This browser cannot print over Wi-Fi \/ LAN from an HTTPS page/, state)
        }
    })

    it('reports a denied local network permission on a public page', async () => {
        const translate = await loadTranslate()
        const DeniedBackend = class extends WebNetworkBackend {
            /**
             * @param {object} options
             */
            constructor(options) {
                super({
                    ...options,
                    fetch: async () => {
                        throw new TypeError('Failed to fetch')
                    },
                    permissions: { query: async () => ({ state: 'denied' }) },
                    location: { hostname: 'www.example.com' },
                    acceptMs: 20,
                    holdBaseMs: 60
                })
            }
        }
        const { controller, statusUpdates } = createHarness({ networkBackendClass: DeniedBackend, translate })

        await printQuietly(controller)

        assert.match(statusUpdates.at(-1).text, /^The browser denies this page access to devices on your local network/)
    })

    it('reports a connection that fails after the job was handed over', async () => {
        const translate = await loadTranslate()
        let failRequest
        const dropping = () =>
            new Promise((_resolve, reject) => {
                failRequest = () => reject(new TypeError('Failed to fetch'))
            })
        const { controller, statusUpdates } = createHarness({ networkBackendClass: createBackendClass(dropping), translate })

        await controller.print([{}])
        assert.equal(statusUpdates.at(-1).type, 'success')

        failRequest()
        await sleep(20)
        assert.equal(statusUpdates.at(-1).type, 'error')
        assert.match(statusUpdates.at(-1).text, /ended early/)
    })

    it('passes toolkit errors without a text of their own through unchanged', async () => {
        const translate = await loadTranslate()
        const Throwing = class {
            /**
             * Fails like a future toolkit error the app has no text for.
             */
            constructor() {
                throw new WebNetworkError('SOMETHING_NEW', 'raw toolkit text')
            }
        }
        const { controller, statusUpdates } = createHarness({ networkBackendClass: Throwing, translate })

        await printQuietly(controller)

        assert.deepEqual(statusUpdates.at(-1), { text: 'raw toolkit text', type: 'error' })
    })

    it('asks whether the matching tape is loaded before the first job for a printer', async () => {
        const port = createSilentPort()
        const translate = await loadTranslate()
        const { controller, statusUpdates, questions, preferences } = createHarness({
            networkBackendClass: createBackendClass(port.fetch),
            translate,
            answers: [false, true]
        })

        await controller.print([{}])
        assert.equal(questions.length, 1)
        assert.match(questions[0], /This label needs 18 mm tape\. Is 18 mm tape loaded in the printer at 192\.168\.0\.50\?$/)
        assert.equal(port.requests.length, 0, 'nothing is sent after a no')
        assert.deepEqual(statusUpdates.at(-1), {
            text: 'Printing cancelled. Change the width setting or load the matching tape.',
            type: 'info'
        })
        assert.equal(preferences.read().tapeWidth, 0)

        await controller.print([{}])
        assert.equal(questions.length, 2)
        assert.equal(port.requests.length, 1)
        assert.equal(preferences.read().tapeWidth, 18, 'the width of the job that was sent is remembered')
        await sleep(100)
    })

    it('requires a new manual check on each E550W job when no extension is available', async () => {
        const port = createSilentPort()
        const translate = await loadTranslate()
        const { controller, questions } = createHarness({ networkBackendClass: createBackendClass(port.fetch), translate })

        await controller.print([{}])
        await sleep(100)
        await controller.print([{}])
        await sleep(100)

        assert.equal(questions.length, 2)
        assert.match(questions[1], /Automatic checks are unavailable.*18 mm/)
        assert.equal(port.requests.length, 2)
    })

    it('asks again when the label needs another tape width than the last job', async () => {
        const port = createSilentPort()
        const translate = await loadTranslate()
        const { controller, state, questions, preferences, statusUpdates } = createHarness({
            networkBackendClass: createBackendClass(port.fetch),
            translate,
            answers: [true, false, true]
        })

        await controller.print([{}])
        await sleep(100)

        state.media = 'W12'
        await controller.print([{}])
        assert.equal(
            questions.at(-1),
            'The last job for the printer at 192.168.0.50 was for 18 mm tape. This label needs 12 mm tape. Is 12 mm tape loaded now?'
        )
        assert.equal(port.requests.length, 1, 'a no keeps the job away from the printer')
        assert.equal(preferences.read().tapeWidth, 18)

        state.media = 'W3_5'
        await controller.print([{}])
        assert.match(questions.at(-1), /This label needs 3\.5 mm tape/)
        assert.match(statusUpdates.at(-1).text, /^Print job for 3\.5 mm tape sent/)
        assert.equal(port.requests.length, 2)
        await sleep(100)
    })

    it('knows nothing about the tape of a printer at another address', async () => {
        const port = createSilentPort()
        const translate = await loadTranslate()
        const { controller, state, questions, preferences } = createHarness({
            networkBackendClass: createBackendClass(port.fetch),
            translate
        })

        await controller.print([{}])
        await sleep(100)
        state.network.host = '192.168.0.51'
        preferences.setHost('192.168.0.51')
        await controller.print([{}])
        await sleep(100)

        assert.equal(questions.length, 2)
        assert.match(questions[1], /The app cannot read over Wi-Fi which tape is in the printer/)
    })

    it('does not ask the tape question for USB and BLE, where the printer reports its tape', async () => {
        const translate = await loadTranslate()
        const { controller, questions } = createHarness({
            networkBackendClass: createBackendClass(async () => {}),
            translate,
            backend: 'serial'
        })

        await printQuietly(controller)

        assert.deepEqual(questions, [])
    })

    it('uses the toolkit browser backend by default', () => {
        const controller = new PrintController(
            { print: {} },
            {},
            {},
            {},
            () => {},
            (key) => key
        )
        assert.equal(controller.networkBackendClass, WebNetworkBackend)
    })
})

/** Simulate the real two-part PT-E550W reading without contacting any printer. */
function measurement(host, change = {}) {
    const now = Date.now()
    const sample = {
        startedAt: now,
        htmlAt: now,
        wsdAt: now,
        display: 'READY',
        level: 'ok',
        media: 'Not Empty',
        mediaName: '18mm(0.70")',
        width: 18,
        state: 'Idle',
        reason: 'None',
        queued: 0,
        ...change
    }
    return { status: 'ready', host, sample }
}

describe('PT-E550W automatic network preflight', () => {
    it('reads once per job after rendering, even for an unchanged width, blocking a changed cassette without any prompt', async () => {
        const port = createSilentPort()
        const events = []
        const networkStatus = {
            read(host) {
                events.push(host)
                return measurement(host, { width: events.length === 1 ? 18 : 9 })
            }
        }
        const checks = []
        const { controller, questions, statusUpdates, preferences } = createHarness({
            networkBackendClass: createBackendClass(port.fetch),
            translate: await loadTranslate(),
            networkStatus,
            onNetworkCheck: (host, check) => checks.push([host, check])
        })
        await controller.print([{}, {}])
        assert.equal(statusUpdates.at(-1).type, 'success')
        assert.equal(preferences.read().tapeWidth, 18)
        await controller.print()
        assert.deepEqual(events, ['192.168.0.50', '192.168.0.50'])
        assert.deepEqual(questions, [])
        assert.equal(port.requests.length, 1)
        assert.equal(checks[0][1].sample.width, 18)
        assert.equal(checks[1][1].error, 'print.networkMismatch')
        assert.equal(statusUpdates.at(-1).type, 'error')
        assert.match(statusUpdates.at(-1).text, /9 mm.*18 mm/)
        await sleep(100)
    })

    it('stops before creating a backend for unusable, missing, stale or untrusted readings', async () => {
        const cases = [
            [{ media: 'Empty', mediaName: 'No Tape', width: null }, 'print.networkEmpty'],
            [{ mediaName: 'No Tape' }, 'print.networkEmpty'],
            [{ display: 'COVER OPEN', state: 'Stopped', reason: 'DoorOpen' }, 'print.networkCoverOpen'],
            [{ display: 'ERROR', level: 'error' }, 'print.networkNotReady'],
            [{ state: 'Processing' }, 'print.networkBusy'],
            [{ queued: 2 }, 'print.networkBusy'],
            [{ width: null }, 'print.networkCheckFailed'],
            [{ width: 36 }, 'print.networkCheckFailed'],
            [{ wsdAt: null, state: null }, 'print.networkCheckFailed'],
            [{ startedAt: 1 }, 'print.networkCheckFailed'],
            [{ htmlAt: Date.now() + 60000 }, 'print.networkCheckFailed'],
            [{ media: 'Unknown' }, 'print.networkCheckFailed']
        ]
        for (const [changes, key] of cases) {
            const created = []
            const { controller, statusUpdates, questions, els } = createHarness({
                networkBackendClass: createBackendClass(createSilentPort().fetch, created),
                networkStatus: { read: (host) => measurement(host, changes) },
                translate: (key) => key
            })
            await controller.print()
            assert.deepEqual(statusUpdates.at(-1), { type: 'error', text: key }, JSON.stringify(changes))
            assert.deepEqual(created, [])
            assert.deepEqual(questions, [])
            assert.equal(els.print.disabled, false)
        }
    })

    it('never sends after a failed, denied, busy or cross-host reply, even for a remembered width', async () => {
        for (const reply of [{ status: 'error' }, { status: 'denied' }, { status: 'busy' }, measurement('other.local')]) {
            const created = []
            const { controller, preferences, statusUpdates, questions } = createHarness({
                networkBackendClass: createBackendClass(createSilentPort().fetch, created),
                networkStatus: { read: () => reply },
                translate: (key) => key
            })
            preferences.setTapeWidth('192.168.0.50', 18)
            await controller.print()
            assert.equal(statusUpdates.at(-1).type, 'error')
            assert.deepEqual(created, [])
            assert.deepEqual(questions, [])
        }
    })

    it('blocks changes to the printer address or label settings during a read', async () => {
        for (const change of [
            { network: { host: 'printer.local' } },
            { media: 'W9' },
            { backend: 'usb' },
            { printer: 'P750W' },
            { resolution: 'HIGH' }
        ]) {
            const created = []
            const { controller, state, statusUpdates } = createHarness({
                networkBackendClass: createBackendClass(createSilentPort().fetch, created),
                networkStatus: {
                    read(host) {
                        Object.assign(state, change)
                        return measurement(host)
                    }
                },
                translate: (key) => key
            })
            await controller.print()
            assert.equal(statusUpdates.at(-1).text, 'print.networkChanged')
            assert.deepEqual(created, [])
        }
    })

    it('compares 3.5 mm tape with the 4 mm job code', async () => {
        const port = createSilentPort()
        const { controller, questions, statusUpdates } = createHarness({
            networkBackendClass: createBackendClass(port.fetch),
            networkStatus: { read: (host) => measurement(host, { width: 3.5, mediaName: '3.5mm' }) },
            media: 'W3_5',
            translate: await loadTranslate()
        })
        await controller.print()
        assert.equal(statusUpdates.at(-1).type, 'success')
        assert.equal(port.requests.length, 1)
        assert.deepEqual(questions, [])
        await sleep(100)
    })

    it('refreshes an expired reading after queuing, without sending a stale job or retrying real transport errors', async () => {
        for (const wrongTape of [true, false]) {
            let reads = 0
            let rawCalls = 0
            let latest
            class DelayedBackend extends WebNetworkBackend {
                /** Simulate a long wait after the preflight and before the toolkit starts the HTTP request. */
                constructor(options) {
                    super({ ...options, permissions: null })
                    if (reads === 1) {
                        latest.sample.startedAt -= 6000
                    }
                }
            }
            const { controller, statusUpdates, questions } = createHarness({
                networkBackendClass: DelayedBackend,
                networkStatus: {
                    read(host) {
                        reads++
                        latest = measurement(host, { width: wrongTape && reads > 1 ? 9 : 18 })
                        return latest
                    }
                },
                networkFetch: async () => {
                    rawCalls++
                    throw new TypeError('Network unavailable')
                },
                translate: (key) => key
            })
            await printQuietly(controller)
            assert.equal(reads, 2)
            assert.equal(rawCalls, wrongTape ? 0 : 1)
            assert.equal(statusUpdates.at(-1).type, 'error')
            assert.deepEqual(questions, [])
        }
    })
})
