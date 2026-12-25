// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { runInNewContext } from 'node:vm'
import { ICON_MANIFEST } from '../src/assets/icons/icon-manifest.mjs'
import { SiteBuilder } from '../tools/SiteBuilder.mjs'

const files = await SiteBuilder.build()
const html = files.get('/index.html').toString()
const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const scripts = [...files].filter(([address]) => address.startsWith('/assets/app/') && address.endsWith('.js'))

/**
 * Returns the addresses of a kind of file.
 * @param {RegExp} pattern
 * @returns {string[]}
 */
function addresses(pattern) {
    return [...files.keys()].filter((address) => pattern.test(address))
}

describe('published website', () => {
    it('starts with one page, its modules and one font', () => {
        assert.doesNotMatch(html, /importmap|rel="stylesheet"|\.mjs"/)
        assert.match(html, /<style>/)
        const [, entry] = html.match(/<script type="module" src="([^"]+)" fetchpriority="high">/)
        assert.ok(files.has(entry))
        const needed = Array.from(html.matchAll(/<link rel="(?:module)?preload" href="([^"]+)"/g), (match) => match[1])
        for (const address of needed) assert.ok(files.has(address), address)
        assert.equal(needed.filter((address) => address.endsWith('.woff2')).length, 1)
        // The browser learns about every module that the first label needs from the page itself.
        const imported = new Set()
        const visit = (address) => {
            for (const [, name] of files
                .get(address)
                .toString()
                .matchAll(/(?:from|import)"\.\/([^"]+)"/g)) {
                const target = `/assets/app/${name}`
                if (!imported.has(target)) {
                    imported.add(target)
                    visit(target)
                }
            }
        }
        visit(entry)
        assert.deepEqual([...imported].sort(), needed.filter((address) => address.endsWith('.js')).sort())
    })

    it('contains the version, the German page and the question about analytics', () => {
        assert.match(html, new RegExp(`data-app-version>${version.replaceAll('.', '\\.')}<`))
        assert.match(html, /"toolbar\.print":"Drucken"/)
        assert.match(html, /labelprinter-app\.analytics-consent\.v1/)
        assert.match(html, /<html lang="en">/)
    })

    it('loads large parts only on demand and publishes them once', () => {
        const [, entry] = html.match(/<script type="module" src="([^"]+)"/)
        const spreadsheet = addresses(/\/xlsx-/)
        assert.equal(spreadsheet.length, 1)
        assert.ok(files.get(spreadsheet[0]).length > 300_000)
        for (const [address, contents] of scripts) {
            assert.ok(address === spreadsheet[0] || contents.length < 300_000, `${address} contains the spreadsheet library`)
        }
        assert.ok(files.get(entry).includes(`import("${spreadsheet[0]}")`))
        for (const name of ['interact', 'qrcode', 'barcode', 'xlsx']) assert.ok(!html.includes(`/${name}-`), name)
    })

    it('names files after their content, so browsers may keep them for good', () => {
        for (const address of addresses(/^\/assets\/app\//)) {
            assert.match(address, /^\/assets\/app\/[\w.-]+-[0-9A-Z]{8}\.(js|json|woff2)$/)
        }
        assert.equal(addresses(/\/Barlow-.*\.woff2$/).length, 3)
    })

    it('publishes classic workers without module syntax', () => {
        for (const name of ['CodeRaster', 'PrintPage']) {
            const [address] = addresses(new RegExp(`/${name}Worker-`))
            assert.doesNotMatch(files.get(address).toString(), /\bexport\s*\{|\bimport\s*["{*]/, name)
        }
    })

    it('leaves out sources, server code and configuration', () => {
        for (const address of files.keys()) {
            assert.doesNotMatch(address, /\.mjs$|\.css$|\/server|seller|\.env|\/api\/|\/docs\/|node_modules/)
        }
        const licenses = files.get('/third-party-licenses.txt').toString()
        for (const name of ['@w3c/webmcp-polyfill', 'interactjs', 'jsbarcode', 'labelprinterkit-web', 'qrcode', 'xlsx', 'Barlow']) {
            assert.match(licenses, new RegExp(`^${name.replace('/', '\\/')} `, 'm'))
        }
    })

    it('lists every file of the editor for offline use with its digest', () => {
        const self = {}
        runInNewContext(files.get('/offline-assets.js').toString(), { self })
        const list = self.offlineAssets
        assert.equal(list.version, version)
        assert.equal(list.development, false)
        for (const [address, digest] of Object.entries(list.files)) {
            assert.equal(digest, 'sha256-' + createHash('sha256').update(files.get(address)).digest('base64'), address)
        }
        const notListed = [...files.keys()].filter((address) => !list.files[address])
        assert.deepEqual(notListed.sort(), [
            '/.htaccess',
            '/offline-assets.js',
            '/robots.txt',
            '/service-worker.js',
            '/sitemap.xml',
            '/third-party-licenses.txt'
        ])
        for (const { file } of ICON_MANIFEST) assert.ok(list.files['/assets/icons/' + file], file)
    })

    it('publishes legal pages that need no other script or stylesheet', () => {
        for (const slug of ['impressum', 'terms', 'refunds', 'privacy']) {
            const page = files.get(`/${slug}.html`).toString()
            assert.doesNotMatch(page, /rel="stylesheet"|<script[^>]+src=/, slug)
            assert.match(page, /data-legal-title/, slug)
        }
    })

    it('always builds the same files from the same sources', async () => {
        const next = await SiteBuilder.build()
        assert.deepEqual([...next.keys()].sort(), [...files.keys()].sort())
        for (const [address, contents] of files) assert.ok(contents.equals(next.get(address)), address)
    })
})
