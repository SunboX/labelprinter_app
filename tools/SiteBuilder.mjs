// SPDX-FileCopyrightText: 2026 André Fiedler
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { ICON_MANIFEST } from '../src/assets/icons/icon-manifest.mjs'
import { ExtensionPackage } from './ExtensionPackage.mjs'
import { LegalPages } from './LegalPages.mjs'
import { OfflineAssets } from './OfflineAssets.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
// Names in this folder contain a hash of the content, so browsers may keep the files for good.
const hashedPath = '/assets/app/'

/**
 * Turns the unbundled sources into the files of the public website.
 * The first label needs a single page and a few parallel requests instead of about 130.
 */
export class SiteBuilder {
    #files = new Map()
    #addresses = new Map()
    #version = ''

    /**
     * Builds the website in memory.
     * @returns {Promise<Map<string, Buffer>>} Contents by address, for example “/index.html”.
     */
    static async build() {
        const site = new SiteBuilder()
        site.#version = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).version
        await site.#addStaticFiles()
        await site.#addLibraries()
        await site.#addCatalogs()
        await site.#addWorkers()
        await site.#addAppPage()
        await site.#addLegalPages()
        site.#verify()
        site.#addOfflineList()
        return site.#files
    }

    /**
     * Replaces the output folder with a fresh build.
     * @param {string} [folder]
     * @returns {Promise<Map<string, Buffer>>}
     */
    static async write(folder = join(root, 'dist')) {
        const files = await SiteBuilder.build()
        await rm(folder, { recursive: true, force: true })
        for (const [address, contents] of files) {
            const path = join(folder, address)
            await mkdir(dirname(path), { recursive: true })
            await writeFile(path, contents)
        }
        return files
    }

    /**
     * Copies files whose address must not change. Only named files are published.
     * @returns {Promise<void>}
     */
    async #addStaticFiles() {
        const names = [
            '.htaccess',
            'app.webmanifest',
            'robots.txt',
            'sitemap.xml',
            'service-worker.js',
            'assets/labelprinter-icon.svg',
            'assets/labelprinter-192.png',
            'assets/labelprinter-512.png',
            ...ICON_MANIFEST.map(({ file }) => 'assets/icons/' + file)
        ]
        await Promise.all(names.map(async (name) => this.#files.set('/' + name, await readFile(join(root, 'src', name)))))
        this.#files.set('/labelprinter-wifi.zip', Buffer.from(await ExtensionPackage.build()))
        this.#files.set('/third-party-licenses.txt', await SiteBuilder.#collectLicenses())
    }

    /**
     * Collects the licenses of the packages that are part of the published files.
     * @returns {Promise<Buffer>}
     */
    static async #collectLicenses() {
        const licenseFiles = {
            '@w3c/webmcp-polyfill': 'LICENSE',
            interactjs: 'LICENSE',
            jsbarcode: 'MIT-LICENSE.txt',
            'labelprinterkit-web': 'LICENSE',
            qrcode: 'license',
            xlsx: 'LICENSE'
        }
        const sections = await Promise.all(
            Object.entries(licenseFiles).map(async ([name, licenseFile]) => {
                const folder = join(root, 'node_modules', name)
                const { version, license } = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'))
                const text = await readFile(join(folder, licenseFile), 'utf8')
                return `${name} ${version} (${license})\n\n${text.trim()}\n`
            })
        )
        const font = await readFile(join(root, 'LICENSES/OFL-1.1.txt'), 'utf8')
        sections.push(`Barlow (OFL-1.1)\n\n${font.trim()}\n`)
        return Buffer.from(sections.join(`\n${'-'.repeat(80)}\n\n`))
    }

    /**
     * Publishes the libraries that the editor and its workers request when they need them.
     * @returns {Promise<void>}
     */
    async #addLibraries() {
        const libraries = {
            interact: 'interactjs/dist/interact.min.js',
            qrcode: 'qrcode/build/qrcode.js',
            barcode: 'jsbarcode/dist/JsBarcode.all.min.js'
        }
        for (const [name, path] of Object.entries(libraries)) {
            const contents = await readFile(join(root, 'node_modules', path))
            this.#addresses.set('/node_modules/' + path, this.#addHashed(name, 'js', contents))
        }
        // The page and a worker both read spreadsheets. They share one copy of this large library.
        const { entry } = await this.#bundle('node_modules/xlsx/xlsx.mjs')
        this.#addresses.set('/node_modules/xlsx/xlsx.mjs', entry)
    }

    /**
     * Publishes the translations without indentation.
     * @returns {Promise<void>}
     */
    async #addCatalogs() {
        for (const locale of ['en', 'de']) {
            const catalog = JSON.parse(await readFile(join(root, `src/i18n/${locale}.json`), 'utf8'))
            const address = this.#addHashed(locale, 'json', Buffer.from(JSON.stringify(catalog)))
            this.#addresses.set(`./i18n/${locale}.json`, address)
        }
    }

    /**
     * Bundles each worker into one file.
     * @returns {Promise<void>}
     */
    async #addWorkers() {
        const workers = (await readdir(join(root, 'src/workers'))).filter((name) => name.endsWith('.mjs'))
        await Promise.all(
            workers.map(async (name) => {
                const source = await readFile(join(root, 'src/workers', name), 'utf8')
                // Workers with importScripts() are classic scripts and must not contain module syntax.
                const format = source.includes('importScripts(') ? 'iife' : 'esm'
                const { entry } = await this.#bundle('src/workers/' + name, { format })
                // The clients resolve worker addresses relative to their own file.
                this.#addresses.set('../workers/' + name, './' + basename(entry))
            })
        )
    }

    /**
     * Builds the page of the app.
     * @returns {Promise<void>}
     */
    async #addAppPage() {
        const { entry, preloads } = await this.#bundle('src/main.mjs', { splitting: true })
        let html = await readFile(join(root, 'src/index.html'), 'utf8')
        const texts = await this.#collectPageTexts(html)
        const { css, fonts } = await this.#bundleStyles('src/style.css')
        const font = fonts.find((address) => address.includes('Barlow-Regular'))
        const bootScript = await this.#bundleInline(`import { PageBoot } from './PageBoot.mjs'\nPageBoot.start(${JSON.stringify(texts)})`)
        // Runs before the first paint as well, so the question about analytics does not pop up later.
        const legalScript = await this.#bundleInline(`import './legal/main.mjs'`)
        const head = [
            `<link rel="preload" href="${font}" as="font" type="font/woff2" crossorigin />`,
            `<script>${bootScript}</script>`,
            `<script type="module" src="${entry}" fetchpriority="high"></script>`,
            ...preloads.map((address) => `<link rel="modulepreload" href="${address}" />`),
            `<style>${css}</style>`
        ]
        html = SiteBuilder.#replace(html, '<link rel="stylesheet" href="./style.css" />', head.join('\n'))
        html = SiteBuilder.#replace(html, /<script type="importmap">[\s\S]*?<\/script>/, '')
        html = SiteBuilder.#replace(html, '<script type="module" src="./legal/main.mjs"></script>', `<script>${legalScript}</script>`)
        html = SiteBuilder.#replace(html, '<script type="module" src="./main.mjs"></script>', '<script>self.translatePage?.()</script>')
        html = SiteBuilder.#replace(html, 'data-app-version>—<', `data-app-version>${this.#version}<`)
        this.#files.set('/index.html', SiteBuilder.#minifyHtml(html))
    }

    /**
     * Publishes the legal pages. They contain their styles and their script.
     * @returns {Promise<void>}
     */
    async #addLegalPages() {
        const { css } = await this.#bundleStyles('src/styles/legal-page.css')
        const script = await this.#bundleInline(`import './legal/page.mjs'`)
        for (const [address, page] of await LegalPages.build()) {
            let html = SiteBuilder.#replace(page, '<link rel="stylesheet" href="/styles/legal-page.css" />', `<style>${css}</style>`)
            html = SiteBuilder.#replace(html, '<script type="module" src="/legal/page.mjs"></script>', `<script>${script}</script>`)
            this.#files.set(address, SiteBuilder.#minifyHtml(html))
        }
    }

    /**
     * Collects the translations of the static page for the inline script.
     * @param {string} html
     * @returns {Promise<Record<string, Record<string, string>>>}
     */
    async #collectPageTexts(html) {
        const keys = new Set(Array.from(html.matchAll(/data-i18n(?:-[a-z-]+)?="([\w.]+)"/g), (match) => match[1]))
        const catalog = JSON.parse(await readFile(join(root, 'src/i18n/de.json'), 'utf8'))
        const texts = {}
        for (const key of keys) {
            const text = key.split('.').reduce((branch, name) => branch?.[name], catalog)
            if (typeof text !== 'string') throw new Error(`Missing German text for ${key}`)
            texts[key] = text
        }
        return { de: texts }
    }

    /**
     * Bundles a short script that becomes part of a page.
     * @param {string} contents
     * @returns {Promise<string>}
     */
    async #bundleInline(contents) {
        const { outputFiles } = await build({
            ...this.#options({ format: 'iife' }),
            stdin: { contents, resolveDir: join(root, 'src') }
        })
        return outputFiles[0].text.trim().replaceAll('</', '<\\/')
    }

    /**
     * Bundles one entry module and publishes the results.
     * @param {string} path
     * @param {import('esbuild').BuildOptions} [options]
     * @returns {Promise<{ entry: string, preloads: string[] }>} The entry and the chunks it needs at once.
     */
    async #bundle(path, options = {}) {
        const { outputFiles, metafile } = await build({ ...this.#options(options), entryPoints: [join(root, path)] })
        for (const { path: outputPath, contents } of outputFiles) {
            this.#files.set(hashedPath + basename(outputPath), Buffer.from(contents))
        }
        const outputs = metafile.outputs
        const entryPath = Object.keys(outputs).find((key) => outputs[key].entryPoint === path)
        const chunks = new Set()
        /** Follows static imports only. The browser requests the others on demand. */
        const visit = (key) => {
            for (const { path: importPath, kind, external } of outputs[key].imports) {
                if (external || kind !== 'import-statement' || chunks.has(importPath)) continue
                chunks.add(importPath)
                visit(importPath)
            }
        }
        visit(entryPath)
        const toAddress = (key) => hashedPath + basename(key)
        return { entry: toAddress(entryPath), preloads: Array.from(chunks, toAddress) }
    }

    /**
     * Returns the common settings for scripts.
     * @param {import('esbuild').BuildOptions} options
     * @returns {import('esbuild').BuildOptions}
     */
    #options(options) {
        return {
            absWorkingDir: root,
            bundle: true,
            minify: true,
            format: 'esm',
            target: 'es2022',
            charset: 'utf8',
            legalComments: 'none',
            outdir: join(root, 'dist', hashedPath),
            entryNames: '[name]-[hash]',
            chunkNames: 'chunk-[hash]',
            metafile: true,
            write: false,
            plugins: [this.#createAddressPlugin()],
            ...options
        }
    }

    /**
     * Resolves imports from the web root and replaces source addresses with the published ones.
     * @returns {import('esbuild').Plugin}
     */
    #createAddressPlugin() {
        return {
            name: 'published-addresses',
            setup: ({ onResolve, onLoad }) => {
                const spreadsheets = this.#addresses.get('/node_modules/xlsx/xlsx.mjs')
                onResolve({ filter: /^xlsx$/ }, () => ({ path: spreadsheets, external: true }))
                onResolve({ filter: /^\/assets\/app\// }, ({ path }) => ({ path, external: true }))
                onResolve({ filter: /^\/node_modules\// }, ({ path }) => ({ path: join(root, path) }))
                onLoad({ filter: /[\\/]src[\\/].+\.mjs$/ }, async ({ path }) => {
                    if (path.includes('node_modules')) return undefined
                    const source = await readFile(path, 'utf8')
                    const contents = source.replace(/'([^'\n]+)'/g, (match, address) =>
                        this.#addresses.has(address) ? `'${this.#addresses.get(address)}'` : match
                    )
                    return { contents, loader: 'js' }
                })
            }
        }
    }

    /**
     * Bundles a stylesheet and publishes its fonts.
     * @param {string} path
     * @returns {Promise<{ css: string, fonts: string[] }>}
     */
    async #bundleStyles(path) {
        const { outputFiles } = await build({
            absWorkingDir: root,
            entryPoints: [join(root, path)],
            bundle: true,
            minify: true,
            charset: 'utf8',
            legalComments: 'none',
            loader: { '.woff2': 'file' },
            assetNames: '[name]-[hash]',
            publicPath: hashedPath,
            outdir: join(root, 'dist', hashedPath),
            write: false
        })
        const styles = outputFiles.find((file) => file.path.endsWith('.css'))
        const fonts = outputFiles.filter((file) => file !== styles)
        for (const file of fonts) {
            this.#files.set(hashedPath + basename(file.path), Buffer.from(file.contents))
        }
        return { css: styles.text.trim(), fonts: fonts.map((file) => hashedPath + basename(file.path)) }
    }

    /**
     * Publishes a file under a name that changes with its content.
     * @param {string} name
     * @param {string} extension
     * @param {Buffer} contents
     * @returns {string} The address of the file.
     */
    #addHashed(name, extension, contents) {
        const hash = createHash('sha256').update(contents).digest('hex').slice(0, 8).toUpperCase()
        const address = `${hashedPath}${name}-${hash}.${extension}`
        this.#files.set(address, contents)
        return address
    }

    /**
     * Replaces one passage and fails if the source has changed in the meantime.
     * @param {string} text
     * @param {string | RegExp} passage
     * @param {string} replacement
     * @returns {string}
     */
    static #replace(text, passage, replacement) {
        const parts = text.split(passage)
        if (parts.length !== 2) throw new Error(`Expected exactly one ${passage} in the page`)
        return parts.join(replacement)
    }

    /**
     * Removes comments and indentation. Line breaks stay because they can separate words.
     * @param {string} html
     * @returns {Buffer}
     */
    static #minifyHtml(html) {
        const lines = html
            .replace(/<!--(?!\s*SPDX)[\s\S]*?-->/g, '')
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
        return Buffer.from(lines.join('\n') + '\n')
    }

    /**
     * Stops a deployment whose pages or scripts still point to files that are not published.
     */
    #verify() {
        for (const [address, contents] of this.#files) {
            if (!/\.(html|js|mjs)$/.test(address)) continue
            const text = contents.toString()
            const targets = Array.from(text.matchAll(/["'`(](\/assets\/[^"'`()$]+)["'`)]/g), (match) => match[1])
            if (address.endsWith('.html')) {
                targets.push(...Array.from(text.matchAll(/ (?:href|src)="(\/[^"?#]+)/g), (match) => match[1]))
            }
            const missing = targets.filter((target) => !target.endsWith('/') && !this.#files.has(target))
            if (missing.length || /["'`](?:\/node_modules\/|\.\.\/workers\/|\.\/i18n\/)/.test(text)) {
                throw new Error(`${address} refers to unpublished files: ${missing.join(', ') || 'source addresses'}`)
            }
        }
    }

    /**
     * Lists everything that the editor needs without a connection.
     */
    #addOfflineList() {
        const excluded = ['/.htaccess', '/robots.txt', '/sitemap.xml', '/service-worker.js', '/third-party-licenses.txt']
        const entries = Array.from(this.#files).filter(([address]) => !excluded.includes(address))
        this.#files.set('/offline-assets.js', Buffer.from(OfflineAssets.describe(entries, this.#version)))
    }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const files = await SiteBuilder.write()
    console.log(`dist: ${files.size} files`)
}
