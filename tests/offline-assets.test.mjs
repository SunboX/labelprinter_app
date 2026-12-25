// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { runInNewContext } from 'node:vm'
import { ICON_MANIFEST } from '../src/assets/icons/icon-manifest.mjs'
import { LegalPages } from '../tools/LegalPages.mjs'
import { OfflineAssets } from '../tools/OfflineAssets.mjs'

const html = await readFile('src/index.html', 'utf8')
const vendorScripts = await readFile('src/VendorScripts.mjs', 'utf8')
const manifest = JSON.parse(await readFile('src/app.webmanifest', 'utf8'))
const self = {}
runInNewContext(await OfflineAssets.build(), { self })
const { files, version, development } = self.offlineAssets

describe('installable website', () => {
    it('launches a clean editor even when installed from a project or auto-print link', async () => {
        assert.match(html, /rel="manifest" href="\/app\.webmanifest"/)
        assert.equal(manifest.display, 'standalone')
        assert.equal(manifest.start_url, '/')
        assert.equal(manifest.id, '/')
        assert.equal(manifest.scope, '/')
        assert.ok(manifest.name && manifest.short_name)
        for (const size of [192, 512]) {
            const icon = manifest.icons.find((entry) => entry.sizes === size + 'x' + size)
            assert.equal(icon.type, 'image/png')
            assert.ok(files[icon.src])
            const png = await readFile('src' + icon.src)
            assert.equal(png.toString('ascii', 1, 4), 'PNG')
            assert.equal(png.readUInt32BE(16), size)
            assert.equal(png.readUInt32BE(20), size)
        }
    })

    it('pins the public editor, print runtimes and lazy assets to their file contents', async () => {
        assert.equal(development, true)
        assert.equal(version, JSON.parse(await readFile('package.json', 'utf8')).version)
        const paths = [
            '/index.html',
            '/app.webmanifest',
            '/main.mjs',
            '/style.css',
            '/ui/OfflineSupport.mjs',
            '/i18n/en.json',
            '/i18n/de.json',
            '/assets/fonts/Barlow-Regular.woff2',
            '/legal/main.mjs',
            '/node_modules/labelprinterkit-web/src/index.mjs',
            '/node_modules/labelprinterkit-web/src/backends/WebNetworkBackend.mjs',
            '/node_modules/xlsx/xlsx.mjs',
            ...Array.from(vendorScripts.matchAll(/url: '(\/node_modules\/[^']+)'/g), (match) => match[1]),
            ...['Raster', 'PrintPage', 'ParameterData', 'ParameterValidation', 'CodeRaster'].map(
                (name) => '/workers/' + name + 'Worker.mjs'
            )
        ]
        for (const path of paths) {
            const bytes = await readFile((path.startsWith('/node_modules/') ? '.' : 'src') + path)
            assert.equal(files[path], 'sha256-' + createHash('sha256').update(bytes).digest('base64'), path)
        }
        for (const { file } of ICON_MANIFEST) {
            assert.ok(files['/assets/icons/' + file], file)
        }
        for (const address of (await LegalPages.build()).keys()) {
            assert.ok(files[address], address)
        }
    })

    it('describes the same files with the same list, regardless of their order', () => {
        const entries = [
            ['/b.js', Buffer.from('b')],
            ['/a.js', Buffer.from('a')]
        ]
        const list = OfflineAssets.describe(entries, '1.0.0')
        assert.equal(list, OfflineAssets.describe(entries.toReversed(), '1.0.0'))
        assert.match(list, /"development":false/)
    })

    it('excludes server files, APIs, third-party hosts and URL parameters', () => {
        for (const path of Object.keys(files)) {
            assert.match(path, /^\/[^/?#]+(?:\/[^/?#]+)*$/)
            assert.doesNotMatch(
                path,
                /^\/(?:api\/|docs\/|server\.mjs|AssistantBackendConfig\.mjs|legal\/LegalDocuments\.mjs)|\/node\/|\.env/
            )
        }
    })
})
