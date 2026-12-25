// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { DeferredFeatures } from '../src/DeferredFeatures.mjs'

const originals = {
    document: globalThis.document,
    requestIdleCallback: globalThis.requestIdleCallback,
    debug: console.debug,
    error: console.error
}

/**
 * Creates the context of the editor. Its print settings can be unavailable, like a file that could not be downloaded.
 * @returns {{ context: any, messages: Array<{ text: string, type: string }>, available: boolean, attempts: number }}
 */
function createContext() {
    const editor = { messages: [], available: false, attempts: 0 }
    const aiToggle = Object.assign(new EventTarget(), {
        attributes: new Map(),
        /** Remembers the state for screen readers. */
        setAttribute(name, value) {
            this.attributes.set(name, value)
        },
        /** Removes a state again. */
        removeAttribute(name) {
            this.attributes.delete(name)
        }
    })
    editor.context = {
        els: { aiToggle },
        state: {},
        previewRenderer: {},
        shapeTypes: [],
        setStatus: (text, type) => editor.messages.push({ text, type }),
        translate: (key) => key,
        /** Both the print controller and the assistant start by reading their part of the editor. */
        get printerMap() {
            editor.attempts += 1
            if (!editor.available) throw new Error('offline')
            return {}
        },
        get itemsEditor() {
            editor.attempts += 1
            throw new Error('offline')
        }
    }
    return editor
}

/**
 * Waits until the given condition holds.
 * @param {() => boolean} condition
 */
async function until(condition) {
    for (let attempt = 0; attempt < 200 && !condition(); attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 5))
    }
    assert.ok(condition())
}

describe('deferred features', () => {
    beforeEach(() => {
        globalThis.document = { readyState: 'complete' }
        globalThis.requestIdleCallback = (callback) => callback()
        console.debug = () => {}
        console.error = () => {}
    })

    afterEach(() => {
        const { debug, error, ...globals } = originals
        Object.assign(globalThis, globals)
        Object.assign(console, { debug, error })
    })

    it('fetches the printer connections in advance and stays quiet if that fails', async () => {
        const editor = createContext()
        await new DeferredFeatures(editor.context).start({})
        assert.equal(editor.attempts, 1)
        assert.deepEqual(editor.messages, [])
    })

    it('reports a failed download on the click and repeats it on the next one', async () => {
        const editor = createContext()
        const { printController } = new DeferredFeatures(editor.context)
        await printController.print()
        await printController.print()
        assert.equal(editor.attempts, 2)
        assert.deepEqual(editor.messages[0], { text: 'messages.featureLoadFailed', type: 'error' })
        editor.available = true
        // The controller has arrived now. This editor names no known printer, and the controller itself reports that.
        await printController.print().catch(() => {})
        assert.equal(editor.attempts, 3)
        await printController.print().catch(() => {})
        assert.equal(editor.attempts, 3)
    })

    it('opens the assistant on a click and lets the visitor try again after a failure', async () => {
        const editor = createContext()
        const { aiToggle } = editor.context.els
        await new DeferredFeatures(editor.context).start({})
        for (const count of [1, 2]) {
            aiToggle.dispatchEvent(new Event('click'))
            assert.equal(aiToggle.attributes.get('aria-busy'), 'true')
            await until(() => editor.messages.length === count)
            assert.equal(aiToggle.attributes.has('aria-busy'), false)
        }
    })

    it('loads WebMCP only for browsers that offer it and for local development', () => {
        const supports = (runtime) => DeferredFeatures.supportsWebMcp({ location: { hostname: 'labelprinter.app' }, ...runtime })
        assert.equal(supports({}), false)
        assert.equal(supports({ document: { modelContext: {} } }), true)
        assert.equal(supports({ navigator: { modelContext: {} } }), true)
        assert.equal(supports({ location: { hostname: 'localhost' } }), true)
    })
})
