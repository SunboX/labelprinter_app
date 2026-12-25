// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { WebNetworkBackend } from 'labelprinterkit-web/src/index.mjs'
import { BrowserPrintSupport } from '../BrowserPrintSupport.mjs'
import { NetworkPrinterMessageUtils } from '../NetworkPrinterMessageUtils.mjs'
import { NetworkPrinterPreferences } from '../NetworkPrinterPreferences.mjs'
import { NetworkPrinterStatus } from '../NetworkPrinterStatus.mjs'

/**
 * Network address, connectivity probe and optional PT-E550W status checks.
 * The manual reading is for display only. Each print gets a fresh measurement.
 */
export class NetworkPrinterPanel {
    #els
    #state
    #translate
    #setStatus
    #backendClass
    #preferences
    #networkStatus
    #hasMonitor = false
    #note = null
    #pending = null
    #requestSequence = 0

    /**
     * @param {object} els
     * @param {object} state
     * @param {(key: string, params?: Record<string, string | number>) => string} translate
     * @param {(text: string, type?: string) => void} setStatus
     * @param {{ backendClass?: { normalizeHost: Function, probe: Function, resolveWebInterfaceUrl: Function }, storage?: Storage | null, preferences?: NetworkPrinterPreferences, networkStatus?: {read: Function} }} [options={}]
     */
    constructor(els, state, translate, setStatus, options = {}) {
        this.#els = els
        this.#state = state
        this.#translate = typeof translate === 'function' ? translate : (key) => key
        this.#setStatus = typeof setStatus === 'function' ? setStatus : () => {}
        this.#backendClass = options.backendClass || WebNetworkBackend
        this.#preferences = options.preferences || new NetworkPrinterPreferences(options.storage)
        this.#networkStatus = options.networkStatus || new NetworkPrinterStatus()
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
        input?.addEventListener('input', () => {
            // A delayed result must neither overwrite a draft nor appear to belong to it.
            this.#resetCheck()
            this.render({ keepTypedHost: true })
            if (this.#els.networkStatus) {
                this.#els.networkStatus.disabled = !input.value.trim()
            }
        })
        input?.addEventListener('change', () => {
            // After a shortcut replaces a draft, blur can still fire change for the applied address.
            if (!input.value || input.value !== this.#state.network.host) {
                return this.selectHost(input.value)
            }
        })
        const directHost = this.#els.networkDirectHost
        // Moving focus before either click would also probe the draft address on change.
        for (const button of [directHost, this.#els.networkStatus]) {
            button?.addEventListener('mousedown', (event) => {
                if (event.button === 0 && input?.matches(':focus')) {
                    event.preventDefault()
                }
            })
        }
        directHost?.addEventListener('click', () => this.selectHost(directHost.textContent))
        this.#els.networkCheck?.addEventListener('click', () => this.checkConnection())
        this.#els.networkStatus?.addEventListener('click', () => this.#readStatus())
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
        const hasMonitor = isActive && this.#state.printer === 'E550W'
        if (!isActive || hasMonitor !== this.#hasMonitor) {
            this.#resetCheck()
        }
        this.#hasMonitor = hasMonitor
        if (this.#els.networkFields) this.#els.networkFields.hidden = !isActive
        if (this.#els.networkHint) this.#els.networkHint.hidden = Boolean(isActive)
        if (this.#els.networkStatus) {
            this.#els.networkStatus.hidden = !hasMonitor
        }
        if (this.#els.networkSetup) {
            this.#els.networkSetup.hidden = !hasMonitor
        }
        this.render()
    }

    /** Clear results and invalidate responses for the old address or model. */
    #resetCheck() {
        this.#requestSequence += 1
        this.#pending = null
        this.#note = null
    }

    /**
     * Applies a typed or selected printer address and checks whether a device answers there.
     * @param {string} host
     * @returns {Promise<void>}
     */
    async selectHost(host) {
        if (this.#acceptHost(host)) {
            await this.checkConnection()
        }
    }

    /**
     * Normalize and store an address before a connection probe or an explicit status read.
     * @param {string} host
     * @returns {boolean} Whether a valid address is now selected
     */
    #acceptHost(host) {
        const typedHost = String(host || '').trim()
        this.#resetCheck()
        if (!typedHost) {
            this.#applyHost('')
            this.render()
            return false
        }
        try {
            this.#applyHost(this.#backendClass.normalizeHost(typedHost))
        } catch (error) {
            // An address that cannot be used must not stay selected for printing.
            this.#applyHost('')
            this.#note = { text: NetworkPrinterMessageUtils.describeError(error, this.#translate, typedHost), type: 'error' }
            this.#setStatus(this.#note.text, 'error')
            this.render({ keepTypedHost: true })
            return false
        }
        return true
    }

    /**
     * Checks whether a device answers at the selected address.
     * On a public page this is also the moment the browser asks for local network access.
     * @returns {Promise<void>}
     */
    async checkConnection() {
        const host = this.#state.network.host
        if (!host || this.#pending) return
        const sequence = ++this.#requestSequence
        this.#pending = 'connection'
        this.#note = null
        this.render()
        let result = { reachable: false, blocked: false }
        try {
            result = await this.#backendClass.probe({ host })
        } catch (_error) {
            // Treat an unexpected failure like an address nothing answers at.
        }
        if (sequence !== this.#requestSequence) return
        this.#pending = null
        const obstacle = result.reachable ? null : BrowserPrintSupport.findObstacle('net', this.#translate)
        this.#note = obstacle
            ? { text: obstacle, type: 'error' }
            : NetworkPrinterMessageUtils.describeProbe(result, this.#translate, host)
        this.#setStatus(this.#note.text, this.#note.type)
        this.render()
    }

    /** Read once through the extension. A manual read supersedes the probe triggered by leaving the address field. */
    async #readStatus() {
        if (!this.#hasMonitor || this.#pending === 'status') {
            return
        }
        const draft = this.#els.networkHost?.value
        if (draft !== undefined && draft !== this.#state.network.host && !this.#acceptHost(draft)) {
            return
        }
        const host = this.#state.network.host
        if (!host) {
            return
        }
        const sequence = ++this.#requestSequence
        this.#pending = 'status'
        this.#note = null
        this.render()
        let result
        try {
            result = await this.#networkStatus.read(host)
        } catch {
            result = { status: 'error' }
        }
        if (sequence !== this.#requestSequence) {
            return
        }
        this.#pending = null
        if (host === this.#state.network.host && this.#state.printer === 'E550W') {
            this.#note = this.#describeReading(result, host)
            this.#setStatus(this.#note.text, this.#note.type)
        }
        this.render()
    }

    /**
     * Replace the previous probe or manual reading with the result for this print.
     * @param {string} host
     * @param {{sample?: object, error?: string, params?: object, manual?: boolean}} check
     */
    showPrintCheck(host, check) {
        if (!this.#hasMonitor || host !== this.#state.network.host || host !== this.#els.networkHost?.value) {
            return
        }
        this.#resetCheck()
        if (check.error) {
            this.#note = { text: this.#translate(check.error, check.params), type: 'error' }
        } else if (check.sample) {
            this.#note = this.#describeReading({ status: 'ready', host, sample: check.sample }, host)
        }
        this.render()
    }

    /**
     * Use the same device readiness rules as the print check, without comparing the current project width.
     * @param {object} result Extension response
     * @param {string} host Requested printer
     * @returns {{text: string, type: 'error'|'success'}}
     */
    #describeReading(result, host) {
        const sample = result?.sample
        if (result?.status !== 'ready' || result.host !== host || !sample) {
            const keys = {
                unavailable: 'network.unavailable',
                unconfigured: 'network.unconfigured',
                denied: 'print.networkAccessDenied',
                busy: 'network.busy'
            }
            return { text: this.#translate(keys[result?.status] || 'network.failed', { host }), type: 'error' }
        }
        const issue = NetworkPrinterStatus.issue(sample)
        if (issue) {
            const key = issue === 'print.networkCheckFailed' ? 'network.failed' : issue
            return { text: this.#translate(key, { status: sample.display }), type: 'error' }
        }
        const text = this.#translate('network.measurement', {
            time: new Date(sample.htmlAt).toLocaleTimeString([], { hour12: false }),
            width: sample.width,
            display: sample.display,
            state: sample.state
        })
        return { text, type: 'success' }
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
            directHost.disabled = Boolean(this.#pending) && directHost.textContent.trim() === host
        }
        if (this.#els.networkCheck) {
            this.#els.networkCheck.disabled = !host || Boolean(this.#pending)
            this.#els.networkCheck.textContent = this.#translate(this.#pending === 'connection' ? 'network.checking' : 'network.check')
        }
        if (this.#els.networkStatus) {
            this.#els.networkStatus.disabled = !host || this.#pending === 'status'
            this.#els.networkStatus.textContent = this.#translate(this.#pending === 'status' ? 'network.reading' : 'network.status')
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
