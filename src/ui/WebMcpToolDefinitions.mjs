// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { WebMcpBridgeSchemaUtils } from './WebMcpBridgeSchemaUtils.mjs'
import { WebMcpOutputSchemas } from './WebMcpOutputSchemas.mjs'
import { WebMcpResponseBudgetUtils } from './WebMcpResponseBudgetUtils.mjs'

export const WEB_MCP_TOOL_NAMES = Object.freeze({
    action: 'labelprinter_action',
    labelContext: 'get_label_context',
    validateProject: 'validate_project',
    preparePrint: 'prepare_print',
    importLabelData: 'import_label_data'
})

/**
 * Builds WebMCP tool definitions for Labelprinter App.
 */
export class WebMcpToolDefinitions {
    /**
     * Builds all WebMCP tool definitions.
     * @param {{
     *   executeAction: Function,
     *   executeLabelContext: Function,
     *   executeValidateProject: Function,
     *   executePreparePrint: Function,
     *   executeImportLabelData: Function
     * }} callbacks
     * @param {boolean} legacy Whether to keep the navigator API's MCP text response.
     * @returns {Array<Record<string, any>>}
     */
    static build(callbacks, legacy) {
        return [
            WebMcpToolDefinitions.#buildActionToolDefinition(callbacks.executeAction),
            WebMcpToolDefinitions.#buildLabelContextToolDefinition(callbacks.executeLabelContext),
            WebMcpToolDefinitions.#buildValidateProjectToolDefinition(callbacks.executeValidateProject),
            WebMcpToolDefinitions.#buildPreparePrintToolDefinition(callbacks.executePreparePrint),
            WebMcpToolDefinitions.#buildImportLabelDataToolDefinition(callbacks.executeImportLabelData)
        ].map(({ outputSchema, execute, ...definition }) => ({
            ...definition,
            ...(legacy ? {} : { outputSchema }),
            execute: async (input) => {
                const result = await execute(input)
                const text = WebMcpResponseBudgetUtils.serializeEnvelope(result, definition.name)
                return legacy ? { content: [{ type: 'text', text }] } : JSON.parse(text)
            }
        }))
    }

    /**
     * Builds the main ordered-action WebMCP tool definition.
     * @param {Function} execute
     * @returns {Record<string, any>}
     */
    static #buildActionToolDefinition(execute) {
        return {
            name: WEB_MCP_TOOL_NAMES.action,
            title: 'Labelprinter action',
            description:
                'Execute Labelprinter editor actions and extended app controls in one ordered action pipeline.',
            inputSchema: WebMcpBridgeSchemaUtils.buildInputSchema(),
            outputSchema: WebMcpOutputSchemas.action(),
            annotations: {
                readOnlyHint: false,
                untrustedContentHint: true
            },
            execute
        }
    }

    /**
     * Builds the focused label-context WebMCP tool definition.
     * @param {Function} execute
     * @returns {Record<string, any>}
     */
    static #buildLabelContextToolDefinition(execute) {
        return {
            name: WEB_MCP_TOOL_NAMES.labelContext,
            title: 'Get label context',
            description: 'Return compact current label state, selected items, parameters, and warnings.',
            inputSchema: WebMcpBridgeSchemaUtils.buildEmptyInputSchema(),
            outputSchema: WebMcpOutputSchemas.labelContext(),
            annotations: {
                readOnlyHint: true,
                untrustedContentHint: true
            },
            execute
        }
    }

    /**
     * Builds the focused project-validation WebMCP tool definition.
     * @param {Function} execute
     * @returns {Record<string, any>}
     */
    static #buildValidateProjectToolDefinition(execute) {
        return {
            name: WEB_MCP_TOOL_NAMES.validateProject,
            title: 'Validate project',
            description: 'Check the current label for print readiness and return actionable warnings or errors.',
            inputSchema: WebMcpBridgeSchemaUtils.buildEmptyInputSchema(),
            outputSchema: WebMcpOutputSchemas.validateProject(),
            annotations: {
                readOnlyHint: true,
                untrustedContentHint: true
            },
            execute
        }
    }

    /**
     * Builds the print-preparation WebMCP tool definition.
     * @param {Function} execute
     * @returns {Record<string, any>}
     */
    static #buildPreparePrintToolDefinition(execute) {
        return {
            name: WEB_MCP_TOOL_NAMES.preparePrint,
            title: 'Prepare print',
            description: 'Run print preflight checks and focus the visible print control for user confirmation.',
            inputSchema: WebMcpBridgeSchemaUtils.buildPreparePrintInputSchema(),
            outputSchema: WebMcpOutputSchemas.preparePrint(),
            annotations: {
                readOnlyHint: false,
                untrustedContentHint: true
            },
            execute
        }
    }

    /**
     * Builds the focused label-data import WebMCP tool definition.
     * @param {Function} execute
     * @returns {Record<string, any>}
     */
    static #buildImportLabelDataToolDefinition(execute) {
        return {
            name: WEB_MCP_TOOL_NAMES.importLabelData,
            title: 'Import label data',
            description: 'Import parameter row data for batch labels from JSON rows.',
            inputSchema: WebMcpBridgeSchemaUtils.buildImportLabelDataInputSchema(),
            outputSchema: WebMcpOutputSchemas.importLabelData(),
            annotations: {
                readOnlyHint: false,
                untrustedContentHint: true
            },
            execute
        }
    }
}
