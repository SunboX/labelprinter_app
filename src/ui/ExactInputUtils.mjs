// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Prepares text fields whose content is read by a machine, such as codes, names of parameters and addresses.
 */
export class ExactInputUtils {
    /**
     * Phones capitalize the first letter, replace words and curl quotation marks while someone types.
     * In a barcode that would be different data without anybody noticing.
     * @template {HTMLInputElement} T
     * @param {T} input
     * @returns {T}
     */
    static keepAsTyped(input) {
        input.setAttribute('autocapitalize', 'off')
        input.setAttribute('autocorrect', 'off')
        input.setAttribute('spellcheck', 'false')
        return input
    }
}
