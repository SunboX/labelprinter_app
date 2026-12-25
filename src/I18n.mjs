// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Runtime localization helper with JSON translation bundles.
 */
export class I18n {
    static SUPPORTED_LOCALES = ['en', 'de']
    static STORAGE_KEY = 'labelprinter_app_locale'
    // The site build replaces these addresses with versioned copies.
    static #catalogUrls = Object.freeze({ en: './i18n/en.json', de: './i18n/de.json' })
    static #startedCatalogs = 'labelprinterCatalogs'

    #translations = {}
    #locale = 'en'
    #defaultLocale = 'en'
    #storageKey = I18n.STORAGE_KEY

    /**
     * @param {{ defaultLocale?: string, storageKey?: string }} [options={}]
     */
    constructor(options = {}) {
        this.#defaultLocale = I18n.#normalizeLocale(options.defaultLocale || 'en')
        this.#locale = this.#defaultLocale
        this.#storageKey = String(options.storageKey || this.#storageKey)
    }

    /**
     * Loads the catalog of the preferred locale and activates it.
     * @returns {Promise<void>}
     */
    async init() {
        const detectedLocale = I18n.detectPreferredLocale(this.#storageKey, this.#defaultLocale)
        try {
            await this.loadLocale(detectedLocale)
        } catch (error) {
            if (detectedLocale === this.#defaultLocale) throw error
            await this.loadLocale(this.#defaultLocale)
        }
        this.setLocale(detectedLocale, false)
    }

    /**
     * Loads one catalog unless it is available already.
     * @param {string} locale
     * @returns {Promise<void>}
     */
    async loadLocale(locale) {
        const normalizedLocale = I18n.#normalizeLocale(locale)
        if (this.#translations[normalizedLocale]) return
        this.#translations[normalizedLocale] = await I18n.startLoading(normalizedLocale)
    }

    /**
     * Loads the other catalogs, so a later language change does not wait for the network.
     * @returns {Promise<void>}
     */
    async loadRemainingLocales() {
        await Promise.all(I18n.SUPPORTED_LOCALES.map((locale) => this.loadLocale(locale)))
    }

    /**
     * Returns the active locale code.
     * @returns {string}
     */
    get locale() {
        return this.#locale
    }

    /**
     * Sets the active locale.
     * @param {string} locale
     * @param {boolean} [persist=true]
     */
    setLocale(locale, persist = true) {
        const normalizedLocale = I18n.#normalizeLocale(locale)
        this.#locale = this.#translations[normalizedLocale] ? normalizedLocale : this.#defaultLocale
        document.documentElement.lang = this.#locale
        if (persist) {
            window.localStorage.setItem(this.#storageKey, this.#locale)
        }
    }

    /**
     * Translates a key using the active locale with fallback.
     * @param {string} key
     * @param {Record<string, string | number>} [params={}]
     * @returns {string}
     */
    t(key, params = {}) {
        const rawValue =
            I18n.#lookup(this.#translations[this.#locale], key) ??
            I18n.#lookup(this.#translations[this.#defaultLocale], key) ??
            key
        if (typeof rawValue !== 'string') {
            return key
        }
        return rawValue.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (_full, name) => {
            if (!Object.hasOwn(params, name)) {
                return `{{${name}}}`
            }
            return String(params[name])
        })
    }

    /**
     * Applies i18n values to DOM nodes using data attributes.
     * @param {ParentNode} [root=document]
     */
    applyTranslations(root = document) {
        I18n.applyTexts(root, (key) => this.t(key))
    }

    /**
     * Writes texts into the nodes that name them. Unchanged nodes stay untouched, so the browser does not lay them out again.
     * @param {ParentNode} root
     * @param {(key: string) => string | undefined} translate
     */
    static applyTexts(root, translate) {
        /**
         * Visits every node with one of the i18n attributes that has a text.
         * @param {string} attribute
         * @param {(node: any, text: string) => void} write
         */
        const visit = (attribute, write) => {
            root.querySelectorAll(`[${attribute}]`).forEach((node) => {
                const key = node.getAttribute(attribute)
                const text = key ? translate(key) : undefined
                if (text !== undefined) write(node, text)
            })
        }
        visit('data-i18n', (node, text) => {
            if (node.textContent !== text) node.textContent = text
        })
        visit('data-i18n-placeholder', (node, text) => {
            if ('placeholder' in node && node.placeholder !== text) node.placeholder = text
        })
        visit('data-i18n-title', (node, text) => {
            if (node.title !== text) node.title = text
        })
        visit('data-i18n-aria-label', (node, text) => {
            if (node.getAttribute('aria-label') !== text) node.setAttribute('aria-label', text)
        })
    }

    /**
     * Loads one catalog. A request that the page has already started is continued instead of repeated.
     * @param {string} locale
     * @returns {Promise<Record<string, any>>}
     */
    static startLoading(locale) {
        const started = (globalThis[I18n.#startedCatalogs] ??= {})
        started[locale] ??= I18n.#fetchCatalog(locale)
        // The caller that needs the catalog handles the error, and the next attempt starts over.
        started[locale].catch(() => delete started[locale])
        return started[locale]
    }

    /**
     * Fetches one catalog.
     * @param {string} locale
     * @returns {Promise<Record<string, any>>}
     */
    static async #fetchCatalog(locale) {
        const response = await fetch(I18n.#catalogUrls[locale])
        if (!response.ok) {
            throw new Error(`Failed to load locale ${locale}: HTTP ${response.status}`)
        }
        const payload = await response.json()
        return payload && typeof payload === 'object' ? payload : {}
    }

    /**
     * Detects locale preference from URL, localStorage, or browser language.
     * @param {string} [storageKey]
     * @param {string} [defaultLocale='en']
     * @returns {string}
     */
    static detectPreferredLocale(storageKey = I18n.STORAGE_KEY, defaultLocale = 'en') {
        const urlLocale = new URLSearchParams(window.location.search).get('lang')
        return I18n.#normalizeLocale(urlLocale || window.localStorage.getItem(storageKey) || window.navigator.language || defaultLocale)
    }

    /**
     * Reads a nested translation key path from an object.
     * @param {object} source
     * @param {string} keyPath
     * @returns {unknown}
     */
    static #lookup(source, keyPath) {
        if (!source || typeof source !== 'object') return undefined
        return String(keyPath || '')
            .split('.')
            .reduce((current, segment) => {
                if (!current || typeof current !== 'object') return undefined
                return current[segment]
            }, source)
    }

    /**
     * Converts arbitrary locale strings to a supported `en`/`de` code.
     * @param {string} locale
     * @returns {string}
     */
    static #normalizeLocale(locale) {
        const normalized = String(locale || '')
            .toLowerCase()
            .replace('_', '-')
        if (normalized.startsWith('de')) return 'de'
        return 'en'
    }
}
