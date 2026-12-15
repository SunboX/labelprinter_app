// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { createSocket } from 'node:dgram'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { describe, it } from 'node:test'
import { SnmpCodec, SnmpPduType, SnmpVersion } from 'labelprinterkit-web/node'
import { PhoenixProbe } from '../tools/PhoenixProbe.mjs'

const HOST = '127.0.0.1'
const OID = '1.3.6.1.4.1.2435.2.4.3.2435.5.39.1.0'

/**
 * Collect actual requests on two ephemeral loopback ports. A null binding simulates a silent SNMP agent.
 * @param {import('node:test').TestContext} t
 * @param {{type: string, value?: number}|null} binding
 * @param {import('node:http').RequestListener} respond
 * @param {number} [timeoutMs]
 */
async function simulatePrinter(t, binding, respond, timeoutMs = 2000) {
    const records = []
    const requests = []
    const output = []
    const udp = createSocket('udp4')
    const server = createServer(async (req, res) => {
        const chunks = []
        for await (const chunk of req) {
            chunks.push(chunk)
        }
        requests.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks) })
        respond(req, res)
    })
    udp.on('message', (data, remote) => {
        const message = SnmpCodec.decodeMessage(data)
        records.push(message)
        if (binding) {
            const reply = SnmpCodec.encodeMessage({
                requestId: message.requestId,
                pduType: SnmpPduType.GET_RESPONSE,
                varbinds: [{ oid: OID, ...binding }]
            })
            udp.send(reply, remote.port, remote.address)
        }
    })
    udp.bind(0, HOST)
    await once(udp, 'listening')
    t.after(() => udp.close())
    server.listen(0, HOST)
    await once(server, 'listening')
    t.after(() => {
        server.close()
        server.closeAllConnections()
    })
    const complete = await PhoenixProbe.run(HOST, {
        snmpPort: udp.address().port,
        httpPort: server.address().port,
        timeoutMs,
        log: (line) => output.push(line)
    })
    return { complete, records, requests, text: output.join('\n') }
}

describe('Phoenix read-only diagnostic', () => {
    it('sends exactly one SNMP GET and two empty HTTP requests and preserves redirects, repeated fields and XML', async (t) => {
        const xml = '<bdi:MfpCapabilities>' + 'ä'.repeat(10000) + '</bdi:MfpCapabilities>'
        const result = await simulatePrinter(t, { type: 'integer', value: 1 }, (req, res) => {
            if (req.method === 'GET') {
                res.writeHead(302, { Location: '/login', 'Set-Cookie': ['first=a', 'second=b'] })
                res.end('Please log in')
            } else {
                res.writeHead(200, { 'Content-Type': 'application/xml', 'Access-Control-Allow-Origin': '*', Trailer: 'X-End' })
                res.write(xml)
                res.addTrailers({ 'X-End': 'done' })
                res.end()
            }
        })
        assert.equal(result.complete, true)
        assert.equal(result.records.length, 1)
        const [packet] = result.records
        assert.equal(packet.community, 'public')
        assert.equal(packet.version, SnmpVersion.V2C)
        assert.equal(packet.pduType, SnmpPduType.GET_REQUEST)
        assert.deepEqual(packet.varbinds, [{ oid: OID, type: 'null', value: null }])
        assert.deepEqual(
            result.requests.map((req) => req.method),
            ['GET', 'POST']
        )
        for (const { method, url, headers, body } of result.requests) {
            assert.equal(url, '/phoenix/capabilities')
            assert.equal(headers.origin, 'https://www.labelprinter.app')
            assert.equal(headers['x-http-method-override'], method === 'POST' ? 'GET' : undefined)
            assert.equal(headers.authorization, undefined)
            assert.equal(headers.cookie, undefined)
            assert.equal(body.length, 0)
        }
        assert.match(result.text, /SNMP \(Hex\): 30[0-9a-f]+/)
        assert.match(result.text, /Wert 1 · Phoenix/)
        assert.match(result.text, /HTTP\/1.1 302 Found\nLocation: \/login\nSet-Cookie: first=a\nSet-Cookie: second=b/)
        assert.match(result.text, /Please log in[\s\S]*HTTP\/1.1 200 OK/)
        assert.match(result.text, /Access-Control-Allow-Origin: \*/)
        assert.ok(result.text.includes(xml + '\nX-End: done'))
    })

    it('retains a missing OID and both HTTP error responses as valid observations', async (t) => {
        const result = await simulatePrinter(t, { type: 'no-such-object' }, (req, res) => {
            res.writeHead(req.method === 'GET' ? 404 : 405)
            res.end('Unavailable')
        })
        assert.equal(result.complete, true)
        assert.match(result.text, /no-such-object/)
        assert.doesNotMatch(result.text, /Wert 1 · Phoenix/)
        assert.match(result.text, /404 Not Found[\s\S]*Unavailable[\s\S]*405 Method Not Allowed[\s\S]*Unavailable/)
    })

    it('continues after SNMP and body timeouts, keeping partial and binary data', async (t) => {
        const result = await simulatePrinter(
            t,
            null,
            (req, res) => {
                if (req.method === 'GET') {
                    res.write('Partial')
                } else {
                    res.end(Buffer.from([0, 255, 0]))
                }
            },
            250
        )
        assert.equal(result.complete, false)
        assert.equal(result.records.length, 1)
        assert.equal(result.requests.length, 2)
        assert.equal(result.text.match(/Zeitüberschreitung/g)?.length, 2)
        assert.match(result.text, /Partial\n\[Antwort unvollständig\]/)
        assert.match(result.text, /\[Base64\] AP8A/)
    })

    it('rejects URLs and broadcast addresses before opening any sockets', async () => {
        await assert.rejects(PhoenixProbe.run('http://127.0.0.1/'), /IPv4/)
        await assert.rejects(PhoenixProbe.run('255.255.255.255'), /IPv4/)
    })
})
