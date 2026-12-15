// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { ExtensionPackage } from './ExtensionPackage.mjs'
import { ICON_MANIFEST } from '../src/assets/icons/icon-manifest.mjs'

const root = new URL('../', import.meta.url)

/** Build the same service worker asset list for static hosting and the local server. */
export class OfflineAssets {
    /**
     * Collect browser resources only. The deployed src directory is the web root.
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
            'src/ui': /\.mjs$/,
            'src/workers': /\.mjs$/,
            'src/i18n': /\.json$/,
            'src/styles': /\.css$/,
            'src/assets/fonts': /\.ttf$/,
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
        return paths.sort()
    }

    /**
     * File digests invalidate only changed resources and guard against partial FTP deployments.
     * @param {boolean} [development=false] Include the local server's /src aliases.
     * @returns {Promise<string>}
     */
    static async build(development = false) {
        const { version } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'))
        const paths = await OfflineAssets.#paths()
        const entries = await Promise.all(
            paths.map(async (path) => {
                const bytes = path === 'src/labelprinter-wifi.zip' ? await ExtensionPackage.build() : await readFile(new URL(path, root))
                const digest = createHash('sha256').update(bytes).digest('base64')
                return ['/' + path.replace(/^src\//, ''), 'sha256-' + digest]
            })
        )
        const files = Object.fromEntries(entries)
        return 'self.offlineAssets = ' + JSON.stringify({ version, development, files }, null, 4) + '\n'
    }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    await writeFile(new URL('src/offline-assets.js', root), await OfflineAssets.build())
}
