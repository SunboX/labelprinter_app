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
 * @param {{ networkBackendClass: Function, host?: string, translate: Function, media?: string, backend?: string, answers?: boolean[], preferences?: NetworkPrinterPreferences }} options
 * @returns {{ controller: PrintController, els: { print: { disabled: boolean } }, state: object, statusUpdates: Array<{ text: string, type: string }>, questions: string[], preferences: NetworkPrinterPreferences }}
 */
function createHarness({
    networkBackendClass,
    host = '192.168.0.50',
    translate,
    media = 'W18',
    backend = 'net',
    answers = [],
    preferences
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

    it('does not ask again while the tape width stays the same', async () => {
        const port = createSilentPort()
        const translate = await loadTranslate()
        const { controller, questions } = createHarness({ networkBackendClass: createBackendClass(port.fetch), translate })

        await controller.print([{}])
        await sleep(100)
        await controller.print([{}])
        await sleep(100)

        assert.equal(questions.length, 1)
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
