// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { zipSync } from 'fflate'

/** Package only the extension runtime, with the manifest at the archive root. */
export class ExtensionPackage {
    /** Build the same deterministic download for the dev server and the static site. */
    static async build() {
        const files = [
            'manifest.json',
            'Device.mjs',
            'Monitor.mjs',
            'PrinterAccess.mjs',
            'Reader.mjs',
            'Worker.mjs',
            'monitor.css',
            'monitor.html',
            'toolkit/PrinterWebStatus.mjs',
            'toolkit/WsdPrinterClient.mjs'
        ]
        const entries = await Promise.all(
            files.map(async (path) => [path, await readFile(new URL('../browser-extension/' + path, import.meta.url))])
        )
        entries.push(['LICENSE.txt', await readFile(new URL('../LICENSES/GPL-3.0-or-later.txt', import.meta.url))])
        return zipSync(Object.fromEntries(entries), { mtime: new Date(2026, 0, 1) })
    }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    await writeFile(new URL('../src/labelprinter-wifi.zip', import.meta.url), await ExtensionPackage.build())
}
