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

    it('matches each first-party WebMCP token to its registered host', async () => {
        const htaccess = await readFile('src/.htaccess', 'utf8')
        const rules = [...htaccess.matchAll(/Header always set Origin-Trial "([A-Za-z0-9+/]+=*)" "([^"]+)"/g)]
        const expectedConditions = new Map([
            ['https://labelprinter.app:443', 'expr=tolower(%{HTTP_HOST}) =~ /^labelprinter[.]app(:443)?$/'],
            [
                'https://www.labelprinter.app:443',
                "expr=%{HTTPS} == 'on' && tolower(%{HTTP_HOST}) =~ /^www[.]labelprinter[.]app(:443)?$/"
            ]
        ])
        assert.equal(rules.length, expectedConditions.size)
        for (const [, encodedToken, condition] of rules) {
            const token = Buffer.from(encodedToken, 'base64')
            // A Chrome v2 token has a one-byte version, a 64-byte signature, and a four-byte payload length.
            assert.equal(token[0], 2)
            assert.equal(token.readUInt32BE(65), token.length - 69)
            const payload = JSON.parse(token.toString('utf8', 69))
            assert.equal(condition, expectedConditions.get(payload.origin))
            assert.ok(expectedConditions.delete(payload.origin))
            assert.equal(payload.feature, 'WebMCP')
            assert.ok(Number.isSafeInteger(payload.expiry) && payload.expiry > 0)
            assert.notEqual(payload.isSubdomain, true)
            assert.notEqual(payload.isThirdParty, true)
        }
    })

    it('redirects HTTP requests on www to the same path on HTTPS', async () => {
        const htaccess = await readFile('src/.htaccess', 'utf8')
        const redirect = [
            'RewriteCond %{HTTP_HOST} ^www[.]labelprinter[.]app(:80)?$ [NC]',
            'RewriteCond %{HTTPS} !=on',
            'RewriteRule ^ https://www.labelprinter.app%{REQUEST_URI} [R=308,L,NE]'
        ]
        assert.ok(htaccess.includes(redirect.join('\n    ')))
    })

    it('ships Apache header rules for live WebMCP hosting', async () => {
        const htaccess = await readFile('src/.htaccess', 'utf8')

        assert.match(htaccess, /Header\s+always\s+set\s+Origin-Agent-Cluster\s+"\?1"/)
        assert.match(htaccess, /Header\s+always\s+set\s+Permissions-Policy\s+"tools=\(self\)"/)
    })
})
