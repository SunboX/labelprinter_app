// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { StartupTasks } from '../src/StartupTasks.mjs'

/** A browser window whose timers and frames only run when the test says so. */
class ManualWindow {
    timers = []
    frames = []
    document = { readyState: 'loading' }
    listeners = {}

    /** @param {() => void} callback @param {number} delay */
    setTimeout = (callback, delay) => this.timers.push({ callback, delay })
    /** @param {() => void} callback */
    requestAnimationFrame = (callback) => this.frames.push(callback)
    /** @param {string} type @param {() => void} listener */
    addEventListener = (type, listener) => (this.listeners[type] = listener)
}

/**
 * Returns whether a promise has been resolved.
 * @param {Promise<unknown>} promise
 * @returns {Promise<boolean>}
 */
async function isResolved(promise) {
    return Promise.race([promise.then(() => true), new Promise((resolve) => setImmediate(resolve, false))])
}

describe('startup tasks', () => {
    it('waits until the browser has painted', async () => {
        const runtime = new ManualWindow()
        const painted = StartupTasks.afterPaint(runtime)
        runtime.frames[0]()
        assert.equal(await isResolved(painted), false)
        runtime.timers.find(({ delay }) => delay === 0).callback()
        assert.equal(await isResolved(painted), true)
    })

    it('continues in a background tab, which never paints', async () => {
        const runtime = new ManualWindow()
        const painted = StartupTasks.afterPaint(runtime)
        assert.equal(runtime.timers[0].delay, 500)
        runtime.timers[0].callback()
        assert.equal(await isResolved(painted), true)
    })

    it('uses the idle callback where there is one', async () => {
        const runtime = new ManualWindow()
        let timeout
        runtime.requestIdleCallback = (callback, options) => {
            timeout = options.timeout
            callback()
        }
        assert.equal(await isResolved(StartupTasks.whenIdle(700, runtime)), true)
        assert.equal(timeout, 700)
        const safari = new ManualWindow()
        const idle = StartupTasks.whenIdle(700, safari)
        assert.equal(await isResolved(idle), false)
        safari.timers[0].callback()
        assert.equal(await isResolved(idle), true)
    })

    it('notices input itself, because Safari on the iPhone reports activity without any', () => {
        for (const type of ['pointerdown', 'keydown', 'drop']) {
            const runtime = new ManualWindow()
            runtime.navigator = { userActivation: { hasBeenActive: true } }
            const isInUse = StartupTasks.watchInput(runtime)
            assert.equal(isInUse(), false)
            runtime.listeners[type]()
            assert.equal(isInUse(), true, type)
        }
    })

    it('waits for the load event unless the page has loaded already', async () => {
        const runtime = new ManualWindow()
        const loaded = StartupTasks.pageLoaded(runtime)
        assert.equal(await isResolved(loaded), false)
        runtime.listeners.load()
        assert.equal(await isResolved(loaded), true)
        runtime.document.readyState = 'complete'
        assert.equal(await isResolved(StartupTasks.pageLoaded(runtime)), true)
    })
})
