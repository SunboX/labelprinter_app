<!--
SPDX-FileCopyrightText: 2026 André Fiedler

SPDX-License-Identifier: CC-BY-SA-4.0
-->

# Architecture

## Purpose

This repository is the label printer application (editor/UI) and references `labelprinterkit` as an external dependency.

## Structure

- `src/index.html`: app shell + import map for the local server
- `src/main.mjs`: app controller and wiring
- `src/DeferredFeatures.mjs`: parts that load after the first label (printing, assistant, WebMCP)
- `src/legal/`: legal texts, consent to analytics and the dialog for the legal pages
- `src/ui/`: UI modules (`ItemsEditor`, `PreviewRenderer`, `PrintController`, `ConnectionSettingsPanel`, `NetworkPrinterPanel`)
- `src/ui/WebMcpBridge.mjs`: browser WebMCP bridge (`document.modelContext`) that exposes the action, context, validation, print-prep, and label-data import tools
- `src/*-utils.mjs`: app utility modules
- `src/i18n/`: locale bundles (`en.json`, `de.json`)
- `src/assets/icons/`: SVG icon catalog used by icon objects
- `src/server.mjs`: local development static server
- `tools/`: website build, legal pages, offline asset list and extension package
- `tests/`: app-focused unit and manual-test docs

## Deployment And Caching

- The local server runs the unbundled ES modules from `src/`. It serves the same website at `/` and `/src/`.
- `npm run build` runs `tools/SiteBuilder.mjs`, which writes the public website to `dist/`. esbuild bundles the modules, workers and libraries. Every script, translation and font gets a name with a hash of its content under `/assets/app/`. The build stops if a page or script refers to a file that is not published. `npm run preview` builds the website and serves it.
- `src/.htaccess` lets browsers keep the hashed files for a year. It requests HTTP revalidation for HTML, the service worker, JSON, Markdown and the web app manifest.
- The FTP workflow runs `npm ci --ignore-scripts` and `npm run build`, then uploads `dist/` to the site root. New files arrive before the page that uses them. Files of the previous release are deleted last.
- `tools/OfflineAssets.mjs` describes the published files with the app version and a SHA-256 digest each. The build lists its own output. For the local server it lists the sources, so include new runtime directories or vendor entry points there.
- `src/service-worker.js` imports the generated list and caches each URL under its content digest. An install downloads missing revisions in batches and verifies their integrity. An incomplete update leaves the last working version active. A complete update waits, because an open editor still needs the files of its own release.
- On the hosted site the worker serves the active release from Cache Storage. The development server generates the list on demand and the worker tries the local server first so source edits are visible. Only known editor navigations reuse cached HTML for query links. All other query URLs, third-party services, API traffic and printer requests bypass this logic.
- `src/ui/OfflineSupport.mjs` updates the header after the worker verifies its cache. The worker supplies the cached app version for the footer and project files. On the first visit a background metadata request can supply the version while the cache fills. When an update has been waiting since an earlier visit, the page asks its worker to take over and loads again. This only happens right after the start, without URL parameters and while no other editor is open. `StartupTasks.watchInput()` notices whether somebody already uses the page. `navigator.userActivation` cannot tell, because Safari on the iPhone reports it about two seconds after loading a page that nobody has touched. After a deployment the second visit or reload therefore shows the new release.

## Loading And Rendering

1. The page contains its stylesheet and two short scripts. `src/PageBoot.mjs` picks the language, requests its catalog and translates the page before the first paint. `src/legal/main.mjs` shows the question about analytics. The page preloads the modules and the font that the first label needs.
2. `src/main.mjs` creates the editor and draws the first label. The second language, the interaction library and the version check follow once the browser is idle.
3. `src/DeferredFeatures.mjs` fetches the printer connections in advance, because the device chooser only opens shortly after a click on **Print**. The assistant loads on its first use. WebMCP loads only in browsers that offer it.
4. `src/VendorScripts.mjs` loads the QR code and barcode libraries with the first object that needs them.
5. `src/FontReadiness.mjs` draws the label again when a web font arrives and waits for it before printing. Workers do not know web fonts, so the page itself renders labels that use one.

   ![Batch print of the same label, once drawn by a worker and once in the page](./images/batch-print-web-font.png)

   *Print data received by a simulated network printer, decoded on 2026-12-25: PT-P750W, 12 mm tape, font Barlow. The worker used a serif font instead.*

6. The stylesheet reserves the space of the preview and the first object card. Nothing moves when they appear.

The editor has one column up to a window width of 1280 px. The rules are in `src/styles/50-compact.css`. The property `--preview-layout: compact` tells `PreviewLayoutUtils` to show less empty tape, so a short label stays large enough on a phone. Resize handles react to a wider area for touch input.

![Editor on a phone before and after the change](./images/phone-layout.png)

*Screenshots from 2026-12-25: Chrome, 390 × 780 px, local copies of versions 1.5.0 and 1.6.0.*

Ruler and preview get their width from the script. Their grid columns start at 0 (`minmax(0, 1fr)`), so they also shrink when a phone is turned back or a window gets narrower.

![The same label on an iPhone that was turned to landscape and back, before and after the change](./images/iphone-turned-back.png)

*Screenshots from 2026-12-25: Safari on a simulated iPhone 17 with iOS 27.3, local copies of versions 1.6.1 and 1.6.2.*

## Legal Pages And Analytics Consent

- `src/legal/LegalDocuments.mjs` contains the legal notice, the terms, the page about withdrawal and refunds and the privacy policy in German and English. `src/legal/seller.json` contains the operator. `tools/LegalPages.mjs` creates `/impressum.html`, `/terms.html`, `/refunds.html` and `/privacy.html` for the build and the local server. The pages are readable without scripts.
- The texts describe the data flows of this app. Update both languages and `LegalDocuments.UPDATED` when the app stores, sends or loads something new.
- `src/legal/LegalDialogController.mjs` opens these pages in a dialog above the editor, so unsaved work stays open. With a modifier key a link opens the page itself.
- `src/legal/AnalyticsConsent.mjs` loads the analytics tracker only after consent. See [security and privacy](./security-and-privacy.md#analytics).

![Question about analytics and the privacy policy in its dialog](./images/analytics-consent-and-legal-pages.png)

*Screenshots from 2026-12-25: Chrome, 1180 × 760 px, local copy of version 1.6.0.*

## Worker Architecture

- Worker RPC transport lives in `src/ui/WorkerRpcClient.mjs` and provides request correlation, timeout handling, and stale-response drop behavior.
- Worker clients in `src/ui/`:
  - `RasterWorkerClient.mjs`: image/icon raster loops
  - `CodeRasterWorkerClient.mjs`: QR raster generation
  - `ParameterDataWorkerClient.mjs`: spreadsheet parsing (`CSV/XLS/XLSX/ODS`)
  - `ParameterValidationWorkerClient.mjs`: large-row validation + pretty preview computation
  - `PrintPageWorkerPoolClient.mjs`: parallel page rendering for multi-row print jobs
- Worker implementations in `src/workers/`:
  - `RasterWorker.mjs`
  - `CodeRasterWorker.mjs`
  - `ParameterDataWorker.mjs`
  - `ParameterValidationWorker.mjs`
  - `PrintPageWorker.mjs`
- Runtime behavior:
  - Missing `Worker`/`OffscreenCanvas`/`createImageBitmap` disables only the affected worker path.
  - Worker errors trigger per-request fallback to the previous main-thread implementation.
  - QR output parity is preserved by using the same browser runtime (`qrcode`) in workers. Barcodes are drawn in the page, because `JsBarcode` does not register itself in a worker.
  - Multi-row print parallelism is enabled only when at least two labels are queued and snapshot constraints are supported.

## URL-Driven Startup Flow

- `src/ProjectUrlUtils.mjs` resolves URL parameters for:
  - project loading (`project`, `projectUrl`)
  - parameter-row loading (`parameterDataUrl`)
  - print behavior (`autoPrint`, `skipBatchConfirm`)
- `src/ParameterDataFileUtils.mjs` converts parameter data sources (`JSON`, `CSV`, `XLS`, `XLSX`, `ODS`) into JSON array text for shared validation/rendering.
- `src/main.mjs` applies URL sources in this order during init:
  1. Load project from URL (if provided)
  2. Load parameter rows from URL (if provided)
  3. Trigger auto-print (if enabled and project came from URL)
- `src/ui/ParameterPanel.mjs` provides `applyParameterDataRawText(...)` so both file uploads and URL-fetched parameter files use the same validation/rendering pipeline after conversion to JSON.
- `src/I18n.mjs` resolves locale from URL/storage/browser before UI initialization.

## Icon Catalog Runtime

- `src/assets/icons/icon-manifest.mjs` defines icon metadata (`file`, `id`, `category`, `label`).
- `src/IconLibraryUtils.mjs` validates SVG root metadata (`id`, `category`, `label`) on first use.
- Invalid icons are skipped with console warnings, and icon ids fall back to the default catalog icon.

## Printer Profiles And Raster Output

1. `src/PrinterCatalog.mjs` defines stable model IDs, variants, transport support, tape limits, resolution and driver selection. `ConnectionSettingsPanel` uses that catalog to populate and filter the controls. `PrintController` checks the same constraints before connecting.
2. `src/PrinterMedia.mjs` preserves the toolkit's existing cassette objects and adds `W36`. Projects use logical editor dots. `PrinterCatalog.getCanvasDpi()` accounts for the head geometry and feed direction. `QrSizeUtils.getPrintScale()` compensates for unequal dot spacing in both the preview and the print worker.
3. `src/AppRuntimeConfig.mjs` wraps the catalog drivers with `MediaWidthCompatiblePrinterFactory`. The toolkit provides job, page, status and compression primitives. P700, H500 and E500 use its existing printer classes, and P750W and E550W keep its normal-resolution path.
4. `src/PTouchRasterPrinter.mjs` handles model-specific initialization, print information, cutting, page termination and status replies. `src/PTouchRasterPage.mjs` fits each page to a 112-, 128-, 384- or 560-pin head and produces raw or PackBits raster lines. The 560-pin family uses an offset print area. A larger wire raster retains the source image's detail.
5. The toolkit supplies WebUSB, Web Bluetooth and browser network transports. `src/BluetoothSerialBackend.mjs` requests a paired Bluetooth Classic SPP port before rendering, buffers fragmented replies and releases the port after each job. The raw network print port has no status return channel.
6. `src/BrowserPrintSupport.mjs` explains why a browser cannot print. A missing USB or Bluetooth interface is known before the job starts. For Wi-Fi / LAN on an HTTPS page it checks whether the browser reads the request option `targetAddressSpace`, because only such browsers let the job through. The permission `local-network` is no indication: Firefox 162 knows it and blocks the request even if the visitor granted it.
7. `src/NetworkPrintJob.mjs` checks each PT-E550W network job through `src/NetworkPrinterStatus.mjs`. The optional Manifest V3 extension in `browser-extension/` reads the approved printer's HTML and WSD status. The app checks freshness again at dispatch, after the toolkit queue and permission prompts. See [automatic checks](./printers-and-connections.md#automatic-checks-for-the-pt-e550w).

See [printer profiles and reference material](./printers-and-connections.md) for per-model capabilities and hardware verification limits.

## External Library

Printer/runtime APIs are imported from:

- `labelprinterkit-web/src/index.mjs`

The package is sourced from:

- `git@github.com:SunboX/labelprinterkit.git`

## Migration Summary

- Removed local toolkit implementation from this repo.
- Removed old `examples/` structure.
- Promoted the former `examples/complex_label_with_frontend` app into `src/`.
