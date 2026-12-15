// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { MediaIntentUtils } from '../src/MediaIntentUtils.mjs'

describe('media-intent-utils', () => {
    it('parses W-code intent', () => {
        assert.equal(MediaIntentUtils.resolvePreferredMedia('please use W24 tape'), 'W24')
        assert.equal(MediaIntentUtils.resolvePreferredMedia('switch to w18'), 'W18')
        assert.equal(MediaIntentUtils.resolvePreferredMedia('switch to W36'), 'W36')
    })

    it('parses millimeter intent', () => {
        assert.equal(MediaIntentUtils.resolvePreferredMedia('use a 24mm tape'), 'W24')
        assert.equal(MediaIntentUtils.resolvePreferredMedia('use 24 mm tape'), 'W24')
        assert.equal(MediaIntentUtils.resolvePreferredMedia('bitte 3,5 millimeter'), 'W3_5')
        assert.equal(MediaIntentUtils.resolvePreferredMedia('bitte 36 mm Band'), 'W36')
        assert.equal(MediaIntentUtils.resolvePreferredMedia('136 mm'), '')
    })

    it('returns empty string when no explicit media is present', () => {
        assert.equal(MediaIntentUtils.resolvePreferredMedia('match this look'), '')
    })
})
