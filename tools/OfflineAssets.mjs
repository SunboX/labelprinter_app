// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { ExtensionPackage } from './ExtensionPackage.mjs'
import { LegalPages } from './LegalPages.mjs'
import { ICON_MANIFEST } from '../src/assets/icons/icon-manifest.mjs'

const root = new URL('../', import.meta.url)

/** Builds the list of files that the service worker keeps for offline use. */
export class OfflineAssets {
    /**
     * Collects the browser resources of the unbundled app on the local server.
     * @returns {Promise<string[]>}
     */
    static async #paths() {
        const paths = [
            'src/index.html',
            'src/app.webmanifest',
            'src/labelprinter-wifi.zip',
            'src/style.css',
            'src/assets/labelprinter-icon.svg',
            'src/assets/labelprinter-192.png',
            'src/assets/labelprinter-512.png',
            'src/assets/icons/icon-manifest.mjs',
            ...ICON_MANIFEST.map(({ file }) => 'src/assets/icons/' + file),
            'node_modules/interactjs/dist/interact.min.js',
            'node_modules/qrcode/build/qrcode.js',
            'node_modules/jsbarcode/dist/JsBarcode.all.min.js',
            'node_modules/xlsx/xlsx.mjs'
        ]
        const directories = {
            src: /^(?!server\.|AssistantBackendConfig\.).+\.mjs$/,
            'src/legal': /^(?!LegalDocuments\.).+\.mjs$/,
            'src/ui': /\.mjs$/,
            'src/workers': /\.mjs$/,
            'src/i18n': /\.json$/,
            'src/styles': /\.css$/,
            'src/assets/fonts': /\.woff2$/,
            'node_modules/labelprinterkit-web/src': /\.mjs$/,
            'node_modules/labelprinterkit-web/src/backends': /\.mjs$/,
            'node_modules/@w3c/webmcp-polyfill/dist': /^(index|events|frames|tool)\.js$/
        }
        for (const [directory, pattern] of Object.entries(directories)) {
            const files = await readdir(new URL(directory, root))
            for (const name of files) {
                if (pattern.test(name)) {
                    paths.push(directory + '/' + name)
                }
            }
        }
        return paths
    }

    /**
     * Lists the unbundled app for the local server.
     * @returns {Promise<string>}
     */
    static async build() {
        const { version } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'))
        const paths = await OfflineAssets.#paths()
        const entries = await Promise.all(
            paths.map(async (path) => {
                const bytes = path === 'src/labelprinter-wifi.zip' ? await ExtensionPackage.build() : await readFile(new URL(path, root))
                return ['/' + path.replace(/^src\//, ''), bytes]
            })
        )
        return OfflineAssets.describe([...entries, ...(await LegalPages.build())], version, true)
    }

    /**
     * Writes the list as a script for the service worker.
     * File digests invalidate only changed resources and guard against partial FTP deployments.
     * @param {Array<[string, Uint8Array | string]>} entries Contents by address.
     * @param {string} version
     * @param {boolean} [development=false] Whether the worker prefers live files and knows the /src aliases of the local server.
     * @returns {string}
     */
    static describe(entries, version, development = false) {
        // Browsers compare the list byte by byte, so the same files must always result in the same list.
        const files = Object.fromEntries(
            entries.map(([address, bytes]) => [address, 'sha256-' + createHash('sha256').update(bytes).digest('base64')]).sort()
        )
        return 'self.offlineAssets = ' + JSON.stringify({ version, development, files }, null, development ? 4 : 0) + '\n'
    }
}
