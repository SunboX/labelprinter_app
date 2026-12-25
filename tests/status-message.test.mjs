// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { it, mock } from 'node:test'
import { StatusMessage } from '../src/ui/StatusMessage.mjs'

it('marks a new message for a few seconds, so a narrow page can keep it in view', () => {
    mock.timers.enable({ apis: ['setTimeout'] })
    try {
        const attributes = new Set(['data-i18n'])
        const element = { textContent: '', dataset: {}, removeAttribute: (name) => attributes.delete(name) }
        StatusMessage.show(element, 'Druck läuft')
        // A language change must not replace the message with the initial text.
        assert.equal(attributes.size, 0)
        assert.deepEqual(element, { ...element, textContent: 'Druck läuft', dataset: { type: 'info', recent: 'true' } })
        mock.timers.tick(StatusMessage.RECENT_MS - 1)
        StatusMessage.show(element, 'Kein Drucker', 'error')
        mock.timers.tick(StatusMessage.RECENT_MS - 1)
        assert.deepEqual(element.dataset, { type: 'error', recent: 'true' })
        mock.timers.tick(1)
        assert.deepEqual(element.dataset, { type: 'error' })
        assert.equal(element.textContent, 'Kein Drucker')
    } finally {
        mock.timers.reset()
    }
})
