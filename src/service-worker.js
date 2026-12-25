// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

// The browser checks this imported script for changes alongside the worker itself.
importScripts('/offline-assets.js')

const { files, version, development } = self.offlineAssets
const cacheName = 'labelprinter-app-static-v1'
const keys = new Map()
/** Files in this folder carry their revision in the name, so the browser may also keep them outside this cache. */
const isHashed = (path) => path.startsWith('/assets/app/')
for (const [path, integrity] of Object.entries(files)) {
    const revision = isHashed(path) ? '' : '?rev=' + encodeURIComponent(integrity)
    keys.set(path, new URL(path + revision, self.location.origin).href)
}

/**
 * Store only missing revisions. The previous worker continues using its own keys
 * until every new file has passed the browser's integrity check.
 */
async function prepareOffline() {
    const cache = await caches.open(cacheName)
    const stored = new Set((await cache.keys()).map((request) => request.url))
    const missing = []
    for (const [path, url] of keys) {
        if (!stored.has(url)) {
            // The page has just loaded most of the hashed files. There is no need to download them twice.
            const cache = isHashed(path) ? 'default' : 'reload'
            missing.push(new Request(url, { integrity: files[path], redirect: 'error', cache }))
        }
    }
    // Limit simultaneous requests, especially on the first visit with the whole icon library.
    for (let offset = 0; offset < missing.length; offset += 24) {
        await cache.addAll(missing.slice(offset, offset + 24))
    }
}

/** Store the release. Open editors keep the previous one, see takeOver(). */
async function install() {
    await prepareOffline()
    // Editors before 1.6.0 cannot ask for their successor. They keep working without their stored files,
    // so the new release may start with the next reload instead of waiting for every tab to close.
    const cache = await caches.open(cacheName)
    const stored = await cache.keys()
    if (!keys.has('/main.mjs') && stored.some(({ url }) => new URL(url).pathname === '/main.mjs')) {
        await self.skipWaiting()
    }
}

/**
 * Replace the previous release for a page that has just started. A reload alone would not do that,
 * and on a phone a tab may stay open forever. Another open editor still needs the files of its release.
 */
async function takeOver() {
    const pages = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' })
    if (pages.length < 2) {
        await self.skipWaiting()
    }
}

/** Remove obsolete revisions. By now no editor needs the files of the previous release. */
async function activate() {
    const cache = await caches.open(cacheName)
    const current = new Set(keys.values())
    for (const request of await cache.keys()) {
        if (!current.has(request.url)) {
            await cache.delete(request)
        }
    }
    // The first page may switch to printer Wi-Fi immediately, before its first reload.
    await self.clients.claim()
}

/**
 * Match only app navigations and the explicit static inventory. Never store a user's
 * project URL, intercept a printer probe, or retry a print or assistant request.
 * @param {Request} request
 * @returns {string | undefined}
 */
function cacheKey(request) {
    if (request.method !== 'GET' || request.headers.has('range')) {
        return
    }
    const url = new URL(request.url)
    if (url.origin !== self.location.origin) {
        return
    }
    let path = url.pathname
    if (development && (path === '/src' || path.startsWith('/src/'))) {
        path = path.slice(4) || '/'
    }
    if (request.mode === 'navigate' && (path === '/' || path === '/index.html')) {
        return keys.get('/index.html')
    }
    if (!url.search) {
        return keys.get(path)
    }
}

/**
 * Serve the active release immediately, even when Wi-Fi has no internet route.
 * Keep live edits visible with npm start while the local server is running.
 * @param {Request} request
 * @param {string} key
 * @returns {Promise<Response>}
 */
async function serve(request, key) {
    if (development) {
        try {
            return await fetch(request)
        } catch {
            // The local server may have stopped.
        }
    }
    try {
        const cached = await caches.match(key, { cacheName })
        if (cached) {
            return cached
        }
    } catch {
        // A storage error must not prevent normal online access.
    }
    return fetch(request)
}

/**
 * Verify and, if necessary, restore evicted entries before reporting readiness.
 * @param {Client} client
 */
async function reportStatus(client) {
    let ready = false
    try {
        await prepareOffline()
        ready = true
    } catch {
        // The editor can still run online if storage was denied or filled up.
    }
    client.postMessage({ type: 'offline-status', version, ready })
}

self.addEventListener('install', (event) => event.waitUntil(install()))
self.addEventListener('activate', (event) => event.waitUntil(activate()))
self.addEventListener('message', (event) => {
    if (event.data === 'offline-status' && event.source) {
        event.waitUntil(reportStatus(event.source))
    }
    if (event.data === 'take-over') {
        event.waitUntil(takeOver())
    }
})
self.addEventListener('fetch', (event) => {
    const key = cacheKey(event.request)
    if (key) {
        event.respondWith(serve(event.request, key))
    }
})
