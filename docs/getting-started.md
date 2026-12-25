<!--
SPDX-FileCopyrightText: 2026 André Fiedler

SPDX-License-Identifier: CC-BY-SA-4.0
-->

# Getting Started: Create And Print A Label

This guide walks through the normal editor flow from an empty screen to a printed label.

## 1. Open The App

1. Open the app in your browser.
2. In the top bar, optionally switch language (`English` / `Deutsch`).

### Using The Editor Offline

1. While online, open the HTTPS website in a regular browser window and wait for **Available offline** under the app name. You can bookmark the page or use the browser's **Install page as app** option if offered. If you install it, open it once while online and check the same status in its own window.
2. Save your label as a project file before closing the editor. Offline access stores the editor itself. Opening the installed app starts a fresh label.
3. Join the printer's Wi-Fi. You can stay on the page or reopen the same address in the same browser profile. Use **Load** to open a saved project. For a PT-E550W, select **Wi-Fi / LAN** and **PT-E550W**, then open [**Connect to the E550W’s Wi-Fi**](./printers-and-connections.md#pt-e550w-wireless-direct) under **Network**. Allow local network access when prompted.

The status confirms the editor is stored locally. Use **Check connection** to test the printer separately. Text, shapes, images from local files, icons, QR codes, barcodes, local data files and the bundled Barlow font work offline. Label AI, remote files and Google Fonts need a connection to their respective servers. Check the preview for substitute fonts before printing.

Clearing site data or switching browsers or domains requires preparing offline access again. In particular, `www.labelprinter.app` and `labelprinter.app` have separate storage.

## 2. Configure Printer And Media

1. Choose **Backend** in the **Printer** panel. Use **WebUSB (USB)** for a cable, **Wi-Fi / LAN** for a network printer, or **Bluetooth Classic (SPP)** for a printer paired in your computer's Bluetooth settings. **WebBluetooth (BLE)** requires a compatible adapter and its GATT UUIDs.
2. Select the **Printer model** printed on the machine. Profiles marked *experimental* have less evidence for their exact command format.
3. Match **Width** to the cassette. Start with **LOW** and choose an **Orientation**. If a saved width or resolution is unavailable on this printer, change the setting or switch to a compatible model.
4. Leave **Media length (mm)** empty to fit the content or enter a target length.

Detailed setup instructions and connection requirements are in [printers-and-connections.md](./printers-and-connections.md).

For a PT-E550W on Wi-Fi, open **Network → Set up automatic checks** and follow the [extension setup](./printers-and-connections.md#automatic-checks-for-the-pt-e550w). Select **Read status** to check the installed width without printing. The extension takes a new reading before each job. Without setup, you confirm each PT-E550W network job manually.

## 3. Add Objects To The Label

1. Go to the **Objects** panel.
2. Use the add-object icon row (`Text`, `QR`, `Barcode`, `Image`, `Icon`, `Form`) to place items.
3. A default text object is already present in a new session and can be edited immediately.

Full object list and all properties are documented in [objects-and-alignment.md](./objects-and-alignment.md).

## 4. Edit And Arrange Objects

1. Click an object in the preview to select it.
2. Drag to move.
3. Resize using handle dots (single selection).
4. Rotate using the `Rotation` slider in the object card.
5. Reorder object cards in the panel as needed (panel order only).
6. Use multi-select with:
   - `Ctrl+Click` (Windows/Linux)
   - `Cmd+Click` (macOS)
7. Use alignment controls in the workspace toolbar to align selected objects.

Advanced interaction behavior and alignment modes are in [objects-and-alignment.md](./objects-and-alignment.md).

## 5. (Optional) Use Parameters For Batch Labels

1. Add parameter definitions in the **Parameters** section.
2. Use placeholders like `{{serial}}` in text, QR, or barcode content.
3. Load parameter data from:
   - `JSON`, `CSV`, `XLS`, `XLSX`, or `ODS`
4. Review parsed/pretty-printed JSON preview and validation messages.
5. Fix missing/unused parameter warnings before printing.

Data format and validation rules are in:
- [parameter-data-formats.md](./parameter-data-formats.md)
- [project-json-schema.md](./project-json-schema.md)

## 6. Print

1. Click **Print**. For a first test, send one label and check the printed width and alignment. Scan any QR code before sending a batch.
2. Select the printer in the browser chooser if prompted. For Bluetooth Classic select the paired serial port. For Wi-Fi / LAN printers the browser asks once whether the page may reach devices on your local network, see [printers-and-connections.md](./printers-and-connections.md).
3. If parameter rows are loaded:
   - One label is printed per row.
   - A confirmation prompt appears for batches larger than 10 labels unless explicitly bypassed.
4. On a manual-cut printer, wait for the tape to finish feeding and operate the cutter on the printer.

## 7. Save, Load, And Share

1. Use **Save** to export the current project JSON.
2. Use **Load** to import an existing project JSON.
3. Use **Share** to generate a URL containing the project payload.

Complete persistence and sharing behavior is in:
- [persistence-and-sharing.md](./persistence-and-sharing.md)
- [security-and-privacy.md](./security-and-privacy.md)

## 8. Troubleshooting

If something does not behave as expected, start with [troubleshooting.md](./troubleshooting.md).

## 9. (Optional) Use The AI Assistant

1. Open the assistant from the top toolbar.
2. Ask how to do something, or describe changes you want on the label.
3. Optionally attach a sketch image.

Assistant scope, supported actions, and backend routing are in [ai-assistant.md](./ai-assistant.md).

## 10. Analytics

- On the first visit the app asks whether it may measure usage. It works the same with either answer. **Analytics settings** in the footer changes the choice.
- After consent, the app loads the centralized cookieless tracker from `https://analytics.andrefiedler.de/tracker.js`. See [security and privacy](./security-and-privacy.md#analytics) for the cases in which it never loads.
- The public site key is `labelprinter_app`.
- The tracker runs on `labelprinter.app` and `www.labelprinter.app` only. For another domain, change `AnalyticsConsent.isMeasurable(...)` in `src/legal/AnalyticsConsent.mjs`.
- Register each deployed browser origin in the Analytics `analytics_sites` table or dashboard before expecting events. The production row should use the deployed app origin and public key `labelprinter_app`.

```sql
INSERT INTO analytics_sites (name, allowed_origin, public_key, active, created_at)
VALUES ('Labelprinter App', 'https://your-labelprinter-app-origin.example', 'labelprinter_app', 1, UTC_TIMESTAMP());
```
