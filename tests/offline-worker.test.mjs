// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it, mock } from 'node:test'
import { runInNewContext } from 'node:vm'

const source = await readFile('src/service-worker.js', 'utf8')
const origin = 'https://labelprinter.app'
const files = { '/index.html': 'sha256-shell', '/main.mjs': 'sha256-main', '/i18n/de.json': 'sha256-de' }

/** Run the real worker handlers with an in-memory cache shared across simulated releases. */
function worker({ inventory = files, stored = new Map(), development = false, missing = '', pages = [] } = {}) {
    const handlers = {}
    const skipWaiting = mock.fn(async () => {})
    const downloads = []
    const cache = {
        keys: async () => Array.from(stored.values()),
        delete: async (request) => stored.delete(request.url),
        /** Simulate a failed fetch before any part of the batch is committed. */
        async addAll(requests) {
            for (const request of requests) {
                const path = new URL(request.url).pathname
                assert.equal(request.integrity, inventory[path])
                assert.equal(request.redirect, 'error')
                assert.equal(request.cache, path.startsWith('/assets/app/') ? 'default' : 'reload')
                downloads.push(path)
                if (path === missing) {
                    throw new Error('incomplete deployment')
                }
            }
            for (const request of requests) {
                stored.set(request.url, request)
            }
        }
    }
    const self = {
        location: { origin },
        clients: { claim: async () => {}, matchAll: async () => pages },
        skipWaiting,
        addEventListener: (type, handler) => (handlers[type] = handler)
    }
    runInNewContext(source, {
        self,
        URL,
        Request,
        /** Provide the generated script as it would be loaded by the browser. */
        importScripts(path) {
            assert.equal(path, '/offline-assets.js')
            self.offlineAssets = { version: 'test', development, files: inventory }
        },
        caches: { open: async () => cache, match: async (key) => stored.get(key)?.integrity },
        fetch: async () => {
            throw new Error('no internet')
        }
    })
    /** Track the promise passed to the browser or return undefined for a bypassed request. */
    function dispatch(type, data) {
        let task
        const respond = (promise) => (task = promise)
        handlers[type]({ ...data, waitUntil: respond, respondWith: respond })
        return task
    }
    /** Issue a request from a controlled editor. */
    function request(path, options = {}) {
        return dispatch('fetch', {
            request: { url: new URL(path, origin).href, method: 'GET', headers: new Headers(), ...options }
        })
    }
    return { stored, downloads, skipWaiting, dispatch, request }
}

describe('offline service worker', () => {
    it('serves the editor for shared links without adding URLs or project data to storage', async () => {
        const app = worker()
        await app.dispatch('install')
        for (const url of ['/', '/?project=private&lang=de', '/index.html?autoPrint=true']) {
            assert.equal(await app.request(url, { mode: 'navigate' }), files['/index.html'])
        }
        assert.equal(await app.request('/i18n/de.json', { cache: 'no-store' }), files['/i18n/de.json'])
        assert.equal(app.stored.size, Object.keys(files).length)
        assert.ok([...app.stored.keys()].every((key) => !key.includes('private')))
    })

    it('lets the browser handle printer traffic, online services and user files directly', () => {
        const app = worker()
        for (const url of [
            'http://printer.local/',
            'https://external.example/main.mjs',
            '/api/app-meta.php',
            '/api/chat',
            '/my-label.json',
            '/main.mjs?user=private',
            '/?project=private',
            '/service-worker.js'
        ]) {
            assert.equal(app.request(url), undefined, url)
        }
        assert.equal(app.request('http://printer.local:9100/', { method: 'POST' }), undefined)
        assert.equal(app.request('/main.mjs', { method: 'POST' }), undefined)
        assert.equal(app.request('/main.mjs', { headers: new Headers({ range: 'bytes=0-4' }) }), undefined)
        assert.equal(app.request('/missing', { mode: 'navigate' }), undefined)
    })

    it('uses the same fallback for both local server paths after the server stops', async () => {
        const app = worker({ development: true })
        await app.dispatch('install')
        for (const path of ['/src', '/src/?lang=en', '/src/index.html']) {
            assert.equal(await app.request(path, { mode: 'navigate' }), files['/index.html'])
        }
        assert.equal(await app.request('/src/main.mjs'), files['/main.mjs'])
        assert.equal(worker().request('/src/main.mjs'), undefined)
    })

    it('keeps the previous release usable during a failed update and while the next worker waits', async () => {
        const first = worker()
        await first.dispatch('install')
        const inventory = { ...files, '/main.mjs': 'sha256-next' }
        const broken = worker({ inventory, stored: first.stored, missing: '/main.mjs' })
        await assert.rejects(broken.dispatch('install'), /incomplete deployment/)
        assert.equal(await first.request('/main.mjs'), files['/main.mjs'])
        const update = worker({ inventory, stored: first.stored })
        await update.dispatch('install')
        assert.deepEqual(update.downloads, ['/main.mjs'])
        assert.equal(await first.request('/main.mjs'), files['/main.mjs'])
        assert.equal(first.stored.size, 4)
        await update.dispatch('activate')
        assert.equal(first.stored.size, 3)
        assert.equal(await update.request('/main.mjs'), 'sha256-next')
    })

    it('replaces a waiting release after a reload unless another editor is open', async () => {
        const bundled = { '/index.html': 'sha256-shell', '/assets/app/main-A1.js': 'sha256-main' }
        for (const [pages, calls] of [
            [['reloaded editor'], 1],
            [['reloaded editor', 'other editor'], 0]
        ]) {
            const app = worker({ inventory: bundled, pages })
            await app.dispatch('install')
            assert.equal(app.skipWaiting.mock.callCount(), 0, 'open editors keep their files')
            await app.dispatch('message', { data: 'take-over' })
            assert.equal(app.skipWaiting.mock.callCount(), calls)
        }
    })

    it('replaces the unbundled releases before 1.6.0 with the next reload', async () => {
        const { stored, dispatch } = worker()
        await dispatch('install')
        const bundled = { '/index.html': 'sha256-next', '/assets/app/main-A1.js': 'sha256-main' }
        const update = worker({ inventory: bundled, stored })
        await update.dispatch('install')
        assert.equal(update.skipWaiting.mock.callCount(), 1)
        await update.dispatch('activate')
        const next = worker({ inventory: { ...bundled, '/index.html': 'sha256-later' }, stored })
        await next.dispatch('install')
        assert.equal(next.skipWaiting.mock.callCount(), 0)
    })

    it('keeps files with a revision in their name under their plain address', async () => {
        const inventory = { ...files, '/assets/app/main-1A2B3C4D.js': 'sha256-bundle' }
        const app = worker({ inventory })
        await app.dispatch('install')
        assert.ok(app.stored.has(origin + '/assets/app/main-1A2B3C4D.js'))
        assert.ok(!app.stored.has(origin + '/main.mjs'))
        assert.equal(await app.request('/assets/app/main-1A2B3C4D.js'), 'sha256-bundle')
    })

    it('shows the legal pages without a connection, also inside the dialog', async () => {
        const app = worker({ inventory: { ...files, '/privacy.html': 'sha256-privacy' } })
        await app.dispatch('install')
        assert.equal(await app.request('/privacy.html', { mode: 'navigate' }), 'sha256-privacy')
        assert.equal(await app.request('/', { mode: 'navigate' }), files['/index.html'])
    })

    it('checks for missing files before reporting offline readiness and restores them on retry', async () => {
        const app = worker()
        await app.dispatch('install')
        app.stored.delete([...app.stored.keys()].find((key) => key.includes('/main.mjs')))
        const replies = []
        const event = { data: 'offline-status', source: { postMessage: (data) => replies.push(data.ready) } }
        const offline = worker({ stored: app.stored, missing: '/main.mjs' })
        await offline.dispatch('message', event)
        await app.dispatch('message', event)
        assert.deepEqual(replies, [false, true])
        assert.equal(app.stored.size, 3)
    })
})
