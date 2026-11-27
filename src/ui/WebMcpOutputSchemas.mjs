// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

const boolean = { type: 'boolean' }
const string = { type: 'string' }
const count = { type: 'integer', minimum: 0 }
const object = { type: 'object' }
const strings = { type: 'array', items: string }
const parameterState = {
    type: 'object',
    properties: {
        rowCount: count,
        sourceName: string,
        hasBlockingErrors: boolean,
        parseError: { type: ['string', 'null'] },
        validationErrorCount: count,
        validationWarningCount: count
    },
    required: ['rowCount', 'hasBlockingErrors']
}
const validation = {
    type: 'object',
    properties: {
        valid: boolean,
        printReady: boolean,
        errors: strings,
        warnings: strings,
        checks: strings,
        itemCount: count,
        selectedItemIds: strings,
        parameterBatchCount: count,
        label: object
    },
    required: ['valid', 'printReady', 'errors', 'warnings', 'itemCount', 'parameterBatchCount']
}

/** JSON Schemas for the results returned by the app's WebMCP tools. */
export class WebMcpOutputSchemas {
    /** @returns {object} Schema for the ordered action results. */
    static action() {
        return {
            type: 'object',
            properties: {
                ok: boolean,
                executed: strings,
                errors: strings,
                warnings: strings,
                results: {
                    type: 'array',
                    items: { type: 'object', properties: { action: string }, required: ['action'] }
                },
                uiState: { type: ['object', 'null'] }
            },
            required: ['ok', 'executed', 'errors', 'warnings', 'results']
        }
    }

    /** @returns {object} Schema for the current label context. */
    static labelContext() {
        return {
            type: 'object',
            properties: {
                ok: { const: true },
                context: {
                    type: 'object',
                    properties: {
                        toolName: string,
                        label: object,
                        itemCount: count,
                        itemTypes: { type: 'object', additionalProperties: count },
                        selectedItemIds: strings,
                        parameters: {
                            type: 'object',
                            properties: { definitionCount: count, rowCount: count, sourceName: string },
                            required: ['definitionCount', 'rowCount']
                        },
                        parameterState,
                        warnings: strings
                    },
                    required: ['toolName', 'itemCount', 'parameters', 'parameterState', 'warnings']
                },
                warnings: strings
            },
            required: ['ok', 'context']
        }
    }

    /** @returns {object} Schema for the project validation results. */
    static validateProject() {
        return {
            type: 'object',
            properties: { ok: { const: true }, validation, warnings: strings },
            required: ['ok', 'validation']
        }
    }

    /** @returns {object} Schema for the print preflight result. */
    static preparePrint() {
        return {
            type: 'object',
            properties: {
                ok: { const: true },
                ready: boolean,
                userActionRequired: { const: true },
                focusedPrintButton: boolean,
                validation,
                warnings: strings
            },
            required: ['ok', 'ready', 'userActionRequired', 'focusedPrintButton', 'validation']
        }
    }

    /** @returns {object} Schema for the import results or actionable errors. */
    static importLabelData() {
        return {
            type: 'object',
            properties: {
                ok: boolean,
                imported: {
                    type: 'object',
                    properties: { rowCount: count, sourceName: string },
                    required: ['rowCount', 'sourceName']
                },
                parameterState,
                errors: { ...strings, minItems: 1 },
                warnings: strings
            },
            required: ['ok'],
            oneOf: [
                { properties: { ok: { const: true } }, required: ['imported', 'parameterState'] },
                { properties: { ok: { const: false } }, required: ['errors'] }
            ]
        }
    }
}
