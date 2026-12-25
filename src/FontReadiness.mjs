// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { FontFamilyUtils } from './FontFamilyUtils.mjs'
import { ParameterTemplateUtils } from './ParameterTemplateUtils.mjs'

/**
 * Makes sure that label texts are drawn with the font they name.
 * A canvas uses a substitute while a web font is still loading and never repaints by itself.
 */
export class FontReadiness {
    /**
     * Lists the font and the final text of every text object.
     * @param {Array<Record<string, any>> | undefined} items
     * @param {Record<string, string>} [parameterValues={}]
     * @returns {Array<{ font: string, text: string }>}
     */
    static collectUsages(items, parameterValues = {}) {
        return FontReadiness.#textItems(items).map((item) => ({
            font: `${item.textItalic ? 'italic ' : ''}${item.textBold ? '700 ' : ''}16px ${FontFamilyUtils.toCssName(item.fontFamily)}`,
            // The text matters: large web fonts are split into files by character range.
            text: ParameterTemplateUtils.resolveTemplateString(item.text || '', parameterValues)
        }))
    }

    /**
     * Returns the usages whose web font is known but not loaded yet.
     * @param {Array<{ font: string, text: string }>} usages
     * @param {FontFaceSet | undefined} [fontSet]
     * @returns {Array<{ font: string, text: string }>}
     */
    static findMissing(usages, fontSet = globalThis.document?.fonts) {
        if (typeof fontSet?.check !== 'function') return []
        return usages.filter(({ font, text }) => {
            try {
                return !fontSet.check(font, text)
            } catch {
                // A canvas ignores an invalid font name as well.
                return false
            }
        })
    }

    /**
     * Loads the missing fonts of the given usages.
     * @param {Array<{ font: string, text: string }>} usages
     * @param {number} [timeoutMs] Longest wait. A printer Wi-Fi without internet access may never answer.
     * @param {FontFaceSet | undefined} [fontSet]
     * @returns {Promise<boolean>} Whether at least one of the missing fonts has arrived.
     */
    static async load(usages, timeoutMs, fontSet = globalThis.document?.fonts) {
        const missing = FontReadiness.findMissing(usages, fontSet)
        if (!missing.length) return false
        const loading = [Promise.allSettled(missing.map(({ font, text }) => fontSet.load(font, text)))]
        let timer
        if (timeoutMs) {
            loading.push(new Promise((resolve) => (timer = setTimeout(resolve, timeoutMs))))
        }
        await Promise.race(loading)
        clearTimeout(timer)
        return FontReadiness.findMissing(missing, fontSet).length < missing.length
    }

    /**
     * Returns whether a text uses a font that only this page knows. A worker would draw it with a substitute.
     * @param {Array<Record<string, any>> | undefined} items
     * @param {Iterable<{ family: string }> | undefined} [fontSet]
     * @returns {boolean}
     */
    static usesWebFont(items, fontSet = globalThis.document?.fonts) {
        const normalize = (family) =>
            String(family || '')
                .replace(/["']/g, '')
                .trim()
                .toLowerCase()
        const webFonts = new Set(Array.from(fontSet || [], (fontFace) => normalize(fontFace.family)))
        return FontReadiness.#textItems(items).some((item) => webFonts.has(normalize(item.fontFamily)))
    }

    /**
     * Returns the text objects.
     * @param {Array<Record<string, any>> | undefined} items
     * @returns {Array<Record<string, any>>}
     */
    static #textItems(items) {
        return Array.isArray(items) ? items.filter((item) => item?.type === 'text') : []
    }
}
