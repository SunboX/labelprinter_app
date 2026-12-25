// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { readFile } from 'node:fs/promises'
import { LegalDocuments } from '../src/legal/LegalDocuments.mjs'

const sellerUrl = new URL('../src/legal/seller.json', import.meta.url)

/** Builds the pages with the legal texts. They need neither the editor nor scripts to be readable. */
export class LegalPages {
    /**
     * Builds all pages.
     * @returns {Promise<Map<string, string>>} HTML by address, for example “/privacy.html”.
     */
    static async build() {
        const seller = JSON.parse(await readFile(sellerUrl, 'utf8'))
        return new Map(LegalDocuments.all().map((legal) => [`/${legal.slug}.html`, LegalPages.render(legal, seller)]))
    }

    /**
     * Builds one page with both languages.
     * @param {{ slug: string, title: { de: string, en: string }, de: string, en: string }} legal
     * @param {Record<string, any>} seller
     * @returns {string}
     */
    static render(legal, seller) {
        const { slug, title } = legal
        const day = LegalDocuments.UPDATED.split('-').reverse().join('.')
        return `<!DOCTYPE html>
<html lang="de">
    <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta name="description" content="${title.de} / ${title.en}: Labelprinter App, ${LegalPages.#escape(seller.legalName)}" />
        <meta name="theme-color" content="#111217" />
        <title>${title.de} / ${title.en} | Labelprinter App</title>
        <link rel="canonical" href="https://labelprinter.app/${slug}.html" />
        <link rel="icon" type="image/svg+xml" href="/assets/labelprinter-icon.svg" />
        <link rel="stylesheet" href="/styles/legal-page.css" />
    </head>
    <body>
        <header class="topbar">
            <a class="brand" href="/">
                <img class="brand-mark" src="/assets/labelprinter-icon.svg" alt="" />
                <span class="brand-name">${LegalPages.#bilingual({ de: 'Labeldrucker App', en: 'Labelprinter App' })}</span>
            </a>
            <div class="toolbar-group" role="group" aria-label="Sprache / Language" data-legal-language-controls hidden>
                <button class="ghost" type="button" lang="de" data-legal-language="de">Deutsch</button>
                <button class="ghost" type="button" lang="en" data-legal-language="en">English</button>
            </div>
        </header>
        <main class="legal-text">
            <h1 data-legal-title data-title-de="${title.de}" data-title-en="${title.en}">${title.de} / ${title.en}</h1>
            <p class="muted small">Stand / Updated: <time datetime="${LegalDocuments.UPDATED}">${day}</time></p>
            <section lang="de" aria-label="Deutsch" data-legal-language-copy="de">
${LegalPages.#fill(legal, seller, 'de')}
            </section>
            <section lang="en" aria-label="English" data-legal-language-copy="en">
${LegalPages.#fill(legal, seller, 'en')}
            </section>
        </main>
        <footer class="page-footer">
            <nav class="legal-links" aria-label="Rechtliches / Legal information">
${LegalPages.#navigation(slug)}
                <a href="/">${LegalPages.#bilingual({ de: 'Zur App', en: 'Back to the app' })}</a>
            </nav>
        </footer>
        <script type="module" src="/legal/page.mjs"></script>
    </body>
</html>
`
    }

    /**
     * Returns the links to all legal pages.
     * @param {string} currentSlug
     * @returns {string}
     */
    static #navigation(currentSlug) {
        return LegalDocuments.all()
            .map(({ slug, title }) => {
                const current = slug === currentSlug ? ' aria-current="page"' : ''
                return `                <a href="/${slug}.html" data-legal-document${current}>${LegalPages.#bilingual(title)}</a>`
            })
            .join('\n')
    }

    /**
     * Returns a label in both languages. The script of the page hides one of them.
     * @param {{ de: string, en: string }} label
     * @returns {string}
     */
    static #bilingual({ de, en }) {
        return `<span lang="de" data-legal-language-copy="de">${de}</span> <span lang="en" data-legal-language-copy="en">${en}</span>`
    }

    /**
     * Completes a text with the address of the operator and marks its links to other legal pages.
     * @param {{ slug: string, de: string, en: string }} legal
     * @param {Record<string, any>} seller
     * @param {'de' | 'en'} locale
     * @returns {string}
     */
    static #fill(legal, seller, locale) {
        const slugs = LegalDocuments.all().map(({ slug }) => slug)
        return legal[locale]
            .replaceAll('{{seller}}', LegalPages.#contact(seller, locale, legal.slug === 'impressum'))
            .replace(new RegExp(`<a href="(/(?:${slugs.join('|')})\\.html)"`, 'g'), '<a href="$1" data-legal-document')
    }

    /**
     * Returns the address block. The VAT ID only belongs in the legal notice.
     * @param {Record<string, any>} seller
     * @param {'de' | 'en'} locale
     * @param {boolean} withVatId
     * @returns {string}
     */
    static #contact(seller, locale, withVatId) {
        const { street, postalCode, city } = seller.address
        const text = LegalPages.#escape
        const lines = [
            `<strong>${text(seller.legalName)} – ${text(seller.businessName)}</strong>`,
            text(street),
            `${text(postalCode)} ${text(city)}`,
            locale === 'de' ? 'Deutschland' : 'Germany',
            `<a href="mailto:${text(seller.email)}">${text(seller.email)}</a>`,
            `<a href="tel:${text(seller.phone.replaceAll(' ', ''))}">${text(seller.phone)}</a>`
        ]
        if (withVatId) lines.push(`${locale === 'de' ? 'USt-IdNr.' : 'VAT ID'}: ${text(seller.vatId)}`)
        return `<address>${lines.join('<br />')}</address>`
    }

    /**
     * Escapes a value for HTML texts and attributes.
     * @param {string} value
     * @returns {string}
     */
    static #escape(value) {
        const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
        return String(value).replace(/[&<>"]/g, (character) => entities[character])
    }
}
