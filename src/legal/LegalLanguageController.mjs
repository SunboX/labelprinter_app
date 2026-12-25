// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { I18n } from '../I18n.mjs'

/** Switches a legal page between German and English. Without scripts the page shows both. */
export class LegalLanguageController {
    static #appNames = { de: 'Labeldrucker App', en: 'Labelprinter App' }

    #document
    #window

    /**
     * @param {Document} [documentObject]
     * @param {Window} [windowObject]
     */
    constructor(documentObject = document, windowObject = window) {
        this.#document = documentObject
        this.#window = windowObject
    }

    /**
     * Connects the language buttons and shows the language from the address or the one of the editor.
     */
    initialize() {
        const controls = this.#document.querySelector('[data-legal-language-controls]')
        for (const button of controls.querySelectorAll('[data-legal-language]')) {
            button.addEventListener('click', () => this.select(button.dataset.legalLanguage))
        }
        const requested = this.#window.location.hash.slice(1)
        this.select(['de', 'en'].includes(requested) ? requested : I18n.detectPreferredLocale())
        controls.hidden = false
    }

    /**
     * Shows one language and keeps it for the links to the other legal pages.
     * @param {string} locale
     */
    select(locale) {
        for (const copy of this.#document.querySelectorAll('[data-legal-language-copy]')) {
            copy.hidden = copy.dataset.legalLanguageCopy !== locale
        }
        for (const button of this.#document.querySelectorAll('[data-legal-language]')) {
            button.setAttribute('aria-pressed', String(button.dataset.legalLanguage === locale))
        }
        for (const link of this.#document.querySelectorAll('a[data-legal-document]')) {
            link.hash = locale
        }
        const heading = this.#document.querySelector('[data-legal-title]')
        heading.textContent = locale === 'de' ? heading.dataset.titleDe : heading.dataset.titleEn
        this.#document.title = `${heading.textContent} | ${LegalLanguageController.#appNames[locale]}`
        this.#document.documentElement.lang = locale
    }
}
