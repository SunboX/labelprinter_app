// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Keeps work that the first label does not need out of its way.
 */
export class StartupTasks {
    /**
     * Resolves once the browser has painted the current state of the page.
     * Background tabs do not paint, so a timer continues the startup there.
     * @param {any} [runtime=globalThis]
     * @returns {Promise<void>}
     */
    static afterPaint(runtime = globalThis) {
        return new Promise((resolve) => {
            runtime.setTimeout(resolve, 500)
            runtime.requestAnimationFrame?.(() => runtime.setTimeout(resolve, 0))
        })
    }

    /**
     * Resolves when the browser has nothing more urgent to do, at the latest after the given time.
     * @param {number} [timeoutMs=2000]
     * @param {any} [runtime=globalThis]
     * @returns {Promise<void>}
     */
    static whenIdle(timeoutMs = 2000, runtime = globalThis) {
        return new Promise((resolve) => {
            if (typeof runtime.requestIdleCallback === 'function') {
                runtime.requestIdleCallback(() => resolve(), { timeout: timeoutMs })
                return
            }
            // Safari has no idle callback.
            runtime.setTimeout(resolve, 200)
        })
    }

    /**
     * Resolves after the page and everything it names has loaded.
     * @param {any} [runtime=globalThis]
     * @returns {Promise<void>}
     */
    static pageLoaded(runtime = globalThis) {
        return new Promise((resolve) => {
            if (runtime.document.readyState === 'complete') {
                resolve()
                return
            }
            runtime.addEventListener('load', () => resolve(), { once: true })
        })
    }

    /**
     * Notices when somebody starts to use the page.
     * `navigator.userActivation` cannot tell: Safari on the iPhone reports it two seconds after loading a page that nobody has touched.
     * @param {any} [runtime=globalThis]
     * @returns {() => boolean} Returns whether there has been any input so far.
     */
    static watchInput(runtime = globalThis) {
        let used = false
        for (const type of ['pointerdown', 'keydown', 'drop']) {
            runtime.addEventListener(type, () => (used = true), { capture: true, once: true, passive: true })
        }
        return () => used
    }
}
