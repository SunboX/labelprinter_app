// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { unzipSync } from 'fflate'
import { NetworkPrinterStatus } from '../src/NetworkPrinterStatus.mjs'
import { ExtensionPackage } from '../tools/ExtensionPackage.mjs'

const host = 'printer.local'

/** Simulate one message from the MV3 worker. Each read must have new timestamps. */
function response(overrides = {}) {
    const now = Date.now()
    const sample = {
        startedAt: now,
        htmlAt: now,
        wsdAt: now,
        display: 'READY',
        level: 'ok',
        media: 'Not Empty',
        mediaName: '9mm',
        width: 9,
        state: 'Idle',
        reason: 'None',
        queued: 0,
        ...overrides
    }
    return { status: 'ready', host, sample }
}

describe('network status client and installation package', () => {
    it('sends fresh, host-bound requests to the extension ID derived from the downloaded manifest', async () => {
        const archive = await ExtensionPackage.build()
        assert.deepEqual(archive, await ExtensionPackage.build())
        const files = unzipSync(archive)
        const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']))
        const id = createHash('sha256')
            .update(Buffer.from(manifest.key, 'base64'))
            .digest('hex')
            .slice(0, 32)
            .replace(/./g, (c) => String.fromCharCode(97 + Number.parseInt(c, 16)))
        assert.equal(manifest.manifest_version, 3)
        assert.ok(files[manifest.background.service_worker])
        assert.ok(files['LICENSE.txt'])
        for (const [file, bytes] of Object.entries(files)) {
            const path = file === 'LICENSE.txt' ? 'LICENSES/GPL-3.0-or-later.txt' : 'browser-extension/' + file
            assert.deepEqual(Buffer.from(bytes), await readFile(path))
            const text = new TextDecoder().decode(bytes)
            for (const match of text.matchAll(/(?:from |src=|href=)['"]\.\/([^'"]+)['"]/g)) {
                assert.ok(files[match[1]], match[1])
            }
        }
        const calls = []
        const client = new NetworkPrinterStatus({
            runtime: {
                sendMessage(extension, message) {
                    calls.push([extension, message])
                    return message.action === 'check' ? { status: 'ready', host } : response()
                }
            }
        })
        await client.check(host)
        for (let i = 0; i < 2; i++) {
            const reading = await client.read('http://PRINTER.local/general/status.html')
            assert.equal(reading.status, 'ready')
            assert.equal(NetworkPrinterStatus.issue(reading.sample), null)
        }
        assert.deepEqual(
            calls,
            ['check', 'read', 'read'].map((action) => [id, { type: 'labelprinter.status.v1', action, printer: 'E550W', host }])
        )
    })

    it('re-reads once after the two mismatched cover states recorded on the real device', async () => {
        for (const transition of [
            { display: 'COVER OPEN', width: null, level: 'error', state: 'Idle' },
            { display: 'READY', state: 'Stopped', reason: 'DoorOpen' }
        ]) {
            const waits = []
            let calls = 0
            const client = new NetworkPrinterStatus({
                runtime: { sendMessage: () => response(calls++ === 0 ? transition : {}) },
                wait: (ms) => waits.push(ms)
            })
            assert.equal((await client.read(host)).sample.width, 9)
            assert.equal(calls, 2)
            assert.deepEqual(waits, [1000])
        }
    })

    it('never retries indefinitely or falls back to manual mode mid-check', async () => {
        for (const retry of [response({ display: 'COVER OPEN' }), { status: 'unconfigured', host }, null]) {
            let calls = 0
            const client = new NetworkPrinterStatus({
                runtime: { sendMessage: () => (calls++ === 0 ? response({ display: 'COVER OPEN' }) : retry) },
                wait: () => {}
            })
            assert.equal((await client.read(host)).status, 'error')
            assert.equal(calls, 2)
        }
    })

    it('distinguishes an optional missing extension from a failed, partial or outdated live response', async () => {
        const checks = [
            [null, 'unavailable'],
            [
                {
                    sendMessage() {
                        throw Error('Could not establish connection. Receiving end does not exist.')
                    }
                },
                'unavailable'
            ],
            [{ sendMessage: () => ({ status: 'unconfigured', host }) }, 'unconfigured'],
            [{ sendMessage: () => ({ status: 'denied', host }) }, 'denied'],
            [{ sendMessage: () => Promise.reject(Error('Message port closed')) }, 'error'],
            [{ sendMessage: () => new Promise(() => {}) }, 'error'],
            [{ sendMessage: () => undefined }, 'error'],
            [{ sendMessage: () => ({ status: 'ready', host }) }, 'error'],
            [{ sendMessage: () => ({ ...response(), host: 'other.local' }) }, 'error'],
            [{ sendMessage: () => response({ startedAt: Date.now() - 50 }) }, 'error'],
            [{ sendMessage: () => response({ wsdAt: Date.now() + 10000 }) }, 'error']
        ]
        for (const [runtime, expected] of checks) {
            const client = new NetworkPrinterStatus({ runtime, timeoutMs: 10 })
            assert.equal((await client.read(host)).status, expected)
        }
    })

    it('does not send unsupported hostnames or public IP addresses to the extension', async () => {
        let calls = 0
        const client = new NetworkPrinterStatus({
            runtime: {
                sendMessage: () => {
                    calls++
                }
            }
        })
        for (const address of ['printer.example', 'printer.lan', '192.0.2.1', '172.32.0.1']) {
            assert.equal((await client.read(address)).status, 'unconfigured')
        }
        assert.equal(calls, 0)
    })
})
