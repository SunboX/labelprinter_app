<!--
SPDX-FileCopyrightText: 2026 André Fiedler

SPDX-License-Identifier: CC-BY-SA-4.0
-->

# Labelprinter App

Web-based label editor application built on top of `labelprinterkit`.

Live app: [https://labelprinter.app/](https://labelprinter.app/)

## Overview

This repository now contains the application layer only:
- UI/editor in `src/`
- Utility modules in `src/*.mjs`
- App UI components in `src/ui/`
- Static app shell in `src/index.html`
- Local dev server in `src/server.mjs`

The app combines the [labelprinterkit](https://github.com/SunboX/labelprinterkit) job, status and transport APIs with model-specific Brother P-touch raster profiles.

## Offline Use

Open the website once with internet access and wait for **Available offline** under the app name. You can then join a printer's Wi-Fi and reopen the same address in the same browser profile. Installation through the browser menu is optional. See [getting started](./docs/getting-started.md#using-the-editor-offline) for setup and limitations.

## Printer Support

Choose a connection and model in the [printer guide](./docs/printers-and-connections.md). The app includes 52 profiles for continuous tape from 3.5 to 36 mm, depending on the printer. Nine profiles are experimental. The new profiles have automated tests only. A previous hardware test verified Wi-Fi printing on the PT-E550W with firmware 1.32.

| Connection | Available profiles |
| --- | --- |
| WebUSB | 51, all except the PT-P300BT |
| Bluetooth Classic (SPP) via Web Serial | 10, including the PT-P300BT |
| Wi-Fi / LAN | 8 |
| WebBluetooth (BLE) | All 52 via a compatible transparent adapter |

Print from Chrome or Edge on a computer. Other browsers, including all browsers on the iPhone, can design, save and share labels, but reach no USB, Bluetooth Low Energy or Wi-Fi printer. See the [browser requirements](./docs/printers-and-connections.md#browser-and-environment-requirements).

Pair Bluetooth Classic printers in the computer's Bluetooth settings before printing. For each profile the app checks the selected tape and resolution before sending the job.

**PT-E550W over Wi-Fi / LAN.** The [optional browser extension](./docs/printers-and-connections.md#automatic-checks-for-the-pt-e550w) reads the installed tape width and printer status before each job. Under **Network**, open **Set up automatic checks** to download the extension. Use **Read status** to verify setup without printing. Without the extension, confirm the tape manually for each PT-E550W network job.

## Parameters And Batch Printing

- Placeholders use the Mustache-style format `{{parameter_name}}`.
- Placeholders work in text items (`text`), QR items (`data`), and barcode items (`data`).
- Define parameters with optional defaults in the inspector.
- Load parameter data from JSON, CSV, XLS, XLSX, or ODS to print one label per row.
- Uploaded spreadsheet formats are converted to JSON preview before validation.
- The app validates uploaded parameter data and highlights parse or row-level issues.
- Printing asks for confirmation before large runs (>10 labels).

### URL Parameters

- `project=<embedded-or-json-url-or-raw-json>`: load project from shared payload, URL, or raw JSON object.
- `projectUrl=<json-url>`: load project JSON from URL.
- `parameterDataUrl=<data-url>`: load parameter row data from URL (JSON/CSV/XLS/XLSX/ODS).
- `autoPrint=true|1|yes|on`: start printing automatically after URL load completed.
- `skipBatchConfirm=true|1|yes|on`: skip the >10 labels confirmation prompt.
- `lang=en|de`: set UI language.

## Localization

- Translation bundles live in `src/i18n/en.json` and `src/i18n/de.json`.
- Runtime localization is handled by `src/I18n.mjs`.
- Switch language from the top toolbar locale selector (`English` / `Deutsch`).

## Documentation

- `docs/ai-assistant.md`: in-app assistant usage, action automation, and PHP endpoint setup.
- `docs/webmcp.md`: browser-side WebMCP tool exposure for external in-browser agents.
- `docs/getting-started.md`: step-by-step editor guide from setup to print.
- `docs/objects-and-alignment.md`: object types, properties, editing behavior, and alignment.
- `docs/parameter-data-formats.md`: parameter file formats and required CSV/spreadsheet structure.
- `docs/printers-and-connections.md`: supported printer models, backend setup, and connection troubleshooting.
- `docs/persistence-and-sharing.md`: save/load/share and URL parameter behavior.
- `docs/url-parameters.md`: URL parameter reference and examples.
- `docs/localization.md`: locale support and translation binding behavior.
- `docs/icon-library-maintenance.md`: how to add/validate icon assets.
- `docs/project-json-schema.md`: persisted project structure and object field reference.
- `docs/security-and-privacy.md`: share URLs, remote loading, local storage, analytics consent and the assistant.
- `docs/troubleshooting.md`: common issues and fixes.
- `docs/contributing-object-types.md`: checklist for adding new object types.
- `docs/architecture.md`: runtime, build, startup flow, legal pages and analytics consent.

## Dependency

`labelprinterkit` is installed via Git SSH in `package.json`:

- `labelprinterkit-web`: `git+ssh://git@github.com/SunboX/labelprinterkit.git`

Make sure your SSH key has access to GitHub before installing.

## Run

```bash
npm install
cp .env.example .env
# set OPENAI_API_KEY in .env if you use the AI assistant
npm start
```

Open:

- `http://localhost:3000/`

The local server runs the app from its sources and needs no build step.

For static hosting, run `npm run build` and upload the contents of `dist/` to the site root. The build bundles the app and creates the legal pages, the extension ZIP and the offline asset list. The FTP workflow does this automatically. `npm run preview` builds the website and serves it at `http://localhost:3000/`. To package just the extension, run `npm run build:extension` and extract `src/labelprinter-wifi.zip`.

If you host the app yourself, replace the operator in `src/legal/seller.json` and adapt the texts in `src/legal/LegalDocuments.mjs`. See [legal pages and analytics consent](./docs/architecture.md#legal-pages-and-analytics-consent).

## Test

```bash
npm test
```

App-level tests are in `tests/`.

## License

This project is available under two licensing options:

### 1. Open-source license

The app is licensed under the GNU Affero General Public License v3.0 or later (`AGPL-3.0-or-later`). The separate [browser extension](./browser-extension/) is licensed under [GPL-3.0-or-later](./LICENSES/GPL-3.0-or-later.txt).

You may use, modify, and distribute this project under the AGPL. If you modify the software and make it available to users over a network, the AGPL requires that those users can access the corresponding source code of the modified version.

Documentation and app-owned media are licensed under Creative Commons Attribution-ShareAlike 4.0 (`CC-BY-SA-4.0`) unless otherwise marked.

Bundled Barlow font files remain licensed under the SIL Open Font License 1.1 (`OFL-1.1`).

### 2. Commercial/proprietary license

For use in closed-source, proprietary, or otherwise AGPL-incompatible products, a separate commercial license is required.

Commercial licensing contact: [SunboX on GitHub](https://github.com/SunboX)

### Attribution / notices

Copyright (C) 2026 André Fiedler.

Copyright, license, attribution, and source-origin notices must be preserved as required by the applicable licenses and the notice files in this repository.

## Notes

- The app uses an import map in `src/index.html` to resolve `labelprinterkit-web` in the browser.
- Worker paths are direct replacements with runtime capability checks and automatic in-thread fallback (no feature flag).
- Preview/print raster hotspots (image, icon, QR) use workers when available and fall back to in-thread rendering per request on failure.
- Multi-row print jobs use a print-page worker pool when snapshot constraints are met; unsupported layouts fall back page-by-page to the existing sequential renderer.
- Spreadsheet parsing and large parameter validation/preview computations use workers when available, with unchanged user-facing error messaging.
- Use HTTPS or `localhost` and click **Print** to request a WebUSB, Web Bluetooth or Web Serial device.
- Wi-Fi/LAN printers (for example PT-E550W) are printed to straight from the browser, without a server component, so this also works on static/PHP hosting. On HTTPS it needs Chrome or Edge 142 or newer and the user's permission for local network access. See `docs/printers-and-connections.md`.
