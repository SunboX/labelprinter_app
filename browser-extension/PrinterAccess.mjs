// SPDX-FileCopyrightText: 2026 André Fiedler
// SPDX-License-Identifier: GPL-3.0-or-later

import { Device } from './Device.mjs'

/** One explicit automatic grant, separate from permissions for manual measurements. */
export class PrinterAccess {
    /** Read the configuration after each worker wakeup. A browser grant alone never enables the app. */
    static async current() {
        const { automaticPrinter } = await chrome.storage.local.get('automaticPrinter')
        const host = Device.host(automaticPrinter?.host)
        if (!host) {
            return null
        }
        const enabled = automaticPrinter.enabled === true && (await chrome.permissions.contains(Device.permission(host)))
        return { host, enabled }
    }

    /** Called only by the monitor's activation button, directly in the user gesture. */
    static async enable(host) {
        if (!(await chrome.permissions.request(Device.permission(host)))) {
            return false
        }
        const previous = await PrinterAccess.current()
        await chrome.storage.local.set({ automaticPrinter: { host, enabled: true } })
        if (previous && previous.host !== host) {
            await chrome.permissions.remove(Device.permission(previous.host))
        }
        return true
    }

    /** Revoke the selected address, including any opt-in, before releasing the browser permission. */
    static async forget(host) {
        const current = await PrinterAccess.current()
        if (current?.host === host) {
            await chrome.storage.local.remove('automaticPrinter')
        }
        const removed = await chrome.permissions.remove(Device.permission(host))
        return removed || current?.host === host
    }

    /** A later manual measurement must not silently restore an externally revoked grant. */
    static async onPermissionRemoved() {
        const current = await PrinterAccess.current()
        if (current && !current.enabled) {
            await chrome.storage.local.set({ automaticPrinter: current })
        }
    }
}
