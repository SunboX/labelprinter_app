// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { Resolution, P700, P750W, E500, E550W, H500 } from 'labelprinterkit-web/src/index.mjs'
import { Media } from './PrinterMedia.mjs'
import { PTouchRasterPage } from './PTouchRasterPage.mjs'
import { PTouchRasterPrinter } from './PTouchRasterPrinter.mjs'

// A sales kit uses the printer inside it. Keep one stable project ID for each machine.
// Protocol sources, regional names and verification limits are in docs/printers-and-connections.md.
const cube = { family: 'cube', serial: true, high: true }
const wide = { family: 'wide', max: 36, high: true }
const wideKeyboard = { ...wide, high: false, experimental: true }
const wideLegacy = { family: 'legacy', pins: 384, min: 6, max: 36 }
const professional = { family: 'professional', pins: 384, max: 36 }
const compact = { family: 'legacy', min: 6, pins: 112 }
const legacy = { family: 'legacy', min: 6 }
const raw = { family: 'legacy', raw: true }
const desktop = { family: 'desktop', raw: true, max: 18, manual: true }
const models = [
    { id: 'P700', driver: P700 },
    { id: 'P300BT', family: 'mini', name: 'CUBE', serial: true, usb: false, manual: true, max: 12, printable: 64 },
    { id: 'P710BT', ...cube, name: 'CUBE Plus' },
    { id: 'P715eBT', ...cube, high: false, name: 'Embellish ELITE' },
    { id: 'P750W', family: 'wireless', network: P750W.hasNetworkInterface, high: true },
    { id: 'P900', ...wide, name: 'P900c' },
    { id: 'P900W', ...wide, network: true, name: 'P900Wc' },
    { id: 'P910BT', ...wide, high: false, serial: true, name: 'CUBE Pro / XP' },
    { id: 'P950NW', ...wide, network: true, name: 'P950NWc' },
    { id: 'D410', ...desktop },
    { id: 'D450', ...desktop, oldInfo: true },
    { id: 'D460BT', ...desktop, serial: true },
    { id: 'D600', family: 'legacy' },
    { id: 'D610BT', family: 'desktop', raw: true, serial: true },
    { id: 'D800W', ...wideKeyboard, network: true },
    { id: 'E310BT', family: 'industrial', manual: true, max: 18, serial: true },
    { id: 'E500', driver: E500 },
    { id: 'E510', family: 'industrial', high: true },
    { id: 'E550W', family: 'wireless', network: E550W.hasNetworkInterface, high: true },
    { id: 'E560BT', family: 'industrial', high: true, serial: true },
    { id: 'E720BT', ...cube, high: false },
    { id: 'E800T', ...wideKeyboard },
    { id: 'E800TK', ...wideKeyboard },
    { id: 'E800W', ...wideKeyboard, network: true },
    { id: 'E850TKW', ...wideKeyboard, network: true },
    { id: 'E920BT', ...wide, high: false, serial: true },
    { id: 'H500', driver: H500 },
    { id: '18N', ...legacy, max: 18 },
    { id: '18R', ...legacy, max: 18, name: '18RKT' },
    { id: '1230PC', ...raw, max: 12, manual: true, printable: 64 },
    { id: '1500PC', ...compact, manual: true },
    { id: '1950', ...compact, max: 18, experimental: true },
    { id: '1960', ...compact, max: 18, experimental: true },
    { id: '2100', ...raw, max: 18, experimental: true },
    { id: '2110', ...raw, max: 18, experimental: true },
    { id: '2300', ...compact },
    { id: '2310', ...compact },
    { id: '2420PC', ...legacy, manual: true },
    { id: '2430PC', ...raw },
    { id: '2450DX', ...legacy, name: '2450PC' },
    { id: '2600', ...legacy },
    { id: '2610', ...legacy },
    { id: '2700', ...raw },
    { id: '2710', ...raw },
    { id: '2730', ...raw },
    { id: '3600', ...wideLegacy },
    { id: '9200DX', ...wideLegacy },
    { id: '9300PC', ...wideLegacy },
    { id: '9500PC', ...professional, min: 6, high: true, legacyEntry: true },
    { id: '9600', ...wideLegacy },
    { id: '9700PC', ...professional },
    { id: '9800PCN', ...professional, network: true }
]

// Some regional variants identify themselves over USB by the shared hardware name.
const usbIdentities = [
    ['P710BT', 'P715EBT', 'E720BT'],
    ['P910BT', 'E920BT'],
    ['P750W', 'P750TDI', 'P750WSP'],
    ['P900', 'P900C'],
    ['P900W', 'P900WC'],
    ['P950NW', 'P950NWC'],
    ['18R', '18N', '18RKT', '18NR'],
    ['9200DX', '9300PC'],
    ['1950', '1960'],
    ['2100', '2110'],
    ['2300', '2310'],
    ['2450DX', '2450PC'],
    ['2600', '2610'],
    ['2700', '2710']
]

/** Single source of model capabilities for the controls, projects and actual print path. */
export class PrinterCatalog {
    static #models = Object.freeze(
        models.map((model) =>
            Object.freeze({
                ...model,
                label: model.name ? `PT-${model.id} (${model.name})` : `PT-${model.id}`,
                driver: model.driver || PTouchRasterPrinter.forModel(model)
            })
        )
    )

    static #byId = new Map(PrinterCatalog.#models.map((model) => [model.id, model]))

    /** Returns the available profiles in display order. */
    static get models() {
        return this.#models
    }

    /**
     * BLE can use a transparent external bridge. Native Bluetooth Classic needs SPP.
     * @param {string} id
     * @param {string} backend
     */
    static supportsBackend(id, backend) {
        const model = this.#byId.get(id)
        if (!model) return false
        if (backend === 'net') return model.driver.hasNetworkInterface === true
        if (backend === 'serial') return model.serial === true
        if (backend === 'usb') return model.usb !== false
        return backend === 'ble'
    }

    /**
     * Rejects a known different P-touch while still allowing adapters with generic names.
     * @param {string} id
     * @param {string} [productName]
     */
    static matchesUsbModel(id, productName) {
        const reported = productName?.toUpperCase().match(/\bPT[- ]?([A-Z0-9]+)/)?.[1]
        if (!reported) return true
        const group = usbIdentities.find((names) => names.includes(reported))
        if (group) return group.includes(id.toUpperCase())
        return reported === id.toUpperCase() || !this.#byId.has(reported)
    }

    /**
     * Returns the same physical dot counts as the selected raster encoder.
     * @param {string} id
     * @param {object} media
     * @param {string} resolutionId
     */
    static getGeometry(id, media, resolutionId) {
        const model = this.#byId.get(id)
        if (!model?.family || !this.supportsMedia(id, media.id) || (model.family === 'wireless' && resolutionId === 'LOW')) {
            return media
        }
        return PTouchRasterPage.getGeometry(model, media)
    }

    /**
     * Editor pixels per physical inch after fitting the project to the selected head.
     * The editor always measures label length along the feed axis.
     * @param {object} state
     * @returns {number[]} horizontal and vertical DPI of the canvas
     */
    static getCanvasDpi(state) {
        const { printer, orientation } = state
        const media = Media[state.media] || Media.W24
        const resolution = Resolution[state.resolution] || Resolution.LOW
        const [headDpi] = this.getDpi(printer, resolution.id)
        const { printArea } = this.getGeometry(printer, media, resolution.id)
        const cross = this.supportsMedia(printer, media.id) ? (media.printArea * headDpi) / printArea : resolution.dots[0]
        const feed = resolution.dots[1]
        return orientation === 'vertical' ? [cross, feed] : [feed, cross]
    }

    /**
     * Tests a continuous tape width, with 3.5 mm reported as 4 by the printer.
     * @param {string} id
     * @param {string} mediaId
     */
    static supportsMedia(id, mediaId) {
        const model = this.#byId.get(id)
        const width = Media[mediaId]?.width
        return Boolean(model && width >= (model.min ?? 4) && width <= (model.max ?? 24))
    }

    /**
     * @param {string} id
     * @param {string} resolutionId
     */
    static supportsResolution(id, resolutionId) {
        const model = this.#byId.get(id)
        return Boolean(model && (resolutionId === 'LOW' || (resolutionId === 'HIGH' && model.high)))
    }

    /**
     * @param {string} id
     * @param {string} resolutionId
     */
    static requiresLaminatedTape(id, resolutionId) {
        return PTouchRasterPrinter.requiresLaminatedTape(this.#byId.get(id), resolutionId)
    }

    /**
     * Returns physical head and feed resolution, independent of the project's editor grid.
     * @param {string} id
     * @param {string} resolutionId
     */
    static getDpi(id, resolutionId) {
        const model = this.#byId.get(id)
        const dpi = model?.family === 'wide' || model?.pins === 384 ? 360 : 180
        return [dpi, resolutionId === 'HIGH' ? dpi * 2 : dpi]
    }
}
