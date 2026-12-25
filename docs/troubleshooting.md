<!--
SPDX-FileCopyrightText: 2026 André Fiedler

SPDX-License-Identifier: CC-BY-SA-4.0
-->

# Troubleshooting

## The Page Still Shows The Previous Version

The browser opens the stored version at once and downloads an update in the background. Wait a moment and reload the page. If several tabs or windows show the app, save your work and close all but one of them first. The version is at the bottom of the page.

## Offline Access Is Missing

Save any work, reconnect to the internet and open the same HTTPS address in the same browser profile. Wait for **Available offline**. If the header still says **Online only**, check that site storage and service workers are allowed and there is space on the device. Private windows may discard their storage when closed.

If the editor opens but the printer cannot be reached, check that the computer stayed connected to the printer's Wi-Fi even without internet access. Check the address on that network and the browser's local network permission.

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

## Model, Width Or Resolution Unavailable

Choose the connection first. The list shows only models available on that backend. Check the [model and tape tables](./printers-and-connections.md#supported-printer-models). When a saved width or resolution is incompatible, the app keeps the value and blocks printing. Select an enabled width and resolution or switch back to a suitable printer.

For a high-resolution tape warning, insert a laminated cassette or choose **LOW**. On a manual-cut printer check whether the device is waiting for you to cut the tape before the next page. If a status request times out, check the device for a label or error before retrying to avoid duplicate jobs.

## This Browser Cannot Print

Safari, Firefox and all browsers on the iPhone lack some or all connections to a printer. The [browser table](./printers-and-connections.md#browser-and-environment-requirements) lists them. Your label is not lost:

1. Click **Share** and send the link to a computer. For large labels use **Save** and send the project file.
2. Open the link there in Chrome or Edge. Open a project file with **Load**.
3. Choose the connection and click **Print**.

## Bluetooth Classic Printer Missing Or Disconnected

1. Confirm the printer is powered on and paired in the computer's Bluetooth settings. Close any application holding its serial connection.
2. Use a desktop browser with [Web Serial over Bluetooth](https://developer.chrome.com/blog/serial-over-bluetooth/) on HTTPS or localhost.
3. Select **Bluetooth Classic (SPP)** and the correct model. Click **Print** to choose its port. The PT-P300BT uses this connection. The BLE UUID fields belong to a separate transport.

## BLE Printer Not Found Or Write Fails

Symptoms:

- No BLE device shown.
- Connect/write fails after selection.

Checks:

- Ensure backend is set to `WebBluetooth (BLE)`.
- Verify the transparent BLE adapter’s service, write and notification UUIDs. The printer must be able to return a status reply.
- Try clearing Name prefix filter.
- Ensure printer is in pairing/advertising mode.
- Verify browser supports WebBluetooth in secure context (`https` or `localhost`).

## PT-E550W Automatic Checks

- **Read status** is available with **Wi-Fi / LAN** and **PT-E550W** selected. **Check connection** only checks whether a device responds.
- If the app asks for manual confirmation, [install and enable the extension](./printers-and-connections.md#automatic-checks-for-the-pt-e550w) in the same browser profile. Use the same address in the editor and extension. Switching between a router and Wireless Direct may change it. Select **Automatische Prüfung aktivieren** again after an address change or permission loss.
- If a configured check fails, wait for any active status read to finish and try **Read status**. The printer's status page and WSD service must both respond. A previous successful reading cannot release a blocked job.
- If the printer says `READY` with no tape, check the cassette. Close the cover fully and verify that **Width** matches the installed tape. Start the job again once the printer is idle.

## Network Printer Not Reachable Or Not Printing

Symptoms:

- The Network section says that nothing answers at the address.
- The status says that the browser denies access to the local network.
- The status says "Print job sent", but no label comes out.

Checks:

- Ensure backend is set to `Wi-Fi / LAN` and the address in **Printer address** is the printer's current IP address (routers may hand out a new one).
- If the printer has a web interface, click **Open printer web page**. Check that the printer is on and connected to the same network as the computer. Guest Wi-Fi and client isolation may block the connection. The web interface and raw print port can be available independently.
- On the hosted HTTPS app use Chrome or Edge 142 or newer. Firefox and Safari block requests from an HTTPS page to a device on the local network.
- If the browser asked for access to the local network and you declined, allow it again: click the icon left of the address bar, open the site settings and set the local network permission to **Allow**.
- "Print job sent" confirms handover only. The raw port provides no completion message, even when the extension checked the printer before sending. Check the output and printer display before retrying.
- The tested PT-E550W shows "Bandkassette gewechselt!" (or the matching message in its display language) when the job was made for another tape width than the loaded one. Nothing is printed. Confirm the message on the printer, then change **Width** or load the matching tape. A job you sent while the message was shown is printed after the confirmation.
- The **Printer model** list is shorter than usual: with `Wi-Fi / LAN` only models with a network interface are offered.
- A second print waits until the first one has finished, because the printer serves one connection at a time.
- If another program on the network (for example a printer driver or a second browser tab) holds the printer's connection, the job waits until that connection is closed.

See [printers-and-connections.md](./printers-and-connections.md) for the setup and the limits of this connection method.

## App Looks Outdated After An Update

Symptoms:

- a new option is visible but does nothing (for example `Wi-Fi / LAN` without the `Network` fields)
- the version in the footer is older than the published one

Checks:

- Save open labels first. Visit the site with internet access to let the browser prepare any updates. Close all editor tabs and installed app windows, then reopen the site and check the footer version.
- On self-hosted sites, run `npm run build` and upload the complete contents of `dist/`, including `offline-assets.js` and `.htaccess`. Files from different builds do not work together. Check that the host serves the files unchanged and applies the cache headers from `.htaccess`.

## USB Printer Not Listed

Symptoms:

- USB picker opens but printer is missing.

Checks:

- Ensure backend is set to `WebUSB (USB)`.
- Check the USB data cable and device mode. Use the E switch position on PT-1230PC and PT-2430PC. Turn off Editor Lite on printers that expose a storage device instead of a printer.
- If the USB name and selected model disagree, choose the correct model and device. Check the model label on the printer for kit or regional names.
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
