// SPDX-FileCopyrightText: 2026 André Fiedler
// SPDX-License-Identifier: GPL-3.0-or-later

import { Device } from './Device.mjs'
import { PrinterWebStatus } from './toolkit/PrinterWebStatus.mjs'
import { WsdPrinterClient } from './toolkit/WsdPrinterClient.mjs'

/** One HTML read and, only on the expected model, one WS-Print query. */
export class Reader {
    /** Restrict network calls independently of message validation. */
    static async #request(host, url, init) {
        const base = `http://${host}:${Device.port}`
        const valid = url === base + '/general/status.html' && !init.method && !init.body
        const soap =
            url === base + '/WebServices/PrinterService' && init.method === 'POST' && init.body.includes('<wprt:GetPrinterElementsRequest>')
        if (!valid && !soap) {
            throw new Error('Unsupported request')
        }
        // The user may revoke the grant after the HTML request while the printer is still responding.
        if (soap && !(await chrome.permissions.contains(Device.permission(host)))) {
            throw new Error('Permission revoked')
        }
        const response = await fetch(url, {
            ...init,
            credentials: 'omit',
            redirect: 'error',
            cache: 'no-store',
            referrerPolicy: 'no-referrer'
        })
        if (!response.ok || !response.body) {
            throw new Error('No status')
        }
        const reader = response.body.getReader()
        const chunks = []
        let bytes = 0
        while (true) {
            const { done, value } = await reader.read()
            if (done) {
                break
            }
            bytes += value.byteLength
            if (bytes > 131072) {
                await reader.cancel()
                throw new Error('Response too large')
            }
            chunks.push(value)
        }
        return new Response(new Blob(chunks))
    }

    /** Return only selected printable fields. Never render HTML or XML as markup. */
    static #text(value) {
        return String(value || '')
            .replace(/[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]/g, ' ')
            .trim()
            .slice(0, 64)
    }

    /** Collect a fresh sample. Missing WSD data must not erase a valid HTML reading. */
    static async read(host) {
        if (!host || Device.host(host) !== host || !(await chrome.permissions.contains(Device.permission(host)))) {
            return { error: 'Keine Leseberechtigung für diese Adresse.' }
        }
        const options = { fetch: (url, init) => Reader.#request(host, url, init), timeoutMs: 3500 }
        const port = Device.port
        const startedAt = Date.now()
        let status
        try {
            status = await new PrinterWebStatus(options).read(host, { port })
        } catch {
            return { error: 'Keine lesbare Statusseite. Adresse und Verbindung prüfen.' }
        }
        if (!/^(?:Brother\s+)?PT-E550W$/i.test(status.name) || !status.deviceStatus) {
            return { error: 'Statusseite des PT-E550W nicht erkannt.' }
        }
        const htmlAt = Date.now()
        const width = status.mediaWidth
        const sample = {
            startedAt,
            htmlAt,
            display: Reader.#text(status.deviceStatus),
            level: ['ok', 'warning', 'error', 'etc'].includes(status.deviceStatusLevel) ? status.deviceStatusLevel : null,
            media: Reader.#text(status.mediaStatus),
            mediaName: Reader.#text(status.mediaName),
            width: !/^empty$/i.test(status.mediaStatus) && [3.5, 4, 6, 9, 12, 18, 24].includes(width) ? width : null,
            wsdAt: null,
            state: null,
            reason: null,
            queued: null
        }
        try {
            const wsd = await new WsdPrinterClient(options).readPrinter(host, { port })
            if (['Idle', 'Processing', 'Stopped'].includes(wsd.state)) {
                sample.wsdAt = Date.now()
                sample.state = wsd.state
                sample.reason = Reader.#text(wsd.stateReason)
                sample.queued = Number.isSafeInteger(wsd.queuedJobs) && wsd.queuedJobs >= 0 ? wsd.queuedJobs : null
            }
        } catch {
            // Keep unknown values explicit. No synthetic Idle or completion on timeout.
        }
        return { sample }
    }
}
