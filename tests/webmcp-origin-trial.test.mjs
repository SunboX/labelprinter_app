// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'

describe('webmcp origin trial configuration', () => {
    it('leaves origin-trial tokens to the hosting configuration', async () => {
        const html = await readFile('src/index.html', 'utf8')
        const htaccess = await readFile('src/.htaccess', 'utf8')
        assert.doesNotMatch(html, /http-equiv="origin-trial"/i)
        assert.doesNotMatch(htaccess, /Header\s+always\s+set\s+Origin-Trial\s+/i)
    })

    it('ships Apache header rules for live WebMCP hosting', async () => {
        const htaccess = await readFile('src/.htaccess', 'utf8')

        assert.match(htaccess, /Header\s+always\s+set\s+Origin-Agent-Cluster\s+"\?1"/)
        assert.match(htaccess, /Header\s+always\s+set\s+Permissions-Policy\s+"tools=\(self\)"/)
    })
})
