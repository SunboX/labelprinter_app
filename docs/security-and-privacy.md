<!--
SPDX-FileCopyrightText: 2026 André Fiedler

SPDX-License-Identifier: CC-BY-SA-4.0
-->

# Security And Privacy Notes

This app is a browser-side editor/print client. It does not include an application backend for user/project storage.

## Share URL Data Exposure

Shared links can embed the full project payload in the query string (`project=...`).

Implications:

- URL contents can appear in browser history.
- URL contents can be logged by proxies, reverse proxies, and web servers.
- URL contents may leak via copied links or screenshots.

Recommendation:

- Do not include secrets in label templates, parameters, or embedded data.
- Prefer `projectUrl` to a controlled endpoint if payload size/sensitivity is a concern.

## Remote URL Loading

`project`, `projectUrl`, and `parameterDataUrl` can load remote files via browser `fetch`.

Constraints:

- Endpoint must be reachable by the browser.
- Endpoint must permit CORS for the app origin.
- Custom authorization headers are not configurable from URL parameters.
- Cross-origin cookie auth is generally unavailable in this flow.

## Local Storage

The app stores local preferences in browser localStorage:

- locale selection
- zoom preference with display fingerprint
- added Google Fonts links
- the last granted USB printer’s vendor ID, product ID and serial number when available
- the selected network address, model and last tape width

This data is browser/profile-local and can be cleared via browser site data controls.

## Offline Storage

The service worker keeps a copy of the editor and its static resources in the browser's Cache Storage. For shared links it serves a single cached HTML page without storing the query string. The offline cache excludes project files, parameter uploads, printer requests, assistant traffic and external services. It never queues or replays print jobs. Save your current project before closing the app.

## Printing Permissions

Local printing uses WebUSB, Web Bluetooth or Web Serial. The browser controls device permissions.

- Bluetooth Classic requests a paired Serial Port Profile (SPP) device when you click **Print**. The app closes the port after the job. A project can select the `serial` backend but cannot select a paired device or grant permission.
- `autoPrint` can start print flow automatically, but device permission prompts may still require interaction.
- Use only trusted printer devices and known BLE UUID profiles.

## Network Printing

Wi-Fi / LAN printing happens in the browser alone. No server of the app is involved, and the label data does not leave your local network.

What the page does:

- It sends the print job as an HTTP request to TCP port `9100` of the address you entered.
- For the connection check it sends one request to the printer's web server (port `80`) at the same address. The page cannot read the answer; it only learns whether something answered.
- Both requests carry no cookies and no referrer.

How it is restricted:

- The page contacts only the address you typed into **Printer address**. It does not scan the network.
- On HTTPS pages the browser asks for your permission before the page may reach devices on the local network (Chrome/Edge 142 or newer). You can withdraw it in the site settings of the browser at any time.
- The address must be a plain IPv4 address or host name; anything else is rejected before a request is made.

Data handling:

- Projects and share links include the selected model ID and backend. The remembered network address, last network model preference and last job width remain local to the browser.
- With `autoPrint`, a project link can start a print on the remembered network printer without a further prompt once local network access was granted (as it can on a USB printer that was granted before). Open only project links you trust.
- **Open printer web page** opens the printer's own web page in a new tab without passing a referrer.

## AI Assistant Endpoint

The in-app assistant chooses endpoint by host:

- localhost: `POST /api/chat` (Node route in `src/server.mjs`)
- live host: `POST /api/chat.php` (PHP endpoint)

Security guidance:

- Never place OpenAI API keys in frontend JavaScript.
- Store API keys server-side only (for this app: `.env` / server env variables).
- Keep tool execution allowlisted and validated.
- Keep per-IP rate limiting enabled.
- Log errors without logging sensitive payloads.

Each assistant request sends the current rendered label canvas image to the active assistant endpoint.
If sketches are attached, those images are sent as additional attachments.

Docs grounding notes:

- Assistant docs grounding happens server-side from files on disk.
- You can keep docs private (non-public path) and set `AI_DOCS_DIR` to that location.

## Third-Party Resources

The app serves JS dependencies locally from `node_modules` and loads user-provided Google Fonts URLs only from `fonts.googleapis.com` (validated).

Recommendation:

- Review and pin dependency versions before production deployments.
