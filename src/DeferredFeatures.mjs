// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { StartupTasks } from './StartupTasks.mjs'

/**
 * Loads the parts of the app that the first label does not need: printing, the assistant, and WebMCP.
 */
export class DeferredFeatures {
    #context
    #modules = new Map()

    /**
     * @param {{
     *   els: Record<string, any>,
     *   state: Record<string, any>,
     *   printerMap: Record<string, Function>,
     *   shapeTypes: Array<{ id: string, labelKey: string }>,
     *   itemsEditor: import('./ui/ItemsEditor.mjs').ItemsEditor,
     *   parameterPanel: import('./ui/ParameterPanel.mjs').ParameterPanel,
     *   previewRenderer: import('./ui/PreviewRenderer.mjs').PreviewRenderer,
     *   setStatus: (text: string, type?: string) => void,
     *   translate: (key: string, params?: Record<string, string | number>) => string
     * }} context
     */
    constructor(context) {
        this.#context = context
    }

    /**
     * Stands in for the print controller, so callers do not depend on when its code arrives.
     * @returns {{ print: (parameterValueMaps?: Array<Record<string, string>>) => Promise<void> }}
     */
    get printController() {
        return { print: (parameterValueMaps) => this.#print(parameterValueMaps) }
    }

    /**
     * Opens the assistant on the first click and fetches the remaining parts while the browser is idle.
     * @param {Record<string, any>} appController
     * @returns {Promise<void>}
     */
    async start(appController) {
        this.#context.appController = appController
        this.#context.els.aiToggle?.addEventListener('click', () => this.#openAssistant(), { once: true })
        await StartupTasks.pageLoaded()
        await StartupTasks.whenIdle()
        // Printing comes first: the device chooser only opens shortly after the click on “Print”.
        await this.#preload(() => this.#loadPrintController())
        await StartupTasks.whenIdle()
        if (DeferredFeatures.supportsWebMcp()) {
            await this.#preload(() => this.#registerWebMcp())
        }
    }

    /**
     * Returns whether this browser offers WebMCP. Local servers use a polyfill.
     * @param {any} [runtime=globalThis]
     * @returns {boolean}
     */
    static supportsWebMcp(runtime = globalThis) {
        return Boolean(
            runtime.document?.modelContext ||
            runtime.navigator?.modelContext ||
            ['localhost', '127.0.0.1', '[::1]'].includes(runtime.location?.hostname)
        )
    }

    /**
     * Fetches a part in advance. Its first use repeats a failed attempt and reports the reason.
     * @param {() => Promise<any>} load
     * @returns {Promise<void>}
     */
    async #preload(load) {
        try {
            await load()
        } catch (error) {
            console.debug('[DeferredFeatures] preload failed:', error?.message)
        }
    }

    /**
     * Creates each feature once. A failed download can be repeated.
     * @param {string} name
     * @param {() => Promise<any>} create
     * @returns {Promise<any>}
     */
    #once(name, create) {
        if (!this.#modules.has(name)) {
            const creating = create()
            this.#modules.set(name, creating)
            creating.catch(() => this.#modules.delete(name))
        }
        return this.#modules.get(name)
    }

    /**
     * Prints the current label.
     * @param {Array<Record<string, string>>} [parameterValueMaps]
     * @returns {Promise<void>}
     */
    async #print(parameterValueMaps) {
        let printController
        try {
            printController = await this.#loadPrintController()
        } catch (error) {
            this.#reportMissingPart(error)
            return
        }
        await printController.print(parameterValueMaps)
    }

    /**
     * Loads the printer connections.
     * @returns {Promise<import('./ui/PrintController.mjs').PrintController>}
     */
    #loadPrintController() {
        return this.#once('print', async () => {
            const [{ PrintController }, { PrintPageWorkerPoolClient }] = await Promise.all([
                import('./ui/PrintController.mjs'),
                import('./ui/PrintPageWorkerPoolClient.mjs')
            ])
            const { els, state, printerMap, previewRenderer, setStatus, translate } = this.#context
            return new PrintController(els, state, printerMap, previewRenderer, setStatus, translate, {
                printPageWorkerPoolClient: PrintPageWorkerPoolClient.createDefault(),
                onNetworkCheck: (host, check) => this.#context.appController.connectionSettings.showPrintCheck(host, check)
            })
        })
    }

    /**
     * Loads the editor actions shared by the assistant and WebMCP.
     * @returns {Promise<import('./ui/AiActionBridge.mjs').AiActionBridge>}
     */
    #loadActionBridge() {
        return this.#once('actions', async () => {
            const { AiActionBridge } = await import('./ui/AiActionBridge.mjs')
            const { els, state, itemsEditor, parameterPanel, previewRenderer, translate, shapeTypes } = this.#context
            const printController = this.printController
            return new AiActionBridge({
                els,
                state,
                itemsEditor,
                parameterPanel,
                previewRenderer,
                printController,
                translate,
                shapeTypes
            })
        })
    }

    /**
     * Loads the assistant and opens it.
     * @returns {Promise<void>}
     */
    async #openAssistant() {
        const { els } = this.#context
        els.aiToggle.setAttribute('aria-busy', 'true')
        try {
            const aiAssistant = await this.#loadAssistant()
            aiAssistant.toggle(true)
        } catch (error) {
            this.#reportMissingPart(error)
            els.aiToggle.addEventListener('click', () => this.#openAssistant(), { once: true })
        } finally {
            els.aiToggle.removeAttribute('aria-busy')
        }
    }

    /**
     * Loads the assistant. From then on it handles its toolbar button itself.
     * @returns {Promise<import('./ui/AiAssistantPanel.mjs').AiAssistantPanel>}
     */
    #loadAssistant() {
        return this.#once('assistant', async () => {
            const [{ AiAssistantPanel }, aiActionBridge] = await Promise.all([
                import('./ui/AiAssistantPanel.mjs'),
                this.#loadActionBridge()
            ])
            const { els, previewRenderer, setStatus, translate } = this.#context
            const aiAssistant = new AiAssistantPanel(
                {
                    overlay: els.aiOverlay,
                    toggle: els.aiToggle,
                    close: els.aiClose,
                    messages: els.aiMessages,
                    input: els.aiInput,
                    send: els.aiSend,
                    working: els.aiWorking,
                    attachSketch: els.aiAttachSketch,
                    imageInput: els.aiImageInput,
                    attachments: els.aiAttachments,
                    preview: els.preview,
                    canvasWrap: els.canvasWrap
                },
                setStatus,
                translate
            )
            aiAssistant.onRunActions = (actions, context) => aiActionBridge.runActions(actions, context)
            aiAssistant.getUiState = () => aiActionBridge.getUiStateSnapshot()
            aiAssistant.getActionCapabilities = () => aiActionBridge.getActionCapabilities()
            aiAssistant.getRenderedLabelAttachment = () => previewRenderer.getRenderedLabelAttachment()
            await aiAssistant.init()
            return aiAssistant
        })
    }

    /**
     * Offers the editor to agents in the browser.
     * @returns {Promise<void>}
     */
    #registerWebMcp() {
        return this.#once('webMcp', async () => {
            const [{ WebMcpBridge }, aiActionBridge] = await Promise.all([import('./ui/WebMcpBridge.mjs'), this.#loadActionBridge()])
            const { appController, translate } = this.#context
            const webMcpBridge = new WebMcpBridge({ aiActionBridge, appController, translate })
            await webMcpBridge.init()
        })
    }

    /**
     * Explains that a part of the app could not be downloaded.
     * @param {unknown} error
     */
    #reportMissingPart(error) {
        console.error(error)
        this.#context.setStatus(this.#context.translate('messages.featureLoadFailed'), 'error')
    }
}
