// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Shows the legal pages above the editor, so nobody has to leave an open label. */
export class LegalDialogController {
    #document
    #window
    #dialog
    #onAnalyticsSettings

    /**
     * @param {() => void} onAnalyticsSettings Opens the analytics settings. The legal pages link to them.
     * @param {Document} [documentObject]
     * @param {Window} [windowObject]
     */
    constructor(onAnalyticsSettings, documentObject = document, windowObject = window) {
        this.#onAnalyticsSettings = onAnalyticsSettings
        this.#document = documentObject
        this.#window = windowObject
        this.#dialog = documentObject.querySelector('[data-legal-dialog]')
    }

    /**
     * Opens links to legal pages in the dialog.
     */
    initialize() {
        this.#document.addEventListener('click', (event) => {
            const link = LegalDialogController.#findLink(event)
            if (!link?.hasAttribute('data-legal-document')) return
            event.preventDefault()
            this.open(link.getAttribute('href'), link.textContent.trim())
        })
        this.#dialog.addEventListener('click', (event) => {
            // Only a click beside the dialog reaches the element itself.
            if (event.target === this.#dialog) this.#dialog.close()
        })
        // Without the frame its pages also leave the browser history, so “Back” works as before.
        this.#dialog.addEventListener('close', () => this.#dialog.querySelector('iframe')?.remove())
    }

    /**
     * Shows a legal page in the language of the editor.
     * @param {string} address
     * @param {string} title Names the dialog until the page has loaded.
     */
    open(address, title) {
        const frame = this.#document.createElement('iframe')
        frame.className = 'legal-dialog-frame'
        frame.src = `${address}#${this.#document.documentElement.lang}`
        frame.addEventListener('load', () => this.#connect(frame))
        this.#showTitle(frame, title)
        this.#dialog.append(frame)
        this.#dialog.showModal()
    }

    /**
     * Connects a page inside the dialog. Links between the legal pages load the next one into the same frame.
     * @param {HTMLIFrameElement} frame
     */
    #connect(frame) {
        const page = frame.contentDocument
        const heading = page?.querySelector('[data-legal-title]')
        if (!heading) return
        this.#showTitle(frame, heading.textContent)
        page.addEventListener('click', (event) => {
            // The language buttons of the page have already changed its heading.
            this.#showTitle(frame, heading.textContent)
            this.#returnToEditor(event)
        })
        page.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') this.#dialog.close()
        })
    }

    /**
     * Closes the dialog instead of loading the editor a second time inside of it.
     * @param {MouseEvent} event
     */
    #returnToEditor(event) {
        const link = LegalDialogController.#findLink(event)
        if (!link) return
        const { origin, pathname, searchParams } = new URL(link.href, this.#window.location.href)
        if (origin !== this.#window.location.origin || pathname !== '/') return
        event.preventDefault()
        this.#dialog.close()
        if (searchParams.get('privacy') === 'analytics') this.#onAnalyticsSettings()
    }

    /**
     * Names the dialog and the frame after the page.
     * @param {HTMLIFrameElement} frame
     * @param {string} title
     */
    #showTitle(frame, title) {
        this.#dialog.querySelector('[data-legal-dialog-title]').textContent = title
        frame.title = title
    }

    /**
     * Returns the clicked link. Clicks with a modifier key keep their usual effect, for example a new tab.
     * @param {MouseEvent} event
     * @returns {HTMLAnchorElement | null}
     */
    static #findLink(event) {
        if (event.defaultPrevented || event.button > 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return null
        return event.target.closest?.('a[href]') ?? null
    }
}
