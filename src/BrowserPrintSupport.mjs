// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Knows which connections to a printer the visitor's browser offers.
 * Safari and Firefox have neither WebUSB nor Web Bluetooth. On the iPhone this applies to every browser.
 */
export class BrowserPrintSupport {
    /**
     * Returns why this browser cannot print over the selected connection, or null if the browser is not the reason.
     * Bluetooth Classic is missing here because its backend explains itself.
     * @param {string} backend
     * @param {(key: string, params?: Record<string, string | number>) => string} translate
     * @param {{ navigator?: any, location?: any, Request?: any }} [runtime=globalThis]
     * @returns {string | null}
     */
    static findObstacle(backend, translate, { navigator, location, Request } = globalThis) {
        if (backend === 'usb' && !navigator?.usb) return translate('print.browserUnsupported', { connection: 'USB' })
        if (backend === 'ble' && !navigator?.bluetooth) return translate('print.browserUnsupported', { connection: 'Bluetooth' })
        if (backend !== 'net' || location?.protocol !== 'https:') return null
        return BrowserPrintSupport.#readsTargetAddressSpace(Request) ? null : translate('print.browserUnsupportedNetwork')
    }

    /**
     * An HTTPS page only reaches a printer in browsers that read this option of a request.
     * The permission for the local network cannot tell: Firefox 162 knows it and blocks the request even if it was granted.
     * @param {any} Request
     * @returns {boolean}
     */
    static #readsTargetAddressSpace(Request) {
        let isRead = false
        // The request is never sent. Its address only has to be valid.
        new Request('http://localhost/', {
            get targetAddressSpace() {
                isRead = true
                return undefined
            }
        })
        return isRead
    }
}
