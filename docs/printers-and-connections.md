<!--
SPDX-FileCopyrightText: 2026 André Fiedler

SPDX-License-Identifier: CC-BY-SA-4.0
-->

# Printers, Setup, And Connections

This document explains supported printer models, required setup, and the three connection methods (`WebUSB`, `WebBluetooth` and `Wi-Fi / LAN`).

## Supported Printer Models

The app currently exposes these model classes in the UI:

- `P700`
- `P750W`
- `E500`
- `E550W`
- `H500`

Select the model in the **Printer model** dropdown before printing.

## Model/Backend Support Matrix

The app exposes all listed models for USB and BLE. For Wi-Fi / LAN the **Printer model** list shows only the models with a network interface (`P750W`, `E550W`). Actual device compatibility still depends on hardware/firmware capabilities.

| Printer model (UI) | WebUSB (USB) | WebBluetooth (BLE) | Wi-Fi / LAN | Notes |
| --- | --- | --- | --- | --- |
| `P700` | Supported by app | Supported by app | No network interface | BLE requires correct GATT UUIDs and a BLE-capable target device/profile |
| `P750W` | Supported by app | Supported by app | Not tested | BLE support depends on firmware/profile availability |
| `E500` | Supported by app | Supported by app | No network interface | BLE support depends on firmware/profile availability |
| `E550W` | Supported by app | Supported by app | Tested (firmware 1.32) | BLE support depends on firmware/profile availability |
| `H500` | Supported by app | Supported by app | No network interface | BLE support depends on firmware/profile availability |

Important:

- The app does not ship model-specific BLE UUID presets.
- You must provide valid UUID values for your exact BLE profile/device.
- Network printing has its own browser requirements and limits, see [Connection Method 3](#connection-method-3-wi-fi--lan).

## Browser And Environment Requirements

USB and BLE printing require browser device APIs:

- `WebUSB` for USB-connected devices.
- `WebBluetooth` for BLE devices.

Requirements:

- Secure context: `https://` or `http://localhost`.
- Chromium-based browser with device API support.
- User gesture for device selection (clicking **Print** triggers the permission flow).

Wi-Fi / LAN printing needs no browser device API and no server component. It requires instead:

- On an HTTPS page such as the hosted app: Chrome or Edge 142 or newer, and your permission for the page to reach devices on your local network. Other browsers block the request.
- On a page opened from `localhost` (`npm start`): any current browser.
- The computer and the printer in the same network.

## Connection Method 1: WebUSB (USB)

Best for direct USB cable printing.

How to configure:

1. Connect printer via USB.
2. In the app, set **Backend** to `WebUSB (USB)`.
3. Select the correct **Printer model**.
4. Click **Print** and choose the printer in the browser dialog.

Implementation detail:

- Device request uses USB class filter `classCode: 7`.
- After a device is granted once for this origin, later prints try `navigator.usb.getDevices()` first and reconnect without showing the chooser when selection is unambiguous (remembered device match or exactly one granted device).
- If no granted device is available or selection is ambiguous, the browser chooser is shown again.

## Connection Method 2: WebBluetooth (BLE)

Use for BLE-capable devices/adapters.

How to configure:

1. Power on printer and enable Bluetooth pairing/advertising.
2. In the app, set **Backend** to `WebBluetooth (BLE)`.
3. Fill BLE fields:
   - `Service UUID` (required)
   - `Write characteristic UUID` (required)
   - `Notify characteristic UUID` (optional, but commonly needed)
   - `Name prefix` (optional filter, e.g. `PT-`)
4. Select the correct **Printer model**.
5. Click **Print** and select the BLE device in the browser dialog.

Important:

- The default BLE UUID values in the UI are placeholders and must be replaced with values for your target device/profile.
- If service/write UUIDs are wrong or missing, connection will fail.

## Connection Method 3: Wi-Fi / LAN

Use for printers with a network interface, such as the PT-E550W. No cable, driver or server is needed: the print job goes straight from the browser to the printer.

How it works:

- A web page cannot open a raw network connection, but it can send an HTTP request. The app sends the print job as the body of a request to the printer's raw print port (TCP `9100`). The printer ignores the HTTP header lines and prints the job.
- Nothing runs on a server for this. It works the same on the hosted app and on a local `npm start`.

How to configure:

1. Connect the printer to your Wi-Fi (infrastructure mode). The computer must be in the same network.
2. Find the printer's IP address: in the printer's network settings, in your router's device list, or on a printed network configuration page.
3. Set **Backend** to `Wi-Fi / LAN` and enter the address into **Printer address** in the **Network** section. A host name works too, for example the printer's `BRW….local` name.
   - **Printer model** now lists only the models with a network interface. If another model was selected, the app switches to the model you used last over the network, or to `E550W`. The app cannot ask a network printer which model it is; `P750W` and `E550W` are driven the same way.
4. The app checks whether a device answers at that address. On an HTTPS page the browser now asks whether the page may connect to devices on your local network: choose **Allow**.
5. Click **Print**. Before the first job for a printer, and whenever a label needs another tape width than the last job sent to that printer, the app asks whether the matching tape is loaded.

Tape check:

- Over Wi-Fi the app cannot read which tape is loaded (USB and BLE can). It therefore remembers the tape width of the last job per printer address and asks before it sends a job for another width.
- The printer checks the tape itself: every job states the tape width it was made for. With another width loaded the printer prints nothing and shows a message on its display (on a German PT-E550W: "Bandkassette gewechselt!").
- That message has to be confirmed on the printer. A job sent in the meantime is printed after the confirmation.
- The app does not learn about a refused job. Its status line therefore names the tape width the job was sent for and points to the printer display.

![Printer, Media and Network sections with Wi-Fi / LAN selected](./images/network-printing-section.png)

*Screenshot of the app (English interface) with backend `Wi-Fi / LAN`, taken on 2026-12-15 from a local development server. The printer address is a sample value.*

What the Network section offers:

- **Check connection**: tests again whether a device answers at the address.
- **Open printer web page**: opens the printer's built-in web page in a new tab. It shows the device state and the loaded tape.
- The address is remembered in this browser. It is not written into saved or shared projects.

Limits of this connection method:

- **No feedback from the printer.** The app cannot read the loaded tape, the printer state or errors. A wrong tape width, an empty cassette or an open cover shows on the printer only. See *Tape check* above for what the app does instead.
  - The printer does publish this information: over SNMP, on its built-in web page and over WSD. A web page can reach none of them. SNMP uses UDP, which pages cannot send; the printer's web server sends no CORS headers, so its answers stay unreadable for a page; and the print port never answers at all. The details are in the toolkit's [network interface reference](https://github.com/SunboX/labelprinterkit/blob/main/docs/network-interface.md).
  - Programs outside the browser can read it: the toolkit's Node.js part (`labelprinterkit/node`) returns state, loaded tape, counters and network details.
- **No printer search, no model detection.** Finding printers and reading their model, serial number or firmware version needs SNMP, which a web page cannot use; the printer's own web page shows these details but does not let other pages read them. The address has to be entered once.
- **"Print job sent" means handed over, not printed.** The printer never answers, so the app treats a connection that the printer has taken as success.
- **One job at a time.** The printer serves a single connection. The app keeps the connection for the time the label needs to print and then closes it; a second print started in the meantime waits for that.
- **Browser support.** On HTTPS pages only Chrome and Edge 142 or newer can do this, after the local network permission was granted. Firefox and Safari block the request.
- Only the PT-E550W (firmware 1.32) has been tested on real hardware.

## Printer/Media Settings In The Left Panel

These settings affect generated print data:

- **Backend**: connection method (`WebUSB`, `WebBluetooth` or `Wi-Fi / LAN`).
- **Printer model**: protocol shim class used for print output.
- **Width**: tape/media width profile (`W*` media IDs).
- **Resolution**: raster resolution profile.
- **Orientation**: horizontal/vertical layout direction.
- **Media length (mm)**:
  - empty = auto length from content/items
  - value set = fixed length override in millimeters

## Typical Print Flow

1. Choose backend and model.
2. Configure media settings.
3. For BLE: enter UUIDs/prefix. For Wi-Fi / LAN: enter the printer address in the Network section.
4. Build label content.
5. Click **Print**.
6. Approve the browser prompt (device chooser for USB and BLE, local network access for Wi-Fi / LAN).

If parameter rows are loaded, the app prints one label per row and may ask for confirmation if more than 10 labels are queued (unless disabled via URL flags).

## Troubleshooting

- **No device dialog appears**:
  - Ensure secure context (`localhost`/HTTPS).
  - Retry via explicit button click (user gesture).
- **USB device not listed**:
  - Check cable/driver/device mode.
  - Ensure printer exposes a compatible USB interface.
- **BLE device not listed**:
  - Verify printer is advertising/pairable.
  - Check `Name prefix` filter is not too restrictive.
  - Confirm correct `Service UUID`.
- **BLE connect/write fails**:
  - Verify service/write/notify characteristic UUIDs.
  - Remove optional notify UUID temporarily for diagnostics.
- **Network printer cannot be reached**:
  - Check the address with **Check connection** and open the printer web page from the Network section.
  - Check that computer and printer are in the same network and that the printer has not switched itself off.
  - On an HTTPS page use Chrome or Edge 142 or newer and allow local network access for the page.
- **Network print job sent but nothing printed**:
  - Look at the printer display: it reports a wrong tape, an empty cassette or an open cover itself. Confirm the message on the printer.
  - Compare the loaded tape with the **Width** setting.
