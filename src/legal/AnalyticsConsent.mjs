// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { ProjectUrlUtils } from '../ProjectUrlUtils.mjs'
import { StartupTasks } from '../StartupTasks.mjs'

/** Loads the analytics tracker only after the visitor has agreed. */
export class AnalyticsConsent {
    static STORAGE_KEY = 'labelprinter-app.analytics-consent.v1'
    static TRACKER_URL = 'https://analytics.andrefiedler.de/tracker.js'
    static SITE_KEY = 'labelprinter_app'

    #document
    #window
    #storage = null
    #choice = null
    #script = null
    #reopened = false

    /**
     * @param {Document} [documentObject]
     * @param {Window} [windowObject]
     */
    constructor(documentObject = document, windowObject = window) {
        this.#document = documentObject
        this.#window = windowObject
        try {
            this.#storage = windowObject.localStorage
            this.#choice = this.#storage.getItem(AnalyticsConsent.STORAGE_KEY)
        } catch {
            // Without storage a choice still counts for this tab.
        }
    }

    /**
     * Returns whether the visitor has agreed.
     * @returns {boolean}
     */
    get granted() {
        return this.#choice === 'granted'
    }

    /**
     * Connects the controls and asks visitors who have not decided yet.
     */
    initialize() {
        this.#find('[data-analytics-accept]').addEventListener('click', () => this.choose(true))
        this.#find('[data-analytics-decline]').addEventListener('click', () => this.choose(false))
        this.#find('[data-analytics-settings]').addEventListener('click', () => this.show())
        this.#window.addEventListener('storage', (event) => {
            // Another tab has changed the choice. Without a key it has cleared the whole storage.
            if (event.key !== null && event.key !== AnalyticsConsent.STORAGE_KEY) return
            this.#choice = event.newValue
            this.#apply()
        })
        this.#apply()
        if (new URL(this.#window.location.href).searchParams.get('privacy') === 'analytics') this.show()
    }

    /**
     * Saves the choice and follows it at once.
     * @param {boolean} allow
     */
    choose(allow) {
        this.#choice = allow ? 'granted' : 'denied'
        try {
            this.#storage?.setItem(AnalyticsConsent.STORAGE_KEY, this.#choice)
        } catch {
            // The choice counts for this tab.
        }
        this.#apply()
        if (this.#reopened) this.#find('[data-analytics-settings]').focus({ preventScroll: true })
        this.#reopened = false
    }

    /**
     * Opens the panel again to change the choice.
     */
    show() {
        this.#reopened = true
        this.#find('[data-analytics-consent]').hidden = false
        this.#find('[data-analytics-decline]').focus({ preventScroll: true })
    }

    /**
     * Starts or stops the tracker according to the choice. The panel stays open until there is one.
     */
    #apply() {
        this.#find('[data-analytics-consent]').hidden = ['granted', 'denied'].includes(this.#choice)
        const tracker = this.#window.AnalyticsTracker
        if (!this.granted) {
            tracker?.stop()
        } else if (tracker) {
            tracker.start()
        } else {
            void this.#load()
        }
    }

    /**
     * Adds the tracker once the editor has started.
     * @returns {Promise<void>}
     */
    async #load() {
        await StartupTasks.pageLoaded(this.#window)
        await StartupTasks.whenIdle(2000, this.#window)
        if (!this.granted || this.#script || !AnalyticsConsent.isMeasurable(this.#window)) return
        const script = this.#document.createElement('script')
        script.src = AnalyticsConsent.TRACKER_URL
        script.dataset.site = AnalyticsConsent.SITE_KEY
        // The visitor may have withdrawn the consent while the tracker was still loading.
        script.addEventListener('load', () => this.#apply())
        script.addEventListener('error', () => {
            this.#script = null
            script.remove()
        })
        this.#script = script
        this.#document.head.append(script)
    }

    /**
     * Returns whether a visit may be measured at all: only on the public website, and only with a connection, which is
     * missing in the Wi-Fi of a printer. The tracker reports the page address, and in a shared link that contains the label.
     * @param {Window} windowObject
     * @returns {boolean}
     */
    static isMeasurable({ location, navigator }) {
        const { hostname, searchParams } = new URL(location.href)
        const projectParams = [ProjectUrlUtils.PROJECT_PARAM, ProjectUrlUtils.PROJECT_URL_PARAM, ProjectUrlUtils.PARAMETER_DATA_URL_PARAM]
        return (
            ['labelprinter.app', 'www.labelprinter.app'].includes(hostname) &&
            navigator.onLine !== false &&
            !projectParams.some((name) => searchParams.has(name))
        )
    }

    /**
     * Finds one of the controls on the page.
     * @param {string} selector
     * @returns {any}
     */
    #find(selector) {
        return this.#document.querySelector(selector)
    }
}
