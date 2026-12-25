// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { AnalyticsConsent } from './AnalyticsConsent.mjs'
import { LegalDialogController } from './LegalDialogController.mjs'

// The published page contains this script, so the question about analytics is there from the first paint on.
const consent = new AnalyticsConsent()
consent.initialize()
new LegalDialogController(() => consent.show()).initialize()
