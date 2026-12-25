// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { I18n } from './I18n.mjs'

/**
 * Runs in the head of the published page, long before the app modules arrive.
 * Visitors see the page in their language from the first paint on instead of a change from English.
 */
export class PageBoot {
    /**
     * Requests the catalog of the visitor's language and prepares the translation of the static page.
     * @param {Record<string, Record<string, string>>} pageTexts Texts of the static page by locale. The page itself is English.
     * @param {any} [runtime=globalThis]
     */
    static start(pageTexts, runtime = globalThis) {
        const locale = I18n.detectPreferredLocale()
        I18n.startLoading(locale)
        const texts = pageTexts[locale]
        if (!texts) return
        const { document } = runtime
        const root = document.documentElement
        root.lang = locale
        // A slow connection would otherwise show the first part of the page in English.
        root.style.visibility = 'hidden'
        /** The page calls this once its last element exists. */
        runtime.translatePage = () => {
            I18n.applyTexts(document, (key) => texts[key])
            const localeSelect = document.querySelector('[data-locale-select]')
            if (localeSelect) localeSelect.value = locale
            root.style.visibility = ''
        }
    }
}
