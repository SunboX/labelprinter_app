// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { AppRuntimeConfig } from '../src/AppRuntimeConfig.mjs'
import { PrinterCatalog } from '../src/PrinterCatalog.mjs'
import { ConnectionSettingsPanel } from '../src/ui/ConnectionSettingsPanel.mjs'

const PRINTER_IDS = PrinterCatalog.models.map((model) => model.id)
const USB_PRINTER_IDS = PRINTER_IDS.filter((id) => id !== 'P300BT')
const SERIAL_PRINTER_IDS = PRINTER_IDS.filter((id) => PrinterCatalog.supportsBackend(id, 'serial'))
const NETWORK_PRINTER_IDS = AppRuntimeConfig.createNetworkPrinterIds()

/**
 * Creates fake form elements and a recording network panel.
 * @param {string} [backend='usb']
 * @param {{ printer?: string, rememberedPrinter?: string }} [options={}]
 * @returns {{ panel: ConnectionSettingsPanel, els: Record<string, any>, state: object, events: Record<string, Function>, network: { bound: number, active: boolean[], remembered: string[] }, listAvailablePrinters: () => string[] }}
 */
function createHarness(backend = 'usb', options = {}) {
    const events = {}
    const els = {}
    for (const key of ['mode', 'printer', 'media', 'resolution', 'bleService', 'bleWrite', 'bleNotify', 'bleFilter']) {
        els[key] = {
            value: '',
            addEventListener(type, callback) {
                events[`${key}:${type}`] = callback
            }
        }
    }
    els.bleFields = { hidden: true }
    els.serialHint = { hidden: true }
    els.e550wGuide = { hidden: true }
    els.laminatedHint = { hidden: true }
    els.mode.value = backend
    els.printer.options = []
    els.printer.ownerDocument = { createElement: () => ({ dataset: {} }) }
    els.printer.appendChild = (option) => els.printer.options.push(option)
    els.printerWarning = { hidden: true, textContent: '' }
    els.media.options = ['W3_5', 'W6', 'W9', 'W12', 'W18', 'W24', 'W36'].map((value) => ({ value }))
    els.media.value = 'W9'
    els.resolution.options = ['LOW', 'HIGH'].map((value) => ({ value }))
    els.resolution.value = 'LOW'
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
        (key, params) => (key === 'formats.resolutionOption' ? `${params.id} ${params.x}x${params.y}` : `${key} ${params?.printer}`),
        () => {},
        { networkPrinterPanel }
    )
    panel.bind()
    const listAvailablePrinters = () =>
        els.printer.options.filter((option) => !option.hidden && !option.disabled).map((option) => option.value)
    return { panel, els, state, events, network, listAvailablePrinters }
}

describe('connection settings panel', () => {
    it('populates every registered model once and restores the selected model on sync', () => {
        const { panel, els, state, listAvailablePrinters } = createHarness('usb', { printer: 'P710BT' })
        panel.syncFromState()
        assert.equal(els.printer.value, 'P710BT')
        assert.deepEqual(listAvailablePrinters(), USB_PRINTER_IDS)
        assert.deepEqual(
            els.printer.options.map((option) => option.value),
            PRINTER_IDS
        )
        assert.ok(els.printer.options.every((option) => option.textContent.length > 0))
        assert.deepEqual(new Set(PRINTER_IDS), new Set(Object.keys(AppRuntimeConfig.createPrinterMap())))

        state.printer = 'D610BT'
        panel.syncFromState()
        assert.equal(els.printer.value, 'D610BT')
        assert.deepEqual(listAvailablePrinters(), USB_PRINTER_IDS)
    })

    it('warns about incompatible settings without resizing the project, even before media change handlers run', () => {
        const { panel, els, events } = createHarness('usb', { printer: 'P710BT' })
        els.media.value = 'W24'
        els.resolution.value = 'HIGH'
        panel.syncFromState()
        assert.equal(els.printerWarning.hidden, true)

        els.printer.value = 'E310BT'
        events['printer:change']()
        assert.equal(els.media.value, 'W24')
        assert.equal(els.resolution.value, 'HIGH')
        assert.deepEqual(
            els.media.options.filter((option) => option.disabled).map((option) => option.value),
            ['W24', 'W36']
        )
        assert.deepEqual(
            els.resolution.options.filter((option) => option.disabled).map((option) => option.value),
            ['HIGH']
        )
        assert.equal(els.printerWarning.hidden, false)
        assert.match(els.printerWarning.textContent, /print\.incompatibleSettings.*E310BT/)
        assert.equal(els.media.ariaInvalid, 'true')
        assert.equal(els.resolution.ariaInvalid, 'true')

        els.media.value = 'W18'
        events['media:change']()
        assert.equal(els.printerWarning.hidden, false)
        assert.equal(els.media.ariaInvalid, 'false')
        els.resolution.value = 'LOW'
        events['resolution:change']()
        assert.equal(els.printerWarning.hidden, true)
        assert.equal(els.printerWarning.textContent, '')
        assert.equal(els.resolution.ariaInvalid, 'false')
    })

    it('shows physical DPI and removes unsupported rates after changing printers', () => {
        const { panel, els, events } = createHarness('usb', { printer: 'P710BT' })
        panel.syncFromState()
        const [low, high] = els.resolution.options
        assert.equal(low.textContent, 'LOW 180x180')
        assert.equal(high.textContent, 'HIGH 180x360')

        els.printer.value = 'P900W'
        events['printer:change']()
        assert.equal(low.textContent, 'LOW 360x360')
        assert.equal(els.laminatedHint.hidden, true)
        els.resolution.value = 'HIGH'
        events['resolution:change']()
        assert.equal(els.laminatedHint.hidden, false)
        els.printer.value = 'E310BT'
        events['printer:change']()
        assert.equal(low.textContent, 'LOW 180x180')
        assert.equal(high.textContent, 'HIGH')
        assert.equal(high.disabled, true)
        assert.equal(els.laminatedHint.hidden, true)
    })

    it('keeps 36 mm projects intact when switching between wide and narrow printers', () => {
        const { panel, els, events } = createHarness('net', { printer: 'P950NW' })
        els.media.value = 'W36'
        panel.syncFromState()
        const wideTape = els.media.options.find((option) => option.value === 'W36')
        assert.equal(wideTape.disabled, false)
        assert.equal(els.printerWarning.hidden, true)

        els.printer.value = 'P750W'
        events['printer:change']()
        assert.equal(wideTape.disabled, true)
        assert.equal(els.printerWarning.hidden, false)
        assert.equal(els.media.value, 'W36')

        els.printer.value = 'P900W'
        events['printer:change']()
        assert.equal(wideTape.disabled, false)
        assert.equal(els.printerWarning.hidden, true)
        assert.equal(els.media.value, 'W36')
    })

    it('reapplies limits on project or locale reload and releases them on network fallback', () => {
        const { panel, els, events } = createHarness('usb', { printer: 'D410' })
        panel.syncFromState()
        els.media.options = [{ value: 'W18' }, { value: 'W24' }]
        els.media.value = 'W24'
        els.resolution.options = [{ value: 'LOW' }, { value: 'HIGH' }]
        panel.syncFromState()
        assert.equal(els.media.options[1].disabled, true)
        assert.equal(els.resolution.options[1].disabled, true)
        assert.equal(els.printerWarning.hidden, false)

        els.mode.value = 'net'
        events['mode:change']()
        assert.equal(els.printer.value, 'E550W')
        assert.equal(els.media.options[1].disabled, false)
        assert.equal(els.resolution.options[1].disabled, false)
        assert.equal(els.printerWarning.hidden, true)
    })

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

    it('shows Wireless Direct help only for the selected PT-E550W on Wi-Fi / LAN', () => {
        const { panel, els, events, state } = createHarness('usb', { printer: 'E550W' })
        panel.syncFromState()
        assert.equal(els.e550wGuide.hidden, true)

        els.mode.value = 'net'
        events['mode:change']()
        assert.equal(els.e550wGuide.hidden, false)

        els.printer.value = 'P750W'
        events['printer:change']()
        assert.equal(els.e550wGuide.hidden, true)

        state.printer = 'E550W'
        panel.syncFromState()
        assert.equal(els.e550wGuide.hidden, false)

        els.mode.value = 'usb'
        events['mode:change']()
        assert.equal(els.e550wGuide.hidden, true)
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

    it('shows pairing instructions only for Bluetooth Classic and keeps a compatible model on switching backends', () => {
        const { panel, els, state, events, listAvailablePrinters } = createHarness('usb')
        panel.syncFromState()
        assert.equal(els.serialHint.hidden, true)
        assert.ok(!listAvailablePrinters().includes('P300BT'))

        els.mode.value = 'serial'
        events['mode:change']()
        assert.equal(els.serialHint.hidden, false)
        assert.equal(els.bleFields.hidden, true)
        assert.deepEqual(listAvailablePrinters(), SERIAL_PRINTER_IDS)
        assert.ok(listAvailablePrinters().includes('P300BT'))
        assert.ok(!listAvailablePrinters().includes('P700'))
        assert.equal(state.printer, 'P300BT')
        assert.equal(els.printer.value, 'P300BT')
        els.mode.value = 'usb'
        events['mode:change']()
        assert.equal(state.printer, 'P700')
        assert.equal(els.serialHint.hidden, true)

        els.printer.value = 'D460BT'
        events['printer:change']()
        els.mode.value = 'serial'
        events['mode:change']()
        assert.equal(state.printer, 'D460BT')
    })

    it('opens a Bluetooth Classic project and guards against selecting incompatible models programmatically', () => {
        const { panel, els, state, events } = createHarness('serial', { printer: 'P710BT' })
        panel.syncFromState()
        assert.equal(els.serialHint.hidden, false)
        assert.equal(state.printer, 'P710BT')
        els.printer.value = 'H500'
        events['printer:change']()
        assert.equal(state.printer, 'P300BT')
        assert.equal(els.printer.value, 'P300BT')
        els.mode.value = 'ble'
        events['mode:change']()
        assert.equal(els.serialHint.hidden, true)
        assert.equal(state.printer, 'P300BT')
    })

    it('offers only printer models with a network interface while Wi-Fi / LAN is selected', () => {
        const { panel, els, state, events, listAvailablePrinters } = createHarness('usb', { printer: 'P700' })

        panel.syncFromState()
        assert.deepEqual(listAvailablePrinters(), USB_PRINTER_IDS)
        assert.equal(state.printer, 'P700')

        els.mode.value = 'net'
        events['mode:change']()
        assert.deepEqual(listAvailablePrinters(), NETWORK_PRINTER_IDS)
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
        assert.equal(fresh.els.e550wGuide.hidden, false)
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

    it('takes the network models from the printer classes of the toolkit', () => {
        for (const id of ['P750W', 'E550W', 'P900W', 'P950NW']) {
            assert.ok(NETWORK_PRINTER_IDS.includes(id), id)
        }
        for (const id of ['P700', 'P910BT']) {
            assert.ok(!NETWORK_PRINTER_IDS.includes(id), id)
        }
        assert.ok(NETWORK_PRINTER_IDS.includes(AppRuntimeConfig.getDefaultNetworkPrinterId()))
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
        assert.equal(ProjectIoUtils.normalizeProjectState({ ...payload, backend: 'invalid' }, defaultState).state.backend, 'usb')
    })
})

describe('matching a granted USB device to a printer profile', () => {
    it('prefers the selected model and accepts shared regional USB identities', () => {
        assert.equal(PrinterCatalog.matchesUsbModel('P700', 'Brother PT-P900W'), false)
        assert.equal(PrinterCatalog.matchesUsbModel('E500', 'PT-P900Wc'), false)
        assert.equal(PrinterCatalog.matchesUsbModel('P900W', 'PT-P900Wc'), true)
        assert.equal(PrinterCatalog.matchesUsbModel('E720BT', 'Brother PT-P710BT'), true)
        assert.equal(PrinterCatalog.matchesUsbModel('P715eBT', 'Brother PT-P715EBT'), true)
        assert.equal(PrinterCatalog.matchesUsbModel('2450DX', 'Brother PT-2450PC'), true)
        assert.equal(PrinterCatalog.matchesUsbModel('P700', 'PT-2450PC'), false)
        assert.equal(PrinterCatalog.matchesUsbModel('9300PC', 'Brother PT-9200DX'), true)
        assert.equal(PrinterCatalog.matchesUsbModel('18R', 'PT-18NR'), true)
        assert.equal(PrinterCatalog.matchesUsbModel('P700', 'PT-18NR'), false)
        assert.equal(PrinterCatalog.matchesUsbModel('P700', 'USB Printer'), true)
        assert.equal(PrinterCatalog.matchesUsbModel('P700', undefined), true)
    })
})
