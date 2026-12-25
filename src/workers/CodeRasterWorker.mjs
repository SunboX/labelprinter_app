// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Handles incoming QR rasterization requests.
 * This worker intentionally uses classic-script runtime loading for parity with app runtimes.
 * @param {MessageEvent<any>} event
 */
async function handleWorkerMessage(event) {
    const data = event?.data || {}
    if (String(data?.type || '') !== 'buildCodeRaster') return
    const requestId = Number(data?.requestId)
    if (!Number.isInteger(requestId) || requestId < 1) return

    try {
        ensureQrRuntime()
        const payload = await buildCodeRasterPayload(data?.payload)
        postSuccess(requestId, payload)
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Code rasterization failed.'
        postError(requestId, message)
    }
}

/** @type {boolean} */
let runtimeLoaded = false

/**
 * Loads the QR browser runtime once.
 * Barcodes are drawn in the page: JsBarcode does not register itself without a window.
 */
function ensureQrRuntime() {
    if (runtimeLoaded) return
    if (typeof importScripts !== 'function') {
        throw new Error('Worker runtime cannot load the QR script.')
    }
    importScripts('/node_modules/qrcode/build/qrcode.js')
    runtimeLoaded = true
}

/**
 * Posts a success response.
 * @param {number} requestId
 * @param {{ cacheKey: string, bitmap: ImageBitmap, width: number, height: number }} payload
 */
function postSuccess(requestId, payload) {
    globalThis.postMessage(
        {
            type: 'buildCodeRaster:ok',
            requestId,
            payload
        },
        [payload.bitmap]
    )
}

/**
 * Posts an error response.
 * @param {number} requestId
 * @param {string} message
 */
function postError(requestId, message) {
    globalThis.postMessage({
        type: 'buildCodeRaster:error',
        requestId,
        error: { message: String(message || 'Code rasterization failed.') }
    })
}

/**
 * Builds one code raster payload.
 * @param {any} payload
 * @returns {Promise<{ cacheKey: string, bitmap: ImageBitmap, width: number, height: number }>}
 */
async function buildCodeRasterPayload(payload) {
    if (typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function') {
        throw new Error('Offscreen raster APIs are unavailable.')
    }
    const mode = String(payload?.mode || '').trim().toLowerCase()
    if (mode !== 'qr') {
        throw new Error('Unsupported code raster mode.')
    }

    const data = String(payload?.data || '')
    const width = Math.max(1, Math.round(Number(payload?.width) || 1))
    const cacheKey = String(payload?.cacheKey || '')

    const canvas = await buildQrCanvas(data, width, payload?.options)
    const bitmap = await createImageBitmap(canvas)
    return {
        cacheKey,
        bitmap,
        width: canvas.width,
        height: canvas.height
    }
}

/**
 * Builds one QR raster canvas.
 * @param {string} value
 * @param {number} size
 * @param {any} options
 * @returns {Promise<OffscreenCanvas>}
 */
async function buildQrCanvas(value, size, options) {
    const qrRuntime = globalThis.QRCode
    if (!qrRuntime || typeof qrRuntime.create !== 'function') {
        throw new Error('QRCode runtime is unavailable.')
    }

    const normalizedOptions = normalizeQrOptions(options)
    const payload = buildQrPayload(value, normalizedOptions.qrEncodingMode)
    const qrCreateOptions = {
        errorCorrectionLevel: normalizedOptions.qrErrorCorrectionLevel
    }
    if (normalizedOptions.qrVersion > 0) {
        qrCreateOptions.version = normalizedOptions.qrVersion
    }

    const qrResult = qrRuntime.create(payload, qrCreateOptions)
    const moduleMatrix = qrResult?.modules
    const moduleCount = Number(moduleMatrix?.size || 0)
    if (!moduleCount) {
        throw new Error('Failed to build QR module matrix.')
    }

    const source = new OffscreenCanvas(moduleCount, moduleCount)
    const sourceCtx = source.getContext('2d')
    if (!sourceCtx) {
        throw new Error('Unable to allocate QR source canvas context.')
    }
    sourceCtx.fillStyle = '#ffffff'
    sourceCtx.fillRect(0, 0, moduleCount, moduleCount)
    sourceCtx.fillStyle = '#000000'
    for (let y = 0; y < moduleCount; y += 1) {
        for (let x = 0; x < moduleCount; x += 1) {
            if (moduleMatrix.get(y, x)) {
                sourceCtx.fillRect(x, y, 1, 1)
            }
        }
    }

    const target = new OffscreenCanvas(size, size)
    const targetCtx = target.getContext('2d')
    if (!targetCtx) {
        throw new Error('Unable to allocate QR target canvas context.')
    }
    targetCtx.fillStyle = '#ffffff'
    targetCtx.fillRect(0, 0, size, size)
    targetCtx.imageSmoothingEnabled = false
    targetCtx.drawImage(source, 0, 0, size, size)
    return target
}

/**
 * Normalizes QR options.
 * @param {any} options
 * @returns {{ qrErrorCorrectionLevel: 'L' | 'M' | 'Q' | 'H', qrVersion: number, qrEncodingMode: 'auto' | 'byte' | 'alphanumeric' | 'numeric' }}
 */
function normalizeQrOptions(options) {
    const safeOptions = options && typeof options === 'object' ? options : {}
    const errorLevel = String(safeOptions.qrErrorCorrectionLevel || safeOptions.errorCorrectionLevel || 'M')
        .trim()
        .toUpperCase()
    const version = Math.round(Number(safeOptions.qrVersion ?? safeOptions.version))
    const mode = String(safeOptions.qrEncodingMode || safeOptions.encodingMode || 'auto')
        .trim()
        .toLowerCase()
    return {
        qrErrorCorrectionLevel: ['L', 'M', 'Q', 'H'].includes(errorLevel) ? errorLevel : 'M',
        qrVersion: Number.isFinite(version) && version > 0 ? Math.max(1, Math.min(40, version)) : 0,
        qrEncodingMode: ['auto', 'byte', 'alphanumeric', 'numeric'].includes(mode) ? mode : 'auto'
    }
}

/**
 * Builds QR payload for the selected encoding mode.
 * @param {string} data
 * @param {'auto' | 'byte' | 'alphanumeric' | 'numeric'} encodingMode
 * @returns {string | Array<{ data: string, mode: string }>}
 */
function buildQrPayload(data, encodingMode) {
    const safeData = String(data || '')
    if (encodingMode === 'auto') {
        return safeData
    }
    return [{ data: safeData, mode: encodingMode }]
}

globalThis.onmessage = (event) => {
    void handleWorkerMessage(event)
}
