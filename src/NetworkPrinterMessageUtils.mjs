// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

const ERROR_MESSAGE_KEYS = Object.freeze({
    INVALID_HOST: 'network.errorHostInvalid',
    ACCESS_BLOCKED: 'network.errorAccessBlocked',
    PRINTER_UNREACHABLE: 'network.errorPrinterUnreachable',
    UNEXPECTED_RESPONSE: 'network.errorNotPrintPort',
    CONNECTION_LOST: 'network.errorConnectionLost'
})

/**
 * Builds localized texts for network printer errors and connection checks.
 */
export class NetworkPrinterMessageUtils {
    /**
     * Returns true for errors raised by the toolkit's browser network backend.
     * @param {unknown} error
     * @returns {boolean}
     */
    static isNetworkError(error) {
        return error?.name === 'WebNetworkError' && typeof error?.code === 'string'
    }

    /**
     * Describes a network printing error in the user's language.
     * @param {{ code?: string, message?: string } | null | undefined} error
     * @param {(key: string, params?: Record<string, string | number>) => string} translate
     * @param {string} [host='']
     * @returns {string}
     */
    static describeError(error, translate, host = '') {
        const messageKey = ERROR_MESSAGE_KEYS[String(error?.code || '')]
        if (messageKey) {
            return translate(messageKey, { host })
        }
        return String(error?.message || '') || translate('print.failed')
    }

    /**
     * Describes the outcome of a connection check.
     * @param {{ reachable?: boolean, blocked?: boolean } | null | undefined} result
     * @param {(key: string, params?: Record<string, string | number>) => string} translate
     * @param {string} host
     * @returns {{ text: string, type: 'success' | 'error' }}
     */
    static describeProbe(result, translate, host) {
        if (result?.reachable) {
            return { text: translate('network.reachable', { host }), type: 'success' }
        }
        if (result?.blocked) {
            return { text: translate('network.errorAccessBlocked', { host }), type: 'error' }
        }
        return { text: translate('network.unreachable', { host }), type: 'error' }
    }
}
