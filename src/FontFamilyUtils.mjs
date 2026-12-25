// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Utilities for resolving font-family options for text items.
 */
export class FontFamilyUtils {
    static #fallbackFontFamilies = [
        'Barlow',
        'Arial',
        'Verdana',
        'Tahoma',
        'Trebuchet MS',
        'Helvetica',
        'Times New Roman',
        'Georgia',
        'Courier New',
        'Consolas',
        'Monaco',
        'serif',
        'sans-serif',
        'monospace'
    ]
    static #googleFontLinksStorageKey = 'labelprinter-app.google-font-links.v1'

    /**
     * Returns default fallback font families.
     * @returns {string[]}
     */
    static getFallbackFontFamilies() {
        return [...FontFamilyUtils.#fallbackFontFamilies]
    }

    /**
     * Returns the localStorage key used for persisted Google font links.
     * @returns {string}
     */
    static get GOOGLE_FONT_LINKS_STORAGE_KEY() {
        return FontFamilyUtils.#googleFontLinksStorageKey
    }

    /**
     * Returns a family name for use in a CSS font value.
     * Names such as “Press Start 2P” are only valid in quotes. Without them a canvas keeps its previous font.
     * @param {string | null | undefined} family
     * @returns {string}
     */
    static toCssName(family) {
        const name = String(family || 'sans-serif')
        const isValue = /^[a-z][\w-]*( [a-z][\w-]*)*$/i.test(name) || /[,"']/.test(name)
        return isValue ? name : JSON.stringify(name)
    }

    /**
     * Normalizes and de-duplicates Google Fonts URLs.
     * @param {unknown[]} urls
     * @returns {string[]}
     */
    static normalizeGoogleFontLinks(urls) {
        const links = []
        const seen = new Set()
        if (!Array.isArray(urls)) return links
        urls.forEach((url) => {
            const text = String(url || '').trim()
            if (!text || seen.has(text)) return
            seen.add(text)
            links.push(text)
        })
        return links
    }

    /**
     * Parses a raw persisted Google font links payload.
     * Accepts either a JSON string array or a direct array value.
     * @param {string | unknown[] | null | undefined} rawValue
     * @returns {string[]}
     */
    static parsePersistedGoogleFontLinks(rawValue) {
        if (rawValue === null || rawValue === undefined) return []
        let parsedValue = rawValue
        if (typeof rawValue === 'string') {
            try {
                parsedValue = JSON.parse(rawValue)
            } catch (_error) {
                return []
            }
        }
        return FontFamilyUtils.normalizeGoogleFontLinks(Array.isArray(parsedValue) ? parsedValue : [])
    }

    /**
     * Normalizes, de-duplicates, and sorts font family names.
     * @param {unknown[]} fontFamilies
     * @param {string} [preferredFamily='']
     * @returns {string[]}
     */
    static normalizeFontFamilies(fontFamilies, preferredFamily = '') {
        const unique = new Map()
        if (Array.isArray(fontFamilies)) {
            fontFamilies.forEach((family) => {
                const normalized = String(family || '').trim()
                if (!normalized) return
                const key = normalized.toLocaleLowerCase()
                if (unique.has(key)) return
                unique.set(key, normalized)
            })
        }

        const names = Array.from(unique.values()).sort((a, b) => a.localeCompare(b))
        const preferred = String(preferredFamily || '').trim()
        if (!preferred) {
            return names
        }

        const preferredKey = preferred.toLocaleLowerCase()
        const existingIndex = names.findIndex((name) => name.toLocaleLowerCase() === preferredKey)
        if (existingIndex >= 0) {
            names.splice(existingIndex, 1)
            names.unshift(preferred)
            return names
        }
        names.unshift(preferred)
        return names
    }

    /**
     * Extracts a URL-like value from a raw Google Fonts input.
     * Supports plain URLs, `<link ... href="...">`, and `@import url(...)` snippets.
     * @param {string} input
     * @returns {string}
     */
    static extractGoogleFontUrlInput(input) {
        const raw = String(input || '').trim()
        if (!raw) return ''

        const linkMatch = /href\s*=\s*['"]([^'"]+)['"]/i.exec(raw)
        if (linkMatch?.[1]) {
            return linkMatch[1].trim()
        }

        const importMatch = /@import\s+url\((['"]?)([^'")]+)\1\)/i.exec(raw)
        if (importMatch?.[2]) {
            return importMatch[2].trim()
        }

        return raw
    }

    /**
     * Validates and resolves a Google Fonts stylesheet URL.
     * @param {string} input
     * @param {{ href?: string }} [baseLocation=globalThis.location]
     * @returns {string}
     */
    static resolveGoogleFontStylesheetUrl(input, baseLocation = globalThis.location) {
        const extracted = FontFamilyUtils.extractGoogleFontUrlInput(input)
        if (!extracted) {
            throw new Error('Please provide a Google Fonts URL.')
        }

        let url
        try {
            url = new URL(extracted, baseLocation?.href)
        } catch (_err) {
            throw new Error('Invalid URL format.')
        }

        if (url.host !== 'fonts.googleapis.com') {
            throw new Error('Only fonts.googleapis.com links are supported.')
        }
        if (!url.pathname.startsWith('/css')) {
            throw new Error('Google Fonts CSS links must use /css or /css2.')
        }
        if (!url.searchParams.getAll('family').length) {
            throw new Error('Google Fonts URL must contain at least one family parameter.')
        }

        return url.toString()
    }

    /**
     * Extracts font family names from a Google Fonts stylesheet URL.
     * @param {string} urlString
     * @returns {string[]}
     */
    static parseGoogleFontFamiliesFromUrl(urlString) {
        let url
        try {
            url = new URL(String(urlString || ''))
        } catch (_err) {
            return []
        }

        const familyValues = url.searchParams.getAll('family')
        const families = []
        familyValues.forEach((value) => {
            String(value || '')
                .split('|')
                .forEach((segment) => {
                    const cleaned = segment.split(':')[0].replaceAll('+', ' ').trim()
                    if (!cleaned) return
                    families.push(cleaned)
                })
        })

        return FontFamilyUtils.normalizeFontFamilies(families)
    }

    /**
     * Returns an existing loaded Google font link if present.
     * @param {Document} targetDocument
     * @param {string} url
     * @returns {HTMLLinkElement | null}
     */
    static #findExistingGoogleFontLink(targetDocument, url) {
        if (!targetDocument) return null
        const links = Array.from(targetDocument.querySelectorAll('link[data-google-font-url]'))
        return links.find((link) => link.dataset.googleFontUrl === url) || null
    }

    /**
     * Waits for a stylesheet link to finish loading.
     * @param {HTMLLinkElement} link
     * @param {number} timeoutMs
     * @returns {Promise<void>}
     */
    static #waitForStylesheetLoad(link, timeoutMs) {
        return new Promise((resolve, reject) => {
            if (link.dataset.googleFontReady === 'true' || link.sheet) {
                resolve()
                return
            }

            /** Release both event listeners and the pending timeout. */
            const cleanup = () => {
                clearTimeout(timer)
                link.removeEventListener('load', onLoad)
                link.removeEventListener('error', onError)
            }
            /** Keep successful stylesheets available to subsequent imports. */
            const onLoad = () => {
                cleanup()
                link.dataset.googleFontReady = 'true'
                resolve()
            }
            /** A failed link will never fire another load event on retry. */
            const onError = () => {
                cleanup()
                link.remove()
                reject(new Error('Failed to load Google Font stylesheet.'))
            }

            const timer = setTimeout(onError, timeoutMs)
            link.addEventListener('load', onLoad)
            link.addEventListener('error', onError)
        })
    }

    /**
     * Loads a Google Fonts stylesheet into the document.
     * @param {string} input
     * @param {Document} [targetDocument=globalThis.document]
     * @param {{ href?: string }} [baseLocation=globalThis.location]
     * @param {number} [timeoutMs=15000] Maximum wait for the stylesheet.
     * @returns {Promise<{ url: string, families: string[], alreadyLoaded: boolean }>}
     */
    static async loadGoogleFontLink(input, targetDocument = globalThis.document, baseLocation = globalThis.location, timeoutMs = 15000) {
        if (!targetDocument?.head) {
            throw new Error('Document head is not available.')
        }

        const url = FontFamilyUtils.resolveGoogleFontStylesheetUrl(input, baseLocation)
        const families = FontFamilyUtils.parseGoogleFontFamiliesFromUrl(url)
        if (!families.length) {
            throw new Error('Could not read any font family from the URL.')
        }

        const existingLink = FontFamilyUtils.#findExistingGoogleFontLink(targetDocument, url)
        if (existingLink) {
            await FontFamilyUtils.#waitForStylesheetLoad(existingLink, timeoutMs)
            return { url, families, alreadyLoaded: true }
        }

        const link = targetDocument.createElement('link')
        link.rel = 'stylesheet'
        link.href = url
        link.dataset.googleFontUrl = url
        const loading = FontFamilyUtils.#waitForStylesheetLoad(link, timeoutMs)
        targetDocument.head.appendChild(link)
        await loading
        return { url, families, alreadyLoaded: false }
    }

    /**
     * Loads installed font families from the browser when supported.
     * Falls back to a curated list when local font access is unavailable.
     * @param {{ queryLocalFonts?: () => Promise<Array<{ family?: string }>> }} [targetWindow=globalThis]
     * @returns {Promise<string[]>}
     */
    static async listInstalledFontFamilies(targetWindow = globalThis) {
        const fallback = FontFamilyUtils.getFallbackFontFamilies()
        if (!targetWindow || typeof targetWindow.queryLocalFonts !== 'function') {
            return fallback
        }

        try {
            const localFonts = await targetWindow.queryLocalFonts()
            const families = FontFamilyUtils.normalizeFontFamilies(localFonts.map((font) => font?.family))
            return families.length ? families : fallback
        } catch (_err) {
            return fallback
        }
    }
}
