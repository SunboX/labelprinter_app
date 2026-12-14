// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { ConnectionSettingsPanel } from '../src/ui/ConnectionSettingsPanel.mjs'

const PRINTER_IDS = ['P700', 'P750W', 'E500', 'E550W', 'H500']

/**
 * Creates fake form elements and a recording network panel.
 * @param {string} [backend='usb']
 * @param {{ printer?: string, rememberedPrinter?: string }} [options={}]
 * @returns {{ panel: ConnectionSettingsPanel, els: Record<string, any>, state: object, events: Record<string, Function>, network: { bound: number, active: boolean[], remembered: string[] }, listAvailablePrinters: () => string[] }}
 */
function createHarness(backend = 'usb', options = {}) {
    const events = {}
    const els = {}
    for (const key of ['mode', 'printer', 'bleService', 'bleWrite', 'bleNotify', 'bleFilter']) {
        els[key] = {
            value: '',
            addEventListener(type, callback) {
                events[`${key}:${type}`] = callback
            }
        }
    }
    els.bleFields = { hidden: true }
    els.mode.value = backend
    els.printer.options = PRINTER_IDS.map((value) => ({ value, hidden: false, disabled: false }))
    els.printer.value = options.printer || 'P700'
    const state = {
        backend,
        printer: options.printer || 'P700',
        ble: { serviceUuid: 'service', writeCharacteristicUuid: 'write', notifyCharacteristicUuid: 'notify', namePrefix: 'PT-' },
        network: { host: '' }
    }
    const network = { bound: 0, active: [], remembered: [] }
    const networkPrinterPanel = {
        rememberedPrinter: options.rememberedPrinter || '',
        bind() {
            network.bound += 1
        },
        setActive(isActive) {
            network.active.push(isActive)
        },
        rememberPrinter(printer) {
            network.remembered.push(printer)
        }
    }
    const panel = new ConnectionSettingsPanel(
        els,
        state,
        (key) => key,
        () => {},
        { networkPrinterPanel }
    )
    panel.bind()
    const listAvailablePrinters = () =>
        els.printer.options.filter((option) => !option.hidden && !option.disabled).map((option) => option.value)
    return { panel, els, state, events, network, listAvailablePrinters }
}

describe('connection settings panel', () => {
    it('shows only the fields of the selected backend', () => {
        const { panel, els, state, events, network } = createHarness('usb')

        panel.syncFromState()
        assert.equal(els.bleFields.hidden, true)
        assert.deepEqual(network.active, [false])

        els.mode.value = 'ble'
        events['mode:change']()
        assert.equal(state.backend, 'ble')
        assert.equal(els.bleFields.hidden, false)
        assert.equal(network.active.at(-1), false)

        els.mode.value = 'net'
        events['mode:change']()
        assert.equal(state.backend, 'net')
        assert.equal(els.bleFields.hidden, true)
        assert.equal(network.active.at(-1), true)
        assert.equal(network.bound, 1)
    })

    it('keeps printer model and BLE settings in the state', () => {
        const { panel, els, state, events } = createHarness('ble')

        panel.syncFromState()
        assert.equal(els.bleService.value, 'service')
        assert.equal(els.bleWrite.value, 'write')
        assert.equal(els.bleNotify.value, 'notify')
        assert.equal(els.bleFilter.value, 'PT-')

        els.printer.value = 'E550W'
        events['printer:change']()
        events['bleService:input']({ target: { value: 'service-2' } })
        events['bleWrite:input']({ target: { value: 'write-2' } })
        events['bleNotify:input']({ target: { value: '' } })
        events['bleFilter:input']({ target: { value: 'PT-E' } })

        assert.equal(state.printer, 'E550W')
        assert.deepEqual(state.ble, {
            serviceUuid: 'service-2',
            writeCharacteristicUuid: 'write-2',
            notifyCharacteristicUuid: '',
            namePrefix: 'PT-E'
        })
    })

    it('offers only printer models with a network interface while Wi-Fi / LAN is selected', () => {
        const { panel, els, state, events, listAvailablePrinters } = createHarness('usb', { printer: 'P700' })

        panel.syncFromState()
        assert.deepEqual(listAvailablePrinters(), PRINTER_IDS)
        assert.equal(state.printer, 'P700')

        els.mode.value = 'net'
        events['mode:change']()
        assert.deepEqual(listAvailablePrinters(), ['P750W', 'E550W'])
        // Both flags: `hidden` removes the entry, `disabled` covers browsers that still show it.
        assert.deepEqual(
            els.printer.options.filter((option) => option.hidden !== option.disabled),
            []
        )

        els.mode.value = 'ble'
        events['mode:change']()
        assert.deepEqual(listAvailablePrinters(), PRINTER_IDS)
    })

    it('selects a network model when the current one cannot print over the network', () => {
        const fresh = createHarness('usb', { printer: 'P700' })
        fresh.els.mode.value = 'net'
        fresh.events['mode:change']()
        // Nothing is known about the device: the model network printing was verified with.
        assert.equal(fresh.state.printer, 'E550W')
        assert.equal(fresh.els.printer.value, 'E550W')
        assert.equal(fresh.network.remembered.at(-1), 'E550W')

        const returning = createHarness('usb', { printer: 'H500', rememberedPrinter: 'P750W' })
        returning.els.mode.value = 'net'
        returning.events['mode:change']()
        assert.equal(returning.state.printer, 'P750W', 'the model used last over the network')

        const stale = createHarness('usb', { printer: 'H500', rememberedPrinter: 'P700' })
        stale.els.mode.value = 'net'
        stale.events['mode:change']()
        assert.equal(stale.state.printer, 'E550W', 'a remembered model without network interface is ignored')

        const matching = createHarness('net', { printer: 'P750W', rememberedPrinter: 'E550W' })
        matching.panel.syncFromState()
        assert.equal(matching.state.printer, 'P750W', 'a fitting selection is kept')
        assert.equal(matching.network.remembered.at(-1), 'P750W')
    })

    it('corrects a project or an automation that combines Wi-Fi / LAN with a model without network interface', () => {
        const loaded = createHarness('net', { printer: 'E500' })
        loaded.panel.syncFromState()
        assert.equal(loaded.state.printer, 'E550W')
        assert.equal(loaded.els.printer.value, 'E550W')

        // The assistant sets the select directly and fires the change event.
        loaded.els.printer.value = 'P700'
        loaded.events['printer:change']()
        assert.equal(loaded.state.printer, 'E550W')
        assert.equal(loaded.els.printer.value, 'E550W')

        loaded.els.printer.value = 'P750W'
        loaded.events['printer:change']()
        assert.equal(loaded.state.printer, 'P750W')
        assert.equal(loaded.network.remembered.at(-1), 'P750W')
    })

    it('does not touch the model choice of USB and BLE', () => {
        const { els, state, events, network } = createHarness('usb', { printer: 'P700' })
        els.printer.value = 'H500'
        events['printer:change']()
        assert.equal(state.printer, 'H500')
        assert.deepEqual(network.remembered, [])
    })

    it('takes the network models from the printer classes of the toolkit', async () => {
        const { AppRuntimeConfig } = await import('../src/AppRuntimeConfig.mjs')
        assert.deepEqual(AppRuntimeConfig.createNetworkPrinterIds(), ['P750W', 'E550W'])
        assert.ok(AppRuntimeConfig.createNetworkPrinterIds().includes(AppRuntimeConfig.getDefaultNetworkPrinterId()))
    })

    it('is wired into the app controller', async () => {
        const mainSource = await readFile('src/main.mjs', 'utf8')
        assert.match(mainSource, /import\s+\{\s*ConnectionSettingsPanel\s*\}\s+from\s+'\.\/ui\/ConnectionSettingsPanel\.mjs'/)
        assert.match(mainSource, /new ConnectionSettingsPanel\(elsRef, stateRef/)
        assert.match(mainSource, /this\.connectionSettings\.bind\(\)/)
        assert.equal(mainSource.match(/this\.connectionSettings\.syncFromState\(\)/g)?.length, 2)
    })

    it('keeps the selected network printer out of saved projects', async () => {
        const { ProjectIoUtils } = await import('../src/ProjectIoUtils.mjs')
        const { AppRuntimeConfig } = await import('../src/AppRuntimeConfig.mjs')
        let id = 0
        const defaultState = AppRuntimeConfig.createDefaultState(() => `item-${++id}`)
        assert.deepEqual(defaultState.network, { host: '' })

        const payload = ProjectIoUtils.buildProjectPayload({ ...defaultState, backend: 'net', network: { host: '192.168.0.50' } })
        assert.equal(payload.backend, 'net')
        assert.equal('network' in payload, false)
        assert.doesNotMatch(JSON.stringify(payload), /192\.168\.0\.50/)

        const restored = ProjectIoUtils.normalizeProjectState({ ...payload, network: { host: '10.0.0.1' } }, defaultState)
        assert.equal(restored.state.backend, 'net')
        // A printer address inside a project file must not redirect print jobs.
        assert.doesNotMatch(JSON.stringify(restored.state), /10\.0\.0\.1/)
        assert.equal(ProjectIoUtils.normalizeProjectState({ ...payload, backend: 'serial' }, defaultState).state.backend, 'usb')
    })
})
