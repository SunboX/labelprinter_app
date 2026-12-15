// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Prepares this browser for offline use without interrupting an open label. */
export class OfflineSupport {
    /**
     * Report readiness only when the controlling worker has checked the complete cache.
     * @param {HTMLElement} status
     * @param {(key: string) => string} translate
     * @param {(version: string) => void} onVersion
     * @returns {Promise<void>}
     */
    static async start(status, translate, onVersion) {
        if (!status) {
            return
        }
        /** Update the translation key too so the status survives a language change. */
        const show = (state) => {
            status.dataset.state = state
            status.dataset.i18n = 'offline.' + state
            status.textContent = translate(status.dataset.i18n)
            status.hidden = false
            if (state !== 'preparing') {
                status.dataset.i18nTitle = state === 'ready' ? 'offline.hint' : 'offline.retry'
                status.title = translate(status.dataset.i18nTitle)
            } else {
                delete status.dataset.i18nTitle
                status.removeAttribute('title')
            }
        }

        try {
            const workers = navigator.serviceWorker
            if (!workers) {
                show('unavailable')
                return
            }
            show('preparing')
            let queriedWorker
            /** A forced refresh can bypass an active worker on this particular page. */
            const check = (worker) => {
                if (worker && worker !== queriedWorker) {
                    queriedWorker = worker
                    worker.postMessage('offline-status')
                }
            }
            workers.addEventListener('message', ({ source, data }) => {
                if (source === queriedWorker && data?.type === 'offline-status') {
                    onVersion(data.version)
                    show(data.ready ? 'ready' : 'unavailable')
                }
            })
            workers.addEventListener('controllerchange', () => check(workers.controller))
            check(workers.controller)
            const registration = await workers.register('/service-worker.js', { updateViaCache: 'none' })
            const installing = registration.installing
            if (registration.active) {
                check(registration.active)
            } else if (installing) {
                installing.addEventListener('statechange', () => {
                    if (installing.state === 'redundant' && !workers.controller) {
                        show('unavailable')
                    }
                })
            } else {
                show('unavailable')
            }
        } catch {
            // A failed update must not hide an already verified offline copy.
            if (status.dataset.state !== 'ready') {
                show('unavailable')
            }
        }
    }
}
