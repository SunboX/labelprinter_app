<!--
SPDX-FileCopyrightText: 2026 André Fiedler

SPDX-License-Identifier: CC-BY-SA-4.0
-->

# Architecture

## Purpose

This repository is the label printer application (editor/UI) and references `labelprinterkit` as an external dependency.

## Structure

- `src/index.html`: app shell + import map
- `src/main.mjs`: app controller and wiring
- `src/ui/`: UI modules (`ItemsEditor`, `PreviewRenderer`, `PrintController`, `ConnectionSettingsPanel`, `NetworkPrinterPanel`)
- `src/ui/WebMcpBridge.mjs`: browser WebMCP bridge (`document.modelContext`) that exposes the action, context, validation, print-prep, and label-data import tools
- `src/*-utils.mjs`: app utility modules
- `src/i18n/`: locale bundles (`en.json`, `de.json`)
- `src/assets/icons/`: SVG icon catalog used by icon objects
- `src/server.mjs`: local development static server
- `tests/`: app-focused unit and manual-test docs

## Deployment And Caching

- The app uses unbundled ES modules with stable file names. `src/.htaccess` requests HTTP revalidation for HTML, scripts, styles, JSON, Markdown and the web app manifest. The local server serves the same website at `/` and `/src/`.
- The FTP workflow runs `npm ci --omit=dev` and `npm run build:offline` before uploading the site. `tools/OfflineAssets.mjs` generates `src/offline-assets.js` with the app version and a SHA-256 digest for each browser asset. Include new runtime directories or vendor entry points in this list. Upload changed dependencies to `/node_modules/` before publishing the contents of `src/` at the site root.
- `src/service-worker.js` imports the generated list and caches each URL under its content digest. An install downloads missing revisions in batches and verifies their integrity. An incomplete update leaves the last working version active. Activation waits for open editors to close before deleting obsolete revisions.
- On the hosted site the worker serves the active release from Cache Storage. The development server generates the list on demand and the worker tries the local server first so source edits are visible. Only known editor navigations reuse cached HTML for query links. All other query URLs, third-party services, API traffic and printer requests bypass this logic.
- `src/ui/OfflineSupport.mjs` updates the header after the worker verifies its cache. The worker supplies the cached app version for the footer and project files. On the first visit a background metadata request can supply the version while the cache fills.

## Worker Architecture

- Worker RPC transport lives in `src/ui/WorkerRpcClient.mjs` and provides request correlation, timeout handling, and stale-response drop behavior.
- Worker clients in `src/ui/`:
  - `RasterWorkerClient.mjs`: image/icon raster loops
  - `CodeRasterWorkerClient.mjs`: QR/barcode raster generation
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
  - QR/barcode output parity is preserved by using the same browser runtimes (`qrcode` and `JsBarcode`) in workers.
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
6. `src/NetworkPrintJob.mjs` checks each PT-E550W network job through `src/NetworkPrinterStatus.mjs`. The optional Manifest V3 extension in `browser-extension/` reads the approved printer's HTML and WSD status. The app checks freshness again at dispatch, after the toolkit queue and permission prompts. See [automatic checks](./printers-and-connections.md#automatic-checks-for-the-pt-e550w).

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
