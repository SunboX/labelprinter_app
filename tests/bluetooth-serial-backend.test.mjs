// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { BluetoothSerialBackend } from '../src/BluetoothSerialBackend.mjs'

const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')

afterEach(() => {
    if (originalNavigator) {
        Object.defineProperty(globalThis, 'navigator', originalNavigator)
    } else {
        Reflect.deleteProperty(globalThis, 'navigator')
    }
})

/** Installs a Web Serial chooser for the duration of one test. */
function installChooser(requestPort) {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serial: { requestPort } } })
}

/** Returns the message key so tests can distinguish different failure cases. */
function translate(key) {
    return key
}

/** Uses real streams to exercise cancellation, fragmentation and lock ownership. */
function createPort() {
    let portInput
    const port = {
        writes: [],
        closed: 0,
        readable: new ReadableStream({
            /** Makes the input stream controllable by the simulated printer. */
            start(controller) {
                portInput = controller
            }
        }),
        writable: new WritableStream({
            /** Records all commands sent to the printer. */
            write(bytes) {
                port.writes.push(bytes)
            }
        }),
        /** Records the requested serial settings. */
        async open(options) {
            port.openOptions = options
        },
        /** A real port would refuse to close with either stream locked. */
        async close() {
            port.closed += 1
            port.lockedWhenClosed = port.readable.locked || port.writable?.locked || false
        }
    }
    installChooser(async (options) => {
        port.chooserOptions = options
        return port
    })
    return { port, input: portInput }
}

describe('Bluetooth Classic serial backend', () => {
    it('requests only paired SPP ports and preserves status bytes across fragmented and combined reads', async () => {
        const { port, input } = createPort()
        const backend = await BluetoothSerialBackend.requestDevice(translate)
        assert.deepEqual(port.chooserOptions.filters, [{ bluetoothServiceClassId: '00001101-0000-1000-8000-00805f9b34fb' }])
        assert.ok(port.openOptions.baudRate > 0)
        const command = Uint8Array.of(0x1b, 0x69, 0x53)
        await backend.write(command)
        assert.deepEqual(port.writes, [command])

        const bytes = Uint8Array.from({ length: 64 }, (_, index) => index)
        input.enqueue(bytes.subarray(0, 7))
        input.enqueue(bytes.subarray(7))
        assert.deepEqual(await backend.read(32), bytes.slice(0, 32))
        assert.deepEqual(await backend.read(32), bytes.slice(32))
        await backend.close()
        await backend.close()
        assert.equal(port.closed, 1)
        assert.equal(port.lockedWhenClosed, false)
        await assert.rejects(backend.write(command), /print.serialDisconnected/)
    })

    it('reports an unavailable API and preserves user cancellation without opening another chooser', async () => {
        installChooser(undefined)
        await assert.rejects(BluetoothSerialBackend.requestDevice(translate), /print.serialUnavailable/)
        const canceled = new DOMException('Canceled', 'NotFoundError')
        let requests = 0
        installChooser(async () => {
            requests += 1
            throw canceled
        })
        await assert.rejects(BluetoothSerialBackend.requestDevice(translate), (error) => error === canceled)
        assert.equal(requests, 1)
    })

    it('rejects a partial status on disconnect and releases both streams', async () => {
        const { port, input } = createPort()
        const backend = await BluetoothSerialBackend.requestDevice(translate)
        input.enqueue(Uint8Array.of(0x80, 0x20))
        input.close()
        await assert.rejects(backend.read(32), /print.serialDisconnected/)
        await backend.close()
        assert.equal(port.lockedWhenClosed, false)
    })

    it('bounds a stalled status read and prevents retries on a broken connection', async () => {
        const { port, input } = createPort()
        const backend = await BluetoothSerialBackend.requestDevice(translate, 20)
        input.enqueue(Uint8Array.of(0x80))
        await assert.rejects(backend.read(32), /print.serialTimeout/)
        await assert.rejects(backend.write(Uint8Array.of(0x1a)), /print.serialTimeout/)
        await backend.close()
        assert.equal(port.lockedWhenClosed, false)
        assert.deepEqual(port.writes, [])
    })

    it('allows a longer completion wait without changing the default transfer deadline', async (context) => {
        context.mock.timers.enable({ apis: ['setTimeout'] })
        const { input } = createPort()
        const backend = await BluetoothSerialBackend.requestDevice(translate, 10000)
        const completion = backend.read(32, 120000)
        context.mock.timers.tick(15000)
        const frame = new Uint8Array(32)
        input.enqueue(frame)
        assert.deepEqual(await completion, frame)
        const pending = backend.read(32)
        context.mock.timers.tick(11000)
        await assert.rejects(pending, /print.serialTimeout/)
        await backend.close()
    })

    it('can close while waiting for an incomplete reply', async () => {
        const { port } = createPort()
        const backend = await BluetoothSerialBackend.requestDevice(translate)
        const pending = assert.rejects(backend.read(32), /print.serialDisconnected/)
        await backend.close()
        await pending
        assert.equal(port.lockedWhenClosed, false)
    })

    it('reports a failed write and closes even when the device has disappeared', async () => {
        const { port, input } = createPort()
        port.writable = new WritableStream({
            /** Simulates the loss of the underlying RFCOMM channel. */
            write() {
                throw new Error('device gone')
            }
        })
        const backend = await BluetoothSerialBackend.requestDevice(translate)
        input.error(new Error('device gone'))
        await assert.rejects(backend.write(Uint8Array.of(0x1a)), /print.serialDisconnected/)
        await backend.close()
        assert.equal(port.lockedWhenClosed, false)
    })

    it('cleans up an opened port whose streams become unavailable during setup', async () => {
        const { port } = createPort()
        port.writable = null
        await assert.rejects(BluetoothSerialBackend.requestDevice(translate), /print.serialDisconnected/)
        assert.equal(port.closed, 1)
        assert.equal(port.lockedWhenClosed, false)
    })
})

describe('Bluetooth Classic printing', () => {
    it('prints to a CUBE over the chosen SPP port, consumes notifications and releases the connection', async () => {
        const { AppRuntimeConfig } = await import('../src/AppRuntimeConfig.mjs')
        const { PrintController } = await import('../src/ui/PrintController.mjs')
        const { Media, Resolution } = await import('labelprinterkit-web/src/index.mjs')
        const { port, input } = createPort()
        const frame = Uint8Array.of(0x80, 0x20, 0x42, 0x30, 0x72, 0, 0, 0, 0, 0, 12, 1)
        const replies = new Uint8Array(96)
        for (const offset of [0, 32, 64]) replies.set(frame, offset)
        replies[32 + 18] = 6
        replies[32 + 19] = 1
        replies[64 + 18] = 1
        input.enqueue(replies)
        const state = { backend: 'serial', printer: 'P300BT', media: 'W12', resolution: 'LOW' }
        const events = []
        const preview = {
            /** A blank page, rendered only after permission was obtained. */
            async buildCanvasFromState() {
                assert.ok(port.openOptions)
                const width = 64
                const height = Media.W12.printArea
                const data = new Uint8ClampedArray(width * height * 4).fill(255)
                const canvas = { width, height, getContext: () => ({ getImageData: () => ({ data, width, height }) }) }
                return { res: Resolution.LOW, media: Media.W12, printCanvas: { render: () => canvas } }
            }
        }
        const controller = new PrintController(
            { print: {} },
            state,
            AppRuntimeConfig.createPrinterMap(),
            preview,
            (message) => events.push(message),
            translate
        )
        await controller.print()
        assert.equal(events.at(-1), 'print.sentSingle')
        assert.deepEqual(port.writes.at(-1), Uint8Array.of(0x1a))
        assert.equal(port.writes.filter((cmd) => cmd[0] === 0x47).length, 64)
        assert.equal(port.closed, 1)
        assert.equal(port.lockedWhenClosed, false)
    })
})
