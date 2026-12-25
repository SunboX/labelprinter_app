// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { OfflineSupport } from '../src/ui/OfflineSupport.mjs'

const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')

afterEach(() => {
    if (originalNavigator) {
        Object.defineProperty(globalThis, 'navigator', originalNavigator)
    } else {
        Reflect.deleteProperty(globalThis, 'navigator')
    }
})

/** Start the status indicator with a browser double and translations represented by their keys. */
async function start(workers, userActivation) {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serviceWorker: workers, userActivation } })
    const status = {
        dataset: {},
        hidden: true,
        /** Remove the tooltip when the cache is unavailable. */
        removeAttribute(name) {
            delete this[name]
        }
    }
    const versions = []
    await OfflineSupport.start(
        status,
        (key) => key,
        (version) => versions.push(version)
    )
    return { status, versions }
}

/** Deliver a worker reply without requiring a browser MessageEvent source. */
function reply(workers, source, ready) {
    const data = { type: 'offline-status', version: '1.2.3', ready }
    workers.dispatchEvent(Object.assign(new Event('message'), { source, data }))
}

describe('offline readiness indicator', () => {
    it('waits for the queried worker to confirm a complete cache after taking control', async () => {
        const installing = Object.assign(new EventTarget(), { postMessage: mock.fn() })
        const workers = Object.assign(new EventTarget(), { register: mock.fn(async () => ({ installing })) })
        const { status, versions } = await start(workers)
        assert.deepEqual(workers.register.mock.calls[0].arguments, ['/service-worker.js', { updateViaCache: 'none' }])
        assert.equal(status.textContent, 'offline.preparing')

        workers.controller = installing
        workers.dispatchEvent(new Event('controllerchange'))
        assert.deepEqual(installing.postMessage.mock.calls[0].arguments, ['offline-status'])
        reply(workers, {}, true)
        assert.equal(status.textContent, 'offline.preparing')
        assert.deepEqual(versions, [])

        reply(workers, installing, true)
        assert.equal(status.hidden, false)
        assert.equal(status.dataset.i18n, 'offline.ready')
        assert.equal(status.title, 'offline.hint')
        assert.deepEqual(versions, ['1.2.3'])

        reply(workers, installing, false)
        assert.equal(status.textContent, 'offline.unavailable')
        assert.equal(status.title, 'offline.retry')
    })

    it('queries an active worker even after a forced refresh bypasses control', async () => {
        const active = { postMessage: mock.fn() }
        const workers = Object.assign(new EventTarget(), { controller: null, register: async () => ({ active }) })
        const { status } = await start(workers)
        assert.deepEqual(active.postMessage.mock.calls[0].arguments, ['offline-status'])
        reply(workers, active, true)
        assert.equal(status.textContent, 'offline.ready')
    })

    it('preserves verified readiness when the update check fails offline', async () => {
        const workers = new EventTarget()
        workers.controller = { postMessage: () => reply(workers, workers.controller, true) }
        workers.register = () => Promise.reject(new Error('Offline'))
        const { status } = await start(workers)
        assert.equal(status.textContent, 'offline.ready')
    })

    it('reports an unsuccessful first installation', async () => {
        const installing = new EventTarget()
        const workers = Object.assign(new EventTarget(), { register: async () => ({ installing }) })
        const { status } = await start(workers)
        installing.state = 'redundant'
        installing.dispatchEvent(new Event('statechange'))
        assert.equal(status.textContent, 'offline.unavailable')
    })

    it('starts a release that was downloaded during an earlier visit', async (context) => {
        const originalLocation = globalThis.location
        context.after(() => (globalThis.location = originalLocation))
        const visits = [
            { reloads: 1 },
            { reloads: 0, reason: 'somebody works on the label already', active: true },
            { reloads: 0, reason: 'the link may print', search: '?autoPrint=true' },
            { reloads: 0, reason: 'the page is not controlled and therefore current', controller: null }
        ]
        for (const { reloads, reason, active = false, search = '', controller = { postMessage: () => {} } } of visits) {
            const reload = mock.fn()
            globalThis.location = { search, reload }
            const waiting = { postMessage: mock.fn() }
            const registration = { waiting, active: controller ?? { postMessage: () => {} } }
            const workers = Object.assign(new EventTarget(), { controller, register: async () => registration })
            await start(workers, { hasBeenActive: active })
            assert.equal(waiting.postMessage.mock.callCount(), reloads, reason)
            assert.equal(reload.mock.callCount(), 0, 'waits for the new worker')
            workers.dispatchEvent(new Event('controllerchange'))
            workers.dispatchEvent(new Event('controllerchange'))
            assert.equal(reload.mock.callCount(), reloads, reason)
        }
    })

    it('handles unsupported browsers and rejected first registrations', async () => {
        const rejected = Object.assign(new EventTarget(), { register: () => Promise.reject(new Error('Denied')) })
        for (const workers of [undefined, rejected]) {
            const { status, versions } = await start(workers)
            assert.equal(status.textContent, 'offline.unavailable')
            assert.deepEqual(versions, [])
        }
    })
})
