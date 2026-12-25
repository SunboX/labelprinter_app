// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { ExactInputUtils } from '../src/ui/ExactInputUtils.mjs'

const expected = { autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }

/**
 * Reads a source file of the app.
 * @param {string} path
 * @returns {Promise<string>}
 */
function readSource(path) {
    return readFile(new URL(`../src/${path}`, import.meta.url), 'utf8')
}

describe('fields that keep exactly what was typed', () => {
    it('turns off the typing help of phones', () => {
        const attributes = {}
        const input = { setAttribute: (name, value) => (attributes[name] = value) }
        assert.equal(ExactInputUtils.keepAsTyped(input), input)
        assert.deepEqual(attributes, expected)
    })

    it('covers the content of QR codes and barcodes, but not label texts', async () => {
        assert.match(
            await readSource('ui/ItemsEditor.mjs'),
            /item\.type === 'text' \? document\.createElement\('textarea'\) : ExactInputUtils\.keepAsTyped\(document\.createElement\('input'\)\)/
        )
    })

    it('covers names and default values of parameters', async () => {
        const source = await readSource('ui/ParameterPanel.mjs')
        for (const field of ['nameInput', 'defaultInput']) {
            assert.ok(source.includes(`const ${field} = ExactInputUtils.keepAsTyped(document.createElement('input'))`), field)
        }
    })

    it('covers the address of the printer and the Bluetooth identifiers', async () => {
        const html = await readSource('index.html')
        for (const field of ['data-network-host', 'data-ble-service', 'data-ble-write', 'data-ble-notify', 'data-ble-filter']) {
            const [tag] = html.match(new RegExp(`<input[^>]*\\s${field}\\s[^>]*>`))
            for (const [name, value] of Object.entries(expected)) {
                assert.ok(tag.includes(`${name}="${value}"`), `${field} ${name}`)
            }
        }
    })
})
