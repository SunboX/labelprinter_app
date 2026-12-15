// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { randomInt } from 'node:crypto'
import { createSocket } from 'node:dgram'
import { once } from 'node:events'
import { request } from 'node:http'
import { isIPv4 } from 'node:net'
import { pathToFileURL } from 'node:url'
import { SnmpCodec, SnmpPduType, SnmpVersion } from 'labelprinterkit-web/node'

const PHOENIX_OID = '1.3.6.1.4.1.2435.2.4.3.2435.5.39.1.0'
const CAPABILITIES = '/phoenix/capabilities'
const ORIGIN = 'https://www.labelprinter.app'

/** Read the Phoenix support flag and both capability variants from one printer. */
export class PhoenixProbe {
    /**
     * Run all three reads sequentially, even when an earlier one times out.
     * @param {string} host Printer IPv4 address
     * @param {{snmpPort?: number, httpPort?: number, timeoutMs?: number, log?: (line: string) => void}} [options] Loopback test overrides
     * @returns {Promise<boolean>} Whether every request received a complete reply, including negative replies.
     */
    static async run(host, { snmpPort = 161, httpPort = 80, timeoutMs = 5000, log = console.log } = {}) {
        if (!isIPv4(host) || Number(host.split('.')[0]) >= 224 || host.startsWith('0.')) {
            throw new Error('Bitte die IPv4-Adresse eines einzelnen Druckers angeben.')
        }

        log(`Phoenix · ${host} · ${new Date().toISOString()}\nOrigin: ${ORIGIN}`)
        let complete = true
        for (const method of ['SNMP', 'GET', 'POST']) {
            const signal = AbortSignal.timeout(timeoutMs)
            try {
                if (method === 'SNMP') {
                    log(`\n=== SNMPv2c GET · UDP ${snmpPort} · ${PHOENIX_OID} ===`)
                    await PhoenixProbe.#readFlag(host, snmpPort, signal, log)
                } else {
                    const override = method === 'POST' ? ' · X-HTTP-Method-Override: GET' : ''
                    log(`\n=== ${method} http://${host}:${httpPort}${CAPABILITIES}${override} ===`)
                    await PhoenixProbe.#readCapabilities(host, httpPort, method, signal, log)
                }
            } catch (error) {
                complete = false
                log(signal.aborted ? `Zeitüberschreitung nach ${timeoutMs} ms` : `Fehler: ${error.message}`)
            }
        }
        return complete
    }

    /**
     * Preserve the original packet and SNMP exception values that SnmpClient.get() normally filters out.
     * @param {string} host
     * @param {number} port
     * @param {AbortSignal} signal
     * @param {(line: string) => void} log
     */
    static async #readFlag(host, port, signal, log) {
        const requestId = randomInt(1, 0x40000000)
        const payload = SnmpCodec.encodeGetRequest({ requestId, oids: [PHOENIX_OID], version: SnmpVersion.V2C, community: 'public' })
        const socket = createSocket('udp4')
        try {
            socket.connect(port, host)
            await once(socket, 'connect', { signal })
            socket.send(payload)
            const [packet] = await once(socket, 'message', { signal })
            log(`SNMP (Hex): ${packet.toString('hex')}`)
            const message = SnmpCodec.decodeMessage(packet)
            log(JSON.stringify(message, null, 2))
            if (message.requestId !== requestId || message.pduType !== SnmpPduType.GET_RESPONSE || message.version !== SnmpVersion.V2C) {
                throw new Error('SNMP-Antwort passt nicht zur Anfrage.')
            }
            const binding = message.varbinds.find((entry) => entry.oid === PHOENIX_OID)
            if (message.errorStatus || !binding || binding.value == null) {
                log('Kein auswertbarer Wert für die Phoenix-OID.')
                return
            }
            const value = binding.value
            const supported =
                value === 1 || (value instanceof Uint8Array && (value[0] === 1 || Buffer.from(value).toString().trim() === '1'))
            log(supported ? 'Wert 1 · Phoenix laut SDK unterstützt.' : 'Keine positive Phoenix-Bestätigung durch das SDK.')
        } finally {
            socket.close()
        }
    }

    /**
     * Print each field separately to keep the original spelling, order and repeated headers.
     * @param {string[]} fields
     * @param {(line: string) => void} log
     */
    static #printFields(fields, log) {
        for (let index = 0; index < fields.length; index += 2) {
            log(`${fields[index]}: ${fields[index + 1]}`)
        }
    }

    /**
     * Read the first response as-is, including login redirects, error pages and trailers.
     * @param {string} host
     * @param {number} port
     * @param {string} method
     * @param {AbortSignal} signal
     * @param {(line: string) => void} log
     */
    static async #readCapabilities(host, port, method, signal, log) {
        const headers = { Accept: '*/*', 'User-Agent': 'SDK', Origin: ORIGIN, Connection: 'close' }
        if (method === 'POST') {
            headers['X-HTTP-Method-Override'] = 'GET'
            headers['Content-Length'] = '0'
        }
        // Node's HTTP client neither follows redirects nor shares cookies between these requests.
        const req = request({ host, port, method, path: CAPABILITIES, headers, signal, agent: false, maxHeaderSize: 65536 })
        req.maxHeadersCount = 0
        req.end()
        const [response] = await once(req, 'response')
        log(`HTTP/${response.httpVersion} ${response.statusCode} ${response.statusMessage}`)
        PhoenixProbe.#printFields(response.rawHeaders, log)
        log('')
        const chunks = []
        try {
            for await (const chunk of response) {
                chunks.push(chunk)
            }
        } finally {
            // Keep partial data on a broken connection and preserve non-text payloads losslessly.
            const body = Buffer.concat(chunks)
            const text = body.toString('utf8')
            const binary = !Buffer.from(text).equals(body) || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)
            log(binary ? `[Base64] ${body.toString('base64')}` : text)
            PhoenixProbe.#printFields(response.rawTrailers, log)
            if (!response.complete) {
                log('[Antwort unvollständig]')
            }
        }
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    if (process.argv.length !== 3 || !isIPv4(process.argv[2])) {
        console.error('Aufruf: node tools/PhoenixProbe.mjs <Drucker-IPv4>')
        process.exitCode = 2
    } else {
        try {
            process.exitCode = (await PhoenixProbe.run(process.argv[2])) ? 0 : 1
        } catch (error) {
            console.error(error.message)
            process.exitCode = 2
        }
    }
}
