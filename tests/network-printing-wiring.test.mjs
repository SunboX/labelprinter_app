// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'

/**
 * Reads a repository file as text.
 * @param {string} relativePath
 * @returns {Promise<string>}
 */
async function readRepoFile(relativePath) {
    return readFile(new URL(`../${relativePath}`, import.meta.url), 'utf8')
}

/**
 * Lists all leaf keys of a nested message object as dotted paths.
 * @param {object} node
 * @param {string} [prefix='']
 * @returns {string[]}
 */
function listLeafKeys(node, prefix = '') {
    return Object.entries(node).flatMap(([key, value]) =>
        value && typeof value === 'object' ? listLeafKeys(value, `${prefix}${key}.`) : [`${prefix}${key}`]
    )
}

describe('network printing wiring', () => {
    it('offers Wi-Fi / LAN as a backend with address field, connection check and printer web page link', async () => {
        const html = await readRepoFile('src/index.html')

        assert.match(html, /<option value="net" data-i18n="sidebar\.printer\.backendNet">/)
        assert.match(html, /data-network-host/)
        assert.match(html, /data-network-check/)
        assert.match(html, /data-network-info aria-live="polite"/)
        // The link leaves the app for a device page: it must not hand over the opener or the referrer.
        assert.match(html, /<a[^>]*data-network-web-link[^>]*target="_blank"[^>]*rel="noopener noreferrer"/)
        assert.doesNotMatch(html, /data-network-search|data-network-printer/)
    })

    it('maps every network control used by the panel', async () => {
        const elements = await readRepoFile('src/AppElements.mjs')
        const panel = await readRepoFile('src/ui/NetworkPrinterPanel.mjs')
        const used = new Set(Array.from(panel.matchAll(/#els\.(network[A-Za-z]+)/g), (match) => match[1]))

        assert.deepEqual([...used].sort(), [
            'networkCheck',
            'networkDirectHost',
            'networkFields',
            'networkHint',
            'networkHost',
            'networkInfo',
            'networkSetup',
            'networkStatus',
            'networkWebLink'
        ])
        for (const key of used) {
            assert.match(elements, new RegExp(`\\b${key}: safeRoot\\.querySelector\\('(\\[data-network-|\\.network-)`), key)
        }
    })

    it('offers a local extension download, setup steps and a read-only status check', async () => {
        const html = await readRepoFile('src/index.html')
        assert.match(html, /<button type="button"[^>]+data-network-status[^>]+hidden/)
        const setup = html.match(/<details[^>]+data-network-setup[^>]+hidden[^>]*>([\s\S]*?)<\/details>/)?.[1]
        assert.ok(setup)
        assert.match(setup, /href="\.\/labelprinter-wifi\.zip"[^>]*download/)
        for (const locale of ['de', 'en']) {
            const messages = JSON.parse(await readRepoFile(`src/i18n/${locale}.json`))
            const instructions = messages.sidebar.network.setup
            assert.match(instructions.install, /chrome:\/\/extensions/)
            assert.match(instructions.install, /edge:\/\/extensions/)
            assert.match(instructions.load, /manifest\.json/)
            assert.match(instructions.activate, /Automatische Prüfung aktivieren/)
            assert.ok(instructions.verify.includes(messages.network.status))
            assert.match(messages.network.measurement, /\{\{width\}\}/)
        }
    })

    it('prints from the browser alone: no server route, no proxy, no server setting', async () => {
        const server = await readRepoFile('src/server.mjs')
        const envExample = await readRepoFile('.env.example')
        const controller = await readRepoFile('src/ui/PrintController.mjs')

        assert.doesNotMatch(server, /network-printers|labelprinterkit-web\/src\/node|NetworkPrinter/)
        assert.doesNotMatch(envExample, /NETWORK_PRINTING/)
        assert.match(controller, /WebNetworkBackend/)
        assert.doesNotMatch(controller, /NetworkBridgeBackend|resolveNetworkPrinterEndpoint/)
    })

    it('accepts the network and Bluetooth Classic backends wherever backends are validated', async () => {
        assert.match(await readRepoFile('src/server.mjs'), /enum: \['usb', 'ble', 'net', 'serial'\]/)
        assert.match(await readRepoFile('api/chat.php'), /'enum' => \['usb', 'ble', 'net', 'serial'\]/)
    })

    it('has the same network texts in English and German', async () => {
        const en = JSON.parse(await readRepoFile('src/i18n/en.json'))
        const de = JSON.parse(await readRepoFile('src/i18n/de.json'))

        assert.deepEqual(listLeafKeys(de.network).sort(), listLeafKeys(en.network).sort())
        assert.deepEqual(listLeafKeys(de.sidebar.network).sort(), listLeafKeys(en.sidebar.network).sort())
        for (const messages of [en, de]) {
            assert.equal(typeof messages.sidebar.printer.backendNet, 'string')
            assert.match(messages.print.networkSending, /\{\{host\}\}/)
            assert.equal(typeof messages.print.networkHostMissing, 'string')
            assert.match(messages.sidebar.network.directHint, /142/)
        }
    })

    it('uses every network text and defines every network text it uses', async () => {
        const en = JSON.parse(await readRepoFile('src/i18n/en.json'))
        const sources = (
            await Promise.all(
                [
                    'src/index.html',
                    'src/ui/NetworkPrinterPanel.mjs',
                    'src/NetworkPrinterMessageUtils.mjs',
                    'src/ui/PrintController.mjs'
                ].map(readRepoFile)
            )
        ).join('\n')
        const defined = [...listLeafKeys(en.network, 'network.'), ...listLeafKeys(en.sidebar.network, 'sidebar.network.')]
        const referenced = Array.from(sources.matchAll(/['"]((?:sidebar\.)?network\.[A-Za-z.]+)['"]/g), (match) => match[1])

        for (const key of defined) {
            assert.ok(referenced.includes(key), `${key} is defined but never used`)
        }
        for (const key of referenced) {
            assert.ok(defined.includes(key), `${key} is used but not defined`)
        }
    })

    it('loads the network styles through the stylesheet entrypoint', async () => {
        assert.match(await readRepoFile('src/style.css'), /@import '\.\/styles\/40-network\.css';/)
        const css = await readRepoFile('src/styles/40-network.css')
        for (const selector of ['.network-fields', '.network-actions', '.network-link', '.network-info']) {
            assert.ok(css.includes(selector), selector)
        }
    })

    it('offers the Wireless Direct IP as a button with localized instructions and no prefilled address', async () => {
        const html = await readRepoFile('src/index.html')
        const guide = html.match(/<details[^>]*data-e550w-guide[^>]*hidden[^>]*>([\s\S]*?)<\/details>/)?.[1]
        assert.ok(guide)
        assert.match(guide, /<summary data-i18n="sidebar\.network\.direct\.title">/)
        assert.match(guide, /id="direct-address-hint" data-i18n="sidebar\.network\.direct\.address"/)
        assert.match(
            guide,
            /<button type="button"[^>]*data-network-direct-host aria-describedby="direct-address-hint">\s*192\.168\.118\.1\s*<\/button>/
        )
        assert.doesNotMatch(html, /<input[^>]*data-network-host[^>]*\bvalue=/)
        for (const locale of ['de', 'en']) {
            const messages = JSON.parse(await readRepoFile(`src/i18n/${locale}.json`))
            const { direct } = messages.sidebar.network
            assert.match(direct.title, /E550W/)
            assert.ok(direct.prepare.includes(messages.offline.ready))
            assert.match(direct.enable, /WLAN → (Netzwerkmodus → Direktmodus|Network Mode → Direct Mode)/)
            assert.match(direct.password, /WLAN → (Netzwerkeinstellung → Direktmodus|Network Setting → Direct Mode)/)
            assert.match(direct.password, /SSID/)
            assert.match(direct.password, /OK/)
            assert.match(direct.password, /Passwort|password/)
            assert.match(direct.address, locale === 'de' ? /IP-Adresse.*prüft die Verbindung/ : /IP address.*check the connection/)
        }
    })

    it('only includes the PT-E550W Wireless Direct IP in the editor and printer guide', async () => {
        const files = [
            'src/index.html',
            'src/i18n/en.json',
            'src/i18n/de.json',
            'docs/printers-and-connections.md',
            'docs/troubleshooting.md'
        ]
        for (const file of files) {
            const addresses = (await readRepoFile(file)).match(/\b192\.168\.\d+\.\d+\b/g) || []
            const showsDirectAddress = file === 'src/index.html' || file === 'docs/printers-and-connections.md'
            assert.deepEqual(addresses, showsDirectAddress ? ['192.168.118.1'] : [], file)
        }
    })
})
