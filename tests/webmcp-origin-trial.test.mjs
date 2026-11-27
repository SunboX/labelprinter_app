// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'

describe('webmcp origin trial configuration', () => {
    it('keeps the production token out of the shared HTML', async () => {
        const html = await readFile('src/index.html', 'utf8')
        assert.doesNotMatch(html, /http-equiv="origin-trial"/i)
    })

    it('serves a first-party WebMCP trial token only for labelprinter.app', async () => {
        const htaccess = await readFile('src/.htaccess', 'utf8')
        const rule = htaccess.match(/Header always set Origin-Trial "([A-Za-z0-9+/]+=*)" "([^"]+)"/)
        assert.ok(rule)
        assert.equal(rule[2], 'expr=tolower(%{HTTP_HOST}) =~ /^labelprinter[.]app(:443)?$/')

        const token = Buffer.from(rule[1], 'base64')
        // A Chrome v2 token has a one-byte version, a 64-byte signature, and a four-byte payload length.
        assert.equal(token[0], 2)
        assert.equal(token.readUInt32BE(65), token.length - 69)
        const payload = JSON.parse(token.toString('utf8', 69))
        assert.equal(payload.origin, 'https://labelprinter.app:443')
        assert.equal(payload.feature, 'WebMCP')
        assert.ok(Number.isSafeInteger(payload.expiry) && payload.expiry > 0)
        assert.notEqual(payload.isSubdomain, true)
        assert.notEqual(payload.isThirdParty, true)
    })

    it('ships Apache header rules for live WebMCP hosting', async () => {
        const htaccess = await readFile('src/.htaccess', 'utf8')

        assert.match(htaccess, /Header\s+always\s+set\s+Origin-Agent-Cluster\s+"\?1"/)
        assert.match(htaccess, /Header\s+always\s+set\s+Permissions-Policy\s+"tools=\(self\)"/)
    })
})
