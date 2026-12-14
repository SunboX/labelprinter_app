// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

const NETWORK_PRINTER_STORAGE_KEY = 'labelprinter.app.network.printer.v1'

/**
 * Remembers the network printer of this browser: its address, its model and the tape width of the last job sent to it.
 *
 * A browser cannot read anything back from a network printer, so what was used last is the only
 * knowledge the app has about the device. Nothing of this is written into projects.
 */
export class NetworkPrinterPreferences {
    #storage

    /**
     * @param {Storage | null} [storage] defaults to the browser's local storage; null disables remembering
     */
    constructor(storage = NetworkPrinterPreferences.#resolveStorage()) {
        this.#storage = storage
    }

    /**
     * Storage key of the remembered printer.
     * @returns {string}
     */
    static get STORAGE_KEY() {
        return NETWORK_PRINTER_STORAGE_KEY
    }

    /**
     * Reads the remembered printer.
     * @returns {{ host: string, printer: string, tapeWidth: number }}
     */
    read() {
        let parsed = null
        try {
            parsed = JSON.parse(this.#storage?.getItem(NETWORK_PRINTER_STORAGE_KEY) || 'null')
        } catch (_error) {
            // Unreadable storage or broken data: start without a remembered printer.
        }
        const tapeWidth = Number(parsed?.tapeWidth)
        return {
            host: typeof parsed?.host === 'string' ? parsed.host : '',
            printer: typeof parsed?.printer === 'string' ? parsed.printer : '',
            tapeWidth: Number.isFinite(tapeWidth) && tapeWidth > 0 ? tapeWidth : 0
        }
    }

    /**
     * Remembers the printer address. The tape width belongs to one device and is forgotten when the address changes.
     * @param {string} host
     */
    setHost(host) {
        const current = this.read()
        const nextHost = String(host || '')
        this.#write({ ...current, host: nextHost, tapeWidth: nextHost && nextHost === current.host ? current.tapeWidth : 0 })
    }

    /**
     * Remembers the printer model used over the network.
     * @param {string} printer
     */
    setPrinter(printer) {
        this.#write({ ...this.read(), printer: String(printer || '') })
    }

    /**
     * Remembers the tape width of a job that was sent to the printer at the given address.
     * @param {string} host
     * @param {number} tapeWidth
     */
    setTapeWidth(host, tapeWidth) {
        const current = this.read()
        const width = Number(tapeWidth)
        // A job for another address says nothing about the remembered printer.
        if (!host || current.host !== host || !Number.isFinite(width) || width <= 0) return
        this.#write({ ...current, tapeWidth: width })
    }

    /**
     * Writes the record, leaving out empty fields; an empty record is removed.
     * @param {{ host: string, printer: string, tapeWidth: number }} record
     */
    #write(record) {
        const entries = Object.entries(record).filter(([, value]) => Boolean(value))
        try {
            if (entries.length) {
                this.#storage?.setItem(NETWORK_PRINTER_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)))
            } else {
                this.#storage?.removeItem(NETWORK_PRINTER_STORAGE_KEY)
            }
        } catch (_error) {
            // Ignore storage failures in private mode or restricted contexts.
        }
    }

    /**
     * Resolves local storage in browser and test runtimes.
     * @returns {Storage | null}
     */
    static #resolveStorage() {
        try {
            return globalThis.localStorage || null
        } catch (_error) {
            return null
        }
    }
}
