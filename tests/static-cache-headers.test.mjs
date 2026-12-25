// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'

/**
 * Reads the patterns and the header rules of the cache blocks in the production Apache configuration.
 * @returns {Promise<Array<{ pattern: RegExp, rules: string[] }>>}
 */
async function readCacheBlocks() {
    const htaccess = await readFile('src/.htaccess', 'utf8')
    return Array.from(htaccess.matchAll(/<FilesMatch "([^"]+)">\n((?:.*\n)*?)\s*<\/FilesMatch>/g), (match) => ({
        pattern: new RegExp(match[1]),
        rules: match[2]
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
    }))
}

/**
 * Reads the block for files that keep their names between releases.
 * @returns {Promise<{ pattern: RegExp, rules: string[] }>}
 */
async function readCacheBlock() {
    return (await readCacheBlocks())[0]
}

describe('static file caching on production', () => {
    it('makes browsers revalidate app files on every load', async () => {
        const block = await readCacheBlock()
        assert.ok(block, 'src/.htaccess needs a FilesMatch block with the cache rule')
        assert.deepEqual(block.rules, ['Header always set Cache-Control "no-cache"'])
    })

    it('covers every file type a deployment can change in place', async () => {
        const block = await readCacheBlock()
        const revalidated = [
            'index.html',
            'app.webmanifest',
            'service-worker.js',
            'offline-assets.js',
            'main.mjs',
            'ui/PrintController.mjs',
            'node_modules/labelprinterkit-web/src/index.mjs',
            'node_modules/qrcode/build/qrcode.js',
            'style.css',
            'styles/40-network.css',
            'i18n/de.json',
            'api/app-version.json',
            'docs/printers-and-connections.md'
        ]
        for (const path of revalidated) {
            assert.match(path, block.pattern, `${path} must be revalidated`)
        }
    })

    it('leaves scripts with their own headers and binary assets alone', async () => {
        const block = await readCacheBlock()
        for (const path of ['api/chat.php', 'assets/icons/home.svg', 'docs/images/network-printing-section.png', 'main.mjs.map.gz']) {
            assert.doesNotMatch(path, block.pattern, `${path} must not match`)
        }
    })

    it('lets browsers keep files whose name contains a hash of their content', async () => {
        const { pattern, rules } = (await readCacheBlocks())[1]
        // The first rule removes “no-cache”. The second one leaves error responses without a lifetime.
        assert.deepEqual(rules, ['Header always unset Cache-Control', 'Header set Cache-Control "public, max-age=31536000, immutable"'])
        for (const name of ['main-X6HVBCLD.js', 'de-0A1B2C3D.json', 'Barlow-Regular-NCHP5FGR.woff2']) {
            assert.match(name, pattern)
        }
        for (const name of ['index.html', 'service-worker.js', 'offline-assets.js', 'app-version.json', 'labelprinter-192.png']) {
            assert.doesNotMatch(name, pattern)
        }
    })

    it('keeps the cache rule inside the mod_headers guard', async () => {
        const htaccess = await readFile('src/.htaccess', 'utf8')
        const guard = htaccess.match(/<IfModule mod_headers\.c>\n((?:.*\n)*?)<\/IfModule>/)
        assert.ok(guard)
        assert.match(guard[1], /<FilesMatch /)
    })
})
