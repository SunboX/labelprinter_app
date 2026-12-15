// SPDX-FileCopyrightText: 2026 André Fiedler
// SPDX-License-Identifier: GPL-3.0-or-later

import { Device } from './Device.mjs'
import { PrinterAccess } from './PrinterAccess.mjs'

/** One monitor tab owns its observations. Nothing is sent to the website automatically. */
class Monitor {
    #log = []
    #busy = false
    #stop = false
    #host = document.getElementById('host')
    #enable = document.getElementById('enable')
    #automaticStatus = document.getElementById('automaticStatus')
    #notice = document.getElementById('notice')
    #watch = document.getElementById('watch')
    #rows = document.getElementById('samples')
    #save = document.getElementById('save')
    #read = document.getElementById('read')
    #forget = document.getElementById('forget')

    /** Bind only user-initiated measurements. */
    constructor() {
        document.getElementById('device').addEventListener('submit', (event) => {
            event.preventDefault()
            void this.#run(false)
        })
        this.#watch.addEventListener('click', () => {
            if (this.#busy) {
                this.#stop = true
                this.#watch.disabled = true
            } else {
                void this.#run(true)
            }
        })
        this.#enable.addEventListener('click', () => this.#configure(true))
        this.#forget.addEventListener('click', () => this.#configure(false))
        this.#save.addEventListener('click', () => this.#download())
        this.#host.addEventListener('input', () => this.#reset())
        chrome.permissions.onRemoved.addListener(() => {
            this.#stop = true
            void this.#refreshAccess()
        })
        chrome.storage.local.onChanged.addListener(() => this.#refreshAccess())
        void this.#refreshAccess(true)
    }

    /** Restore the saved target only on opening the monitor. Do not overwrite an address being edited. */
    async #refreshAccess(initial = false) {
        try {
            const current = await PrinterAccess.current()
            if (initial && current && !this.#host.value) {
                this.#host.value = current.host
            }
            if (current?.enabled) {
                this.#automaticStatus.textContent = 'Aktiv für ' + current.host + '. Du kannst diesen Tab schließen.'
            } else if (current) {
                this.#automaticStatus.textContent = 'Zugriff auf ' + current.host + ' entzogen. Bitte erneut aktivieren.'
            } else {
                this.#automaticStatus.textContent = 'Noch nicht aktiviert.'
            }
        } catch {
            this.#automaticStatus.textContent = 'Freigabe konnte nicht gelesen werden.'
        }
    }

    /** Lock target selection while changing grants or measuring. */
    #setBusy(busy) {
        this.#busy = busy
        this.#host.disabled = this.#read.disabled = this.#forget.disabled = this.#enable.disabled = this.#watch.disabled = busy
    }

    /** Validate the same target for both manual and automatic reads. */
    #target() {
        const host = Device.host(this.#host.value)
        if (!host) {
            this.#notice.textContent = 'Bitte eine private IPv4-Adresse oder einen .local-Namen eingeben.'
        }
        return host
    }

    /** Discard previous results when the printer selection changes. */
    #reset() {
        this.#log = []
        this.#rows.replaceChildren()
        this.#save.disabled = true
        this.#show(null)
        this.#notice.textContent = 'Der Browser fragt beim ersten Zugriff nach deiner Erlaubnis.'
    }

    /** Only explicit button clicks can grant or remove automatic access. */
    async #configure(enable) {
        const host = this.#target()
        if (this.#busy || !host) {
            return
        }
        this.#setBusy(true)
        try {
            if (enable) {
                const approved = await PrinterAccess.enable(host)
                this.#notice.textContent = approved ? 'Automatische Prüfung für ' + host + ' aktiviert.' : 'Zugriff nicht erteilt.'
            } else {
                this.#reset()
                const removed = await PrinterAccess.forget(host)
                this.#notice.textContent = removed ? 'Zugriff entfernt.' : 'Kein Zugriff für diese Adresse gespeichert.'
            }
        } catch {
            this.#notice.textContent = 'Berechtigung bitte in den Erweiterungseinstellungen prüfen.'
        } finally {
            await this.#refreshAccess()
            this.#setBusy(false)
        }
    }

    /** Publish the raw device reading, without deriving completion or a specific fault. */
    #show(sample) {
        const noTape = sample?.media === 'Empty' && sample.display === 'READY'
        const width = sample?.width ? String(sample.width).replace('.', ',') + ' mm' : noTape ? 'Kein Band' : '–'
        const display = [sample?.display, sample?.level].filter(Boolean).join(' · ') || '–'
        document.getElementById('width').textContent = width
        document.getElementById('display').textContent = display
        document.getElementById('wsd').textContent = sample?.state || '–'
        document.getElementById('reason').textContent = sample?.reason || '–'
        return { width, display }
    }

    /** Log failed requests as gaps and clear stale readings. */
    #record({ sample, error }) {
        const { width, display } = this.#show(sample)
        const time = new Date(sample?.htmlAt || Date.now())
        const row = document.createElement('tr')
        const text = time.toLocaleTimeString('de-DE', { hour12: false })
        for (const value of [text, width, error ? 'Lesefehler' : display, sample?.media, sample?.state, sample?.reason, sample?.queued]) {
            const cell = document.createElement('td')
            cell.textContent = value ?? '–'
            row.append(cell)
        }
        this.#rows.prepend(row)
        this.#log.push({ at: time.toISOString(), sample, error })
        if (this.#log.length > 300) {
            this.#log.shift()
            this.#rows.lastElementChild.remove()
        }
        this.#save.disabled = false
        this.#notice.textContent = error || 'Messung um ' + text + (sample?.state ? ' Uhr.' : ' Uhr. WSD nicht verfügbar.')
    }

    /** Request permission in the original click, then take serial samples for at most 30 seconds. */
    async #run(watch) {
        if (this.#busy) {
            return
        }
        const host = this.#target()
        if (!host) {
            return
        }
        this.#setBusy(true)
        this.#stop = false
        this.#notice.textContent = 'Zugriff wird geprüft …'
        try {
            if (!(await chrome.permissions.request(Device.permission(host)))) {
                this.#show(null)
                this.#notice.textContent = 'Zugriff nicht erteilt.'
                return
            }
            if (watch) {
                this.#watch.textContent = 'Beobachtung stoppen'
                this.#watch.disabled = false
            }
            this.#notice.textContent = 'Druckerstatus wird gelesen …'
            const end = Date.now() + 30000
            do {
                const start = Date.now()
                const reply = await chrome.runtime.sendMessage({ type: 'read', host })
                this.#record(reply)
                if (!watch || this.#stop || reply.error) {
                    break
                }
                const delay = Math.max(0, start + 1000 - Date.now())
                await new Promise((resolve) => setTimeout(resolve, delay))
            } while (!this.#stop && Date.now() < end)
            if (watch) {
                this.#notice.textContent = 'Beobachtung beendet. ' + this.#notice.textContent
            }
        } catch {
            this.#record({ error: 'Messung fehlgeschlagen. Berechtigung und Verbindung prüfen.' })
        } finally {
            this.#setBusy(false)
            this.#watch.textContent = '30 s beobachten'
        }
    }

    /** Save the current tab's last 300 measurements locally, without the entered address. */
    #download() {
        const link = document.createElement('a')
        const blob = new Blob([JSON.stringify(this.#log, null, 2)], { type: 'application/json' })
        link.href = URL.createObjectURL(blob)
        link.download = 'PT-E550W-' + Date.now() + '.json'
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 5000)
    }
}

new Monitor()
