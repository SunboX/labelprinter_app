// SPDX-FileCopyrightText: 2026 André Fiedler
// SPDX-License-Identifier: GPL-3.0-or-later

/** Validate all device input in both the monitor and the service worker. */
export class Device {
    static port = 80

    /** Accept only an unambiguous private IPv4 address or one local mDNS label. */
    static host(input) {
        if (typeof input !== 'string') {
            return null
        }
        const value = input.trim().toLowerCase()
        if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.local$/.test(value)) {
            return value
        }
        const parts = value.split('.')
        if (parts.length !== 4 || !parts.every((part) => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)) {
            return null
        }
        const [a, b] = parts.map(Number)
        const privateRange = a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
        return privateRange ? value : null
    }

    /** The path of a Chromium host permission is ignored. Restrict paths in the worker. */
    static permission(host) {
        if (!host || Device.host(host) !== host) {
            throw new TypeError('Ungültige Adresse')
        }
        return { origins: [`http://${host}:${Device.port}/*`] }
    }
}
