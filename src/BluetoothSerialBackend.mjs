// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

const SERIAL_PORT_PROFILE = '00001101-0000-1000-8000-00805f9b34fb'

/** Exchanges binary raster commands and status blocks over Bluetooth Classic RFCOMM. */
export class BluetoothSerialBackend {
    #port
    #reader
    #writer
    #translate
    #timeoutMs
    #remaining = new Uint8Array()
    #failure

    /**
     * Opens a paired SPP device. Call directly from the print gesture so the chooser is allowed.
     * @param {(key: string) => string} translate
     * @param {number} [timeoutMs=10000] Deadline per transfer, including all fragments of a status.
     * @returns {Promise<BluetoothSerialBackend>}
     */
    static async requestDevice(translate, timeoutMs = 10000) {
        const serial = globalThis.navigator?.serial
        if (typeof serial?.requestPort !== 'function') {
            throw new Error(translate('print.serialUnavailable'))
        }
        const port = await serial.requestPort({ filters: [{ bluetoothServiceClassId: SERIAL_PORT_PROFILE }] })
        await port.open({ baudRate: 9600 })
        const backend = new BluetoothSerialBackend(port, translate, timeoutMs)
        try {
            if (!port.readable || !port.writable) {
                throw new Error(translate('print.serialDisconnected'))
            }
            backend.#reader = port.readable.getReader()
            backend.#writer = port.writable.getWriter()
            return backend
        } catch (error) {
            await backend.close()
            throw error
        }
    }

    /**
     * @param {SerialPort} port
     * @param {(key: string) => string} translate
     * @param {number} timeoutMs
     */
    constructor(port, translate, timeoutMs) {
        this.#port = port
        this.#translate = translate
        this.#timeoutMs = timeoutMs
    }

    /**
     * Stops further requests after a failed transfer. A late status could otherwise be
     * mistaken for the reply to a later command.
     * @param {() => Promise<any>} operation
     * @param {number} [timeoutMs] Optional budget for a long-running print.
     * @returns {Promise<any>}
     */
    async #transfer(operation, timeoutMs = this.#timeoutMs) {
        if (this.#failure) {
            throw this.#failure
        }
        if (!this.#port) {
            throw new Error(this.#translate('print.serialDisconnected'))
        }
        let timer
        const timeout = new Promise((_, reject) => {
            timer = setTimeout(() => {
                this.#failure = new Error(this.#translate('print.serialTimeout'))
                reject(this.#failure)
            }, timeoutMs)
        })
        try {
            return await Promise.race([operation(), timeout])
        } catch (cause) {
            this.#failure ??= new Error(this.#translate('print.serialDisconnected'), { cause })
            throw this.#failure
        } finally {
            clearTimeout(timer)
        }
    }

    /**
     * Writes one command or raster block, respecting stream backpressure.
     * @param {Uint8Array} data
     * @returns {Promise<void>}
     */
    async write(data) {
        await this.#transfer(() => this.#writer.write(data))
    }

    /**
     * Reads exactly one response and keeps any bytes that belong to the next one.
     * @param {number} count
     * @param {number} [timeoutMs] Time left to receive the complete status.
     * @returns {Promise<Uint8Array>}
     */
    async read(count, timeoutMs) {
        return this.#transfer(async () => {
            const result = new Uint8Array(count)
            let offset = 0
            while (offset < count) {
                if (!this.#remaining.length) {
                    const { value, done } = await this.#reader.read()
                    if (done) {
                        throw new Error('Serial stream ended during a response')
                    }
                    this.#remaining = value
                }
                const length = Math.min(count - offset, this.#remaining.length)
                result.set(this.#remaining.subarray(0, length), offset)
                this.#remaining = this.#remaining.subarray(length)
                offset += length
            }
            return result
        }, timeoutMs)
    }

    /** Cancels any pending read and releases both locks before closing the port. */
    async close() {
        const port = this.#port
        if (!port) {
            return
        }
        this.#port = null
        try {
            await this.#reader?.cancel()
        } catch {
            // A disconnected stream may already be in the errored state.
        }
        this.#reader?.releaseLock()
        this.#writer?.releaseLock()
        try {
            await port.close()
        } catch {
            // A disconnection can also close the port before cleanup runs.
        }
    }
}
