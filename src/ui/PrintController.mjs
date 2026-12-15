// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
    Job,
    Label,
    Resolution,
    WebBluetoothBackend,
    WebNetworkBackend,
    WebUSBBackend
} from 'labelprinterkit-web/src/index.mjs'
import { BluetoothSerialBackend } from '../BluetoothSerialBackend.mjs'
import { PrinterCatalog } from '../PrinterCatalog.mjs'
import { QrSizeUtils } from '../QrSizeUtils.mjs'
import { Media } from '../PrinterMedia.mjs'
import { NetworkPrinterMessageUtils } from '../NetworkPrinterMessageUtils.mjs'
import { NetworkPrinterPreferences } from '../NetworkPrinterPreferences.mjs'

const WEBUSB_DEVICE_STORAGE_KEY = 'labelprinter.app.webusb.lastDevice.v1'
const WEBUSB_PRINTER_CLASS_CODE = 7
const WEBUSB_DEFAULT_INTERFACE_NUMBER = 0
const WEBUSB_DEFAULT_OUT_ENDPOINT_NUMBER = 0x02
const WEBUSB_DEFAULT_IN_ENDPOINT_NUMBER = 0x01
const WEBUSB_REQUEST_FILTERS = [{ classCode: WEBUSB_PRINTER_CLASS_CODE }]

/**
 * Handles printing the current label state.
 */
export class PrintController {
    /**
     * @param {object} els
     * @param {object} state
     * @param {Record<string, Function>} printerMap
     * @param {{ buildCanvasFromState: (options?: { parameterValues?: Record<string, string> }) => Promise<object> }} previewRenderer
     * @param {(text: string, type?: string) => void} setStatus
     * @param {(key: string, params?: Record<string, string | number>) => string} translate
     * @param {{ printPageWorkerPoolClient?: { isAvailable?: () => boolean, canRenderStateSnapshot?: (stateSnapshot: object) => boolean, renderPages?: (options: { stateSnapshot: object, parameterValueMaps: Array<Record<string, string>> }) => Promise<Array<any>> } | null, networkBackendClass?: Function, networkPreferences?: NetworkPrinterPreferences, confirm?: (message: string) => boolean }} [options={}]
     */
    constructor(els, state, printerMap, previewRenderer, setStatus, translate, options = {}) {
        this.els = els
        this.state = state
        this.printerMap = printerMap
        this.previewRenderer = previewRenderer
        this.setStatus = setStatus
        this.translate = typeof translate === 'function' ? translate : (key) => key
        this.printPageWorkerPoolClient = options?.printPageWorkerPoolClient || null
        this.networkBackendClass = options?.networkBackendClass || WebNetworkBackend
        this.networkPreferences = options?.networkPreferences || new NetworkPrinterPreferences()
        // Without a dialog (tests, embedded use) the question counts as answered with yes.
        this.confirm = options?.confirm || ((message) => (typeof globalThis.confirm === 'function' ? globalThis.confirm(message) : true))
    }

    /**
     * Sends the current label to the selected printer backend.
     * @param {Array<Record<string, string>>} [parameterValueMaps=[]]
     * @returns {Promise<void>}
     */
    async print(parameterValueMaps = []) {
        const normalizedValueMaps =
            Array.isArray(parameterValueMaps) && parameterValueMaps.length ? parameterValueMaps : [{}]

        const { printer: printerId, backend: mode, media: mediaId, resolution = 'LOW' } = this.state
        const PrinterClass = this.printerMap[printerId]
        if (
            !PrinterClass ||
            !PrinterCatalog.supportsBackend(printerId, mode) ||
            !PrinterCatalog.supportsMedia(printerId, mediaId) ||
            !PrinterCatalog.supportsResolution(printerId, resolution)
        ) {
            this.setStatus(this.translate('print.incompatibleSettings', { printer: printerId }), 'error')
            return
        }

        this.setStatus(
            normalizedValueMaps.length > 1
                ? this.translate('print.renderingMany', { count: normalizedValueMaps.length })
                : this.translate('print.renderingSingle'),
            'info'
        )
        this.els.print.disabled = true
        let serialBackend
        try {
            // The serial chooser needs the print gesture, which may expire during batch rendering.
            if (mode === 'serial') {
                this.setStatus(this.#describeConnectStep(), 'info')
                serialBackend = await BluetoothSerialBackend.requestDevice(this.translate)
            }
            const { pages, media } = await this.#buildPrintPages(normalizedValueMaps)
            if (
                mode !== this.state.backend ||
                printerId !== this.state.printer ||
                mediaId !== this.state.media ||
                resolution !== (this.state.resolution ?? 'LOW') ||
                (media && media.id !== mediaId)
            ) {
                this.setStatus(this.translate('print.incompatibleSettings', { printer: printerId }), 'error')
                return
            }
            const job = new Job(media || Media[mediaId], { resolution: Resolution[resolution] })
            pages.forEach((page) => job.addPage(page))

            if (!this.#confirmNetworkTape(job)) {
                this.setStatus(this.translate('print.networkTapeCanceled'), 'info')
                return
            }
            if (!serialBackend) {
                this.setStatus(this.#describeConnectStep(), 'info')
            }
            const backend = serialBackend || await this.#connectBackend()
            const printer = new PrinterClass(backend)
            await printer.print(job)
            this.setStatus(this.#describeSentStep(normalizedValueMaps.length, job), 'success')
        } catch (err) {
            console.error(err)
            this.setStatus(this.#formatPrintError(err) || err?.message || this.translate('print.failed'), 'error')
        } finally {
            await serialBackend?.close()
            this.els.print.disabled = false
        }
    }

    /**
     * Formats structured toolkit print errors into localized messages when possible.
     * @param {any} error
     * @returns {string | null}
     */
    #formatPrintError(error) {
        switch (error?.code) {
            case 'MEDIA_MISMATCH':
                return this.#formatMediaMismatchError(error.details)
            case 'PRINTER_STATUS_TIMEOUT':
                return this.translate('print.printerStatusTimeout')
            case 'PRINTER_NOT_READY':
                return this.translate('print.printerNotReady')
            case 'HIGH_REQUIRES_LAMINATED_TAPE':
                return this.translate('print.highRequiresLaminatedTape')
        }
        if (NetworkPrinterMessageUtils.isNetworkError(error)) {
            return NetworkPrinterMessageUtils.describeError(error, this.translate, this.#resolveNetworkHost())
        }
        return null
    }

    /**
     * Describes the step that follows rendering: device chooser, or sending over the network.
     * @returns {string}
     */
    #describeConnectStep() {
        if (this.state.backend === 'net') {
            return this.translate('print.networkSending', { host: this.#resolveNetworkHost() })
        }
        return this.translate('print.requestingDevice', { backend: this.state.backend === 'serial' ? 'Bluetooth' : this.state.backend.toUpperCase() })
    }

    /**
     * Returns the address of the selected network printer.
     * @returns {string}
     */
    #resolveNetworkHost() {
        return String(this.state.network?.host || '').trim()
    }

    /**
     * Formats the tape width of a job for messages; the narrowest tape is 3.5 mm but reported as 4.
     * @param {{ id?: string, width?: number } | null | undefined} media
     * @returns {string}
     */
    #formatTapeWidth(media) {
        return media?.id === 'W3_5' ? '3.5' : String(Number(media?.width) || 0)
    }

    /**
     * Checks the tape width before a network print, as far as a browser can.
     *
     * Over the network the loaded tape cannot be read. What the app knows is the width of the last
     * job it sent to this printer: when the new job needs another width, or nothing is known yet,
     * the user is asked whether that tape is loaded. The printer refuses a wrong tape itself, but
     * then holds an error that has to be confirmed on the device.
     * @param {{ media?: { id?: string, width?: number } }} job
     * @returns {boolean} false when the user cancelled the print
     */
    #confirmNetworkTape(job) {
        const host = this.#resolveNetworkHost()
        const width = Number(job?.media?.width)
        if (this.state.backend !== 'net' || !host || !Number.isFinite(width) || width <= 0) {
            return true
        }
        const remembered = this.networkPreferences.read()
        const lastWidth = remembered.host === host ? remembered.tapeWidth : 0
        if (lastWidth === width) {
            return true
        }
        const params = { host, width: this.#formatTapeWidth(job.media), lastWidth: lastWidth === 4 ? '3.5' : String(lastWidth) }
        return Boolean(this.confirm(this.translate(lastWidth ? 'print.networkTapeConfirmChanged' : 'print.networkTapeConfirmFirst', params)))
    }

    /**
     * Describes a job that was handed over, and remembers its tape width for the next network print.
     * @param {number} labelCount
     * @param {{ media?: { id?: string, width?: number } }} job
     * @returns {string}
     */
    #describeSentStep(labelCount, job) {
        if (this.state.backend !== 'net') {
            return labelCount > 1 ? this.translate('print.sentMany', { count: labelCount }) : this.translate('print.sentSingle')
        }
        const host = this.#resolveNetworkHost()
        this.networkPreferences.setTapeWidth(host, Number(job?.media?.width))
        const params = { host, width: this.#formatTapeWidth(job?.media), count: labelCount }
        return this.translate(labelCount > 1 ? 'print.networkSentMany' : 'print.networkSentSingle', params)
    }

    /**
     * Formats a structured media mismatch payload from labelprinterkit.
     * @param {{ loadedMedia?: object, expectedMedia?: object } | null | undefined} details
     * @returns {string | null}
     */
    #formatMediaMismatchError(details) {
        const loadedMedia = this.#describeMediaDetails(details?.loadedMedia)
        const expectedMedia = this.#describeMediaDetails(details?.expectedMedia)
        if (!loadedMedia || !expectedMedia) {
            return null
        }
        return this.translate('print.mediaMismatch', { loadedMedia, expectedMedia })
    }

    /**
     * Formats normalized media details into a localized description.
     * @param {{ width?: number, mediaTypeName?: string, mediaType?: number, isKnown?: boolean } | null | undefined} details
     * @returns {string | null}
     */
    #describeMediaDetails(details) {
        const mediaTypeName = typeof details?.mediaTypeName === 'string' ? details.mediaTypeName : ''
        const width = Number(details?.width)
        if (mediaTypeName === 'NO_MEDIA' || Number(details?.mediaType) === 0) {
            return this.translate('print.mediaDescriptionNone')
        }

        const mediaTypeLabel = this.#translateMediaTypeLabel(mediaTypeName)
        if (Number.isFinite(width) && width > 0) {
            if (mediaTypeLabel) {
                return this.translate('print.mediaDescriptionWidthType', { width, mediaTypeLabel })
            }
            return this.translate('print.mediaDescriptionWidth', { width })
        }
        if (mediaTypeLabel) {
            return this.translate('print.mediaDescriptionType', { mediaTypeLabel })
        }
        return null
    }

    /**
     * Maps toolkit media type identifiers to app-localized labels.
     * @param {string} mediaTypeName
     * @returns {string | null}
     */
    #translateMediaTypeLabel(mediaTypeName) {
        if (!mediaTypeName || mediaTypeName === 'LAMINATED_TAPE' || mediaTypeName === 'NO_MEDIA') {
            return null
        }
        const translationKey = {
            NON_LAMINATED_TAPE: 'print.mediaTypeNonLaminatedTape',
            HEATSHRINK_TUBE_21: 'print.mediaTypeHeatShrinkTube21',
            HEATSHRINK_TUBE_31: 'print.mediaTypeHeatShrinkTube31',
            INCOMPATIBLE_TAPE: 'print.mediaTypeIncompatibleTape'
        }[mediaTypeName]
        if (!translationKey) {
            return null
        }
        return this.translate(translationKey)
    }

    /**
     * Builds print pages, using worker pool acceleration when possible.
     * Falls back to in-thread rendering for unsupported or failed pages.
     * @param {Array<Record<string, string>>} parameterValueMaps
     * @returns {Promise<{ pages: Label[], media: object | null }>}
     */
    async #buildPrintPages(parameterValueMaps) {
        let media = null
        const pages = []
        const canUseWorkerPool =
            parameterValueMaps.length > 1 &&
            this.printPageWorkerPoolClient?.isAvailable?.() &&
            typeof this.printPageWorkerPoolClient.renderPages === 'function'

        if (canUseWorkerPool) {
            const stateSnapshot = this.#buildWorkerStateSnapshot()
            const workerSupportsSnapshot =
                typeof this.printPageWorkerPoolClient.canRenderStateSnapshot === 'function'
                    ? this.printPageWorkerPoolClient.canRenderStateSnapshot(stateSnapshot)
                    : true
            if (workerSupportsSnapshot) {
                try {
                    const workerPages = await this.printPageWorkerPoolClient.renderPages({
                        stateSnapshot,
                        parameterValueMaps
                    })
                    for (let index = 0; index < parameterValueMaps.length; index += 1) {
                        const workerPage = Array.isArray(workerPages) ? workerPages[index] : null
                        if (workerPage?.bitmap) {
                            const pageMedia = this.#resolveCanonicalJobMedia(workerPage.media)
                            if (pageMedia) {
                                media = pageMedia
                            }
                            const pageCanvas = this.#buildCanvasFromBitmap(
                                workerPage.bitmap,
                                Number(workerPage.width) || 1,
                                Number(workerPage.height) || 1
                            )
                            pages.push(new Label(workerPage.res || stateSnapshot.resolution, pageCanvas))
                            continue
                        }
                        if (workerPage?.error) {
                            console.debug(`[PrintController] print-page worker fallback for page ${index}:`, workerPage.error)
                        }
                        const fallbackResult = await this.previewRenderer.buildCanvasFromState({
                            parameterValues: parameterValueMaps[index]
                        })
                        const pageMedia = this.#resolveCanonicalJobMedia(fallbackResult.media)
                        if (pageMedia) {
                            media = pageMedia
                        }
                        pages.push(new Label(fallbackResult.res, fallbackResult.printCanvas))
                    }
                    return { pages, media }
                } catch (error) {
                    const message = error instanceof Error ? error.message : 'unknown worker failure'
                    console.debug('[PrintController] print-page worker pool disabled for this run:', message)
                }
            } else {
                console.debug('[PrintController] print-page worker skipped for unsupported layout snapshot.')
            }
        }

        for (let index = 0; index < parameterValueMaps.length; index += 1) {
            const valueMap = parameterValueMaps[index]
            const renderResult = await this.previewRenderer.buildCanvasFromState({ parameterValues: valueMap })
            const pageMedia = this.#resolveCanonicalJobMedia(renderResult.media)
            if (pageMedia) {
                media = pageMedia
            }
            pages.push(new Label(renderResult.res, renderResult.printCanvas))
        }
        return { pages, media }
    }

    /**
     * Builds a worker-serializable snapshot of print-relevant state.
     * @returns {{ media: object, resolution: object, orientation: string, mediaLengthMm: number | null, items: object[], referencePrintAreaDots: number, referenceWidthMm: number }}
     */
    #buildWorkerStateSnapshot() {
        const media = this.#resolveCanonicalJobMedia(Media[this.state.media]) || Media.W24
        const resolution = Resolution[this.state.resolution] || Resolution.LOW
        return {
            media: { ...media },
            resolution: { ...resolution },
            qrScale: QrSizeUtils.getPrintScale(this.state),
            orientation: this.state.orientation === 'vertical' ? 'vertical' : 'horizontal',
            mediaLengthMm: Number.isFinite(Number(this.state.mediaLengthMm)) ? Number(this.state.mediaLengthMm) : null,
            items: Array.isArray(this.state.items) ? this.state.items.map((item) => ({ ...item })) : [],
            referencePrintAreaDots: Media.W9?.printArea || 64,
            referenceWidthMm: Media.W9?.width || 9
        }
    }

    /**
     * Builds a canvas from worker-rendered bitmap payload.
     * @param {ImageBitmap} bitmap
     * @param {number} width
     * @param {number} height
     * @returns {OffscreenCanvas | HTMLCanvasElement}
     */
    #buildCanvasFromBitmap(bitmap, width, height) {
        const safeWidth = Math.max(1, Math.round(Number(width) || 1))
        const safeHeight = Math.max(1, Math.round(Number(height) || 1))
        const canvas =
            typeof OffscreenCanvas === 'function'
                ? new OffscreenCanvas(safeWidth, safeHeight)
                : (() => {
                      const htmlCanvas = document.createElement('canvas')
                      htmlCanvas.width = safeWidth
                      htmlCanvas.height = safeHeight
                      return htmlCanvas
                  })()
        const ctx = canvas.getContext('2d')
        if (!ctx) {
            throw new Error('Unable to draw worker print bitmap.')
        }
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, safeWidth, safeHeight)
        ctx.drawImage(bitmap, 0, 0, safeWidth, safeHeight)
        if (bitmap && typeof bitmap.close === 'function') {
            bitmap.close()
        }
        return canvas
    }

    /**
     * Connects to a backend based on the selected mode.
     * @returns {Promise<object>}
     */
    async #connectBackend() {
        const mode = this.state.backend
        if (mode === 'usb') {
            return this.#connectUsbBackend()
        }
        if (mode === 'ble') {
            return WebBluetoothBackend.requestDevice({
                serviceUuid: this.state.ble.serviceUuid,
                writeCharacteristicUuid: this.state.ble.writeCharacteristicUuid,
                notifyCharacteristicUuid: this.state.ble.notifyCharacteristicUuid || undefined,
                filters: this.state.ble.namePrefix ? [{ namePrefix: this.state.ble.namePrefix }] : undefined
            })
        }
        if (mode === 'net') {
            return this.#connectNetworkBackend()
        }
        throw new Error(this.translate('print.unknownBackend'))
    }

    /**
     * Creates the backend that sends the job straight from the browser to the printer's network port.
     * @returns {object}
     */
    #connectNetworkBackend() {
        const host = this.#resolveNetworkHost()
        if (!host) {
            throw new Error(this.translate('print.networkHostMissing'))
        }
        return new this.networkBackendClass({
            host,
            // The printer never confirms a job, so a failure can still surface after "sent" was shown.
            onDeliveryError: (error) => this.setStatus(NetworkPrinterMessageUtils.describeError(error, this.translate, host), 'error')
        })
    }

    /**
     * Connects to WebUSB with reconnect-first fallback to the chooser flow.
     * @returns {Promise<object>}
     */
    async #connectUsbBackend() {
        // Both paths must agree with the driver chosen for this job, even while the chooser is open.
        const printerId = this.state.printer
        const result = (await this.#tryReconnectUsbGrantedDevice(printerId)) ?? (await this.#requestUsbDeviceFromChooser(printerId))
        this.#writeStoredUsbIdentity(result.device)
        return result.backend
    }

    /**
     * Attempts to reconnect using previously granted WebUSB devices.
     * @param {string} printerId
     * @returns {Promise<{ backend: object, device: object } | null>}
     */
    async #tryReconnectUsbGrantedDevice(printerId) {
        const usbApi = this.#getNavigatorUsb()
        if (!usbApi || typeof usbApi.getDevices !== 'function') {
            return null
        }

        let grantedDevices = []
        try {
            const devices = await usbApi.getDevices()
            grantedDevices = Array.isArray(devices) ? devices : []
        } catch (_error) {
            grantedDevices = []
        }
        if (!grantedDevices.length) {
            return null
        }

        const storedIdentity = this.#readStoredUsbIdentity()
        // Exclude known mismatches before preferring a remembered USB identity.
        const matchingDevices = grantedDevices.filter((device) => PrinterCatalog.matchesUsbModel(printerId, device?.productName))
        const candidate = this.#selectGrantedUsbCandidate(matchingDevices, storedIdentity)
        if (!candidate) {
            return null
        }

        const matchedStoredIdentity = this.#matchesStoredUsbIdentity(candidate, storedIdentity)
        try {
            const backend = await this.#openUsbDevice(candidate)
            return { backend, device: candidate }
        } catch (_error) {
            if (matchedStoredIdentity) {
                this.#clearStoredUsbIdentity()
            }
            return null
        }
    }

    /**
     * Requests a USB device via browser chooser.
     * @param {string} printerId
     * @returns {Promise<{ backend: object, device: object | null }>}
     */
    async #requestUsbDeviceFromChooser(printerId) {
        const backend = await WebUSBBackend.requestDevice({ filters: WEBUSB_REQUEST_FILTERS })
        if (!PrinterCatalog.matchesUsbModel(printerId, backend?.device?.productName)) {
            // The toolkit already claimed this interface in requestDevice().
            try {
                await backend.close?.()
            } catch (_error) {
                // A disconnected device must not mask the model mismatch.
            }
            throw new Error(this.translate('print.usbModelMismatch'))
        }
        await this.#configureUsbBackendTransport(backend)
        return { backend, device: backend?.device || null }
    }

    /**
     * Opens a granted USB device through the toolkit backend.
     * @param {object} device
     * @returns {Promise<object>}
     */
    async #openUsbDevice(device) {
        const backendOptions = this.#resolveUsbBackendOptions(device) || undefined
        const backend = new WebUSBBackend(device, backendOptions)
        this.#normalizeUsbBackendEndpoints(backend)
        await backend.open()
        return backend
    }

    /**
     * Reads the persisted USB device identity from local storage.
     * @returns {{ vendorId: number, productId: number, serialNumber: string | null } | null}
     */
    #readStoredUsbIdentity() {
        const storage = this.#getStorage()
        if (!storage) return null

        try {
            const rawValue = storage.getItem(WEBUSB_DEVICE_STORAGE_KEY)
            if (!rawValue) return null

            const parsed = JSON.parse(rawValue)
            const vendorId = Number(parsed?.vendorId)
            const productId = Number(parsed?.productId)
            const serialValue = parsed?.serialNumber
            const serialNumber = typeof serialValue === 'string' ? serialValue : serialValue === null ? null : null

            if (!Number.isInteger(vendorId) || vendorId < 0 || !Number.isInteger(productId) || productId < 0) {
                this.#clearStoredUsbIdentity()
                return null
            }
            if (serialValue !== null && typeof serialValue !== 'string') {
                this.#clearStoredUsbIdentity()
                return null
            }

            return { vendorId, productId, serialNumber }
        } catch (_error) {
            this.#clearStoredUsbIdentity()
            return null
        }
    }

    /**
     * Persists USB device identity for future reconnect attempts.
     * @param {object | null} device
     */
    #writeStoredUsbIdentity(device) {
        const storage = this.#getStorage()
        if (!storage || !device) return

        const vendorId = Number(device.vendorId)
        const productId = Number(device.productId)
        if (!Number.isInteger(vendorId) || vendorId < 0 || !Number.isInteger(productId) || productId < 0) {
            return
        }

        const payload = {
            vendorId,
            productId,
            serialNumber: typeof device.serialNumber === 'string' ? device.serialNumber : null
        }
        try {
            storage.setItem(WEBUSB_DEVICE_STORAGE_KEY, JSON.stringify(payload))
        } catch (_error) {
            // Ignore storage write failures in restricted contexts.
        }
    }

    /**
     * Clears the persisted USB device identity.
     */
    #clearStoredUsbIdentity() {
        const storage = this.#getStorage()
        if (!storage) return
        try {
            storage.removeItem(WEBUSB_DEVICE_STORAGE_KEY)
        } catch (_error) {
            // Ignore storage removal failures in restricted contexts.
        }
    }

    /**
     * Picks a reconnect candidate from granted devices.
     * @param {Array<object>} devices
     * @param {{ vendorId: number, productId: number, serialNumber: string | null } | null} storedIdentity
     * @returns {object | null}
     */
    #selectGrantedUsbCandidate(devices, storedIdentity) {
        if (!Array.isArray(devices) || !devices.length) {
            return null
        }

        const compatibleDevices = devices.filter((device) => this.#isUsbReconnectCandidateCompatible(device, storedIdentity))
        if (!compatibleDevices.length) {
            return null
        }

        if (storedIdentity) {
            const matchingDevices = compatibleDevices.filter((device) =>
                this.#matchesStoredUsbIdentity(device, storedIdentity)
            )
            if (matchingDevices.length === 1) {
                return matchingDevices[0]
            }
        }

        if (compatibleDevices.length === 1) {
            return compatibleDevices[0]
        }

        return null
    }

    /**
     * Compares a granted device against a stored device identity.
     * @param {object | null} device
     * @param {{ vendorId: number, productId: number, serialNumber: string | null } | null} storedIdentity
     * @returns {boolean}
     */
    #matchesStoredUsbIdentity(device, storedIdentity) {
        if (!device || !storedIdentity) {
            return false
        }
        if (Number(device.vendorId) !== storedIdentity.vendorId || Number(device.productId) !== storedIdentity.productId) {
            return false
        }
        if (storedIdentity.serialNumber === null) {
            return true
        }
        return String(device.serialNumber || '') === storedIdentity.serialNumber
    }

    /**
     * Configures backend transport details using USB descriptors when available.
     * @param {object | null} backend
     * @returns {Promise<void>}
     */
    async #configureUsbBackendTransport(backend) {
        if (!backend || typeof backend !== 'object') {
            return
        }

        const resolvedOptions = this.#resolveUsbBackendOptions(backend?.device)
        if (resolvedOptions) {
            const currentInterfaceNumber = Number(backend.interfaceNumber)
            const hasClaimInterface = typeof backend?.device?.claimInterface === 'function'
            const hasReleaseInterface = typeof backend?.device?.releaseInterface === 'function'
            if (
                Number.isInteger(currentInterfaceNumber) &&
                currentInterfaceNumber >= 0 &&
                hasClaimInterface &&
                hasReleaseInterface &&
                currentInterfaceNumber !== resolvedOptions.interfaceNumber
            ) {
                try {
                    await backend.device.releaseInterface(currentInterfaceNumber)
                } catch (_error) {
                    // Ignore release failures and retry with the resolved interface.
                }
                await backend.device.claimInterface(resolvedOptions.interfaceNumber)
            }

            backend.interfaceNumber = resolvedOptions.interfaceNumber
            backend.outEndpoint = resolvedOptions.outEndpoint
            backend.inEndpoint = resolvedOptions.inEndpoint
            return
        }

        this.#normalizeUsbBackendEndpoints(backend)
    }

    /**
     * Determines whether a granted USB device is safe for reconnect.
     * @param {object} device
     * @param {{ vendorId: number, productId: number, serialNumber: string | null } | null} storedIdentity
     * @returns {boolean}
     */
    #isUsbReconnectCandidateCompatible(device, storedIdentity) {
        if (!device) {
            return false
        }
        if (this.#matchesStoredUsbIdentity(device, storedIdentity)) {
            return true
        }
        return this.#resolveUsbBackendOptions(device) !== null
    }

    /**
     * Resolves backend endpoint/interface settings from USB descriptors.
     * @param {object | null} device
     * @returns {{ interfaceNumber: number, outEndpoint: number, inEndpoint: number | null } | null}
     */
    #resolveUsbBackendOptions(device) {
        const configurations = Array.isArray(device?.configurations) ? device.configurations : []
        for (const configuration of configurations) {
            const interfaces = Array.isArray(configuration?.interfaces) ? configuration.interfaces : []
            for (const iface of interfaces) {
                const interfaceNumber = Number(iface?.interfaceNumber)
                if (!Number.isInteger(interfaceNumber) || interfaceNumber < 0) {
                    continue
                }
                const alternates = Array.isArray(iface?.alternates) ? iface.alternates : []
                for (const alternate of alternates) {
                    if (Number(alternate?.interfaceClass) !== WEBUSB_PRINTER_CLASS_CODE) {
                        continue
                    }
                    const endpoints = Array.isArray(alternate?.endpoints) ? alternate.endpoints : []
                    const outEndpoint = this.#findUsbEndpointNumber(endpoints, 'out')
                    if (outEndpoint == null) {
                        continue
                    }
                    const inEndpoint = this.#findUsbEndpointNumber(endpoints, 'in')
                    if (inEndpoint == null) {
                        continue
                    }
                    return {
                        interfaceNumber,
                        outEndpoint,
                        inEndpoint
                    }
                }
            }
        }
        return null
    }

    /**
     * Finds an endpoint number for the requested direction.
     * @param {Array<object>} endpoints
     * @param {'in' | 'out'} direction
     * @returns {number | null}
     */
    #findUsbEndpointNumber(endpoints, direction) {
        const expectedDirection = String(direction)
        for (const endpoint of endpoints) {
            const endpointDirection = String(endpoint?.direction || '').toLowerCase()
            if (endpointDirection !== expectedDirection) {
                continue
            }
            const normalizedNumber = this.#normalizeUsbEndpointNumber(
                endpoint?.endpointNumber ?? endpoint?.endpointAddress ?? endpoint?.address
            )
            if (normalizedNumber != null) {
                return normalizedNumber
            }
        }
        return null
    }

    /**
     * Normalizes endpoint numbers to the 1-15 range used by WebUSB transfer APIs.
     * @param {number | null | undefined} value
     * @returns {number | null}
     */
    #normalizeUsbEndpointNumber(value) {
        const numericValue = Number(value)
        if (!Number.isInteger(numericValue)) {
            return null
        }
        if (numericValue >= 1 && numericValue <= 15) {
            return numericValue
        }
        const maskedValue = numericValue & 0x0f
        if (maskedValue >= 1 && maskedValue <= 15) {
            return maskedValue
        }
        return null
    }

    /**
     * Applies default-safe endpoint normalization for toolkit backend instances.
     * @param {object | null} backend
     */
    #normalizeUsbBackendEndpoints(backend) {
        if (!backend || typeof backend !== 'object') {
            return
        }

        const normalizedInterfaceNumber = Number(backend.interfaceNumber)
        backend.interfaceNumber =
            Number.isInteger(normalizedInterfaceNumber) && normalizedInterfaceNumber >= 0
                ? normalizedInterfaceNumber
                : WEBUSB_DEFAULT_INTERFACE_NUMBER

        const normalizedOutEndpoint = this.#normalizeUsbEndpointNumber(backend.outEndpoint)
        backend.outEndpoint =
            normalizedOutEndpoint == null ? WEBUSB_DEFAULT_OUT_ENDPOINT_NUMBER : normalizedOutEndpoint

        if (backend.inEndpoint == null) {
            return
        }
        const normalizedInEndpoint = this.#normalizeUsbEndpointNumber(backend.inEndpoint)
        backend.inEndpoint = normalizedInEndpoint == null ? WEBUSB_DEFAULT_IN_ENDPOINT_NUMBER : normalizedInEndpoint
    }

    /**
     * Resolves the canonical toolkit media object for job creation.
     * @param {object | null | undefined} media
     * @returns {object | null}
     */
    #resolveCanonicalJobMedia(media) {
        const directById = this.#resolveMediaById(media?.id)
        if (directById) {
            return directById
        }
        const directByDimensions = this.#resolveMediaByDimensions(media)
        if (directByDimensions) {
            return directByDimensions
        }
        return media && typeof media === 'object' ? media : null
    }

    /**
     * Resolves media by symbolic media id.
     * @param {string | null | undefined} mediaId
     * @returns {object | null}
     */
    #resolveMediaById(mediaId) {
        if (typeof mediaId !== 'string' || !mediaId) {
            return null
        }
        const candidate = Media[mediaId]
        return candidate && typeof candidate === 'object' ? candidate : null
    }

    /**
     * Resolves media by width and media type.
     * @param {object | null | undefined} media
     * @returns {object | null}
     */
    #resolveMediaByDimensions(media) {
        const width = Number(media?.width)
        const mediaType = Number(media?.mediaType)
        if (!Number.isFinite(width) || !Number.isFinite(mediaType)) {
            return null
        }
        const matches = Object.values(Media).find(
            (candidate) => Number(candidate?.width) === width && Number(candidate?.mediaType) === mediaType
        )
        return matches && typeof matches === 'object' ? matches : null
    }

    /**
     * Resolves the WebUSB API handle from the current runtime.
     * @returns {object | null}
     */
    #getNavigatorUsb() {
        if (typeof navigator === 'undefined') {
            return null
        }
        return navigator?.usb || null
    }

    /**
     * Resolves local storage in browser and test runtimes.
     * @returns {Storage | null}
     */
    #getStorage() {
        if (typeof window !== 'undefined' && window?.localStorage) {
            return window.localStorage
        }
        if (typeof globalThis !== 'undefined' && globalThis?.localStorage) {
            return globalThis.localStorage
        }
        return null
    }
}
