// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { AppRuntimeConfig } from '../AppRuntimeConfig.mjs'
import { NetworkPrinterPanel } from './NetworkPrinterPanel.mjs'

/**
 * Keeps the connection settings (backend, printer model, BLE and network fields) in sync with the state.
 */
export class ConnectionSettingsPanel {
    #els
    #state
    #networkPrinterPanel
    #networkPrinterIds
    #defaultNetworkPrinterId

    /**
     * @param {object} els
     * @param {object} state
     * @param {(key: string, params?: Record<string, string | number>) => string} translate
     * @param {(text: string, type?: string) => void} setStatus
     * @param {{ networkPrinterPanel?: NetworkPrinterPanel, networkPrinterIds?: string[], defaultNetworkPrinterId?: string }} [options={}]
     */
    constructor(els, state, translate, setStatus, options = {}) {
        this.#els = els
        this.#state = state
        this.#networkPrinterPanel = options.networkPrinterPanel || new NetworkPrinterPanel(els, state, translate, setStatus)
        this.#networkPrinterIds = options.networkPrinterIds || AppRuntimeConfig.createNetworkPrinterIds()
        this.#defaultNetworkPrinterId = options.defaultNetworkPrinterId || AppRuntimeConfig.getDefaultNetworkPrinterId()
    }

    /**
     * Binds backend, printer model, BLE and network controls.
     */
    bind() {
        this.#els.mode.addEventListener('change', () => {
            this.#state.backend = this.#els.mode.value
            this.#syncBackendSections()
        })
        this.#els.printer.addEventListener('change', () => {
            this.#state.printer = this.#els.printer.value
            // A model set from outside the list (assistant, automation) must still fit the backend.
            this.#syncPrinterModels()
        })
        this.#els.bleService.addEventListener('input', (event) => (this.#state.ble.serviceUuid = event.target.value))
        this.#els.bleWrite.addEventListener('input', (event) => (this.#state.ble.writeCharacteristicUuid = event.target.value))
        this.#els.bleNotify.addEventListener('input', (event) => (this.#state.ble.notifyCharacteristicUuid = event.target.value))
        this.#els.bleFilter.addEventListener('input', (event) => (this.#state.ble.namePrefix = event.target.value))
        this.#networkPrinterPanel.bind()
    }

    /**
     * Restores the form fields from the state and shows the section of the selected backend.
     */
    syncFromState() {
        this.#els.bleService.value = this.#state.ble.serviceUuid
        this.#els.bleWrite.value = this.#state.ble.writeCharacteristicUuid
        this.#els.bleNotify.value = this.#state.ble.notifyCharacteristicUuid
        this.#els.bleFilter.value = this.#state.ble.namePrefix
        this.#syncBackendSections()
    }

    /**
     * Shows only the fields that belong to the selected backend.
     */
    #syncBackendSections() {
        const backend = this.#els.mode.value
        this.#els.bleFields.hidden = backend !== 'ble'
        this.#networkPrinterPanel.setActive(backend === 'net')
        this.#syncPrinterModels()
    }

    /**
     * Offers only the printer models the selected backend can reach, and selects one of them.
     *
     * Over the network that is the models with a network interface. The app cannot ask a network
     * printer for its model, so it picks the model used last, or the one network printing was verified with.
     */
    #syncPrinterModels() {
        const isRestricted = this.#els.mode.value === 'net' && this.#networkPrinterIds.length > 0
        for (const option of Array.from(this.#els.printer.options || [])) {
            const isAvailable = !isRestricted || this.#networkPrinterIds.includes(option.value)
            // `hidden` removes the entry from the list; `disabled` covers browsers that ignore it on options.
            option.hidden = !isAvailable
            option.disabled = !isAvailable
        }
        if (!isRestricted) return
        if (!this.#networkPrinterIds.includes(this.#state.printer)) {
            const candidates = [this.#networkPrinterPanel.rememberedPrinter, this.#defaultNetworkPrinterId, this.#networkPrinterIds[0]]
            this.#state.printer = candidates.find((printerId) => this.#networkPrinterIds.includes(printerId))
            this.#els.printer.value = this.#state.printer
        }
        this.#networkPrinterPanel.rememberPrinter?.(this.#state.printer)
    }
}
