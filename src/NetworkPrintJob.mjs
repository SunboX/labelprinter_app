// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { WebNetworkBackend } from 'labelprinterkit-web/src/index.mjs'
import { NetworkPrinterStatus } from './NetworkPrinterStatus.mjs'
import { NetworkPrinterMessageUtils } from './NetworkPrinterMessageUtils.mjs'

/** One immutable network destination and one preflight per job, including batch jobs. */
export class NetworkPrintJob {
    #host
    #model
    #status
    #settingsUnchanged
    #onNetworkCheck
    #translate
    #setStatus
    #confirm
    #preferences
    #Backend
    #fetch

    /**
     * @param {object} options Dependencies shared with the print controller.
     * @param {string} host Address captured before rendering.
     * @param {string} model Selected printer ID.
     * @param {() => boolean} settingsUnchanged Check the current selection after asynchronous operations.
     */
    constructor(options, host, model, settingsUnchanged) {
        this.#host = host
        this.#model = model
        this.#status = options.networkStatus
        this.#onNetworkCheck = options.onNetworkCheck
        this.#settingsUnchanged = settingsUnchanged
        this.#translate = options.translate
        this.#setStatus = options.setStatus
        this.#confirm = options.confirm
        this.#preferences = options.networkPreferences
        this.#Backend = options.networkBackendClass
        this.#fetch = options.networkFetch || globalThis.fetch?.bind(globalThis)
    }

    /**
     * Do not assume a remembered width is still loaded on a PT-E550W.
     * Preserve the existing first-job / changed-width prompt for other models.
     * @param {object} media
     * @returns {boolean}
     */
    #manual(media) {
        const host = this.#host
        const remembered = this.#preferences.read()
        const lastWidth = remembered.host === host ? remembered.tapeWidth : 0
        if (lastWidth === media.width && this.#model !== 'E550W') {
            return true
        }
        const params = { host, width: NetworkPrintJob.#width(media.width), lastWidth: NetworkPrintJob.#width(lastWidth) }
        const key =
            lastWidth === media.width
                ? 'print.networkManualConfirm'
                : lastWidth
                  ? 'print.networkTapeConfirmChanged'
                  : 'print.networkTapeConfirmFirst'
        return this.#confirm(this.#translate(key, params))
    }

    /** @param {number} width The toolkit encodes 3.5 mm tape as 4. */
    static #width(width) {
        return width === 4 ? '3.5' : String(width)
    }

    /**
     * A failed live check must never fall back to the last job's width.
     * @param {object} media
     * @param {boolean} refreshing True if the first measurement expired in the queue.
     */
    async #preflight(media, refreshing) {
        if (this.#model !== 'E550W') {
            return { manual: true }
        }
        if (this.#status.available !== false) {
            this.#setStatus(this.#translate('print.networkChecking', { host: this.#host }), 'info')
        }
        const reply = await this.#status.read(this.#host)
        if (!refreshing && (reply.status === 'unavailable' || reply.status === 'unconfigured')) {
            return { manual: true }
        }
        if (reply.status === 'denied') {
            return { error: 'print.networkAccessDenied' }
        }
        if (reply.status === 'busy') {
            return { error: 'network.busy' }
        }
        const sample = reply.sample
        if (reply.status !== 'ready' || reply.host !== WebNetworkBackend.normalizeHost(this.#host) || !NetworkPrinterStatus.fresh(sample)) {
            return { error: 'print.networkCheckFailed' }
        }
        const error = NetworkPrinterStatus.issue(sample)
        if (error) {
            return { error, params: { status: sample.display } }
        }
        const loaded = NetworkPrintJob.#width(sample.width)
        const expected = NetworkPrintJob.#width(media.width)
        if (loaded !== expected) {
            return { error: 'print.networkMismatch', params: { loaded, expected } }
        }
        return { sample }
    }

    /**
     * The toolkit queues raw jobs per host and may wait for a browser permission dialog.
     * At dispatch time reject expired readings BEFORE invoking fetch. Only this local
     * rejection is retryable. Never repeat a request that could have reached the printer.
     * @param {Function} Printer
     * @param {object} job
     * @param {number} count
     */
    async send(Printer, job, count) {
        const host = this.#host
        if (!host) {
            this.#setStatus(this.#translate('print.networkHostMissing'), 'error')
            return
        }
        for (let attempt = 0; attempt < 2; attempt++) {
            const check = await this.#preflight(job.media, attempt > 0)
            if (!this.#settingsUnchanged()) {
                this.#setStatus(this.#translate('print.networkChanged'), 'error')
                return
            }
            if (this.#model === 'E550W') {
                this.#onNetworkCheck?.(host, check)
            }
            if (check.error) {
                this.#setStatus(this.#translate(check.error, check.params), 'error')
                return
            }
            if (check.manual && !this.#manual(job.media)) {
                this.#setStatus(this.#translate('print.networkTapeCanceled'), 'info')
                return
            }
            let prevented = null
            const backend = new this.#Backend({
                host,
                // The toolkit starts its acceptance timer when this function returns a promise.
                // Keep the measurements outside that window so a slow read cannot count as a sent job.
                fetch: (url, init) => {
                    if (init.method === 'POST') {
                        if (!this.#settingsUnchanged()) {
                            prevented = 'print.networkChanged'
                        } else if (check.sample && !NetworkPrinterStatus.fresh(check.sample)) {
                            prevented = 'print.networkCheckFailed'
                        }
                        if (prevented) {
                            return Promise.reject(new Error(prevented))
                        }
                    }
                    return this.#fetch(url, init)
                },
                onDeliveryError: (error) => this.#setStatus(NetworkPrinterMessageUtils.describeError(error, this.#translate, host), 'error')
            })
            this.#setStatus(this.#translate('print.networkSending', { host }), 'info')
            try {
                await new Printer(backend).print(job)
            } catch (error) {
                if (!prevented) {
                    throw error
                }
                if (attempt === 0 && prevented === 'print.networkCheckFailed') {
                    continue
                }
                this.#onNetworkCheck?.(host, { error: prevented })
                this.#setStatus(this.#translate(prevented), 'error')
                return
            }
            this.#preferences.setTapeWidth(host, job.media.width)
            const params = { host, width: NetworkPrintJob.#width(job.media.width), count }
            this.#setStatus(this.#translate(count > 1 ? 'print.networkSentMany' : 'print.networkSentSingle', params), 'success')
            return
        }
    }
}
