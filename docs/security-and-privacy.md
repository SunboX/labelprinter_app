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
- the choice about analytics (`labelprinter-app.analytics-consent.v1`)

This data is browser/profile-local and can be cleared via browser site data controls.

## Analytics

The app asks before it loads the analytics tracker. **Decline** and **Allow** are equal answers, and the editor works the same either way. **Analytics settings** in the footer opens the question again.

- Without consent the page does not contact the analytics server.
- After a withdrawal the tracker stops at once, also in other open tabs.
- The tracker does not load for shared links that contain or refer to a project (`project`, `projectUrl`, `parameterDataUrl`), on other domains and local servers, or while the browser is offline.
- The [privacy policy](https://labelprinter.app/privacy.html) lists what the tracker processes.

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
- For **Check connection** it sends a request to the printer's web server (port `80`) at the same address. The page only learns whether something answered.
- Both requests carry no cookies and no referrer.

How it is restricted:

- The page contacts only the address you typed into **Printer address**. It does not scan the network.
- On HTTPS pages the browser asks for your permission before the page may reach devices on the local network (Chrome/Edge 142 or newer). You can withdraw it in the site settings of the browser at any time.
- The address must be a plain IPv4 address or host name; anything else is rejected before a request is made.

Data handling:

- Projects and share links include the selected model ID and backend. The remembered network address, last network model preference and last job width remain local to the browser.
- With `autoPrint`, a project link can start a print on the remembered network printer without a further prompt once local network access was granted (as it can on a USB printer that was granted before). Open only project links you trust.
- **Open printer web page** opens the printer's own web page in a new tab without passing a referrer.

### Optional PT-E550W Extension

The [extension](./printers-and-connections.md#automatic-checks-for-the-pt-e550w) stores one approved printer address in local extension storage. The browser's host permission is separate from the page's local network permission. Enable access only for a trusted private IPv4 address or `.local` name. The printer uses unencrypted HTTP.

Automatic checks are available to top-level pages on `https://labelprinter.app`, `https://www.labelprinter.app`, `http://localhost:3000` and `http://127.0.0.1:3000`. A page must supply the approved address. It can request a fresh reading even when the monitor tab is closed. It cannot change the approved address or specify arbitrary requests.

The extension reads `/general/status.html` on port 80, checks the model and queries `/WebServices/PrinterService` for WSD status. It returns selected tape and status fields, queue length and timestamps. It sends no labels, credentials or cookies. To disable automatic access, open the extension, select the approved address and choose **Zugriff entfernen** (remove access).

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

Each assistant request sends the message, the editor state and the current rendered label canvas image to the active assistant endpoint, which forwards them to OpenAI.
If sketches are attached, those images are sent as additional attachments. The assistant panel says so above the input and links to the privacy policy.

Docs grounding notes:

- Assistant docs grounding happens server-side from files on disk.
- You can keep docs private (non-public path) and set `AI_DOCS_DIR` to that location.

## Third-Party Resources

The website contains its JavaScript libraries and the Barlow font. It loads user-provided Google Fonts URLs only from `fonts.googleapis.com` (validated). The licenses of the libraries are published in `/third-party-licenses.txt`.

Recommendation:

- Review and pin dependency versions before production deployments.
