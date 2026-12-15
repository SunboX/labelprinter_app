<!--
SPDX-FileCopyrightText: 2026 André Fiedler

SPDX-License-Identifier: CC-BY-SA-4.0
-->

# Reading Printer State Over Wi-Fi From A Web Page: Research Brief

**Date:** 2026-12-15

This brief is self-contained. It describes an unsolved problem of the Labelprinter App, everything that has been measured and tried so far, and the approaches that could still be pursued. A reader needs no other document to start working on it; links point to more detail.

All addresses, names and serial numbers in this document are sample values.

## The Problem In One Paragraph

The Labelprinter App is a web page. It prints to a Brother `PT-E550W` label printer over Wi-Fi, directly from the browser, and that works. What it cannot do over Wi-Fi is read anything back: not the loaded tape, not an error, not whether the label was printed, and it cannot find the printer in the network. The printer publishes all of that, but only through channels a web page cannot use. Wanted is a way to read the printer's state over Wi-Fi that respects the constraints below, or a well-founded statement that none exists.

## Product And Hard Constraints

- **Product.** [Labelprinter App](https://www.labelprinter.app/), source at <https://github.com/SunboX/labelprinter_app>. A label editor that runs entirely in the browser. It uses the toolkit `labelprinterkit` (<https://github.com/SunboX/labelprinterkit>), which implements Brother's raster protocol and the transports.
- **Hosting.** The public app is a set of static files on ordinary shared web hosting with PHP. There is a development server in Node.js (`src/server.mjs`), but it only serves files and the assistant endpoint. It is not part of the product.
- **Constraint 1: the browser only.** No program that the user has to install or start next to the browser: no local Node.js proxy, no bridge, no daemon. An earlier draft with a bridge in the development server was rejected by the project owner for exactly this reason.
- **Constraint 2: it must work on the hosted page.** A solution that only works from `http://localhost` is not a solution. The hosting server cannot help either: it is on the internet and cannot reach a printer in the user's home network.
- **Constraint 3: read only, no credentials.** No login to the printer's web interface, no SNMP writes, no change of printer settings, no firmware changes. The printer's administrator password is not available to the app.
- **Acceptable.** Chrome and Edge only is fine (USB and Bluetooth printing already need a Chromium browser). An optional enhancement that some users install and others do not is acceptable if the app keeps working without it. Whether a browser extension counts as "the browser only" has not been decided by the project owner; it runs inside the browser and needs no other program.
- **Out of scope.** Techniques that defeat the browser's same-origin protections instead of working within them. The app is a public web page; it must not rely on behaviour that browser vendors treat as a security bug.

## What Should Be Readable

In order of value to the user:

1. **Loaded tape** (width, ideally type and colours) before a job is sent, so the app can refuse or adapt a label that does not fit.
2. **Errors** after a job was sent: wrong tape, no tape, cover open, cutter jam, the printer's "confirm on the device" states.
3. **Completion:** whether and when the label was printed.
4. **Discovery:** finding the printer's address instead of asking the user to type it.
5. Nice to have: power source or battery, firmware version, counters.

Over USB the app already has 1 to 3 through the printer's status reply.

## Hardware And Environment

- Printer: Brother `PT-E550W`, main firmware 1.32, network card `NC-21024w` firmware 1.00, connected by Wi-Fi (infrastructure mode), 18 mm laminated tape, running from the AC adapter. USB ids: vendor `0x04f9`, product `0x2060`. The printer has USB and Wi-Fi, no Bluetooth.
- A `PT-P750W` is expected to behave the same way; none was available.
- Computer: macOS, Chrome 156 to 158.
- Sample values used below: address `192.168.0.50`, mDNS host name `BRN000000000001.local`, node name `BRW000000000001`, serial number `E0Z000001`.

## What Already Works

### Printing Over Wi-Fi From The Browser

Class `WebNetworkBackend` in the toolkit ([src/backends/WebNetworkBackend.mjs](https://github.com/SunboX/labelprinterkit/blob/main/src/backends/WebNetworkBackend.mjs), described in [docs/network-printing.md](https://github.com/SunboX/labelprinterkit/blob/main/docs/network-printing.md)).

- The job is the body of an HTTP `POST` to the printer's raw print port: `fetch('http://192.168.0.50:9100/', { method: 'POST', mode: 'no-cors', targetAddressSpace: 'local', body })`.
- The printer does not speak HTTP. It reads the request line, the headers and the body as one byte stream. The body therefore starts with 65,536 NUL bytes. NUL is the raster protocol's "invalidate" command, and the run is longer than the largest payload a command can announce, so whatever command the header text may have started by accident is finished and discarded. The regular job follows, beginning with "initialize" (`ESC @`).
- The printer never answers. The request stays open. The backend treats "still open after 4 seconds" as "the printer took the connection" and reports the job as handed over.
- The printer serves one connection at a time on port `9100` and does not close it on its own. The backend keeps the request open for the estimated print time (8 s + 15 ms per raster line + 3 s per page), aborts it, and holds back the next job until then.
- On a public `https://` page this needs Chrome or Edge 142 or newer. The browser asks once whether the site may connect to devices on the local network (Local Network Access). Requests to private IP literals, to `.local` names and requests marked with `targetAddressSpace: 'local'` are then exempt from mixed-content blocking. Firefox and Safari block the request.
- Verified on the real printer from `http://localhost` (Chrome 156) and from `https://www.labelprinter.app` (Chrome 158).

### What The App Does Instead Of Reading State

- **Tape check by the printer.** Every job carries the expected tape width and type in its print information command (`ESC i z`, both marked valid). A `PT-E550W` with another width loaded prints nothing, sets "replace media" (error information 2, bit 0) and shows a message on its display. The message has to be confirmed on the device; a job sent in the meantime is printed after that. The printer keeps the connection open in this case, so the page cannot tell a refused job from a printed one.
- **A question to the user.** Before the first job to a printer and whenever the tape width of the label changes, the app asks whether the matching tape is loaded.
- **Reachability check.** `WebNetworkBackend.probe({ host })` sends a `no-cors` `GET` to port `80` and reports whether anything answered. It learns nothing else.
- **A link to the printer's own web page**, which shows state and loaded tape to a person.
- **Model list.** With the Wi-Fi backend selected, only models with a network interface are offered.

### Reading Everything From Node.js

The toolkit's Node.js entry point (`labelprinterkit/node`) reads all of the state listed above; see the next section. It proves the information is there. It does not help the app because of constraint 1.

## What The Printer Offers On The Network

Measured on the `PT-E550W`. Full reference: [docs/network-interface.md](https://github.com/SunboX/labelprinterkit/blob/main/docs/network-interface.md).

| Service | Port | Finding |
| --- | --- | --- |
| Raw print | TCP `9100` | Accepts raster data. Sends nothing back, ever: no reply to the status request `ESC i S`, none to PJL queries. |
| SNMP v1/v2c | UDP `161` | Read community `public`. Status block, tape, display text, counters, firmware, network and Wi-Fi configuration. |
| DNS service discovery (mDNS) | UDP `5353` | Announces `_pdl-datastream._tcp` (9100), `_printer._tcp` (515), `_http._tcp` (80). Answers unicast queries. |
| HTTP | TCP `80` | Web interface, server `debut/1.30`. One public page, the rest behind the administrator password. Also the WSD endpoints. |
| WS-Discovery | UDP `3702` | Answers probes. |
| LPD | TCP `515` | Queue state requests answer `no entries`. Printing not tried. |
| FTP | TCP `21` | Banner `FTP print service`, `USER anonymous` logs in, no directory listing. Printing not tried. |
| Telnet | TCP `23` | Configuration console behind a password. Not used. |
| TFTP, NetBIOS | UDP `69`, `137`, `138` | Open, not examined. |
| IPP | TCP `631` | Closed. No AirPrint. |

### SNMP

The most complete source. Brother documents the first object as the way to read status over a network.

| Value | Object |
| --- | --- |
| Status block (32 bytes, identical to the USB reply to `ESC i S`) | `1.3.6.1.4.1.2435.3.3.9.1.6.1.0` |
| Display text (`READY`, `ERROR`) | `1.3.6.1.2.1.43.16.5.1.2.1.1` |
| Loaded tape as text, for example `18mm(0.70")` | `1.3.6.1.2.1.43.8.2.1.12.1.1` |
| Device and printer state | `hrDeviceStatus` `1.3.6.1.2.1.25.3.2.1.5.1`, `hrPrinterStatus` `1.3.6.1.2.1.25.3.5.1.1.1` |
| Brother status code (`10001` ready, `80004` seen in a communication error) | `1.3.6.1.4.1.2435.2.3.9.4.2.1.5.5.6.0` |
| Cover | `1.3.6.1.2.1.43.6.1.1.3.1.1` |
| Printed labels | `1.3.6.1.2.1.43.10.2.1.4.1.1` |
| Counter list (id `0x00` labels, id `0x60` total print length in cm) | `1.3.6.1.4.1.2435.2.3.9.4.2.1.5.5.10.0` |
| Main firmware version | `1.3.6.1.2.1.43.15.1.1.6.1.1` |
| Address, mask, gateway | `1.3.6.1.4.1.2435.2.4.3.1240.5.2.{3,4,5}.0` |
| Wi-Fi name, speed, security | `1.3.6.1.4.1.2435.2.4.3.100.11.1.3.0`, `…100.21.1.{3,7,8}.0` |

The status block, as parsed by the toolkit:

| Byte | Meaning |
| --- | --- |
| 0 to 3 | Head mark `0x80`, size `0x20`, `B`, `0` |
| 4 | Model code (`0x66` for the `PT-E550W`) |
| 6 | Power: `0` to `3` battery full to charge required, `4` AC adapter, `0xFF` unknown |
| 8 | Error information 1: `0x01` no media, `0x02` end of media, `0x04` cutter jam, `0x08` weak batteries, `0x10` printer in use, `0x20` turned off, `0x40` high-voltage adapter, `0x80` fan motor |
| 9 | Error information 2: `0x01` replace media, `0x02` expansion buffer full, `0x04` communication error, `0x08` communication buffer full, `0x10` cover open, `0x20` overheating, `0x40` media cannot be fed, `0x80` system error |
| 10 | Tape width in mm |
| 11 | Tape type: `0x00` none, `0x01` laminated, `0x03` non-laminated, `0x11` and `0x17` heat-shrink tube, `0xFF` incompatible |
| 18 | Status type: `0` reply to request, `1` printing done, `2` error occurred, `4` turned off, `5` notification, `6` phase change |
| 19 to 21 | Phase type and phase number (editing or printing) |
| 22 | Notification: `1` cover open, `2` cover closed |
| 24, 25 | Tape colour, text colour |

### Public Status Page

`GET http://192.168.0.50/general/status.html` needs no login. Recorded response headers:

```text
HTTP/1.1 200 OK
Cache-Control: no-cache
Content-Length: 4419
Content-Type: text/html
Content-Language: en
Connection: close
Server: debut/1.30
Pragma: no-cache
```

There is no `Access-Control-Allow-Origin`, no `X-Frame-Options` and no `Content-Security-Policy` header. An `OPTIONS` request with preflight headers returned no response headers in the test.

The page contains, as plain HTML:

- the model name in `#modelName h1`,
- the device status as text inside `#moni_data span.moni`, with a second class that marks the level: `moniOk`, `moniWarning`, `moniError` or `moniEtc` (`READY` when idle; `ERROR` with `moniError` was observed in an error state),
- definition lists with `Emulation` (`Raster`), `Media Status` (`Not Empty`) and `Media Type` (`18mm(0.70")`),
- a login form for the rest of the interface, and a script that reloads the page every 60 seconds when the user switches that on.

It loads three static scripts, two style sheets and two images. None of them changes with the printer's state. Every other page of the interface answers with a redirect to the login.

### WSD And mDNS

- `POST /WebServices/Device` (WS-Transfer `Get`) returns manufacturer, model, serial number and the network card's firmware version. `POST /WebServices/PrinterService` (WS-Print `GetPrinterElements`) returns the printer state (`Idle`, `Processing`, `Stopped`), a reason (`AttentionRequired` in an error state) and the number of queued jobs. It knows nothing about tapes. Both are SOAP requests with a `Content-Type` that is not CORS-safelisted.
- An mDNS query from an ordinary UDP port with the unicast-response bit set is answered directly. The `_pdl-datastream._tcp` record carries the port, the model (`usb_MDL`, `ty`), `pdl=application/vnd.brother-hbp` and the address of the web interface.

## What A Web Page Can And Cannot Do

These are properties of the web platform, checked against current documentation on 2026-12-15.

### UDP And TCP Sockets

- **An ordinary web page has no UDP and no TCP sockets.** That has not changed. It applies to service workers, web workers and WebAssembly too: they get the same network interfaces as the page.
- **WebRTC and WebTransport** run over UDP, but a page cannot send its own datagrams with them. WebRTC requires a peer that speaks ICE, DTLS and SCTP; WebTransport requires an HTTP/3 server. The printer speaks neither.
- **WebSocket** needs an HTTP upgrade handshake that the printer does not answer.
- **Direct Sockets API** (`TCPSocket`, `UDPSocket`, `TCPServerSocket`, multicast through a separate permission) exists in Chrome and would solve the problem completely: SNMP, mDNS and a proper TCP connection to port `9100`. It is restricted to Isolated Web Apps. According to Chrome's documentation, Isolated Web Apps are available on ChromeOS devices managed through Chrome Enterprise and to selected partners; an expansion to unmanaged devices and other platforms is announced as an intention without a date. For development there is a flag (`chrome://flags/#enable-isolated-web-app-dev-mode`). An Isolated Web App is a signed web bundle with its own `isolated-app://` origin, not a page on a web server. There is no install path for ordinary users on Windows, macOS or Linux at the time of writing.
- **Chrome Apps** with `chrome.sockets` are discontinued on Windows, macOS and Linux and are being phased out on ChromeOS.

### Reading HTTP Responses From The Printer (CORS)

- A page may send a `no-cors` request to another origin. The response is opaque: no status code, no headers, no body. The page learns only whether the request failed, and when.
- To read a response, the answering server has to send `Access-Control-Allow-Origin`. The printer does not, and its firmware cannot be configured to. A page cannot switch this check off; it is enforced by the browser and decided by the server alone.
- The Local Network Access permission decides whether a public page may send a request to a local device at all, and lifts mixed-content blocking for such requests. It does not make responses readable.
- The WSD requests would additionally need a preflight, which the printer does not answer.
- An `http://` page embedded in an `https://` page as a frame is mixed content. Whether the Local Network Access exemption covers frames has not been checked. A page can always open the printer's status page in a separate window, where the user can read it but the app cannot.

### Ports

Browsers refuse connections to a list of ports ("bad ports" in the Fetch standard). It contains `21` (FTP), `23` (Telnet), `161` and `515` (LPD). It does not contain `80` or `9100`.

### Summary

| Channel | Usable from a page | Reason |
| --- | --- | --- |
| SNMP, mDNS, WS-Discovery | No | UDP |
| Status page, WSD on port `80` | Send only | No CORS headers, response opaque |
| Raw port `9100` | Send only | The printer never answers; a non-HTTP answer could not be read anyway |
| FTP, Telnet, LPD | No | Not HTTP, blocked ports |
| USB | Yes | WebUSB, two-way; this is how the app reads status today |

## What Has Been Tried

| Experiment | Result |
| --- | --- |
| `ESC i S` (status request) over raw TCP to port `9100`, from Node.js | No reply. |
| PJL status queries as text to port `9100` | No reply. Suspected of having put the printer into an error state, see [Cautions](#cautions-when-experimenting). |
| SNMP `GET`/`GETNEXT` | Works; complete state. Node.js only. |
| mDNS unicast query | Works. Node.js only. |
| `GET /general/status.html` | Works without login; no CORS headers. |
| Other pages of the web interface | Redirect to login. Not pursued (constraint 3). |
| WSD `Get` and `GetPrinterElements` | Work from Node.js. |
| LPD queue state | `no entries`; no status information beyond that. |
| FTP | Anonymous login, no listing. A passive data connection opened and closed without data is the second suspect for the error state. |
| IPP on port `631` | Closed. |
| `fetch` `POST` with `no-cors` to port `9100` from a page | Prints. Verified on `http://localhost` and on the public `https://` page. |
| Search for a state-dependent script, image or style sheet in the web interface | None found. |
| Analysis of the vendor's desktop print SDK (strings and capability data of the copy installed with P-touch Editor for macOS) | Status over the network is read by SNMP, discovery uses Bonjour. No HTTP interface for status. |
| Brother's b-PAC for web applications | Uses a browser extension together with a client component installed on the PC, Windows only. The vendor has no pure web path either. |

Not tried: the template command mode (`ESC i a 3`, then `^SR` status request) on port `9100`. It is unlikely to change anything, because a page could not read a non-HTTP answer.

## Approaches That Could Be Pursued

Ordered by how well they fit the constraints.

### A. Optional Browser Extension As A Status Helper

An extension for Chrome, Edge and Firefox whose background script fetches `http://<printer>/general/status.html` and the WSD endpoint and passes the parsed result to the app.

- **Why it works.** Requests from an extension's background context to hosts listed in its `host_permissions` are not subject to CORS; the extension can read the response. This is a documented extension capability.
- **What it yields.** Tape width (`18mm(0.70")`), device status text and level, media status, printer state and reason from WSD. That covers items 1 and 2 of the wish list in part, and item 3 if `Processing` and `Idle` can be observed around a job.
- **What it does not yield.** UDP is not available to extensions either: no SNMP (so no error bits, no tape colour, no counters) and no mDNS discovery.
- **Page to extension.** In Chromium through `externally_connectable` and `chrome.runtime.sendMessage(extensionId, …)`; in Firefox through a content script and `window.postMessage`. The app must detect the extension and keep working without it.
- **Open questions.** Does an extension's request to a private address need the Local Network Access permission or anything beyond the host permission in current Chrome? A statement from the Chromium side says extensions with the right host permissions are not affected, but a developer reported a failure in Chrome 142; this needs a test. Which host permission is acceptable to store review: optional permissions requested per printer address at runtime (`permissions.request`) would avoid a blanket `http://*/*`. What does the status page show while printing and for each error (only `READY` and `ERROR` have been seen)?
- **Cost.** A second artefact to build, publish and maintain; users have to install it. It is the approach the vendor's own web solution takes, without the native component.

### B. Isolated Web App With Direct Sockets

Package the app as an Isolated Web App and use `UDPSocket` for SNMP and mDNS and `TCPSocket` for port `9100`.

- **What it yields.** Everything, including discovery and real completion detection; the toolkit's Node.js code for SNMP and DNS encoding is plain JavaScript and could be reused with a different socket layer.
- **Why not now.** No install path for ordinary users outside managed ChromeOS. It also is not "the hosted page": it is a separately distributed, signed bundle.
- **Worth doing.** Keep the socket layer of the toolkit's network code replaceable, so that a Direct Sockets transport can be added when availability widens. Watch Chrome's Isolated Web Apps documentation for the announced expansion.

### C. USB For State, Wi-Fi For Convenience

Already available: with a cable, WebUSB gives the full status. Possible refinement: when a printer has been used over USB once, remember tape and model and use them as the default for later Wi-Fi jobs. This reads nothing over Wi-Fi; it reduces how often the user is asked.

### D. Show The Printer's Own Status Page

The app cannot read the page, but the user can. Open `http://<printer>/general/status.html` in a small separate window next to the app before printing, or embed it where the browser allows (on `http://localhost` certainly; on the public page only if frames are covered by the Local Network Access exemption, which is unverified). The response carries no `X-Frame-Options` header. This is an improvement of the existing link, not a readback.

### E. Printing Through The Operating System

`window.print()` with Brother's driver installed. The driver's port monitor reads status by SNMP and reports errors in the system's print queue. The app loses control over tape settings, cut options and exact label length, and the user has to install the driver and pick paper sizes. Possible as a documented alternative, not as a replacement.

### F. A Wrapper Application

Tauri, Electron or a mobile wrapper with native sockets. Reads everything. It contradicts constraint 1 as stated (a program to install), although it is a different thing than a proxy next to the browser. Listed for completeness.

### G. A Gateway Device In The Network

A small always-on device (microcontroller board, router script, home server add-on) that answers HTTP requests with CORS headers and asks the printer by SNMP. The page would reach it exactly like it reaches the printer today. It is a proxy in everything but name and contradicts the intention behind constraint 1; it would only suit users who run such devices anyway.

### H. The Vendor

A firmware that sends `Access-Control-Allow-Origin` on the status page, or a JSON status endpoint, would solve the problem for every web application. The printer is a 2014 design; a request to Brother's developer support costs little and is unlikely to succeed.

### I. Other Printer Models

Printers with a two-way radio link that browsers support do not have this problem. The app has a Web Bluetooth transport for Bluetooth Low Energy devices. Models with classic Bluetooth, which the `PT-P710BT` of the same command family is believed to be, would need the serial port profile through the Web Serial API instead (available in Chrome since version 117); that is unverified. Either way this helps users who choose a printer, not owners of a `PT-E550W`.

### Ruled Out

- WebRTC, WebTransport, WebSocket, WebAssembly, service workers: no raw sockets, see above.
- Anything on the hosting server (PHP): it cannot reach the user's network.
- Reading through port `9100`: the printer does not answer there.
- Logging in to the web interface, SNMP writes, firmware changes: constraint 3.

## Open Questions Worth Measuring

1. What does the public status page show for each state: printing, wrong tape, no tape, cover open, cutter jam? Which `moni…` class does each get?
2. Does WSD report `Processing` during a job, early and reliably enough to detect completion?
3. Does an extension's background fetch to `http://192.168.0.50/` work in current Chrome, Edge and Firefox, and with which permissions?
4. Does the printer ever close the connection on port `9100` by itself (for example when it is switched off or enters an error state)? A closed connection is the one thing a page can observe there.
5. Does printing over LPD (queue `BINARY_P1` according to older Brother print server manuals) work, and does LPD report anything useful? Only relevant outside the browser, since port `515` is blocked for pages.
6. Does a `PT-P750W` behave the same way?
7. Does the Local Network Access mixed-content exemption cover frames?

## Cautions When Experimenting

- **Send only raster data to port `9100`.** During the measurements the printer entered an error state: display `ERROR`, status type "error occurred", error information 2 bit 2 (communication error), Brother status code `80004`. It followed two probes that were not print jobs (PJL text on port `9100`, and an FTP data connection opened and closed without data); which one caused it was not isolated. "Initialize" over the network did not clear it. The message has to be confirmed with a key on the printer.
- **FTP:** once a passive data port has been requested it has to be used; until then every further request is answered with `450 Data connection busy`.
- **One connection on port `9100`.** A second connection waits until the first is closed.
- **`status.printing` after a job.** About 60 seconds after a job the status block reports the printing phase again although the printer is idle. Use it only around a job that was just sent.
- **A printer that is off answers on no port.** The device has an auto power-off setting. Rule that out before interpreting a timeout.

## Code Pointers

Toolkit (<https://github.com/SunboX/labelprinterkit>, version 1.2.1):

- `src/backends/WebNetworkBackend.mjs`: browser transport described above. `probe`, `queryPermission`, `resolveWebInterfaceUrl`.
- `src/backends/WebUSBBackend.mjs`, `src/backends/WebBluetoothBackend.mjs`: two-way transports.
- `src/printers.mjs`: printer classes, `Status` (parser of the 32-byte block), error handling. `src/constants.mjs`: error bits, media types, power states.
- `src/node/`: `SnmpClient`, `SnmpCodec`, `DnsCodec` (pure encoders and decoders, reusable with another socket layer), `NetworkPrinterReport`, `NetworkPrinterProbe`, `NetworkPrinterDiscovery`, `MdnsPrinterDiscovery`, `PrinterWebStatus` (parser of the status page, reusable in an extension), `WsdPrinterClient`, `TcpBackend`.
- `src/node/testing/NetworkPrinterEmulator.mjs`: emulates SNMP, mDNS, the status page, WSD and the raw port on loopback ports, for development without hardware.
- `examples/network_report.mjs`: prints the full device report.
- `docs/network-printing.md`, `docs/network-interface.md`.

App (<https://github.com/SunboX/labelprinter_app>, version 1.2.2):

- `src/ui/PrintController.mjs`: print flow, backend selection, the tape question for Wi-Fi jobs.
- `docs/printers-and-connections.md`: user documentation of the three connection methods.

## Sources

- Brother, _Raster Command Reference PT-E550W/P750W/P710BT_: <https://download.brother.com/welcome/docp100064/cv_pte550wp750wp710bt_eng_raster_102.pdf>
- Brother developer FAQ (status over the network is the SNMP object above): <https://support.brother.com/g/s/es/dev/en/command/faq/index.html>
- Brother, _Raster Command Reference QL-800/810W/820NWB_ (names of further error bits): <https://download.brother.com/welcome/docp100278/cv_ql800_eng_raster_101.pdf>
- Brother, _P-touch Template Manual PT-P900 series_ (battery level byte): <https://download.brother.com/welcome/docp100187/cv_ptp900_eng_ptemp_103.pdf>
- Brother, _b-PAC for web applications_ (extension plus client component): <https://support.brother.com/g/s/es/htmldoc/dev/bpac_webapplication_eng.pdf>
- WHATWG Fetch, port blocking: <https://fetch.spec.whatwg.org/#port-blocking>
- Chrome, Local Network Access: <https://developer.chrome.com/blog/local-network-access>
- Chrome, Direct Sockets: <https://developer.chrome.com/docs/iwa/direct-sockets>
- Chrome, Isolated Web Apps, availability: <https://developer.chrome.com/docs/iwa/introduction>
- Chrome extensions, cross-origin network requests: <https://developer.chrome.com/docs/extensions/develop/concepts/network-requests>
- Chromium extensions group, Local Network Access and extensions: <https://groups.google.com/a/chromium.org/g/chromium-extensions/c/pUDh8RiTjJk>
