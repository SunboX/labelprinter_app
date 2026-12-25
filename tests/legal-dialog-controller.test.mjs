// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LegalDialogController } from '../src/legal/LegalDialogController.mjs'

/** An editor page with the legal dialog. Frames load their page when the test says so. */
class LegalEditor {
    settingsOpened = 0
    title = { textContent: '' }
    frame = null

    constructor() {
        const editor = this
        this.dialog = Object.assign(new EventTarget(), {
            open: false,
            append: (frame) => (this.frame = frame),
            querySelector: (selector) => (selector === 'iframe' ? this.frame : this.title),
            /** Opens the native dialog. */
            showModal() {
                this.open = true
            },
            /** Closes the native dialog, which reports it with an event. */
            close() {
                this.open = false
                this.dispatchEvent(new Event('close'))
            }
        })
        this.document = Object.assign(new EventTarget(), {
            documentElement: { lang: 'de' },
            querySelector: () => this.dialog,
            createElement: () => Object.assign(new EventTarget(), { remove: () => (editor.frame = null) })
        })
        this.controller = new LegalDialogController(() => (this.settingsOpened += 1), this.document, {
            location: { href: 'https://labelprinter.app/?project=abc', origin: 'https://labelprinter.app' }
        })
        this.controller.initialize()
    }

    /**
     * Clicks a link in the editor or in a page inside the dialog.
     * @param {string} href
     * @param {{ target?: EventTarget, legal?: boolean, modifiers?: Record<string, unknown> }} [options={}]
     * @returns {Event}
     */
    click(href, { target = this.document, legal = true, modifiers = {} } = {}) {
        const link = {
            textContent: ' AGB ',
            href: new URL(href, 'https://labelprinter.app/').href,
            getAttribute: () => href,
            hasAttribute: () => legal
        }
        const event = Object.assign(new Event('click', { cancelable: true }), { button: 0, ...modifiers })
        Object.defineProperty(event, 'target', { value: { closest: () => link } })
        target.dispatchEvent(event)
        return event
    }

    /**
     * Lets the frame load a page.
     * @param {string} heading
     * @returns {EventTarget & { heading: { textContent: string } }}
     */
    load(heading) {
        const page = new EventTarget()
        page.heading = { textContent: heading }
        page.querySelector = () => page.heading
        this.frame.contentDocument = page
        this.frame.dispatchEvent(new Event('load'))
        return page
    }
}

describe('legal dialog', () => {
    it('shows a legal page above the editor in the same language', () => {
        const editor = new LegalEditor()
        assert.equal(editor.click('/terms.html').defaultPrevented, true)
        assert.equal(editor.dialog.open, true)
        assert.equal(editor.frame.src, '/terms.html#de')
        assert.equal(editor.title.textContent, 'AGB')
        editor.load('Allgemeine Geschäftsbedingungen (AGB)')
        assert.equal(editor.title.textContent, 'Allgemeine Geschäftsbedingungen (AGB)')
        assert.equal(editor.frame.title, editor.title.textContent)
    })

    it('leaves other links and clicks with a modifier key to the browser', () => {
        const editor = new LegalEditor()
        assert.equal(editor.click('https://github.com/', { legal: false }).defaultPrevented, false)
        for (const key of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey']) {
            assert.equal(editor.click('/terms.html', { modifiers: { [key]: true } }).defaultPrevented, false)
        }
        assert.equal(editor.dialog.open, false)
    })

    it('closes beside the dialog and with Escape inside the page, and removes the page', () => {
        const editor = new LegalEditor()
        editor.click('/terms.html')
        editor.dialog.dispatchEvent(new Event('click'))
        assert.equal(editor.dialog.open, false)
        assert.equal(editor.frame, null)
        editor.click('/privacy.html')
        const page = editor.load('Datenschutzerklärung')
        page.dispatchEvent(Object.assign(new Event('keydown'), { key: 'a' }))
        assert.equal(editor.dialog.open, true)
        page.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }))
        assert.equal(editor.dialog.open, false)
    })

    it('follows links between the pages and their language', () => {
        const editor = new LegalEditor()
        editor.click('/terms.html')
        const page = editor.load('AGB')
        assert.equal(editor.click('/refunds.html#de', { target: page }).defaultPrevented, false)
        const next = editor.load('Widerruf')
        assert.equal(editor.title.textContent, 'Widerruf')
        next.heading.textContent = 'Withdrawal'
        next.dispatchEvent(Object.assign(new Event('click'), { button: 0 }))
        assert.equal(editor.title.textContent, 'Withdrawal')
    })

    it('returns to the open editor instead of loading a second one', () => {
        const editor = new LegalEditor()
        editor.click('/privacy.html')
        const page = editor.load('Datenschutzerklärung')
        assert.equal(editor.click('https://policies.google.com/', { target: page }).defaultPrevented, false)
        assert.equal(editor.dialog.open, true)
        assert.equal(editor.click('/?privacy=analytics', { target: page }).defaultPrevented, true)
        assert.equal(editor.dialog.open, false)
        assert.equal(editor.settingsOpened, 1)
        editor.click('/privacy.html')
        editor.click('/', { target: editor.load('Datenschutzerklärung') })
        assert.equal(editor.dialog.open, false)
        assert.equal(editor.settingsOpened, 1)
    })
})
