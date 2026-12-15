// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { WebNetworkBackend } from 'labelprinterkit-web/src/index.mjs'
import { NetworkPrinterMessageUtils } from '../NetworkPrinterMessageUtils.mjs'
import { NetworkPrinterPreferences } from '../NetworkPrinterPreferences.mjs'

/**
 * Sidebar panel for Wi-Fi/LAN printers: printer address, connection check and a link to the printer's own web page.
 *
 * The browser sends print jobs straight to the printer and cannot read anything back, so the panel
 * cannot list printers or show their state.
 */
export class NetworkPrinterPanel {
    #els
    #state
    #translate
    #setStatus
    #backendClass
    #preferences
    #note = null
    #isChecking = false
    #requestSequence = 0

    /**
     * @param {object} els
     * @param {object} state
     * @param {(key: string, params?: Record<string, string | number>) => string} translate
     * @param {(text: string, type?: string) => void} setStatus
     * @param {{ backendClass?: { normalizeHost: Function, probe: Function, resolveWebInterfaceUrl: Function }, storage?: Storage | null, preferences?: NetworkPrinterPreferences }} [options={}]
     */
    constructor(els, state, translate, setStatus, options = {}) {
        this.#els = els
        this.#state = state
        this.#translate = typeof translate === 'function' ? translate : (key) => key
        this.#setStatus = typeof setStatus === 'function' ? setStatus : () => {}
        this.#backendClass = options.backendClass || WebNetworkBackend
        this.#preferences = options.preferences || new NetworkPrinterPreferences(options.storage)
        if (!this.#state.network || typeof this.#state.network !== 'object') {
            this.#state.network = { host: '' }
        }
        if (!this.#state.network.host) {
            this.#state.network.host = this.#readStoredHost()
        }
    }

    /**
     * Binds the panel controls.
     */
    bind() {
        const input = this.#els.networkHost
        input?.addEventListener('change', () => {
            // After a shortcut replaces a draft, blur can still fire change for the applied address.
            if (!input.value || input.value !== this.#state.network.host) {
                return this.selectHost(input.value)
            }
        })
        const directHost = this.#els.networkDirectHost
        directHost?.addEventListener('mousedown', (event) => {
            // Moving focus before the click would also check the draft address on change.
            if (event.button === 0 && input?.matches(':focus')) {
                event.preventDefault()
            }
        })
        directHost?.addEventListener('click', () => this.selectHost(directHost.textContent))
        this.#els.networkCheck?.addEventListener('click', () => this.checkConnection())
    }

    /**
     * Printer model that was last used over the network in this browser.
     * @returns {string}
     */
    get rememberedPrinter() {
        return this.#preferences.read().printer
    }

    /**
     * Remembers the printer model used over the network.
     * @param {string} printer
     */
    rememberPrinter(printer) {
        this.#preferences.setPrinter(printer)
    }

    /**
     * Shows or hides the panel.
     * @param {boolean} isActive
     */
    setActive(isActive) {
        if (this.#els.networkFields) this.#els.networkFields.hidden = !isActive
        if (this.#els.networkHint) this.#els.networkHint.hidden = Boolean(isActive)
        this.render()
    }

    /**
     * Applies a typed or selected printer address and checks whether a device answers there.
     * @param {string} host
     * @returns {Promise<void>}
     */
    async selectHost(host) {
        const typedHost = String(host || '').trim()
        this.#requestSequence += 1
        this.#isChecking = false
        this.#note = null
        if (!typedHost) {
            this.#applyHost('')
            this.render()
            return
        }
        try {
            this.#applyHost(this.#backendClass.normalizeHost(typedHost))
        } catch (error) {
            // An address that cannot be used must not stay selected for printing.
            this.#applyHost('')
            this.#note = { text: NetworkPrinterMessageUtils.describeError(error, this.#translate, typedHost), type: 'error' }
            this.#setStatus(this.#note.text, 'error')
            this.render({ keepTypedHost: true })
            return
        }
        await this.checkConnection()
    }

    /**
     * Checks whether a device answers at the selected address.
     * On a public page this is also the moment the browser asks for local network access.
     * @returns {Promise<void>}
     */
    async checkConnection() {
        const host = this.#state.network.host
        if (!host || this.#isChecking) return
        const sequence = ++this.#requestSequence
        this.#isChecking = true
        this.#note = null
        this.render()
        let result = { reachable: false, blocked: false }
        try {
            result = await this.#backendClass.probe({ host })
        } catch (_error) {
            // Treat an unexpected failure like an address nothing answers at.
        }
        if (sequence !== this.#requestSequence) return
        this.#isChecking = false
        this.#note = NetworkPrinterMessageUtils.describeProbe(result, this.#translate, host)
        this.#setStatus(this.#note.text, this.#note.type)
        this.render()
    }

    /**
     * Updates the controls from the current state.
     * @param {{ keepTypedHost?: boolean }} [options={}] keepTypedHost: leave a rejected address in the field for correction
     */
    render({ keepTypedHost = false } = {}) {
        const host = this.#state.network.host
        if (this.#els.networkHost && !keepTypedHost && this.#els.networkHost.value !== host) {
            this.#els.networkHost.value = host
        }
        const directHost = this.#els.networkDirectHost
        if (directHost) {
            // A pending check of a different address must not block switching to Wireless Direct.
            directHost.disabled = this.#isChecking && directHost.textContent.trim() === host
        }
        if (this.#els.networkCheck) {
            this.#els.networkCheck.disabled = !host || this.#isChecking
            this.#els.networkCheck.textContent = this.#translate(this.#isChecking ? 'network.checking' : 'network.check')
        }
        if (this.#els.networkWebLink) {
            this.#els.networkWebLink.hidden = !host
            if (host) {
                this.#els.networkWebLink.href = this.#backendClass.resolveWebInterfaceUrl(host)
            } else {
                this.#els.networkWebLink.removeAttribute('href')
            }
        }
        if (this.#els.networkInfo) {
            this.#els.networkInfo.hidden = !this.#note
            this.#els.networkInfo.textContent = this.#note?.text || ''
            this.#els.networkInfo.dataset.type = this.#note?.type || ''
        }
    }

    /**
     * Stores the selected address in the state and remembers it for the next visit.
     * @param {string} host
     */
    #applyHost(host) {
        this.#state.network.host = host
        this.#preferences.setHost(host)
    }

    /**
     * Reads the remembered printer address.
     * @returns {string}
     */
    #readStoredHost() {
        const host = this.#preferences.read().host
        try {
            return host ? this.#backendClass.normalizeHost(host) : ''
        } catch (_error) {
            // A remembered address that is no longer valid: start without one.
            return ''
        }
    }
}
