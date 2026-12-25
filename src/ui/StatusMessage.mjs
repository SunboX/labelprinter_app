// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Shows messages of the app in the status field. */
export class StatusMessage {
    /** How long a narrow page keeps a new message in view while the user scrolls. */
    static RECENT_MS = 6000

    static #timers = new WeakMap()

    /**
     * Replaces the current message. The stylesheet pins a recent one to the top of a narrow page,
     * because the button that caused it may be far away from the status field.
     * @param {HTMLElement} element
     * @param {string} text
     * @param {string} [type='info']
     */
    static show(element, text, type = 'info') {
        element.removeAttribute('data-i18n')
        element.textContent = text
        element.dataset.type = type
        element.dataset.recent = 'true'
        clearTimeout(StatusMessage.#timers.get(element))
        const timer = setTimeout(() => delete element.dataset.recent, StatusMessage.RECENT_MS)
        // Node would otherwise wait for the timer before it ends a test run.
        timer.unref?.()
        StatusMessage.#timers.set(element, timer)
    }
}
