// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'

describe('webmcp wiring', () => {
    it('registers WebMCP with the app controller after the editor has started', async () => {
        const main = await readFile('src/main.mjs', 'utf8')
        const features = await readFile('src/DeferredFeatures.mjs', 'utf8')
        assert.match(main, /features\.start\(app\)/)
        assert.match(features, /import\('\.\/ui\/WebMcpBridge\.mjs'\)/)
        assert.match(features, /new WebMcpBridge\(\{ aiActionBridge, appController, translate \}\)/)
        assert.match(features, /await webMcpBridge\.init\(\)/)
    })

    it('exposes public app-control wrappers required for WebMCP extended actions', async () => {
        const source = await readFile('src/main.mjs', 'utf8')
        assert.match(source, /setZoom\(zoom\)\s*\{\s*this\.\#setZoom\(zoom\)/s)
        assert.match(source, /setLocale\(locale\)\s*\{\s*return this\.\#handleLocaleChange\(locale\)/s)
        assert.match(source, /async applyProjectPayload\(rawProject, sourceLabel = 'WebMCP'\)/)
        assert.match(source, /async loadProjectFromUrl\(projectUrl\)/)
        assert.match(source, /async loadParameterDataFromUrl\(parameterDataUrl\)/)
        assert.match(source, /buildProjectPayload\(\)\s*\{\s*return ProjectIoUtils\.buildProjectPayload/s)
        assert.match(source, /buildProjectShareUrl\(\)\s*\{\s*return this\.\#buildProjectShareUrl\(\)/s)
    })
})
