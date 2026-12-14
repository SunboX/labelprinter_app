<!--
SPDX-FileCopyrightText: 2026 André Fiedler

SPDX-License-Identifier: CC-BY-SA-4.0
-->

# Troubleshooting

## Assistant Request Fails

Symptoms:

- Assistant panel shows request failed (`HTTP 404`, `Server not configured`, or similar).
- Assistant cannot answer or apply actions.

Checks:

- On localhost, verify the Node backend route is available at `POST /api/chat`.
- On live hosting, verify the PHP endpoint exists at `POST /api/chat.php`.
- Verify `.env` is available to the backend and contains `OPENAI_API_KEY`.
- Verify OpenAI API key is configured server-side.
- If live response body is `{"error":"Server not configured"}`, backend cannot read `OPENAI_API_KEY`.
- If you deploy with FTP workflow, remember `.env` files are excluded and must be provisioned separately on host.
- Check server logs for upstream errors and rate limiting (`429`).
- Ensure endpoint returns JSON and allows `POST`.

See [ai-assistant.md](./ai-assistant.md) for endpoint setup.

## Assistant Ignores Documentation

Symptoms:

- Assistant answers generic editor advice but misses details from your docs.

Checks:

- Ensure docs files are present in the configured docs path.
- Verify `AI_DOCS_ENABLED=true`.
- Verify `AI_DOCS_DIR` points to the real folder (public or private).
- Verify `AI_DOCS_FILES` lists the markdown files you want grounded.

## Project/Parameter URL Load Fails

Symptoms:

- Status shows load failure.
- URL-driven startup does not apply project or parameter rows.

Checks:

- Open the URL directly in browser and verify it returns valid JSON/CSV/XLS/XLSX/ODS.
- Verify CORS headers allow the app origin.
- Confirm URL is reachable from the client machine/browser.
- For `project` links, ensure the value is valid base64url payload, valid URL, or valid raw JSON object.

## Parameter File Accepted But Printing Blocked

Symptoms:

- Parameters panel shows errors.
- Print button reports parameter issues.

Checks:

- Fix JSON parse errors first (line/column shown).
- Ensure each row is an object.
- Ensure placeholders used in text/QR/barcode exist in parameter definitions.
- Ensure required placeholder values exist in each row or have defaults.

Note:

- Warnings do not block printing.
- Errors block printing.

## Spreadsheet Imports Look Wrong

Symptoms:

- Unexpected keys/values in preview JSON.

Checks:

- First sheet is used.
- First row must contain headers.
- No merged/title rows above header row.
- One label row per spreadsheet row.

## BLE Printer Not Found Or Write Fails

Symptoms:

- No BLE device shown.
- Connect/write fails after selection.

Checks:

- Ensure backend is set to `WebBluetooth (BLE)`.
- Verify Service UUID and Write Characteristic UUID.
- Try clearing Name prefix filter.
- Ensure printer is in pairing/advertising mode.
- Verify browser supports WebBluetooth in secure context (`https` or `localhost`).

## Network Printer Not Reachable Or Not Printing

Symptoms:

- The Network section says that nothing answers at the address.
- The status says that the browser denies access to the local network.
- The status says "Print job sent", but no label comes out.

Checks:

- Ensure backend is set to `Wi-Fi / LAN` and the address in **Printer address** is the printer's current IP address (routers may hand out a new one).
- Click **Open printer web page**. If the printer's page does not open in a new tab either, the computer cannot reach the printer: check that both are in the same network and that the printer is switched on (battery-powered models switch off after some idle time). Guest Wi-Fi and client isolation block the connection.
- On the hosted HTTPS app use Chrome or Edge 142 or newer. Firefox and Safari block requests from an HTTPS page to a device on the local network.
- If the browser asked for access to the local network and you declined, allow it again: click the icon left of the address bar, open the site settings and set the local network permission to **Allow**.
- "Print job sent" only means that the printer took the job. The app gets no feedback from the printer on this connection. Look at the printer display for a wrong tape width, an empty cassette or an open cover, and compare the loaded tape with the **Width** setting.
- The printer shows "Bandkassette gewechselt!" (or the matching message in its display language) when the job was made for another tape width than the loaded one. Nothing is printed. Confirm the message on the printer, then change **Width** or load the matching tape. A job you sent while the message was shown is printed after the confirmation.
- The **Printer model** list is shorter than usual: with `Wi-Fi / LAN` only models with a network interface are offered.
- A second print waits until the first one has finished, because the printer serves one connection at a time.
- If another program on the network (for example a printer driver or a second browser tab) holds the printer's connection, the job waits until that connection is closed.

See [printers-and-connections.md](./printers-and-connections.md) for the setup and the limits of this connection method.

## App Looks Outdated After An Update

Symptoms:

- a new option is visible but does nothing (for example `Wi-Fi / LAN` without the `Network` fields)
- the version in the footer is older than the published one

Checks:

- reload the page once with a hard reload (`Ctrl+Shift+R`, macOS `Cmd+Shift+R`)
- production tells browsers to revalidate HTML, script, style, JSON and Markdown files on every load (`Cache-Control: no-cache` in `src/.htaccess`); a browser that cached files before version 1.2.1 may keep them for up to about two days
- on other hosting, configure the same header; without it browsers guess a cache lifetime and can mix old and new files after a deployment

## USB Printer Not Listed

Symptoms:

- USB picker opens but printer is missing.

Checks:

- Ensure backend is set to `WebUSB (USB)`.
- Check cable/device mode.
- Reconnect device and retry.
- Verify browser supports WebUSB in secure context.
- The chooser appears again when no previous USB permission exists for this origin, permission was cleared, or multiple granted devices are available without a unique remembered match.

## Barcode Shows Placeholder Instead Of Bars

Symptoms:

- Barcode block appears with fallback/placeholder visuals.

Checks:

- Verify barcode content matches selected barcode format rules.
- Try `CODE128` for broad content compatibility.
- Disable readable text temporarily (`Show readable text`) to isolate layout issues.

## Icon Missing Or Falls Back To Another Icon

Symptoms:

- Selected icon is not available.
- App shows fallback icon.

Checks:

- Verify icon exists in `src/assets/icons/icon-manifest.mjs`.
- Verify SVG file exists in `src/assets/icons/`.
- Ensure SVG root attributes `id`, `category`, and `label` are present and match manifest.
- Check browser console warnings from `IconLibraryUtils`.

## Shared URL Too Large

Symptoms:

- Link cannot be opened reliably.
- Browser/proxy rejects long URL.

Checks:

- Use `projectUrl` pointing to hosted JSON instead of embedded `project` payload.
- Reduce embedded image/icon-heavy project data where possible.

## Google Font Not Loading

Symptoms:

- Font not added to dropdown.

Checks:

- URL must point to `fonts.googleapis.com` and path must start with `/css` or `/css2`.
- URL must contain at least one `family=` parameter.
- Check network connectivity and browser console for stylesheet load errors.
