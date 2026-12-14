// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { NetworkPrinterPreferences } from '../src/NetworkPrinterPreferences.mjs'

const STORAGE_KEY = 'labelprinter.app.network.printer.v1'

/**
 * Creates an in-memory Storage stand-in.
 * @param {Record<string, string>} [initial={}]
 * @returns {{ getItem: Function, setItem: Function, removeItem: Function, data: Map<string, string> }}
 */
function createStorage(initial = {}) {
    const data = new Map(Object.entries(initial))
    return {
        data,
        getItem: (key) => (data.has(key) ? data.get(key) : null),
        setItem: (key, value) => data.set(key, String(value)),
        removeItem: (key) => data.delete(key)
    }
}

describe('network printer preferences', () => {
    it('starts empty and uses one storage key', () => {
        assert.equal(NetworkPrinterPreferences.STORAGE_KEY, STORAGE_KEY)
        assert.deepEqual(new NetworkPrinterPreferences(createStorage()).read(), { host: '', printer: '', tapeWidth: 0 })
    })

    it('remembers address, model and the tape width of the last job', () => {
        const storage = createStorage()
        const preferences = new NetworkPrinterPreferences(storage)

        preferences.setHost('192.168.0.50')
        assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)), { host: '192.168.0.50' })

        preferences.setPrinter('E550W')
        preferences.setTapeWidth('192.168.0.50', 18)
        assert.deepEqual(new NetworkPrinterPreferences(storage).read(), { host: '192.168.0.50', printer: 'E550W', tapeWidth: 18 })
    })

    it('forgets the tape width when the address changes, because it belongs to one device', () => {
        const preferences = new NetworkPrinterPreferences(createStorage())
        preferences.setHost('192.168.0.50')
        preferences.setPrinter('E550W')
        preferences.setTapeWidth('192.168.0.50', 18)

        preferences.setHost('192.168.0.50')
        assert.equal(preferences.read().tapeWidth, 18, 'the same address keeps it')

        preferences.setHost('192.168.0.51')
        assert.deepEqual(preferences.read(), { host: '192.168.0.51', printer: 'E550W', tapeWidth: 0 })
    })

    it('ignores a tape width for another address and values that are no width', () => {
        const preferences = new NetworkPrinterPreferences(createStorage())
        preferences.setHost('192.168.0.50')

        preferences.setTapeWidth('192.168.0.99', 12)
        preferences.setTapeWidth('', 12)
        preferences.setTapeWidth('192.168.0.50', 0)
        preferences.setTapeWidth('192.168.0.50', Number.NaN)
        assert.equal(preferences.read().tapeWidth, 0)
    })

    it('removes the record when nothing is left to remember', () => {
        const storage = createStorage()
        const preferences = new NetworkPrinterPreferences(storage)
        preferences.setHost('192.168.0.50')
        preferences.setTapeWidth('192.168.0.50', 12)

        preferences.setHost('')
        assert.equal(storage.getItem(STORAGE_KEY), null)

        preferences.setPrinter('P750W')
        preferences.setHost('')
        assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)), { printer: 'P750W' })
    })

    it('survives broken data, failing storage and no storage at all', () => {
        for (const stored of ['{broken', '"text"', '[]', JSON.stringify({ host: 5, printer: {}, tapeWidth: 'wide' })]) {
            assert.deepEqual(
                new NetworkPrinterPreferences(createStorage({ [STORAGE_KEY]: stored })).read(),
                { host: '', printer: '', tapeWidth: 0 },
                stored
            )
        }

        const failing = {
            getItem() {
                throw new Error('denied')
            },
            setItem() {
                throw new Error('denied')
            },
            removeItem() {
                throw new Error('denied')
            }
        }
        const blocked = new NetworkPrinterPreferences(failing)
        blocked.setHost('192.168.0.50')
        assert.equal(blocked.read().host, '')

        const none = new NetworkPrinterPreferences(null)
        none.setHost('192.168.0.50')
        assert.equal(none.read().host, '')
    })
})
