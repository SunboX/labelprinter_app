// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Loads third-party browser scripts when a feature first needs them, so the first label never waits for them.
 */
export class VendorScripts {
    // The site build replaces these addresses with versioned copies.
    static #scripts = Object.freeze({
        interact: { globalName: 'interact', url: '/node_modules/interactjs/dist/interact.min.js' },
        qrCode: { globalName: 'QRCode', url: '/node_modules/qrcode/build/qrcode.js' },
        barcode: { globalName: 'JsBarcode', url: '/node_modules/jsbarcode/dist/JsBarcode.all.min.js' }
    })
    static #loading = new Map()

    /**
     * Returns whether a script has already provided its global object.
     * @param {'interact' | 'qrCode' | 'barcode'} name
     * @param {any} [runtime=globalThis]
     * @returns {boolean}
     */
    static isLoaded(name, runtime = globalThis) {
        return Boolean(runtime[VendorScripts.#scripts[name].globalName])
    }

    /**
     * Loads one script. Simultaneous calls share the request, and a failed request can be repeated.
     * @param {'interact' | 'qrCode' | 'barcode'} name
     * @param {any} [runtime=globalThis]
     * @returns {Promise<void>}
     */
    static load(name, runtime = globalThis) {
        if (VendorScripts.isLoaded(name, runtime)) return Promise.resolve()
        if (!VendorScripts.#loading.has(name)) {
            const loading = VendorScripts.#append(VendorScripts.#scripts[name].url, runtime)
            VendorScripts.#loading.set(
                name,
                loading.finally(() => VendorScripts.#loading.delete(name))
            )
        }
        return VendorScripts.#loading.get(name)
    }

    /**
     * Adds a script element and waits until the browser has run it.
     * @param {string} url
     * @param {any} runtime
     * @returns {Promise<void>}
     */
    static #append(url, runtime) {
        return new Promise((resolve, reject) => {
            const script = runtime.document.createElement('script')
            script.src = url
            script.addEventListener('load', () => resolve())
            script.addEventListener('error', () => {
                script.remove()
                reject(new Error(`Could not load ${url}`))
            })
            runtime.document.head.append(script)
        })
    }
}
