<!--
SPDX-FileCopyrightText: 2026 André Fiedler

SPDX-License-Identifier: CC-BY-SA-4.0
-->

# Printers, Setup, And Connections

Choose **Backend** first, then select the model printed on your Brother P-touch. The list changes with the connection. Check the tape width and start with one label at `LOW` before sending a batch.

The app includes **52 printer profiles**. The table describes what the app can send. Nine profiles are experimental because their command or head layout is inferred from related printers or driver reports. Automated tests exercise the command streams. Network printing, including offline printing over Wireless Direct, has been verified on a PT-E550W running firmware 1.32.

## Supported Printer Models

The IDs below omit the common `PT-` prefix and match saved projects exactly. The tape ranges include only the standard continuous widths 3.5, 6, 9, 12, 18, 24 and 36 mm. A 3.5 mm cassette reports 4 mm to the protocol.

| Model IDs | Tape (mm) | Cutter | LOW (dpi) | HIGH (dpi) |
| --- | --- | --- | --- | --- |
| `P300BT`, `1230PC` | 3.5–12 | Manual | 180 × 180 | — |
| `D410`, `D450`, `D460BT`, `E310BT` | 3.5–18 | Manual | 180 × 180 | — |
| `18N`, `18R` | 6–18 | Auto | 180 × 180 | — |
| `1950`, `1960` **(experimental)** | 6–18 | Auto | 180 × 180 | — |
| `2100`, `2110` **(experimental)** | 3.5–18 | Auto | 180 × 180 | — |
| `1500PC`, `2420PC` | 6–24 | Manual | 180 × 180 | — |
| `2300`, `2310`, `2450DX`, `2600`, `2610` | 6–24 | Auto | 180 × 180 | — |
| `P700`, `P715eBT`, `D600`, `D610BT`, `E500`, `E720BT`, `H500`, `2430PC`, `2700`, `2710`, `2730` | 3.5–24 | Auto | 180 × 180 | — |
| `P710BT`, `P750W`, `E510`, `E550W`, `E560BT` | 3.5–24 | Auto | 180 × 180 | 180 × 360 |
| `3600`, `9200DX`, `9300PC`, `9600` | 6–36 | Auto | 360 × 360 | — |
| `9500PC` | 6–36 | Auto | 360 × 360 | 360 × 720 |
| `P910BT`, `E920BT`, `9700PC`, `9800PCN` | 3.5–36 | Auto | 360 × 360 | — |
| `D800W`, `E800T`, `E800TK`, `E800W`, `E850TKW` **(experimental)** | 3.5–36 | Auto | 360 × 360 | — |
| `P900`, `P900W`, `P950NW` | 3.5–36 | Auto | 360 × 360 | 360 × 720 |

**Regional names and kits.** Select `P300BT` for CUBE, `P710BT` for CUBE Plus / P710BTH, `P715eBT` for Embellish ELITE and `P910BT` for CUBE Pro / XP. Use `P750W` for P750TDI or P750WSP, `18R` for 18RKT and `2450DX` for the 2450PC driver name. P900c, P900Wc and P950NWc share their respective profiles without the final c. For a kit such as E550WVP, E550WSP or H500LI, choose the model inside the kit.

**Tape and cutting.** Use the tape mechanism on combination tape/tube machines. This list covers continuous label tape. Dedicated tube modes and die-cut labels need other media settings. For a manual cutter, wait for the printer to finish feeding and use the cutter on the device. Some printers also prompt for a cut between labels.

**Resolution.** The first number describes the print head and the second describes the feed direction. Use laminated tape for `HIGH` on E510, E560BT, P900, P900W and P950NW. With a status channel the app checks that requirement before printing. For Wi-Fi / LAN check the cassette yourself. A dash means the app offers only `LOW` for that profile.

**Project dimensions.** The app fits the existing editor grid to the selected printer's physical pins and feed rate. A 36 mm layout has 227 logical dots across the tape, mapping to 454 printable pins on the 560-pin heads. Scaling cannot add image detail. The preview and batch renderer compensate for unequal dot spacing to keep QR codes physically square. After changing models, check the preview and scan a sample before printing a full batch.

![German printer profile and tape settings](./images/printer-profiles.png)

## Model/Backend Support Matrix

| Backend | Profiles offered |
| --- | --- |
| WebUSB (USB) | 51 models, all except `P300BT` |
| Bluetooth Classic (SPP) | `P300BT`, `P710BT`, `P715eBT`, `P910BT`, `D460BT`, `D610BT`, `E310BT`, `E560BT`, `E720BT`, `E920BT` |
| Wi-Fi / LAN | `P750W`, `P900W`, `P950NW`, `D800W`, `E550W`, `E800W`, `E850TKW`, `9800PCN` |
| WebBluetooth (BLE) | All 52 profiles through a compatible transparent BLE adapter with a status return channel |

The model list filters by connection. If you switch to a connection the current model cannot use, check the replacement model before printing. Incompatible widths and resolutions stay visible on existing projects so you can keep the layout. Choose a compatible setting or switch printers to clear the warning and print.

## Browser And Environment Requirements

Use HTTPS or `http://localhost` with a browser that supports the selected device API. Click **Print** to open the browser's chooser. WebUSB, Web Bluetooth and Web Serial are separate APIs with different platform support.

Wi-Fi / LAN printing needs the printer and your computer on the same network. On the hosted HTTPS app use Chrome or Edge 142 or newer and allow local network access. A local development server started with `npm start` can also send jobs from `localhost`.

| Browser | USB, Bluetooth Low Energy | Bluetooth Classic | Wi-Fi / LAN on the hosted app | Design, save, share, work offline |
| --- | --- | --- | --- | --- |
| Chrome and Edge on a computer | yes | yes | yes, from version 142 | yes |
| Firefox on a computer | no | offers the port chooser, not tested with a printer | no, blocked on HTTPS pages | yes |
| Safari on the Mac, all browsers on iPhone and iPad | no | no | no, blocked on HTTPS pages | yes |

If your browser cannot print, design the label there and send it with **Share** to a computer with Chrome or Edge. The app says so when you click **Print**.

![German message on an iPhone after a tap on Print](./images/iphone-print-message.png)

*Screenshot from 2026-12-25: Safari on a simulated iPhone 17 with iOS 27.3, local copy of version 1.6.2.*

*Checked on 2026-12-25 with version 1.6.2 in Chrome 159, Firefox 162 and Safari 27.2 on a Mac and Safari on a simulated iPhone 17 with iOS 27.3. A test program in the local network took the place of a Wi-Fi printer. USB and Bluetooth were checked without a printer.*

## Connection Method 1: WebUSB (USB)

1. Connect the printer using a USB data cable. On PT-1230PC and PT-2430PC select **E** mode. On models with Editor Lite, turn it off so the printer exposes a printing interface.
2. Select **WebUSB (USB)** and the exact printer model.
3. Click **Print**. Select the printer if the browser asks for a device.

The chooser filters for USB printer class 7. The app can reconnect to a previously granted device if it can identify a single match. It checks known P-touch product names against the selected profile, including shared hardware names. Check the selection yourself when using a generic adapter.

## Connection Method 2: WebBluetooth (BLE)

Use this backend for an adapter that forwards raster data to the printer and returns its status. For a printer with Bluetooth Classic, use the [SPP instructions](#connection-method-4-bluetooth-classic-spp).

1. Switch on the adapter and enable advertising.
2. Choose **WebBluetooth (BLE)** and the connected printer model.
3. Replace the placeholder service and write UUIDs with the GATT UUIDs for your adapter. Configure its notification characteristic for status replies. Clear the optional name prefix if your adapter uses a different name.
4. Click **Print** and select the adapter.

## Connection Method 3: Wi-Fi / LAN

Use this backend for a printer with an accessible raw print port. The job goes directly from the browser to the printer over Wi-Fi or Ethernet.

The browser sends the job as the body of an HTTP request to the printer's raw print port (TCP `9100`). The PT-E550W ignored the HTTP headers during the earlier test. Other firmware may reject them. Both the hosted app and a local `npm start` send the job without a proxy.

1. Connect both devices to the same network. If connecting directly to the printer's Wi-Fi, [prepare the editor offline](./getting-started.md#using-the-editor-offline) before switching networks.
2. Find the IP address in the printer's network settings, your router's device list or a printed network configuration page.
3. Choose **Wi-Fi / LAN** and enter the address under **Network**. A host name such as the printer's `BRW….local` name also works.
4. Check **Printer model**. If the preceding selection cannot use the network, the app selects the last network model or `E550W`. This selection is a preference, so verify the model on the printer.
5. The app checks whether a device answers. If the browser requests permission to access your local network, choose **Allow** for a trusted printer.
6. For a PT-E550W, [set up automatic checks](#automatic-checks-for-the-pt-e550w) or confirm the tape manually for each job. Other models ask on the first job and when the width changes. Click **Print** when ready. The browser remembers the address and last job width locally. Project files and share links omit the address.

![Printer, Media and Network sections with Wi-Fi / LAN selected](./images/network-printing-section.png)

*Earlier English interface with a sample printer address.*

### PT-E550W Wireless Direct

1. Select **Wi-Fi / LAN** and **PT-E550W**. Wait for **Available offline** before switching networks.
2. On the printer, choose **Menu → WLAN → Network Mode → Direct Mode**.
3. Open **Menu → WLAN → Network Setting → Direct Mode**. Press **OK** to keep the current network name (SSID) and display the password.
4. Join that Wi-Fi network on your computer or phone using the displayed password. Stay connected if your device reports no internet access.
5. In **Network**, open **Connect to the E550W’s Wi-Fi** and select `192.168.118.1`. The app fills in **Printer address** and checks the connection. When using a router, enter the address assigned by the router instead.

### Automatic Checks For The PT-E550W

The optional extension checks the PT-E550W before every Wi-Fi / LAN job, including repeat prints, batches and `autoPrint`. A batch uses one check for the whole job. You can close the extension tab after setup.

1. In the editor, select **Wi-Fi / LAN** and **PT-E550W**. Under **Network**, expand **Set up automatic checks** and select **Download extension (ZIP)**.
2. Extract the ZIP to a folder you can keep. In the same browser profile, open `chrome://extensions` or `edge://extensions`, enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
3. Open **PT-E550W · WLAN-Status** from the extensions menu. Enter the same private IPv4 address or single-label `.local` name as in **Printer address**. Select **Automatische Prüfung aktivieren** (enable automatic checks) and allow access to that printer. **Einmal lesen** only takes a manual reading.
4. Save your project, reload the editor and select **Read status**. Check the displayed width and status against the printer. This sends no print job.

Each job gets a fresh reading from the printer's status page and its Web Services for Devices (WSD) print service. The app checks for a matching tape width, a ready printer, an idle service and an empty queue. **Even with no tape installed, the PT-E550W can report `READY` and `Idle`.** The app also checks for `Empty` and `No Tape`.

The app stops before sending if the cassette is missing or the wrong width, the cover is open, the printer is busy, or a configured check fails. If the cover readings disagree, the app checks again after one second. If a valid reading becomes more than five seconds old while the job waits for the connection, the app takes one fresh reading before sending. A previous **Read status** result never authorizes a later print.

The hardware test covered firmware 1.32 with 18 mm and 9 mm cassettes, an open cover and an empty compartment. Check tape material and colors yourself. See [access and revocation](./security-and-privacy.md#optional-pt-e550w-extension) and [troubleshooting](./troubleshooting.md#pt-e550w-automatic-checks).

### Checking A Network Job

**Check connection** repeats the reachability test. **Open printer web page** opens the printer's own interface in a new tab if the model provides one. The connection check alone cannot confirm the printer's identity, installed cassette or readiness.

**"Print job sent" confirms handover only.** Check the device for a label or error. On the tested PT-E550W a width mismatch stopped printing and displayed "Bandkassette gewechselt!" in German. Clear the message on the printer. A job sent while the message is displayed may print after confirmation. The app queues a second job while the first connection is active.

The raw printing connection provides no status or discovery. The optional extension reads status separately over HTTP. It needs a known address and uses no SNMP. See the toolkit's [network interface reference](https://github.com/SunboX/labelprinterkit/blob/main/docs/network-interface.md) for the tested device and Node.js alternatives.

## Connection Method 4: Bluetooth Classic (SPP)

1. Pair the printer in your computer's Bluetooth settings. Close any other app using its serial connection.
2. Open the app in a desktop browser supporting [Web Serial over Bluetooth RFCOMM](https://developer.chrome.com/blog/serial-over-bluetooth/), such as desktop Chrome 117 or newer.
3. Choose **Bluetooth Classic (SPP)** and your model. The PT-P300BT uses this connection directly.
4. Click **Print** and choose the paired printer in the serial port dialog. The app requests the Bluetooth Serial Port Profile and releases the port after the job. The BLE fields do not apply.

![German Bluetooth Classic settings](./images/printer-bluetooth.png)

## Printing A Batch

Each parameter row produces one label. The app asks for confirmation above ten labels unless the project URL disables that prompt. Keep the printer connected until the last label finishes. For connection, media and permission issues, see [Troubleshooting](./troubleshooting.md).

## Protocol References

Brother publishes raster references for [PT-H500/P700/E500](https://download.brother.com/welcome/docp000771/cv_pth500p700e500_eng_raster_111.pdf), [PT-E550W/P750W/P710BT](https://download.brother.com/welcome/docp100064/cv_pte550wp750wp710bt_eng_raster_102.pdf), [PT-E310BT/E510/E560BT](https://download.brother.com/welcome/docp100901/cv_pte3e5_eng_raster_100.pdf) and the [PT-P900 family](https://download.brother.com/welcome/docp100407/cv_ptp900_eng_raster_102.pdf). The [development map](https://www.brother.com/pub/dev/pdf/label_printer_dev_map.pdf) identifies available command sets for older devices.

For the professional models see the archived [PT-9500PC CBP raster reference](https://archive.stecman.co.nz/files/datasheets/P-Touch-Cube/Brother-PT-9500PC-CBP-Raster-Mode-Command-Reference.pdf), Brother's [PT-9700PC/9800PCN ESC/P reference](https://download.brother.com/welcome/docp000584/cv_pt9700_eng_escp_103.pdf) for mode selection and the [rasterprynt implementation](https://github.com/boxine/rasterprynt/blob/master/rasterprynt/__init__.py).

Additional evidence for legacy, desktop and CUBE command variants comes from [ptouch-print](https://git.familie-radermacher.ch/linux/ptouch-print.git/plain/src/libptouch.c), the [P-touch CUPS driver](https://github.com/philpem/printer-driver-ptouch/blob/master/rastertoptch.c#L198-L260) and the [PT-P300BT implementation](https://github.com/Ircama/PT-P300BT).
