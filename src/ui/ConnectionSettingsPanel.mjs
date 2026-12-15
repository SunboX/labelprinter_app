// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { AppRuntimeConfig } from '../AppRuntimeConfig.mjs'
import { PrinterCatalog } from '../PrinterCatalog.mjs'
import { NetworkPrinterPanel } from './NetworkPrinterPanel.mjs'

/**
 * Keeps the connection settings (backend, printer model, BLE and network fields) in sync with the state.
 */
export class ConnectionSettingsPanel {
    #els
    #state
    #translate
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
        this.#translate = translate
        this.#networkPrinterPanel = options.networkPrinterPanel || new NetworkPrinterPanel(els, state, translate, setStatus)
        this.#networkPrinterIds = options.networkPrinterIds || AppRuntimeConfig.createNetworkPrinterIds()
        this.#defaultNetworkPrinterId = options.defaultNetworkPrinterId || AppRuntimeConfig.getDefaultNetworkPrinterId()

        // Project loading validates saved IDs against the options before events are bound.
        for (const { id, label, experimental } of PrinterCatalog.models) {
            const option = els.printer.ownerDocument.createElement('option')
            option.value = id
            option.textContent = label
            if (experimental) {
                option.dataset.model = label
            }
            els.printer.appendChild(option)
        }
    }

    /**
     * Binds backend, printer model, media, BLE and network controls.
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
        this.#els.media.addEventListener('change', () => this.#syncSettingsWarning())
        this.#els.resolution.addEventListener('change', () => this.#syncSettingsWarning())
        this.#els.bleService.addEventListener('input', (event) => (this.#state.ble.serviceUuid = event.target.value))
        this.#els.bleWrite.addEventListener('input', (event) => (this.#state.ble.writeCharacteristicUuid = event.target.value))
        this.#els.bleNotify.addEventListener('input', (event) => (this.#state.ble.notifyCharacteristicUuid = event.target.value))
        this.#els.bleFilter.addEventListener('input', (event) => (this.#state.ble.namePrefix = event.target.value))
        this.#networkPrinterPanel.bind()
    }

    /**
     * @param {string} host
     * @param {object} check Latest check for a network print.
     */
    showPrintCheck(host, check) {
        this.#networkPrinterPanel.showPrintCheck(host, check)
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
        this.#els.serialHint.hidden = backend !== 'serial'
        this.#syncPrinterModels()
    }

    /**
     * Offers only the printer models the selected backend can reach, and selects one of them.
     *
     * Over the network that is the models with a network interface. The app cannot ask a network
     * printer for its model, so it picks the model used last, or the one network printing was verified with.
     */
    #syncPrinterModels() {
        const backend = this.#els.mode.value
        const available = []
        for (const option of this.#els.printer.options) {
            if (option.dataset?.model) {
                option.textContent = this.#translate('sidebar.printer.experimental', { model: option.dataset.model })
            }
            const isAvailable =
                backend === 'net' ? this.#networkPrinterIds.includes(option.value) : PrinterCatalog.supportsBackend(option.value, backend)
            if (isAvailable) {
                available.push(option.value)
            }
            // `hidden` removes the entry from the list; `disabled` covers browsers that ignore it on options.
            option.hidden = !isAvailable
            option.disabled = !isAvailable
        }
        if (!available.includes(this.#state.printer)) {
            const candidates =
                backend === 'net'
                    ? [this.#networkPrinterPanel.rememberedPrinter, this.#defaultNetworkPrinterId]
                    : [backend === 'serial' ? 'P300BT' : 'P700']
            this.#state.printer = candidates.find((printerId) => available.includes(printerId)) ?? available[0]
        }
        if (backend === 'net') {
            this.#networkPrinterPanel.rememberPrinter?.(this.#state.printer)
        }
        this.#els.printer.value = this.#state.printer
        // The status extension depends on the final model, including any network fallback.
        this.#networkPrinterPanel.setActive(backend === 'net')
        this.#els.e550wGuide.hidden = backend !== 'net' || this.#state.printer !== 'E550W'
        this.#syncMediaOptions()
    }

    /**
     * Keeps a loaded project's dimensions, even if they are incompatible with the new printer.
     * The editor uses a common coordinate system, so show the selected printer's physical DPI here.
     */
    #syncMediaOptions() {
        const printer = this.#state.printer
        for (const option of this.#els.media.options) {
            option.disabled = !PrinterCatalog.supportsMedia(printer, option.value)
        }
        for (const option of this.#els.resolution.options) {
            const id = option.value
            option.disabled = !PrinterCatalog.supportsResolution(printer, id)
            if (option.disabled) {
                option.textContent = id
                continue
            }
            const [x, y] = PrinterCatalog.getDpi(printer, id)
            option.textContent = this.#translate('formats.resolutionOption', { id, x, y })
        }
        this.#syncSettingsWarning()
    }

    /**
     * Reads the current controls because the media editor updates the state later in the change event.
     */
    #syncSettingsWarning() {
        const { media, resolution, printerWarning } = this.#els
        const printer = this.#state.printer
        const validMedia = PrinterCatalog.supportsMedia(printer, media.value)
        const validResolution = PrinterCatalog.supportsResolution(printer, resolution.value)
        this.#els.laminatedHint.hidden = !PrinterCatalog.requiresLaminatedTape(printer, resolution.value)
        media.ariaInvalid = String(!validMedia)
        resolution.ariaInvalid = String(!validResolution)
        printerWarning.hidden = validMedia && validResolution
        printerWarning.textContent = printerWarning.hidden ? '' : this.#translate('print.incompatibleSettings', { printer })
    }
}
