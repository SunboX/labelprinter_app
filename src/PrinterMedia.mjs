// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { Media as ToolkitMedia } from 'labelprinterkit-web/src/index.mjs'

// Preserve the toolkit's object identity for loaded-tape comparisons. The 36 mm
// profile uses editor coordinates at 180 dpi. The wide printer maps 227 dots
// to its 454 printable pins and adds the physical head margins during encoding.
export const Media = Object.freeze({
    ...ToolkitMedia,
    W36: Object.freeze({ ...ToolkitMedia.W24, id: 'W36', width: 36, printArea: 227, lmargin: 0, rmargin: 0 })
})
