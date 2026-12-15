// SPDX-FileCopyrightText: 2026 André Fiedler
// SPDX-License-Identifier: GPL-3.0-or-later

import { Device } from './Device.mjs'
import { PrinterAccess } from './PrinterAccess.mjs'
import { Reader } from './Reader.mjs'

// Chrome's externally_connectable match patterns do not restrict local development ports.
const appOrigins = new Set(['https://labelprinter.app', 'https://www.labelprinter.app', 'http://localhost:3000', 'http://127.0.0.1:3000'])

/** Route only fresh, read-only status requests to the user-selected printer. */
class Worker {
    static #busy = false

    /** Web pages can query an existing grant, never change the address or grant permission. */
    static #accepts(message, sender) {
        return (
            !sender.id &&
            sender.frameId === 0 &&
            appOrigins.has(sender.origin) &&
            (sender.url === undefined || sender.url.startsWith(sender.origin + '/')) &&
            message?.type === 'labelprinter.status.v1' &&
            message.printer === 'E550W' &&
            (message.action === 'check' || message.action === 'read') &&
            Boolean(message.host) &&
            message.host === Device.host(message.host)
        )
    }

    /** Only return the address supplied by the caller, even when a different printer is configured. */
    static async #permission(host) {
        const current = await PrinterAccess.current()
        if (current?.host !== host) {
            return 'unconfigured'
        }
        return current.enabled ? 'ready' : 'denied'
    }

    /** A request in progress belongs to its caller. Do not share it with a later print. */
    static async #read(host) {
        if (Worker.#busy) {
            return { busy: true, error: 'Eine Messung läuft bereits. Bitte erneut versuchen.' }
        }
        Worker.#busy = true
        try {
            return await Reader.read(host)
        } finally {
            Worker.#busy = false
        }
    }

    /** Both the permission check and reading use the same validated, immutable target. */
    static async #handle({ action, host }) {
        const status = await Worker.#permission(host)
        if (action === 'check' || status !== 'ready') {
            return { status, host }
        }
        const { busy, sample } = await Worker.#read(host)
        if (busy) {
            return { status: 'busy', host }
        }
        // The user can revoke access or change printers during the two HTTP requests.
        const finalStatus = await Worker.#permission(host)
        if (finalStatus !== 'ready') {
            return { status: finalStatus, host }
        }
        return sample ? { status: 'ready', host, sample } : { status: 'error', host }
    }

    /** Bind all listeners synchronously when the MV3 worker starts. */
    static register() {
        chrome.action.onClicked.addListener(async () => {
            await chrome.tabs.create({ url: chrome.runtime.getURL('monitor.html') })
        })
        chrome.permissions.onRemoved.addListener(PrinterAccess.onPermissionRemoved)

        chrome.runtime.onMessage.addListener((message, sender, respond) => {
            if (
                sender.id !== chrome.runtime.id ||
                sender.url !== chrome.runtime.getURL('monitor.html') ||
                sender.frameId !== 0 ||
                message?.type !== 'read'
            ) {
                return false
            }
            void (async () => {
                try {
                    respond(await Worker.#read(message.host))
                } catch {
                    respond({ error: 'Messung fehlgeschlagen.' })
                }
            })()
            return true
        })

        chrome.runtime.onMessageExternal.addListener((message, sender, respond) => {
            if (!Worker.#accepts(message, sender)) {
                return false
            }
            void (async () => {
                try {
                    respond(await Worker.#handle(message))
                } catch {
                    respond({ status: 'error', host: message.host })
                }
            })()
            return true
        })
    }
}

Worker.register()
