// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { MediaType, PrinterErrorCode, StatusCodes } from 'labelprinterkit-web/src/index.mjs'

/**
 * Wraps toolkit printer classes so media compatibility is decided by tape width.
 */
export class MediaWidthCompatiblePrinterFactory {
    static #wrappedPrinterCache = new WeakMap()

    /**
     * Wraps each printer class in the supplied map with width-tolerant status handling.
     * @param {Record<string, Function>} printerMap
     * @returns {Record<string, Function>}
     */
    static createPrinterMap(printerMap) {
        const entries = Object.entries(printerMap || {})
        return Object.fromEntries(entries.map(([printerId, PrinterClass]) => [printerId, this.#wrapPrinterClass(PrinterClass)]))
    }

    /**
     * Creates or reuses a width-tolerant wrapper for a toolkit printer class.
     * @param {Function} PrinterClass
     * @returns {Function}
     */
    static #wrapPrinterClass(PrinterClass) {
        if (typeof PrinterClass !== 'function') {
            return PrinterClass
        }
        const cachedPrinterClass = this.#wrappedPrinterCache.get(PrinterClass)
        if (cachedPrinterClass) {
            return cachedPrinterClass
        }

        class MediaWidthCompatiblePrinter extends PrinterClass {
            /**
             * Accepts alternative tapes of the same width only when the printer reports no error.
             * @param {object} status
             * @param {object} job
             * @returns {void}
             */
            _assertStatus(status, job) {
                if (status?.status === StatusCodes.TURNED_OFF) {
                    throw Object.assign(new Error('Printer switched off.'), { code: 'PRINTER_NOT_READY' })
                }
                try {
                    super._assertStatus(status, job)
                } catch (error) {
                    // The toolkit also uses MEDIA_MISMATCH for an explicit REPLACE_MEDIA error.
                    if (
                        MediaWidthCompatiblePrinterFactory.#isWidthCompatibleMediaMismatch(error) &&
                        status.ready() &&
                        status.mediaType !== MediaType.NO_MEDIA &&
                        status.mediaType !== MediaType.INCOMPATIBLE_TAPE
                    ) {
                        return
                    }
                    throw error
                }
            }
        }

        this.#wrappedPrinterCache.set(PrinterClass, MediaWidthCompatiblePrinter)
        return MediaWidthCompatiblePrinter
    }

    /**
     * Checks whether a printer status error should be ignored because widths match.
     * @param {unknown} error
     * @returns {boolean}
     */
    static #isWidthCompatibleMediaMismatch(error) {
        if (error?.code !== PrinterErrorCode.MEDIA_MISMATCH) {
            return false
        }

        const loadedWidth = Number(error?.details?.loadedMedia?.width)
        const expectedWidth = Number(error?.details?.expectedMedia?.width)
        if (!Number.isFinite(loadedWidth) || !Number.isFinite(expectedWidth)) {
            return false
        }

        return loadedWidth > 0 && loadedWidth === expectedWidth
    }
}
