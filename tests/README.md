<!--
SPDX-FileCopyrightText: 2026 André Fiedler

SPDX-License-Identifier: CC-BY-SA-4.0
-->

# Tests

## Website build and loading

- `tests/site-builder.test.mjs` builds the website in memory. It checks the preloaded modules, hashed names, the offline list, the legal pages and that no sources or server files are published.
- `tests/startup-tasks.test.mjs`, `tests/page-boot.test.mjs`, `tests/deferred-features.test.mjs`, `tests/vendor-scripts.test.mjs` and `tests/font-readiness.test.mjs` cover the start of the editor and the parts that load later, including failed downloads.
- Run `npm run preview` and open `http://localhost:3000/`. The label, the first object card and all texts appear without moving. Add a QR code and a barcode, open the assistant and click **Print**. Each part loads on first use.

## Legal pages and analytics consent

- `tests/legal-pages.test.mjs`, `tests/legal-dialog-controller.test.mjs` and `tests/analytics-consent.test.mjs` cover both languages, the dialog and all consent states.
- Open the website in a fresh profile. Decline the question about analytics and reload. The question must not appear again, and the browser must not contact `analytics.andrefiedler.de`. Open **Analytics settings** in the footer to change the choice.
- Open each legal link in the footer, switch the language inside the dialog and close it with Escape, with the button and with a click beside it. The label must remain unchanged. Open `/privacy.html` directly as well.

## Narrow windows and touch

- `tests/compact-layout.test.mjs`, `tests/preview-layout-utils.test.mjs`, `tests/ruler-utils.test.mjs` and `tests/interaction-utils.test.mjs` cover the layout with one column, the size of the preview, the ruler and touch handles.
- Open the website on a phone or in a window with a width of 390 px. Nothing may be wider than the window. Drag an object, resize it with a handle, scroll the page beside it and turn the phone.

## Offline Website

- `tests/offline-assets.test.mjs`, `tests/offline-support.test.mjs` and `tests/offline-worker.test.mjs` cover install metadata, runtime files, status changes, network exclusions and incomplete updates.
- Run `npm start` and visit `http://localhost:3000/src/` until **Available offline** appears. Close the tab and stop the server. Reopen the same URL with `?lang=de` in that profile. Check **Offline verfügbar**, add a QR code and an icon, import a local CSV and reopen a saved project.
- For a direct Wi-Fi test, keep the local network enabled. Select the PT-E550W, enter the address on the printer's network, verify tape width and check for one label after one print. Browser-wide offline emulation also disconnects local printers.

## Shape menu overlay
- Unit: `tests/shape-menu-utils.test.mjs` validates the outside-click detection helper.
- Unit: `tests/hidden-attribute.test.mjs` verifies the `[hidden]` CSS rule hides overlays like the shape menu.
- Unit: `tests/shape-menu-icons.test.mjs` ensures SVG icons and labels are used for the expanded form catalog in the shape menu.
- Unit: `tests/objects-action-icons.test.mjs` ensures the five Objects add buttons are icon-only, expose localized tooltip/ARIA bindings, and no longer rely on text replacement via `data-i18n`.
- Unit: `tests/mjs-line-limit.test.mjs` enforces the project rule that each source `.mjs` module stays below 1000 lines.
- Manual: run `npm start`, open `http://localhost:3000/`, click Form to open the menu, then click outside or press Escape to close.
- Expected: clicking any listed form (including arrows, dot, plus, triangle, and diamond) adds the selected form and closes the menu.
- Manual: in the Objects panel hover each add button (`Text`, `QR-Code`, `Image`, `Icon`, `Form`) and switch language between `English` and `Deutsch`.
- Expected: each button is icon-only, tooltip text is localized, screen-reader label follows locale, and click behavior (add item / open Form menu) remains unchanged.

## Layout preview sizing
- Unit: `tests/preview-layout-utils.test.mjs` checks preview dimensions, scaling limits, label tag offsets, tape width mapping, margin marker geometry, and auto length expansion/shrink rules.
- Unit: `tests/preview-text-media-scale.test.mjs` verifies text media-width compensation is applied only for horizontal layout so text does not shrink when switching tape width in vertical layout.
- Unit: `tests/preview-text-visual-regression.test.mjs` renders text for `W9` and `W24` using a canvas snapshot pipeline and compares normalized monochrome bitmaps to guard against media-width text regressions.
- Manual: run `npm start`, open `http://localhost:3000/`, add one text item, then switch media width between `W9` and `W24` in horizontal and vertical orientation.
- Expected: text keeps the same visual glyph proportions (width and height) when changing media width.

## Ruler alignment
- Unit: `tests/ruler-utils.test.mjs` verifies the pixel scale, offsets, and highlight ranges used for ruler alignment.
- Unit: `tests/ruler-utils.test.mjs` also validates clamped label positions so edge labels (like the vertical `0`) stay readable.
- Unit: `tests/preview-ruler-scroll-sync.test.mjs` verifies ruler redraw is synchronized with canvas viewport scrolling.
- Manual: run `npm start`, open `http://localhost:3000/`, set media `W9`, and verify the vertical ruler highlight spans exactly from the label top edge to the label bottom edge.
- Manual: extend label length so the horizontal stage needs scrolling and inspect the right edge ruler labels.
- Expected: right-edge ruler numbers stay readable and do not overlap.
- Manual: scroll the label viewport horizontally and compare item positions to ruler marks.
- Expected: horizontal ruler values track scrolling and remain aligned with content.

## Preview interactions
- Unit: `tests/interaction-utils.test.mjs` checks handle positions, hit testing, cursor mapping, handle-edge mapping, interactive item type support, and drag clamping for the preview overlay.
- Unit: `tests/preview-inline-text-edit.test.mjs` validates source wiring for double-click inline text editing in the preview layer.
- Unit: `tests/preview-rotation-rendering.test.mjs` verifies rotation transforms and rotated bounds wiring in preview canvas rendering.
- Manual: click an item to select it, then hold `Ctrl` (Windows/Linux) or `Cmd` (macOS) and click additional items.
- Expected: multiple items stay selected, alignment controls become active, resize dots are hidden while more than one item is selected, plain click on one selected item keeps the multi-selection, and dragging one selected item moves the full selection together.
- Manual: double-click a text item on the label preview.
- Expected: an inline text input opens directly on the label, `Enter` commits, and `Escape` cancels.
- Manual: add a `Form` item of type `Line`, select it on the label preview, then try resizing and dragging.
- Expected: only left and right resize dots are shown for the line, and dragging inside the line body moves it without triggering top/bottom scaling.
- Manual: add a `Form` item of type `Polygon`, then adjust the `Sides` controls (slider + number input) and select the polygon on the label preview.
- Expected: polygon edges update immediately, and the selection box/hit area matches the drawn polygon footprint instead of a much wider rectangle.
- Manual: widen the label so the stage requires horizontal scrolling, scroll right, then click/select or drag items near the right side.
- Expected: hitboxes and selection handles remain aligned with items while scrolled.
- Manual: add `Text`, `QR-Code`, `Image`, `Icon`, and `Form` items, then adjust each `Rotation (°)` slider.
- Expected: each object rotates in preview around its center and rotation survives Save/Load.

## Collapsible item cards
- Unit: `tests/items-editor-collapsible.test.mjs` verifies the items editor exposes collapse toggles and collapsed-body CSS.
- Unit: `tests/items-editor-ordering.test.mjs` verifies dragging object cards reorders only the inspector panel order, not `state.items` label order.
- Unit: `tests/items-editor-selection-collapse.test.mjs` verifies cards auto-expanded by selection are collapsed again when deselected.
- Unit: `tests/items-editor-rotation-controls.test.mjs` verifies rotation sliders are exposed for text, QR, image, icon, and form item controls.
- Manual: run `npm start`, open `http://localhost:3000/`, and click the chevron on any object card header.
- Expected: item settings collapse/expand without deleting values; selecting an item from the preview expands that item for editing.
- Manual: collapse an item card, click the matching item on the label preview, then deselect it.
- Expected: the card expands while selected and returns to collapsed only if it had been collapsed before selection.
- Manual: drag an object card to a different position in the inspector.
- Expected: only panel card order changes; item placement/render order on the label remains unchanged.

## Alignment controls
- Unit: `tests/alignment-utils.test.mjs` validates reference bounds and deltas for left/center/right/top/middle/bottom alignment modes.
- Manual: open the alignment dropdown in the workspace header, select multiple items, choose `Selection`, `Largest item`, `Smallest item`, or `Label`, then click an align button.
- Expected: selected items align according to the chosen axis and target.

## Project save/load
- Unit: `tests/project-io-utils.test.mjs` validates JSON payload sanitizing, normalization (including rotation), and id reseeding.
- Unit: `tests/project-url-utils.test.mjs` validates shareable URL payload encoding/decoding and URL parameter source resolution.
- Manual: run `npm start`, open `http://localhost:3000/`, click Save to export JSON, then click Load and select the file.
- Expected: save creates a `.json` file, load restores the same items and settings, and status reflects success.
- Manual: append `?projectUrl=<url-to-json>` or open a shared `?project=<encoded>` link.
- Expected: project loads automatically on startup and the Share button creates a link that restores the same layout.
- Manual: append `?parameterDataUrl=<url-to-parameter-file>` to the app URL (optionally together with `project`/`projectUrl`), where the file is JSON/CSV/XLS/XLSX/ODS.
- Expected: parameter rows are fetched on startup, converted to JSON preview, validated, shown with issue markers, and auto-create parameter definitions when none exist yet.
- Manual: append `?projectUrl=<url-to-project-json>&parameterDataUrl=<url-to-parameter-file>&autoPrint=true`.
- Expected: after loading URL content, print starts automatically (subject to browser device permission rules).
- Manual: append `?projectUrl=<url-to-project-json>&parameterDataUrl=<url-to-many-rows-file>&autoPrint=true&skipBatchConfirm=true`.
- Expected: the “more than 10 labels” confirmation is skipped and the print job starts immediately.

## AI assistant
- Unit: `tests/assistant-ui.test.mjs` verifies assistant toolbar/panel data hooks are present in `src/index.html`.
- Unit: `tests/ai-response-utils.test.mjs` verifies assistant response text extraction and tool-action extraction.
- Manual: run `npm start`, open `http://localhost:3000/`, open assistant from toolbar, ask an editor question, attach one sketch, then request one editor action (for example "add a text item").
- Expected: assistant replies in panel, actions execute only through allowlisted commands, and endpoint errors are surfaced in chat/status.

## WebMCP
- Unit: `tests/webmcp-bridge.test.mjs` validates WebMCP registration behavior (`document.modelContext.registerTool` with deprecated navigator compatibility), focused tools (`get_label_context`, `validate_project`, `prepare_print`, `import_label_data`), mixed action routing, response envelope shape, output-budget shortening, invalid-action error handling, and extended controls (`set_ble`, `set_parameters`, `set_parameter_data_json`, `set_google_font_links`, `get_parameter_state`, `get_supported_values`).
- Unit: `tests/webmcp-origin-trial.test.mjs` validates the production WebMCP origin-trial token and Apache header rules.
- Unit: `tests/webmcp-wiring.test.mjs` verifies `src/main.mjs` imports/initializes `WebMcpBridge` and exposes the required app-control wrappers.
- Manual: use Chrome 149+ on the registered production origin, or enable `chrome://flags/#enable-webmcp-testing` for local development, relaunch, then open `http://localhost:3000/`.
- Manual: install/open the Model Context Tool Inspector extension and inspect the current tab tools.
- Expected: five app tools are registered: `labelprinter_action`, `get_label_context`, `validate_project`, `prepare_print`, and `import_label_data`.
- Manual: execute focused read-only calls (`get_label_context`, `validate_project`), then import rows with `import_label_data`, prepare with `prepare_print`, and execute a mixed `labelprinter_action` payload (for example `add_item`, `set_zoom`, `set_parameters`, `set_parameter_data_json`, `build_share_url`) through the inspector.
- Expected: read-only tools return compact JSON, `prepare_print` does not start printing directly, editor mutations execute only through action/import tools, and tool output remains parseable JSON.

## Workspace zoom
- Unit: `tests/zoom-utils.test.mjs` validates zoom clamping, stepping, label formatting, and display-aware zoom persistence payload matching.
- Manual: run `npm start`, open `http://localhost:3000/`, use `-`, `+`, and the zoom slider in the workspace header.
- Expected: rulers and label preview scale together, and the reset button jumps back to `100%`.
- Manual: set a non-default zoom, reload the page on the same display, then move the browser to a different display profile (for example dock/undock) and reload again.
- Expected: zoom is restored only when the saved display fingerprint matches the current display.

## QR initial sizing
- Unit: `tests/qr-size-utils.test.mjs` verifies new QR items start at a size that fits the selected media width and optional fixed media length.
- Manual: run `npm start`, open `http://localhost:3000/`, switch between tape widths (for example `W24` and `W9`), then click `QR-Code`.
- Expected: the newly added QR square stays within the label bounds without clipping on narrow media.
- Manual: select a QR item and adjust `Error correction`, `QR version`, and `Encoding mode`.
- Expected: preview updates immediately, options persist in project save/load, and print uses the selected QR options.

## Image objects
- Unit: `tests/image-raster-utils.test.mjs` verifies image raster option normalization and monochrome conversion output.
- Unit: `tests/interaction-utils.test.mjs` and `tests/project-io-utils.test.mjs` verify image items are interactive and persist correctly through project save/load normalization.
- Manual: run `npm start`, open `http://localhost:3000/`, click `Image` in the Objects panel, upload a PNG/JPEG, then adjust `Length`, `Height`, `Threshold`, `Dithering`, `Resampling`, and `Invert black/white`.
- Expected: preview shows a black/white print-like image, resize sliders change output dimensions, and all image settings survive Save/Load and shared project links.

## Icon objects
- Unit: `tests/icon-library-utils.test.mjs` verifies icon catalog defaults, id normalization, and SVG data URL generation.
- Unit: `tests/items-editor-icon-picker.test.mjs` verifies icon selection uses a popup grid (not a plain text dropdown).
- Unit: `tests/interaction-utils.test.mjs` and `tests/project-io-utils.test.mjs` also verify icon items are interactive and persist correctly through project save/load normalization.
- Manual: run `npm start`, open `http://localhost:3000/`, click `Icon` in the Objects panel, open the icon picker popup, select icons from different rows/categories, then resize or drag them in the label preview.
- Expected: the popup shows icons in a multi-row/multi-column grid, icons render in monochrome (black/white print style), and selected icon settings survive Save/Load and shared project links.

## Parameterized labels
- Unit: `tests/parameter-template-utils.test.mjs` validates placeholder extraction and substitution, JSON parsing constraints, and parameter-row validation diagnostics.
- Unit: `tests/parameter-data-file-utils.test.mjs` validates conversion from JSON/CSV/XLS/XLSX/ODS to normalized JSON preview text.
- Unit: `tests/parameter-validation-worker-client.test.mjs` validates worker request payload normalization and fallback behavior for large-row validation/preview computations.
- Unit: `tests/project-io-utils.test.mjs` also covers serialization/normalization for `parameters` and `parameterDataRows`.
- Manual: run `npm start`, open `http://localhost:3000/`, add parameters in the inspector, use them in text/QR as `{{name}}`, then upload a JSON/CSV/XLS/XLSX/ODS file.
- Expected: input is converted to JSON preview, issues are shown with row-aware highlighting, preview uses the first row, and Print produces one label per row (with confirmation when row count exceeds 10).

## Worker acceleration
- Unit: `tests/worker-rpc-client.test.mjs` validates worker RPC request correlation, timeout handling, stale-response drops, and error propagation.
- Unit: `tests/raster-worker-client.test.mjs`, `tests/code-raster-worker-client.test.mjs`, and `tests/parameter-data-worker-client.test.mjs` validate image/icon/QR/barcode/spreadsheet worker client payloads and fallback behavior.
- Unit: `tests/print-page-worker-pool-client.test.mjs` validates deterministic output ordering, worker transport failure fallback markers, and worker-snapshot eligibility checks.
- Unit: `tests/print-controller-worker-pool.test.mjs` validates worker-pool integration in print flow, including per-page fallback to sequential preview rendering.
- Unit: `tests/preview-worker-wiring.test.mjs` validates app wiring for worker clients in preview, print, and parameter validation paths.

## Localization
- Unit: `tests/i18n.test.mjs` validates locale detection, interpolation, and `data-i18n` attribute application.
- Unit: `tests/rotation-utils.test.mjs` validates angle normalization and rotated-bounds geometry helpers used by preview rendering.
- Manual: run `npm start`, open `http://localhost:3000/`, switch language via the top toolbar locale selector (`English` / `Deutsch`).
- Expected: static UI labels and dynamic editor panels update to the selected language.

## Font family dropdown
- Unit: `tests/font-family-utils.test.mjs` validates font family normalization, persisted Google font link parsing, and local-font API fallback behavior.
- Manual: run `npm start`, open `http://localhost:3000/`, add/select a text item, and open the `Font family` control.
- Expected: a dropdown is shown instead of free text; when local font access is available, installed font families appear, otherwise a fallback list is shown.
- Manual: paste a Google Fonts CSS URL (for example `https://fonts.googleapis.com/css2?family=Roboto:wght@400;700&display=swap`) into the text item `Google Font URL` field and click `Add font`.
- Expected: the stylesheet is loaded, the font appears in the dropdown, becomes selectable, and is stored in project JSON for load/share.
- Manual: after adding a Google font, reload the browser tab.
- Expected: the previously added Google font remains available in the font dropdown.

## Printer profiles and Bluetooth Classic

`tests/printer-catalog.test.mjs` records raster commands and checks page headers, line sizes, physical geometry, feed resolution and cutter settings. `tests/printer-status.test.mjs` covers device replies and tape errors. `tests/bluetooth-serial-backend.test.mjs` uses simulated serial streams. `tests/preview-qr-square-rendering.test.mjs` checks QR geometry. These checks do not establish hardware or firmware compatibility.

1. Choose **WebUSB (USB)**, select PT-P900W and set `W36`. Save and reopen the project. Verify that the profile and tape width survive the round trip.
2. Switch to PT-E310BT. Verify that `W36` remains visible, the app shows a warning and **Print** stops before device selection. Choose `W18` and `LOW` to clear the warning.
3. Switch to **Bluetooth Classic (SPP)**. Check the ten [SPP profiles](../docs/printers-and-connections.md#modelbackend-support-matrix) and verify that the BLE fields are hidden. Select PT-P300BT and `W12`, click **Print** and cancel the chooser. Verify that the print button is enabled again.
4. With a matching paired printer, print one short label, check the margins and scan the QR code. Check manual cutting where applicable. Record the model, firmware, connection, tape and result separately from automated test results.

## Wi-Fi / LAN printing
- Unit: `tests/network-printer-panel.test.mjs` covers the Network section: address input and validation, remembered address and model, connection check, blocked browser permission, and the link to the printer web page.
- Unit: `tests/network-printer-preferences.test.mjs` covers what the browser remembers about the network printer: address, model, tape width of the last job, and that the width is forgotten with the address.
- Unit: `tests/network-printer-message-utils.test.mjs` checks the English and German texts for every network error and for the connection check.
- Unit: `tests/print-controller-network.test.mjs` prints through the toolkit's browser backend with a scripted `fetch`: request target and body, the tape question before the first job and after a width change, missing address, unreachable printer, denied permission, and a connection lost after hand-over.
- Unit: `tests/connection-settings-panel.test.mjs` verifies backend switching, BLE fields, the model list restricted to network models, the automatic model choice, and that the printer address stays out of saved projects.
- Unit: `tests/network-printing-wiring.test.mjs` verifies page elements, assistant/WebMCP backend lists, matching texts in both languages, stylesheet import, and that no server route is involved.
- Manual: open the app, set Backend to `Wi-Fi / LAN`, enter the printer address, and print a label. On the hosted HTTPS app use Chrome or Edge 142 or newer and allow local network access when asked.
- Verify that **Printer model** lists the eight network profiles and defaults to PT-E550W when no compatible selection or preference exists. Check the address response, first-job tape prompt and width in the status message. Confirm actual output at the device and check that a second job waits for the first.
- On the previously tested PT-E550W (firmware 1.32), a mismatched width triggered a prompt on the printer. Verify the app’s tape prompt when changing widths. The browser receives no confirmation of output.
