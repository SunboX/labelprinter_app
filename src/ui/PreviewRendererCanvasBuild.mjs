import { ImageDimensionUtils } from '../ImageDimensionUtils.mjs'
import { PreviewLayoutUtils } from '../PreviewLayoutUtils.mjs'
import { ParameterTemplateUtils } from '../ParameterTemplateUtils.mjs'
import { ImageRasterUtils } from '../ImageRasterUtils.mjs'
import { IconRasterUtils } from '../IconRasterUtils.mjs'
import { ShapeDrawUtils } from '../ShapeDrawUtils.mjs'
import { TextSizingUtils } from '../TextSizingUtils.mjs'
import { RotationUtils } from '../RotationUtils.mjs'
import { QrSizeUtils } from '../QrSizeUtils.mjs'
import { Resolution } from 'labelprinterkit-web/src/index.mjs'
import { Media } from '../PrinterMedia.mjs'
import { PreviewRendererCanvasSupport } from './PreviewRendererCanvasSupport.mjs'
import { PreviewRendererBase } from './PreviewRendererBase.mjs'
import { RulerCanvasUtils } from './RulerCanvasUtils.mjs'
import { PreviewPositionModeUtils } from './PreviewPositionModeUtils.mjs'
import { ManualLayoutUtils } from './ManualLayoutUtils.mjs'
import { PreviewAnchoredLayoutSupport } from './PreviewAnchoredLayoutSupport.mjs'

/**
 * Canvas construction and low-level rendering helpers for preview output.
 */
export class PreviewRendererCanvasBuild extends PreviewRendererBase {
    /**
     * Builds the preview and print canvases based on the current state.
     * @param {{ parameterValues?: Record<string, string> }} [options={}]
     * @returns {Promise<{
     *  preview: HTMLCanvasElement,
     *  printCanvas: HTMLCanvasElement,
     *  width: number,
     *  height: number,
     *  res: { dots: number[], minLength: number },
     *  printWidth: number,
     *  marginStart: number,
     *  marginEnd: number,
     *  isHorizontal: boolean,
     *  media: object
     * }>}
     */
    async buildCanvasFromState(options = {}) {
        const media = Media[this.state.media] || Media.W24
        const res = Resolution[this.state.resolution] || Resolution.LOW
        const isHorizontal = this.state.orientation === 'horizontal'
        const printWidth = media.printArea || 128
        const marginStart = media.lmargin || 0
        const marginEnd = media.rmargin || 0
        const baseDotScale = (res?.dots?.[1] || res?.dots?.[0] || 180) / 96
        // Keep text vertical sizing anchored to W9 so wider tapes (for example W24) do not inflate text height.
        const mediaCompensatedDotScale = TextSizingUtils.computeMediaCompensatedDotScale({
            resolutionDpi: res?.dots?.[1] || res?.dots?.[0] || 180,
            printAreaDots: printWidth,
            mediaWidthMm: media?.width || 9,
            referencePrintAreaDots: Media.W9?.printArea || 64,
            referenceWidthMm: Media.W9?.width || 9
        })
        // Keep text width on the feed axis unchanged across media widths while only compensating cross-axis height.
        const textVerticalScale = isHorizontal ? mediaCompensatedDotScale / baseDotScale : 1
        const textDotScale = baseDotScale
        const maxFontDots = Math.max(8, printWidth)
        const parameterValues = this._resolveParameterValues(options.parameterValues)

        const measureCtx = document.createElement('canvas').getContext('2d')
        const feedPadStart = 2 // dots of leading whitespace so print matches preview
        const feedPadEnd = 8 // trailing whitespace
        const blocks = []
        const layoutItems = []
        for (const item of this.state.items) {
            if (item.type === 'text') {
                const resolvedText = ParameterTemplateUtils.resolveTemplateString(item.text || '', parameterValues)
                const family = item.fontFamily || 'sans-serif'
                const nominalSizeDots = (item.fontSize || 16) * textDotScale
                const requestedSizeDots = ManualLayoutUtils.isAnchored(item) ? nominalSizeDots : Math.round(nominalSizeDots)
                const {
                    size: fontSizeDots,
                    advanceWidth: textAdvanceWidth,
                    totalHeight: textTotalHeight,
                    ascent,
                    descent,
                    inkLeft,
                    inkWidth,
                    lineGap,
                    lines: textLines,
                    lineMetrics,
                    underlineOffset,
                    underlineThickness,
                    strikethroughOffset,
                    strikethroughThickness
                } = PreviewRendererCanvasSupport.resolveTextMetrics({
                    ctx: measureCtx,
                    text: resolvedText,
                    family,
                    requestedSize: requestedSizeDots,
                    maxHeight: maxFontDots,
                    bold: Boolean(item.textBold),
                    italic: Boolean(item.textItalic),
                    underline: Boolean(item.textUnderline),
                    strikethrough: Boolean(item.textStrikethrough)
                })
                const scaledAscent = ascent * textVerticalScale
                const scaledDescent = descent * textVerticalScale
                const scaledTextHeight = Math.max(1, textTotalHeight * textVerticalScale)
                item._renderedFontSize = fontSizeDots / textDotScale
                item._textScaleLimit = maxFontDots / Math.max(1, textTotalHeight)
                // Keep base flow dimensions stable while dragging; offsets are visual translation only.
                const span = isHorizontal ? Math.max(textAdvanceWidth, scaledTextHeight) : Math.max(scaledTextHeight + 4, scaledTextHeight)
                blocks.push({
                    ref: item,
                    resolvedText,
                    span,
                    fontSizeDots,
                    textHeight: scaledTextHeight,
                    textAdvanceWidth,
                    textInkLeft: inkLeft,
                    textInkWidth: inkWidth,
                    family,
                    ascent: scaledAscent,
                    descent: scaledDescent,
                    textVerticalScale,
                    textLines,
                    textLineGap: lineGap,
                    textLineMetrics: lineMetrics,
                    textTotalHeight: scaledTextHeight,
                    textUnderlineOffset: underlineOffset,
                    textUnderlineThickness: underlineThickness,
                    textStrikethroughOffset: strikethroughOffset,
                    textStrikethroughThickness: strikethroughThickness
                })
                continue
            }

            if (item.type === 'shape') {
                const shapeWidth = Math.max(item.width || 120, 4)
                const shapeHeight = Math.max(item.height || 12, 2)
                // Keep base flow dimensions stable while dragging; offsets are visual translation only.
                const span = isHorizontal ? shapeWidth : Math.max(shapeHeight + 4, shapeHeight)
                blocks.push({ ref: item, span, shapeWidth, shapeHeight })
                continue
            }

            if (item.type === 'image') {
                const rawImageWidth = Math.max(8, Math.round(Number(item.width) || 80))
                const rawImageHeight = Math.max(8, Math.round(Number(item.height) || 80))
                const { width: imageWidth, height: imageHeight } = this._constrainImageDimensionsToPrintWidth(
                    rawImageWidth,
                    rawImageHeight,
                    printWidth - 4,
                    isHorizontal,
                    item.rotation
                )
                const imageCanvas = item.imageData ? await this._getCachedImageCanvas(item, imageWidth, imageHeight) : null
                const rotated = RotationUtils.computeRotatedBounds({ x: 0, y: 0, width: imageWidth, height: imageHeight }, item.rotation)
                const span = isHorizontal ? rotated.width : rotated.height + 4
                blocks.push({ ref: item, span, imageWidth, imageHeight, imageCanvas })
                continue
            }

            if (item.type === 'icon') {
                const rawIconWidth = Math.max(8, Math.round(Number(item.width) || 72))
                const rawIconHeight = Math.max(8, Math.round(Number(item.height) || 72))
                const { width: iconWidth, height: iconHeight } = this._constrainImageDimensionsToPrintWidth(
                    rawIconWidth,
                    rawIconHeight,
                    printWidth,
                    isHorizontal
                )
                const iconCanvas = await IconRasterUtils.getCachedIconCanvas({
                    item,
                    width: iconWidth,
                    height: iconHeight,
                    cache: this._imageRenderCache,
                    loadSourceImage: this._getSourceImage.bind(this),
                    rasterWorkerClient: this._rasterWorkerClient
                })
                const span = isHorizontal ? iconWidth : Math.max(iconHeight + 4, iconHeight)
                blocks.push({ ref: item, span, iconWidth, iconHeight, iconCanvas })
                continue
            }

            if (item.type === 'barcode') {
                const resolvedBarcodeData = ParameterTemplateUtils.resolveTemplateString(item.data || '', parameterValues)
                const rawBarcodeWidth = Math.max(16, Math.round(Number(item.width) || 220))
                const rawBarcodeHeight = Math.max(16, Math.round(Number(item.height) || 64))
                const { width: barcodeWidth, height: barcodeHeight } = this._constrainImageDimensionsToPrintWidth(
                    rawBarcodeWidth,
                    rawBarcodeHeight,
                    printWidth,
                    isHorizontal
                )
                const barcodeCanvas = await PreviewRendererCanvasSupport.getCachedBarcodeCanvas(
                    this,
                    resolvedBarcodeData,
                    barcodeWidth,
                    barcodeHeight,
                    item
                )
                const span = isHorizontal ? barcodeWidth : Math.max(barcodeHeight + 4, barcodeHeight)
                blocks.push({ ref: item, span, barcodeWidth, barcodeHeight, barcodeCanvas })
                continue
            }

            if (item.type === 'qr') {
                const resolvedQrData = ParameterTemplateUtils.resolveTemplateString(item.data || '', parameterValues)
                const qrSize = QrSizeUtils.clampQrSizeToLabel(this.state, Number(item.size) || 1)
                const qrCanvas = await PreviewRendererCanvasSupport.getCachedQrCanvas(this, resolvedQrData, qrSize, item)
                const span = qrSize
                blocks.push({ ref: item, span, qrSize, qrCanvas })
            }
        }

        const baseTotalLength =
            feedPadStart +
            blocks.reduce((sum, block) => {
                if (!PreviewPositionModeUtils.shouldAdvanceFlowCursor(block?.ref)) {
                    return sum
                }
                return sum + Math.max(0, Number(block?.span || 0))
            }, 0) +
            feedPadEnd
        const contentAxisEnd = this._computeMaxFlowAxisEnd(blocks, isHorizontal, feedPadStart)
        const minLength = res.minLength
        const autoLengthDots = PreviewLayoutUtils.computeAutoLabelLengthDots(baseTotalLength, contentAxisEnd, feedPadEnd, minLength)
        const forcedLengthDots = this.state.mediaLengthMm
            ? Math.max(minLength, Math.round((this.state.mediaLengthMm / 25.4) * res.dots[1]))
            : null
        const length = forcedLengthDots ? Math.max(forcedLengthDots, autoLengthDots) : autoLengthDots
        const canvas = document.createElement('canvas')
        canvas.width = isHorizontal ? length : printWidth
        canvas.height = isHorizontal ? printWidth : length
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.fillStyle = '#000'

        let flowCursor = feedPadStart
        for (const block of blocks) {
            this._renderFlowBlock({
                ctx,
                block,
                flowCursor,
                feedPadStart,
                canvas,
                isHorizontal,
                textDotScale,
                maxFontDots,
                layoutItems
            })
            flowCursor = PreviewPositionModeUtils.resolveNextFlowCursor({
                item: block.ref,
                flowCursor,
                span: block.span
            })
        }

        // Preview shows only the printable area; margins are hinted in render().
        const preview = canvas
        const printCanvas = isHorizontal ? canvas : this._rotateForPrint(canvas)
        const effectiveMedia = { ...media, printArea: printWidth, lmargin: marginStart, rmargin: marginEnd }
        return {
            preview,
            printCanvas,
            width: preview.width,
            height: preview.height,
            res,
            printWidth,
            marginStart,
            marginEnd,
            isHorizontal,
            media: effectiveMedia,
            layoutItems
        }
    }

    /**
     * Renders one block on the flow axis and appends interactive bounds.
     * @param {{
     *  ctx: CanvasRenderingContext2D,
     *  block: object,
     *  flowCursor: number,
     *  feedPadStart: number,
     *  canvas: HTMLCanvasElement,
     *  isHorizontal: boolean,
     *  textDotScale: number,
     *  maxFontDots: number,
     *  layoutItems: Array<object>
     * }} options
     */
    _renderFlowBlock({ ctx, block, flowCursor, feedPadStart, canvas, isHorizontal, textDotScale, maxFontDots, layoutItems }) {
        const item = block?.ref
        if (!item) return
        if (ManualLayoutUtils.isAnchored(item)) {
            PreviewAnchoredLayoutSupport.render(this, { ctx, block, flowCursor, feedPadStart, canvas, isHorizontal, textDotScale, maxFontDots, layoutItems })
            return
        }

        if (item.type === 'text') {
            this._renderTextFlowBlock({
                ctx,
                block,
                flowCursor,
                feedPadStart,
                canvas,
                isHorizontal,
                textDotScale,
                maxFontDots,
                layoutItems
            })
            return
        }
        if (item.type === 'qr') {
            this._renderQrFlowBlock({ ctx, block, flowCursor, feedPadStart, canvas, isHorizontal, layoutItems })
            return
        }
        if (item.type === 'barcode') {
            this._renderRasterFlowBlock({
                ctx,
                block,
                flowCursor,
                feedPadStart,
                canvas,
                isHorizontal,
                layoutItems,
                drawCanvas: block.barcodeCanvas,
                drawWidth: Math.max(16, block.barcodeWidth || item.width || 16),
                drawHeight: Math.max(16, block.barcodeHeight || item.height || 16)
            })
            return
        }
        if (item.type === 'image') {
            this._renderRasterFlowBlock({
                ctx,
                block,
                flowCursor,
                feedPadStart,
                canvas,
                isHorizontal,
                layoutItems,
                drawCanvas: block.imageCanvas,
                drawWidth: Math.max(1, block.imageWidth || item.width || 1),
                drawHeight: Math.max(1, block.imageHeight || item.height || 1)
            })
            return
        }
        if (item.type === 'icon') {
            this._renderRasterFlowBlock({
                ctx,
                block,
                flowCursor,
                feedPadStart,
                canvas,
                isHorizontal,
                layoutItems,
                drawCanvas: block.iconCanvas,
                drawWidth: Math.max(1, block.iconWidth || item.width || 1),
                drawHeight: Math.max(1, block.iconHeight || item.height || 1)
            })
            return
        }
        if (item.type === 'shape') {
            this._renderShapeFlowBlock({ ctx, block, flowCursor, feedPadStart, canvas, isHorizontal, layoutItems })
        }
    }

    /**
     * Renders one text block on the flow axis and appends interactive bounds.
     * @param {{
     *  ctx: CanvasRenderingContext2D,
     *  block: object,
     *  flowCursor: number,
     *  feedPadStart: number,
     *  canvas: HTMLCanvasElement,
     *  isHorizontal: boolean,
     *  textDotScale: number,
     *  maxFontDots: number,
     *  layoutItems: Array<object>
     * }} options
     */
    _renderTextFlowBlock({ ctx, block, flowCursor, feedPadStart, canvas, isHorizontal, textDotScale, maxFontDots, layoutItems }) {
        const item = block.ref
        const resolvedSize = block.fontSizeDots || Math.min(Math.max(8, Math.round((item.fontSize || 16) * textDotScale)), maxFontDots)
        ctx.font = PreviewRendererCanvasSupport.buildTextFontDeclaration({
            size: resolvedSize,
            family: block.family || item.fontFamily || 'sans-serif',
            bold: Boolean(item.textBold),
            italic: Boolean(item.textItalic)
        })
        ctx.textBaseline = 'alphabetic'
        const verticalScale = Number.isFinite(block.textVerticalScale) ? block.textVerticalScale : 1
        const underlineMetrics = PreviewRendererCanvasSupport.computeUnderlineMetrics(resolvedSize, 1)
        const underlineOffset = Math.max(1, Number(block.textUnderlineOffset || underlineMetrics.offset)) * verticalScale
        const underlineThicknessRaw = Number(block.textUnderlineThickness || underlineMetrics.thickness) * verticalScale
        const underlineThickness = Math.max(1, underlineThicknessRaw)
        const strikethroughMetrics = PreviewRendererCanvasSupport.computeStrikethroughMetrics(resolvedSize, 1)
        const strikethroughOffset = Math.max(1, Number(block.textStrikethroughOffset || strikethroughMetrics.offset)) * verticalScale
        const strikethroughThickness =
            Math.max(1, Number(block.textStrikethroughThickness || strikethroughMetrics.thickness)) * verticalScale
        const textLines = Array.isArray(block.textLines) && block.textLines.length ? block.textLines : [block.resolvedText || '']
        const lineMetrics = Array.isArray(block.textLineMetrics) ? block.textLineMetrics : []
        const scaledLineGap = Math.max(0, Number(block.textLineGap || 0) * verticalScale)
        const fallbackAscent = Math.max(1, Number(block.ascent || resolvedSize * verticalScale))
        const fallbackDescent = Math.max(0, Number(block.descent || 0))
        const yAdjust = Number(item.yOffset || 0)
        const drawX = isHorizontal
            ? PreviewPositionModeUtils.resolveFeedAxisStart({
                  item,
                  flowCursor,
                  feedPadStart,
                  isHorizontal: true,
                  span: block.span,
                  drawSpan: Math.max(1, Number(block.textInkWidth || block.textAdvanceWidth || 1)),
                  feedOffset: Number(item.xOffset || 0)
              })
            : Number(item.xOffset || 0)

        // Preserve the previous single-line metrics/rendering path so existing text sizing snapshots stay stable.
        if (textLines.length === 1) {
            const singleLineUnderlineExtra = item.textUnderline ? underlineOffset + underlineThickness : 0
            const blockHeight = fallbackAscent + fallbackDescent + singleLineUnderlineExtra
            const blockTop = isHorizontal
                ? (canvas.height - blockHeight) / 2 + yAdjust
                : PreviewPositionModeUtils.resolveFeedAxisStart({
                      item,
                      flowCursor,
                      feedPadStart,
                      isHorizontal: false,
                      span: block.span,
                      drawSpan: blockHeight,
                      feedOffset: yAdjust,
                      centerInFlowSpan: true
                  })
            const baselineY = blockTop + fallbackAscent
            const textMetrics = ctx.measureText(block.resolvedText || '')
            const inkLeft = Number.isFinite(textMetrics.actualBoundingBoxLeft) ? textMetrics.actualBoundingBoxLeft : 0
            const inkRight = Number.isFinite(textMetrics.actualBoundingBoxRight) ? textMetrics.actualBoundingBoxRight : textMetrics.width
            const actualAscent = Number.isFinite(textMetrics.actualBoundingBoxAscent) ? textMetrics.actualBoundingBoxAscent : fallbackAscent
            const actualDescent = Number.isFinite(textMetrics.actualBoundingBoxDescent)
                ? textMetrics.actualBoundingBoxDescent
                : fallbackDescent
            const clampedInkLeft = Math.max(0, inkLeft)
            const clampedInkRight = Math.max(clampedInkLeft, inkRight)
            const inkWidth = Math.max(1, clampedInkRight - clampedInkLeft)
            const scaledAscent = actualAscent * verticalScale
            const scaledDescent = actualDescent * verticalScale
            const underlineBoundsHeight = singleLineUnderlineExtra
            const underlineY = baselineY + underlineOffset
            const textBounds = {
                x: drawX + clampedInkLeft,
                y: baselineY - scaledAscent,
                width: inkWidth || block.textAdvanceWidth || 1,
                height: Math.max(1, scaledAscent + scaledDescent + underlineBoundsHeight)
            }
            RotationUtils.drawWithRotation(ctx, textBounds, item.rotation, () => {
                ctx.save()
                ctx.translate(drawX, baselineY)
                ctx.scale(1, verticalScale)
                ctx.fillText(block.resolvedText || '', 0, 0)
                ctx.restore()
                if (item.textUnderline) {
                    ctx.save()
                    ctx.beginPath()
                    ctx.lineWidth = underlineThickness
                    ctx.strokeStyle = '#000'
                    ctx.moveTo(drawX + clampedInkLeft, underlineY)
                    ctx.lineTo(drawX + clampedInkLeft + inkWidth, underlineY)
                    ctx.stroke()
                    ctx.restore()
                }
                if (item.textStrikethrough) {
                    const strikethroughY = baselineY - strikethroughOffset
                    ctx.save()
                    ctx.beginPath()
                    ctx.lineWidth = strikethroughThickness
                    ctx.strokeStyle = '#000'
                    ctx.moveTo(drawX + clampedInkLeft, strikethroughY)
                    ctx.lineTo(drawX + clampedInkLeft + inkWidth, strikethroughY)
                    ctx.stroke()
                    ctx.restore()
                }
            })
            layoutItems.push({
                id: item.id,
                type: item.type,
                item,
                bounds: RotationUtils.computeRotatedBounds(textBounds, item.rotation)
            })
            return
        }

        const blockHeight = Math.max(1, Number(block.textTotalHeight || fallbackAscent + fallbackDescent))
        const blockTop = isHorizontal
            ? (canvas.height - blockHeight) / 2 + yAdjust
            : PreviewPositionModeUtils.resolveFeedAxisStart({
                  item,
                  flowCursor,
                  feedPadStart,
                  isHorizontal: false,
                  span: block.span,
                  drawSpan: blockHeight,
                  feedOffset: yAdjust,
                  centerInFlowSpan: true
              })
        const textRenderBounds = {
            x: drawX,
            y: blockTop,
            width: Math.max(1, Number(block.textInkWidth || block.textAdvanceWidth || 1)),
            height: blockHeight
        }
        let cursorY = blockTop
        const renderedLineBounds = []
        RotationUtils.drawWithRotation(ctx, textRenderBounds, item.rotation, () => {
            textLines.forEach((line, index) => {
                const metric = lineMetrics[index]
                const lineAscent = Math.max(1, Number(metric?.ascent || fallbackAscent / Math.max(1, verticalScale)))
                const lineDescent = Math.max(0, Number(metric?.descent || fallbackDescent / Math.max(1, verticalScale)))
                const scaledAscent = lineAscent * verticalScale
                const scaledDescent = lineDescent * verticalScale
                const baselineY = cursorY + scaledAscent
                const localInkLeft = Math.max(0, Number(metric?.inkLeft || 0))
                const localInkWidth = Math.max(1, Number(metric?.inkWidth || metric?.advanceWidth || block.textAdvanceWidth || 1))
                renderedLineBounds.push({
                    x: drawX + localInkLeft,
                    y: baselineY - scaledAscent,
                    width: localInkWidth,
                    height: Math.max(1, scaledAscent + scaledDescent + (item.textUnderline ? underlineOffset + underlineThickness : 0))
                })

                ctx.save()
                ctx.translate(drawX, baselineY)
                ctx.scale(1, verticalScale)
                ctx.fillText(String(line || ''), 0, 0)
                ctx.restore()
                if (item.textUnderline) {
                    const underlineY = baselineY + underlineOffset
                    ctx.save()
                    ctx.beginPath()
                    ctx.lineWidth = underlineThickness
                    ctx.strokeStyle = '#000'
                    ctx.moveTo(drawX + localInkLeft, underlineY)
                    ctx.lineTo(drawX + localInkLeft + localInkWidth, underlineY)
                    ctx.stroke()
                    ctx.restore()
                }
                if (item.textStrikethrough) {
                    const strikethroughY = baselineY - strikethroughOffset
                    ctx.save()
                    ctx.beginPath()
                    ctx.lineWidth = strikethroughThickness
                    ctx.strokeStyle = '#000'
                    ctx.moveTo(drawX + localInkLeft, strikethroughY)
                    ctx.lineTo(drawX + localInkLeft + localInkWidth, strikethroughY)
                    ctx.stroke()
                    ctx.restore()
                }

                cursorY += scaledAscent + scaledDescent
                if (index < textLines.length - 1) {
                    cursorY += scaledLineGap
                }
            })
        })

        const textBounds = renderedLineBounds.reduce((acc, entry) => {
            if (!acc) return { ...entry }
            const x = Math.min(acc.x, entry.x)
            const y = Math.min(acc.y, entry.y)
            const right = Math.max(acc.x + acc.width, entry.x + entry.width)
            const bottom = Math.max(acc.y + acc.height, entry.y + entry.height)
            return {
                x,
                y,
                width: Math.max(1, right - x),
                height: Math.max(1, bottom - y)
            }
        }, null) || {
            x: drawX,
            y: blockTop,
            width: Math.max(1, Number(block.textInkWidth || block.textAdvanceWidth || 1)),
            height: blockHeight
        }

        layoutItems.push({
            id: item.id,
            type: item.type,
            item,
            bounds: RotationUtils.computeRotatedBounds(textBounds, item.rotation)
        })
    }

    /**
     * Renders one QR block on the flow axis and appends interactive bounds.
     * @param {{
     *  ctx: CanvasRenderingContext2D,
     *  block: object,
     *  flowCursor: number,
     *  feedPadStart: number,
     *  canvas: HTMLCanvasElement,
     *  isHorizontal: boolean,
     *  layoutItems: Array<object>
     * }} options
     */
    _renderQrFlowBlock({ ctx, block, flowCursor, feedPadStart, canvas, isHorizontal, layoutItems }) {
        const item = block.ref
        const drawSize = Math.max(1, block.qrSize || item.size || 1)
        const drawX = isHorizontal
            ? PreviewPositionModeUtils.resolveFeedAxisStart({
                  item,
                  flowCursor,
                  feedPadStart,
                  isHorizontal: true,
                  span: block.span,
                  drawSpan: drawSize,
                  feedOffset: Number(item.xOffset || 0)
              })
            : Number(item.xOffset || 0)
        const drawY = isHorizontal
            ? Math.max(0, (canvas.height - drawSize) / 2 + Number(item.yOffset || 0))
            : PreviewPositionModeUtils.resolveFeedAxisStart({
                  item,
                  flowCursor,
                  feedPadStart,
                  isHorizontal: false,
                  span: block.span,
                  drawSpan: drawSize,
                  feedOffset: Number(item.yOffset || 0),
                  centerInFlowSpan: true
              })
        const qrBounds = { x: drawX, y: drawY, width: drawSize, height: drawSize }
        // Scale the canvas axes outside the rotation to keep rotated QR modules square on the tape.
        const [scaleX, scaleY] = QrSizeUtils.getPrintScale(this.state)
        ctx.save()
        try {
            ctx.imageSmoothingEnabled = false
            ctx.translate((drawX + drawSize / 2) * (1 - scaleX), (drawY + drawSize / 2) * (1 - scaleY))
            ctx.scale(scaleX, scaleY)
            RotationUtils.drawWithRotation(ctx, qrBounds, item.rotation, () => {
                ctx.drawImage(block.qrCanvas, drawX, drawY, drawSize, drawSize)
            })
        } finally {
            ctx.restore()
        }
        layoutItems.push({
            id: item.id,
            type: item.type,
            item,
            bounds: RotationUtils.computeRotatedBounds(qrBounds, item.rotation)
        })
    }

    /**
     * Renders one raster block (barcode/image/icon) on the flow axis and appends bounds.
     * @param {{
     *  ctx: CanvasRenderingContext2D,
     *  block: object,
     *  flowCursor: number,
     *  feedPadStart: number,
     *  canvas: HTMLCanvasElement,
     *  isHorizontal: boolean,
     *  layoutItems: Array<object>,
     *  drawCanvas: CanvasImageSource | null,
     *  drawWidth: number,
     *  drawHeight: number
     * }} options
     */
    _renderRasterFlowBlock({ ctx, block, flowCursor, feedPadStart, canvas, isHorizontal, layoutItems, drawCanvas, drawWidth, drawHeight }) {
        const item = block.ref
        const safeWidth = Math.max(1, drawWidth)
        const safeHeight = Math.max(1, drawHeight)
        const rotated = RotationUtils.computeRotatedBounds(
            { x: 0, y: 0, width: safeWidth, height: safeHeight },
            item.type === 'image' ? item.rotation : 0
        )
        const shiftX = (rotated.width - safeWidth) / 2
        const shiftY = (rotated.height - safeHeight) / 2
        const drawX = isHorizontal
            ? PreviewPositionModeUtils.resolveFeedAxisStart({
                  item,
                  flowCursor,
                  feedPadStart,
                  isHorizontal: true,
                  span: block.span,
                  drawSpan: rotated.width,
                  feedOffset: Number(item.xOffset || 0)
              }) + shiftX
            : Number(item.xOffset || 0) + shiftX
        const centeredY = (canvas.height - safeHeight) / 2 + Number(item.yOffset || 0)
        const drawY = isHorizontal
            ? item.type === 'image'
                ? centeredY
                : Math.max(0, centeredY)
            : PreviewPositionModeUtils.resolveFeedAxisStart({
                  item,
                  flowCursor,
                  feedPadStart,
                  isHorizontal: false,
                  span: block.span,
                  drawSpan: rotated.height,
                  feedOffset: Number(item.yOffset || 0),
                  centerInFlowSpan: true
              }) + shiftY
        const bounds = { x: drawX, y: drawY, width: safeWidth, height: safeHeight }
        if (drawCanvas) {
            RotationUtils.drawWithRotation(ctx, bounds, item.rotation, () => {
                ctx.drawImage(drawCanvas, drawX, drawY, safeWidth, safeHeight)
            })
        }
        layoutItems.push({
            id: item.id,
            type: item.type,
            item,
            bounds: RotationUtils.computeRotatedBounds(bounds, item.rotation)
        })
    }

    /**
     * Renders one shape block on the flow axis and appends interactive bounds.
     * @param {{
     *  ctx: CanvasRenderingContext2D,
     *  block: object,
     *  flowCursor: number,
     *  feedPadStart: number,
     *  canvas: HTMLCanvasElement,
     *  isHorizontal: boolean,
     *  layoutItems: Array<object>
     * }} options
     */
    _renderShapeFlowBlock({ ctx, block, flowCursor, feedPadStart, canvas, isHorizontal, layoutItems }) {
        const item = block.ref
        const shapeWidth = Math.max(1, block.shapeWidth || item.width || 1)
        const shapeHeight = Math.max(1, block.shapeHeight || item.height || 1)
        const drawX = isHorizontal
            ? PreviewPositionModeUtils.resolveFeedAxisStart({
                  item,
                  flowCursor,
                  feedPadStart,
                  isHorizontal: true,
                  span: block.span,
                  drawSpan: shapeWidth,
                  feedOffset: Number(item.xOffset || 0)
              })
            : Math.max(0, (canvas.width - shapeWidth) / 2 + (item.xOffset || 0))
        const drawY = isHorizontal
            ? Math.max(0, (canvas.height - shapeHeight) / 2 + Number(item.yOffset || 0))
            : PreviewPositionModeUtils.resolveFeedAxisStart({
                  item,
                  flowCursor,
                  feedPadStart,
                  isHorizontal: false,
                  span: block.span,
                  drawSpan: shapeHeight,
                  feedOffset: Number(item.yOffset || 0),
                  centerInFlowSpan: true
              })
        const shapeBounds = { x: drawX, y: drawY, width: shapeWidth, height: shapeHeight }
        RotationUtils.drawWithRotation(ctx, shapeBounds, item.rotation, () => {
            ShapeDrawUtils.drawShape(ctx, item, drawX, drawY, shapeWidth, shapeHeight)
        })
        const interactionBounds = ShapeDrawUtils.computeInteractionBounds(item, drawX, drawY, shapeWidth, shapeHeight)
        layoutItems.push({
            id: item.id,
            type: item.type,
            item,
            bounds: RotationUtils.computeRotatedBounds(interactionBounds, item.rotation)
        })
    }

    /**
     * Constrains image dimensions to the printable cross-axis width.
     * Uses the rotated cross axis for image items.
     * @param {number} width
     * @param {number} height
     * @param {number} printWidth
     * @param {boolean} isHorizontal
     * @param {number} [rotation=0]
     * @returns {{ width: number, height: number }}
     */
    _constrainImageDimensionsToPrintWidth(width, height, printWidth, isHorizontal, rotation = 0) {
        return ImageDimensionUtils.constrain(width, height, printWidth, isHorizontal, rotation)
    }

    /**
     * Estimates the farthest occupied position on the flow axis.
     * @param {Array<{
     *  ref: object,
     *  span: number,
     *  textAdvanceWidth?: number,
     *  textInkLeft?: number,
     *  textInkWidth?: number,
     *  ascent?: number,
     *  descent?: number,
     *  fontSizeDots?: number,
     *  shapeWidth?: number,
     *  shapeHeight?: number,
     *  imageWidth?: number,
     *  imageHeight?: number,
     *  iconWidth?: number,
     *  iconHeight?: number,
     *  barcodeWidth?: number,
     *  barcodeHeight?: number,
     *  qrSize?: number
     * }>} blocks
     * @param {boolean} isHorizontal
     * @param {number} feedPadStart
     * @returns {number}
     */
    _computeMaxFlowAxisEnd(blocks, isHorizontal, feedPadStart) {
        return PreviewPositionModeUtils.computeMaxFlowAxisEnd(blocks, isHorizontal, feedPadStart)
    }
    /**
     * Returns a cached monochrome image canvas or generates one.
     * @param {object} item
     * @param {number} width
     * @param {number} height
     * @returns {Promise<CanvasImageSource | null>}
     */
    async _getCachedImageCanvas(item, width, height) {
        const imageData = String(item?.imageData || '')
        if (!imageData) return null
        const safeWidth = Math.max(1, Math.round(Number(width) || 1))
        const safeHeight = Math.max(1, Math.round(Number(height) || 1))
        const normalizedOptions = ImageRasterUtils.normalizeItemOptions(item)
        const cacheKey = this._buildImageCacheKey(imageData, safeWidth, safeHeight, normalizedOptions)
        if (this._imageRenderCache.has(cacheKey)) {
            const cached = this._imageRenderCache.get(cacheKey)
            this._imageRenderCache.delete(cacheKey)
            this._imageRenderCache.set(cacheKey, cached)
            return cached
        }
        if (this._rasterWorkerClient?.isAvailable?.() && typeof this._rasterWorkerClient.rasterizeImage === 'function') {
            try {
                const workerResult = await this._rasterWorkerClient.rasterizeImage({
                    source: imageData,
                    width: safeWidth,
                    height: safeHeight,
                    cacheKey,
                    options: normalizedOptions
                })
                if (workerResult?.bitmap) {
                    this._imageRenderCache.set(cacheKey, workerResult.bitmap)
                    if (this._imageRenderCache.size > 96) {
                        const oldestKey = this._imageRenderCache.keys().next().value
                        if (oldestKey) this._imageRenderCache.delete(oldestKey)
                    }
                    return workerResult.bitmap
                }
            } catch (_error) {}
        }
        const sourceImage = await this._getSourceImage(imageData)
        if (!sourceImage) return null
        const canvas = this._buildMonochromeImageCanvas(sourceImage, safeWidth, safeHeight, normalizedOptions)
        this._imageRenderCache.set(cacheKey, canvas)
        const maxEntries = 96
        if (this._imageRenderCache.size > maxEntries) {
            const oldestKey = this._imageRenderCache.keys().next().value
            if (oldestKey) this._imageRenderCache.delete(oldestKey)
        }
        return canvas
    }

    /**
     * Builds a stable cache key for rendered image variants.
     * @param {string} imageData
     * @param {number} width
     * @param {number} height
     * @param {{ imageDither: string, imageThreshold: number, imageSmoothing: string, imageInvert: boolean }} options
     * @returns {string}
     */
    _buildImageCacheKey(imageData, width, height, options) {
        const sourceHash = this._hashString(imageData)
        return `${sourceHash}:${width}x${height}:${options.imageDither}:${options.imageThreshold}:${options.imageSmoothing}:${options.imageInvert ? 1 : 0}`
    }

    /**
     * Computes a small non-cryptographic hash for cache keys.
     * @param {string} value
     * @returns {string}
     */
    _hashString(value) {
        let hash = 2166136261
        for (let i = 0; i < value.length; i += 1) {
            hash ^= value.charCodeAt(i)
            hash = Math.imul(hash, 16777619)
        }
        return (hash >>> 0).toString(16)
    }

    /**
     * Loads and caches image elements by source data URL.
     * @param {string} imageData
     * @returns {Promise<HTMLImageElement | null>}
     */
    async _getSourceImage(imageData) {
        if (!imageData) return null
        if (this._sourceImageCache.has(imageData)) {
            return this._sourceImageCache.get(imageData)
        }
        const imageElement = await new Promise((resolve) => {
            const candidate = new Image()
            candidate.onload = () => resolve(candidate)
            candidate.onerror = () => resolve(null)
            candidate.src = imageData
        })
        if (!imageElement) return null
        this._sourceImageCache.set(imageData, imageElement)
        const maxEntries = 32
        if (this._sourceImageCache.size > maxEntries) {
            const oldestKey = this._sourceImageCache.keys().next().value
            if (oldestKey) this._sourceImageCache.delete(oldestKey)
        }
        return imageElement
    }

    /**
     * Builds a monochrome image canvas from source pixels.
     * @param {CanvasImageSource} sourceImage
     * @param {number} width
     * @param {number} height
     * @param {{ imageDither: string, imageThreshold: number, imageSmoothing: string, imageInvert: boolean }} options
     * @returns {HTMLCanvasElement}
     */
    _buildMonochromeImageCanvas(sourceImage, width, height, options) {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, width, height)
        const smoothingMode = options.imageSmoothing
        ctx.imageSmoothingEnabled = smoothingMode !== 'off'
        if (ctx.imageSmoothingEnabled && 'imageSmoothingQuality' in ctx) {
            ctx.imageSmoothingQuality = smoothingMode === 'high' ? 'high' : smoothingMode === 'low' ? 'low' : 'medium'
        }
        ctx.drawImage(sourceImage, 0, 0, width, height)
        const imageData = ctx.getImageData(0, 0, width, height)
        const monochromePixels = ImageRasterUtils.convertRgbaToMonochrome(imageData.data, width, height, options)
        imageData.data.set(monochromePixels)
        ctx.putImageData(imageData, 0, 0)
        return canvas
    }

    /**
     * Draws a millimeter ruler axis into a canvas.
     * @param {HTMLCanvasElement} canvas
     * @param {number} lengthDots
     * @param {number} dpi
     * @param {'x' | 'y'} [orientation='x']
     * @param {boolean} [showUnitLabel=true]
     * @param {number} [offsetPx=0]
     * @param {number} [axisLengthPxOverride=0]
     * @param {number} [highlightLengthMm=0]
     * @param {number} [viewportShiftPx=0]
     */
    _drawRulerAxis(
        canvas,
        lengthDots,
        dpi,
        orientation = 'x',
        showUnitLabel = true,
        offsetPx = 0,
        axisLengthPxOverride = 0,
        highlightLengthMm = 0,
        viewportShiftPx = 0
    ) {
        RulerCanvasUtils.drawRulerAxis(
            canvas,
            lengthDots,
            dpi,
            orientation,
            showUnitLabel,
            offsetPx,
            axisLengthPxOverride,
            highlightLengthMm,
            viewportShiftPx
        )
    }

    /**
     * Rotates a canvas so the print head width matches the expected orientation.
     * @param {HTMLCanvasElement} canvas
     * @returns {HTMLCanvasElement}
     */
    _rotateForPrint(canvas) {
        const rotated = document.createElement('canvas')
        rotated.width = canvas.height
        rotated.height = canvas.width
        const ctx = rotated.getContext('2d')
        // Rotate so the canvas height matches the print head width expected by Label/Job.
        ctx.translate(rotated.width, 0)
        ctx.rotate(Math.PI / 2)
        ctx.drawImage(canvas, 0, 0)
        return rotated
    }
}
