// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { AppRuntimeConfig } from '../src/AppRuntimeConfig.mjs'
import { PrintController } from '../src/ui/PrintController.mjs'
import { ErrorCodes, Media, MediaType, P700, Resolution, Status, StatusCodes, WebUSBBackend } from 'labelprinterkit-web/src/index.mjs'

const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
const originalRequestDevice = WebUSBBackend.requestDevice

/**
 * Restores a global property to its original descriptor.
 * @param {string} name
 * @param {PropertyDescriptor | undefined} descriptor
 */
function restoreGlobalProperty(name, descriptor) {
    if (descriptor) {
        Object.defineProperty(globalThis, name, descriptor)
        return
    }
    Reflect.deleteProperty(globalThis, name)
}

/**
 * Installs a navigator.usb mock.
 * @param {() => Promise<Array<object>>} getDevices
 */
function installNavigatorUsb(getDevices) {
    Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: {
            usb: {
                getDevices
            }
        }
    })
}

/**
 * Expands `{{param}}` tokens in a translation template.
 * @param {string} template
 * @param {Record<string, string | number>} [params={}]
 * @returns {string}
 */
function interpolate(template, params = {}) {
    return String(template || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => String(params[key] ?? ''))
}

/**
 * Creates a minimal translation stub for print media mismatch messages.
 * @returns {(key: string, params?: Record<string, string | number>) => string}
 */
function createPrintTranslate() {
    const translations = {
        'print.mediaMismatch': 'Loaded media mismatch: printer has {{loadedMedia}}, but this job expects {{expectedMedia}}. Load {{expectedMedia}} and retry.',
        'print.mediaDescriptionNone': 'no tape',
        'print.mediaDescriptionWidth': '{{width}}mm tape',
        'print.mediaDescriptionWidthType': '{{width}}mm {{mediaTypeLabel}}',
        'print.mediaTypeNonLaminatedTape': 'non-laminated tape',
        'print.mediaTypeHeatShrinkTube21': 'heat-shrink tube (2:1)',
        'print.mediaTypeHeatShrinkTube31': 'heat-shrink tube (3:1)',
        'print.mediaTypeIncompatibleTape': 'incompatible tape'
    }
    return (key, params = {}) => interpolate(translations[key] || key, params)
}

/**
 * Creates a minimal canvas-like object compatible with labelprinterkit Label rendering.
 * @param {object} [media=Media.W9]
 * @returns {{ width: number, height: number, getContext: Function }}
 */
function createFakeRenderCanvas(media = Media.W9) {
    const width = Resolution.LOW.minLength
    const height = Math.max(1, Number(media?.printArea) || Media.W9.printArea)
    const data = new Uint8ClampedArray(width * height * 4)
    data.fill(255)
    return {
        width,
        height,
        getContext() {
            return {
                getImageData() {
                    return { width, height, data }
                }
            }
        }
    }
}

/**
 * Creates a preview renderer stub that returns deterministic media and canvas output.
 * @param {{ media?: object }} [options={}]
 * @returns {{ buildCanvasFromState: () => Promise<{ media: object, res: object, printCanvas: { render: Function } }> }}
 */
function createPreviewRenderer(options = {}) {
    const media = options.media || Media.W9
    const canvas = createFakeRenderCanvas(media)
    return {
        async buildCanvasFromState() {
            return {
                media,
                res: Resolution.LOW,
                printCanvas: {
                    render() {
                        return canvas
                    }
                }
            }
        }
    }
}

/**
 * Builds a toolkit Status object from simple fixture options.
 * @param {{ errorMask?: number, mediaWidth?: number, mediaType?: number, statusCode?: number }} [options={}]
 * @returns {Status}
 */
function createStatus({
    errorMask = 0,
    mediaWidth = Media.W9.width,
    mediaType = MediaType.LAMINATED_TAPE,
    statusCode = StatusCodes.STATUS_REPLY
} = {}) {
    const data = new Uint8Array(32)
    data[8] = Number(errorMask) & 0xff
    data[9] = (Number(errorMask) >> 8) & 0xff
    data[10] = Number(mediaWidth) || 0
    data[11] = Number(mediaType) || MediaType.NO_MEDIA
    data[18] = Number(statusCode) || StatusCodes.STATUS_REPLY
    return new Status(data)
}

/**
 * Fake backend that mimics toolkit backend write/getStatus behavior.
 */
class FakeStatusBackend {
    /**
     * @param {Status[]} statuses
     */
    constructor(statuses) {
        this.statuses = Array.isArray(statuses) ? [...statuses] : []
        this.writes = []
        this.statusCalls = 0
        this.device = {
            vendorId: 0x1234,
            productId: 0x5678,
            serialNumber: 'STATUS-TEST'
        }
    }

    /**
     * @param {Uint8Array | ArrayLike<number>} data
     * @returns {Promise<void>}
     */
    async write(data) {
        this.writes.push(data instanceof Uint8Array ? data : new Uint8Array(data))
    }

    /**
     * @returns {Promise<Status>}
     */
    async getStatus() {
        this.statusCalls += 1
        const next = this.statuses.shift()
        if (!next) {
            throw new Error('No response from printer')
        }
        return next
    }
}

/**
 * Creates a PrintController test harness.
 * @param {{ mediaId?: string, renderMedia?: object, printerMap?: Record<string, Function>, translate?: (key: string, params?: Record<string, string | number>) => string }} [options={}]
 * @returns {{ controller: PrintController, els: { print: { disabled: boolean } }, statusUpdates: Array<{ text: string, type: string }> }}
 */
function createControllerHarness(options = {}) {
    const mediaId = typeof options.mediaId === 'string' && options.mediaId ? options.mediaId : 'W9'
    const renderMedia = options.renderMedia || Media[mediaId] || Media.W9
    const els = { print: { disabled: false } }
    const statusUpdates = []
    const state = {
        media: mediaId,
        backend: 'usb',
        printer: 'P700',
        ble: {
            serviceUuid: 'service',
            writeCharacteristicUuid: 'write',
            notifyCharacteristicUuid: 'notify',
            namePrefix: 'PT-'
        }
    }
    const controller = new PrintController(
        els,
        state,
        options.printerMap || { P700 },
        createPreviewRenderer({ media: renderMedia }),
        (text, type = 'info') => statusUpdates.push({ text, type }),
        typeof options.translate === 'function' ? options.translate : (key) => key
    )
    return { controller, els, statusUpdates }
}

beforeEach(() => {
    WebUSBBackend.requestDevice = originalRequestDevice
})

afterEach(() => {
    WebUSBBackend.requestDevice = originalRequestDevice
    restoreGlobalProperty('navigator', originalNavigatorDescriptor)
})

describe('print-controller printer status errors', () => {
    it('explains before rendering that the browser cannot reach USB and Bluetooth printers', async () => {
        for (const [backend, connection] of [
            ['usb', 'USB'],
            ['ble', 'Bluetooth']
        ]) {
            Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} })
            const { controller, els, statusUpdates } = createControllerHarness({
                translate: (key, params) => [key, params?.connection].filter(Boolean).join('|')
            })
            controller.state.backend = backend
            await controller.print()
            assert.deepEqual(statusUpdates, [{ text: `print.browserUnsupported|${connection}`, type: 'error' }])
            assert.equal(els.print.disabled, false)
        }
    })

    for (const [code, key] of [
        ['PRINTER_STATUS_TIMEOUT', 'print.printerStatusTimeout'],
        ['PRINTER_NOT_READY', 'print.printerNotReady'],
        ['HIGH_REQUIRES_LAMINATED_TAPE', 'print.highRequiresLaminatedTape']
    ]) {
        it(`localizes the ${code} printer error`, async (t) => {
            t.mock.method(console, 'error', () => {})
            installNavigatorUsb(async () => [])
            const backend = new FakeStatusBackend([])
            backend.getStatus = async () => {
                throw Object.assign(new Error('Raw printer error'), { code })
            }
            WebUSBBackend.requestDevice = async () => backend

            const { controller, statusUpdates } = createControllerHarness({ translate: (id) => `localized ${id}` })
            await controller.print()
            assert.deepEqual(statusUpdates.at(-1), { text: `localized ${key}`, type: 'error' })
        })
    }

    it('surfaces pre-flight NO_MEDIA errors as user-facing status messages', async () => {
        installNavigatorUsb(async () => [])
        const backend = new FakeStatusBackend([
            createStatus({
                errorMask: ErrorCodes.NO_MEDIA,
                mediaWidth: 0,
                mediaType: MediaType.NO_MEDIA
            })
        ])
        WebUSBBackend.requestDevice = async () => backend

        const { controller, els, statusUpdates } = createControllerHarness()
        const originalConsoleError = console.error
        console.error = () => {}
        try {
            await controller.print([{}])
        } finally {
            console.error = originalConsoleError
        }

        assert.equal(backend.statusCalls, 1)
        assert.equal(els.print.disabled, false)
        assert.equal(statusUpdates.at(-1)?.text, 'No tape is loaded. Insert a tape cassette and try again.')
        assert.equal(statusUpdates.at(-1)?.type, 'error')
    })

    it('surfaces post-print media mismatch errors as user-facing status messages', async () => {
        installNavigatorUsb(async () => [])
        const backend = new FakeStatusBackend([
            createStatus({
                mediaWidth: Media.W9.width,
                mediaType: Media.W9.mediaType
            }),
            createStatus({
                mediaWidth: Media.W24.width,
                mediaType: Media.W24.mediaType
            })
        ])
        WebUSBBackend.requestDevice = async () => backend

        const { controller, els, statusUpdates } = createControllerHarness({
            translate: createPrintTranslate()
        })
        const originalConsoleError = console.error
        console.error = () => {}
        try {
            await controller.print([{}])
        } finally {
            console.error = originalConsoleError
        }

        assert.equal(backend.statusCalls, 2)
        assert.equal(els.print.disabled, false)
        assert.equal(
            statusUpdates.at(-1)?.text,
            'Loaded media mismatch: printer has 24mm tape, but this job expects 9mm tape. Load 9mm tape and retry.'
        )
        assert.equal(statusUpdates.at(-1)?.type, 'error')
    })

    it('allows same-width non-laminated tape when the app printer map wraps toolkit printers', async () => {
        installNavigatorUsb(async () => [])
        const backend = new FakeStatusBackend([
            createStatus({
                mediaWidth: Media.W9.width,
                mediaType: MediaType.NON_LAMINATED_TAPE
            }),
            createStatus({
                mediaWidth: Media.W9.width,
                mediaType: MediaType.NON_LAMINATED_TAPE
            })
        ])
        WebUSBBackend.requestDevice = async () => backend

        const { controller, els, statusUpdates } = createControllerHarness({
            printerMap: AppRuntimeConfig.createPrinterMap()
        })
        const originalConsoleError = console.error
        console.error = () => {}
        try {
            await controller.print([{}])
        } finally {
            console.error = originalConsoleError
        }

        assert.equal(backend.statusCalls, 2)
        assert.equal(els.print.disabled, false)
        assert.equal(statusUpdates.at(-1)?.text, 'print.sentSingle')
        assert.equal(statusUpdates.at(-1)?.type, 'success')
    })

    it('renders structured unsupported loaded-media details in mismatch messages', async () => {
        installNavigatorUsb(async () => [])
        const backend = new FakeStatusBackend([
            createStatus({
                mediaWidth: Media.W9.width,
                mediaType: Media.W9.mediaType
            }),
            createStatus({
                mediaWidth: 12,
                mediaType: MediaType.NON_LAMINATED_TAPE
            })
        ])
        WebUSBBackend.requestDevice = async () => backend

        const { controller, els, statusUpdates } = createControllerHarness({
            translate: createPrintTranslate()
        })
        const originalConsoleError = console.error
        console.error = () => {}
        try {
            await controller.print([{}])
        } finally {
            console.error = originalConsoleError
        }

        assert.equal(backend.statusCalls, 2)
        assert.equal(els.print.disabled, false)
        assert.equal(
            statusUpdates.at(-1)?.text,
            'Loaded media mismatch: printer has 12mm non-laminated tape, but this job expects 9mm tape. Load 9mm tape and retry.'
        )
        assert.equal(statusUpdates.at(-1)?.type, 'error')
    })

    it('treats cloned render media as the same canonical media to avoid false mismatch errors', async () => {
        installNavigatorUsb(async () => [])
        const backend = new FakeStatusBackend([
            createStatus({
                mediaWidth: Media.W24.width,
                mediaType: Media.W24.mediaType
            }),
            createStatus({
                mediaWidth: Media.W24.width,
                mediaType: Media.W24.mediaType
            })
        ])
        WebUSBBackend.requestDevice = async () => backend

        const clonedW24Media = { ...Media.W24 }
        const { controller, els, statusUpdates } = createControllerHarness({
            mediaId: 'W24',
            renderMedia: clonedW24Media
        })
        await controller.print([{}])

        assert.equal(backend.statusCalls, 2)
        assert.equal(els.print.disabled, false)
        assert.equal(statusUpdates.at(-1)?.text, 'print.sentSingle')
        assert.equal(statusUpdates.at(-1)?.type, 'success')
    })
})
