// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { setImmediate as nextTask } from 'node:timers/promises'
import { AnalyticsConsent } from '../src/legal/AnalyticsConsent.mjs'

/** A page with the consent controls and a tracker that reports what it was told to do. */
class ConsentPage {
    calls = []
    scripts = []
    stored = new Map()
    listeners = {}
    nodes = {}

    /**
     * @param {{ choice?: string, url?: string, onLine?: boolean, blockStorage?: boolean }} [options={}]
     */
    constructor({ choice, url = 'https://labelprinter.app/', onLine = true, blockStorage = false } = {}) {
        if (choice) this.stored.set(AnalyticsConsent.STORAGE_KEY, choice)
        for (const name of ['consent', 'accept', 'decline', 'settings']) {
            const node = new EventTarget()
            node.hidden = name === 'consent'
            node.focus = () => (this.focused = name)
            this.nodes[`[data-analytics-${name}]`] = node
        }
        const storage = {
            getItem: (key) => this.stored.get(key) ?? null,
            setItem: (key, value) => this.stored.set(key, value)
        }
        this.window = {
            location: { href: url },
            navigator: { onLine },
            document: { readyState: 'complete' },
            requestIdleCallback: (callback) => callback(),
            addEventListener: (type, listener) => (this.listeners[type] = listener),
            /** Browsers throw here if the visitor has blocked website data. */
            get localStorage() {
                if (blockStorage) throw new Error('blocked')
                return storage
            }
        }
        const document = {
            querySelector: (selector) => this.nodes[selector],
            createElement: () => Object.assign(new EventTarget(), { dataset: {}, remove: () => this.scripts.pop() }),
            head: { append: (script) => this.scripts.push(script) }
        }
        this.consent = new AnalyticsConsent(document, this.window)
        this.consent.initialize()
    }

    /**
     * Returns whether the question is visible.
     * @returns {boolean}
     */
    get asks() {
        return !this.nodes['[data-analytics-consent]'].hidden
    }

    /**
     * Clicks one of the buttons and waits for a possible request.
     * @param {string} name
     */
    async click(name) {
        this.nodes[`[data-analytics-${name}]`].dispatchEvent(new Event('click'))
        await nextTask()
    }

    /** Lets the requested tracker arrive. */
    deliverTracker() {
        this.window.AnalyticsTracker = { start: () => this.calls.push('start'), stop: () => this.calls.push('stop') }
        this.scripts[0].dispatchEvent(new Event('load'))
    }
}

describe('analytics consent', () => {
    it('asks first and does not contact the analytics server before an answer', async () => {
        const page = new ConsentPage()
        await nextTask()
        assert.equal(page.asks, true)
        assert.deepEqual(page.scripts, [])
        await page.click('decline')
        assert.equal(page.asks, false)
        assert.deepEqual(page.scripts, [])
        assert.equal(page.stored.get(AnalyticsConsent.STORAGE_KEY), 'denied')
        assert.equal(new ConsentPage({ choice: 'denied' }).asks, false)
    })

    it('loads the tracker once after an approval, now and on later visits', async () => {
        const page = new ConsentPage()
        await page.click('accept')
        assert.equal(page.asks, false)
        assert.equal(page.scripts.length, 1)
        assert.equal(page.scripts[0].src, 'https://analytics.andrefiedler.de/tracker.js')
        assert.equal(page.scripts[0].dataset.site, 'labelprinter_app')
        page.deliverTracker()
        await page.click('accept')
        assert.equal(page.scripts.length, 1)
        const later = new ConsentPage({ choice: 'granted' })
        await nextTask()
        assert.equal(later.asks, false)
        assert.equal(later.scripts.length, 1)
    })

    it('stops the tracker after a withdrawal, even while it is still loading', async () => {
        const page = new ConsentPage()
        await page.click('accept')
        await page.click('settings')
        assert.equal(page.asks, true)
        await page.click('decline')
        assert.equal(page.focused, 'settings')
        page.deliverTracker()
        assert.deepEqual(page.calls, ['stop'])
        await page.click('accept')
        await page.click('decline')
        assert.deepEqual(page.calls, ['stop', 'start', 'stop'])
    })

    it('follows a choice made in another tab', async () => {
        const page = new ConsentPage({ choice: 'granted' })
        await nextTask()
        page.deliverTracker()
        page.listeners.storage({ key: 'unrelated', newValue: 'denied' })
        assert.equal(page.consent.granted, true)
        page.listeners.storage({ key: AnalyticsConsent.STORAGE_KEY, newValue: 'denied' })
        assert.equal(page.consent.granted, false)
        assert.equal(page.calls.at(-1), 'stop')
        page.listeners.storage({ key: null, newValue: null })
        assert.equal(page.asks, true)
    })

    it('works without website data and opens the settings from a link', async () => {
        const page = new ConsentPage({ blockStorage: true })
        await page.click('accept')
        assert.equal(page.consent.granted, true)
        assert.equal(page.asks, false)
        assert.equal(new ConsentPage({ choice: 'denied', url: 'https://labelprinter.app/?privacy=analytics' }).asks, true)
    })

    it('never measures local copies, offline visits or addresses that contain a label', () => {
        const measurable = (href, onLine = true) => AnalyticsConsent.isMeasurable({ location: { href }, navigator: { onLine } })
        assert.equal(measurable('https://labelprinter.app/?lang=de'), true)
        assert.equal(measurable('https://www.labelprinter.app/'), true)
        assert.equal(measurable('https://labelprinter.app/', false), false)
        assert.equal(measurable('http://localhost:3000/src/'), false)
        assert.equal(measurable('https://labels.example/'), false)
        for (const parameter of ['project=abc', 'projectUrl=/a.json', 'parameterDataUrl=/b.csv']) {
            assert.equal(measurable(`https://labelprinter.app/?${parameter}`), false, parameter)
        }
    })
})
