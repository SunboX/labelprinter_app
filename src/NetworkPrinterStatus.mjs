// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { WebNetworkBackend } from 'labelprinterkit-web/src/index.mjs'

// Derived from the public key in browser-extension/manifest.json, independent of the installation path.
const EXTENSION_ID = 'bogejcgjnnehogjlimalbnnckckflgak'
const TAPE_WIDTHS = new Set([3.5, 4, 6, 9, 12, 18, 24])

/** Ask the optional extension for a new measurement, never for a cached monitor value. */
export class NetworkPrinterStatus {
    #runtime
    #timeoutMs
    #wait

    /** @param {{runtime?: object, timeoutMs?: number, wait?: (ms: number) => Promise<void>}} [options] */
    constructor({
        runtime = globalThis.chrome?.runtime,
        timeoutMs = 8000,
        wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    } = {}) {
        this.#runtime = runtime
        this.#timeoutMs = timeoutMs
        this.#wait = wait
    }

    /** Check whether the app can reach the extension without contacting a printer. */
    get available() {
        return typeof this.#runtime?.sendMessage === 'function'
    }

    /** @param {string} host Check only the grant for this exact host. */
    async check(host) {
        return this.#request('check', host)
    }

    /**
     * HTML and WSD are sequential. A cover movement can occur between them.
     * Retry one inconsistent reading, never reuse the previous job's result.
     * @param {string} host
     */
    async read(host) {
        const first = await this.#request('read', host)
        if (first.status !== 'ready' || !NetworkPrinterStatus.#conflicting(first.sample)) {
            return first
        }
        await this.#wait(1000)
        const second = await this.#request('read', host)
        if (second.status !== 'ready' || NetworkPrinterStatus.#conflicting(second.sample)) {
            return { status: 'error' }
        }
        return second
    }

    /** @param {object} sample A door transition can briefly mix two different printer states. */
    static #conflicting(sample) {
        return (
            (sample.display === 'COVER OPEN' && sample.state === 'Idle') ||
            (sample.display === 'READY' && sample.state === 'Stopped' && sample.reason === 'DoorOpen')
        )
    }

    /**
     * Return a localized error key, or null if both channels confirm a usable tape and an idle printer.
     * In particular, a closed PT-E550W without a cassette still reports READY and Idle.
     * @param {object} sample
     * @returns {string|null}
     */
    static issue(sample) {
        if (!sample) {
            return 'print.networkCheckFailed'
        }
        if (sample.display === 'COVER OPEN' || sample.reason === 'DoorOpen') {
            return 'print.networkCoverOpen'
        }
        if (/^empty$/i.test(sample.media) || /^no tape$/i.test(sample.mediaName)) {
            return 'print.networkEmpty'
        }
        if (sample.state === 'Processing' || sample.queued > 0) {
            return 'print.networkBusy'
        }
        if (!sample.display || !sample.state || !sample.reason) {
            return 'print.networkCheckFailed'
        }
        if (sample.display !== 'READY' || sample.level !== 'ok' || sample.state !== 'Idle' || sample.reason !== 'None') {
            return 'print.networkNotReady'
        }
        if (
            !Number.isSafeInteger(sample.wsdAt) ||
            sample.queued !== 0 ||
            !/^not empty$/i.test(sample.media) ||
            !TAPE_WIDTHS.has(sample.width)
        ) {
            return 'print.networkCheckFailed'
        }
        return null
    }

    /**
     * Recheck the sample after waiting for the raw port.
     * @param {object} sample
     * @param {number} [now]
     * @returns {boolean}
     */
    static fresh(sample, now = Date.now()) {
        const { startedAt, htmlAt, wsdAt } = sample || {}
        return (
            Number.isSafeInteger(startedAt) &&
            Number.isSafeInteger(htmlAt) &&
            startedAt >= now - 5000 &&
            startedAt <= htmlAt &&
            htmlAt <= now &&
            (wsdAt === null || (Number.isSafeInteger(wsdAt) && htmlAt <= wsdAt && wsdAt <= now))
        )
    }

    /**
     * Chrome exposes runtime messaging to a site if any installed extension allows it.
     * A missing receiver means manual mode. A broken or stale reply must never authorize printing.
     * @param {'read'|'check'} action
     * @param {string} address
     */
    async #request(action, address) {
        if (!this.available) {
            return { status: 'unavailable' }
        }
        let timer
        try {
            const host = WebNetworkBackend.normalizeHost(address)
            // The extension only supports private IPv4 addresses and single-label mDNS names.
            // Keep normal DNS names in manual mode without passing them to the extension.
            if (!/^[a-z0-9-]+[.]local$/.test(host) && !/^(?:10[.]|192[.]168[.]|172[.](?:1[6-9]|2[0-9]|3[01])[.])[0-9.]+$/.test(host)) {
                return { status: 'unconfigured' }
            }
            const message = { type: 'labelprinter.status.v1', action, printer: 'E550W', host }
            const startedAt = Date.now()
            const timeout = new Promise((resolve) => {
                timer = setTimeout(() => resolve(null), this.#timeoutMs)
            })
            const reply = await Promise.race([this.#runtime.sendMessage(EXTENSION_ID, message), timeout])
            if (reply?.host !== host || !['ready', 'unconfigured', 'denied', 'busy', 'error'].includes(reply.status)) {
                return { status: 'error' }
            }
            if (action === 'read' && reply.status === 'ready') {
                if (!NetworkPrinterStatus.fresh(reply.sample) || reply.sample.startedAt < startedAt) {
                    return { status: 'error' }
                }
            }
            return reply
        } catch (error) {
            return { status: /receiving end does not exist/i.test(error?.message) ? 'unavailable' : 'error' }
        } finally {
            clearTimeout(timer)
        }
    }
}
