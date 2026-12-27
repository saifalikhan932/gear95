import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bold,
  Circle,
  Crop,
  Download,
  Eraser,
  EyeOff,
  FileText,
  Hash,
  Highlighter,
  ImagePlus,
  Italic,
  Layers,
  Loader2,
  Minus,
  Moon,
  MousePointer2,
  PanelLeftClose,
  PanelLeftOpen,
  Pen,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Square,
  Stamp,
  Sun,
  Trash2,
  Type,
  Undo2,
  ArrowUp,
  ArrowDown,
  Check,
  RefreshCw,
} from 'lucide-react';
import type * as MupdfType from 'mupdf';
import {
  Loader2 as CleanLoaderIcon,
  Sparkles as CleanSparklesIcon,
  Stamp as ProStampIcon,
  X as CleanCloseIcon,
} from 'lucide-react';
import { Gear95Mark } from './BrandLogo';
import { SignatureModal } from './SignatureModal';
import { PhotoReplaceModal } from './PhotoReplaceModal';
import { StampGeneratorModal } from './StampGeneratorModal';
import { TargetKbSelector } from './TargetKbSelector';
import { PdfPasswordModal } from './PdfPasswordModal';
import { applyTargetKbToPdf, cleanScanCanvas, type ScanCleanMode } from '../utils/pdfEditorHelpers';
import { downloadBytes, formatFileSize } from '../utils/pdfWorker';
import { isNativeApp } from '../utils/nativeFile';
import { releaseCanvasMemory } from '../utils/pdfCanvasCore';
import { reportSystemError } from '../utils/systemErrorTracker';
import { useAuth } from '../contexts/AuthContext';
import type { AutoOcrLang } from '../utils/ocrTextDetection';
import type { MupdfModule } from '../utils/mupdfLoader';
import {
  extractMupdfPageMetadata,
  getMupdfPageLogicalSize,
  isMupdfPasswordError,
  openMupdfPdf,
  renderMupdfDocPageToCanvas,
  unlockPdfWithMupdf,
} from '../utils/mupdfEngine';
import {
  exportEditedPdfWithMupdf,
  renderEditedMupdfPageForPreview,
} from '../utils/mupdfExport';
import {
  containsDevanagari,
  ensureBrowserPdfFontsLoaded,
  resolveFontWeight,
} from '../utils/unicodePdfFonts';
import { computeSurgicalTextDiff } from '../utils/surgicalDiff';
import type {
  CropRect,
  DetectedImageFrame,
  DetectedTextSpan,
  EditorObject,
  EditorPageState,
  EditorSnapshot,
  EditorTab,
  EditorToolMode,
  PdfFontWeight,
  PdfStandardFont,
  TextEditPatch,
} from '../types/pdf';

const cssBaselineRatioCache = new Map<string, number>();

/**
 * Computes exact distance in CSS px from the top edge of a `line-height: 1` inline box
 * to its alphabetic baseline so edited `<input>` / `<span>` elements align sub-pixel
 * identically to the underlying PDF baseline (eliminating vertical drops on small digits).
 */
function getCssTextBaselineFromTopPx(
  fontSizePx: number,
  cssFontFamily: string,
  fontWeight: PdfFontWeight,
  isItalic: boolean
): number {
  const key = `${cssFontFamily}|${fontWeight}|${isItalic ? 1 : 0}`;
  const cachedRatio = cssBaselineRatioCache.get(key);
  if (cachedRatio !== undefined) {
    return fontSizePx * cachedRatio;
  }
  if (typeof document === 'undefined') {
    return fontSizePx * 0.82;
  }
  const c = document.createElement('canvas');
  try {
    const ctx = c.getContext('2d');
    if (!ctx) return fontSizePx * 0.82;
    const probeSize = 100;
    ctx.font = `${isItalic ? 'italic ' : ''}${fontWeight} ${probeSize}px ${cssFontFamily}`;
    const m = ctx.measureText('Ag5052');
    const ascent = m.fontBoundingBoxAscent;
    const descent = m.fontBoundingBoxDescent;
    let ratio = 0.82;
    if (typeof ascent === 'number' && typeof descent === 'number' && ascent > 0) {
      const halfLeading = (probeSize - (ascent + descent)) * 0.5;
      ratio = Math.max(0.65, Math.min(0.95, (ascent + halfLeading) / probeSize));
    }
    cssBaselineRatioCache.set(key, ratio);
    return fontSizePx * ratio;
  } finally {
    c.width = 0;
    c.height = 0;
  }
}

/**
 * Measures full unclipped advance width of edited inline text in CSS px so neither
 * active <input> controls nor committed <span> text ever truncates trailing characters,
 * while keeping short inputs tightly sized so neighboring QR codes remain untouched.
 */
function measureInlineTextWidthPx(
  text: string,
  fontSizePx: number,
  cssFontFamily: string,
  fontWeight: PdfFontWeight,
  isItalic: boolean,
  letterSpacingEm = 0
): number {
  if (!text || typeof document === 'undefined') {
    return text.length * fontSizePx * 0.54;
  }
  const c = document.createElement('canvas');
  try {
    const ctx = c.getContext('2d');
    if (!ctx) return text.length * fontSizePx * 0.54;
    ctx.font = `${isItalic ? 'italic ' : ''}${fontWeight} ${fontSizePx}px ${cssFontFamily}`;
    if ('letterSpacing' in ctx && letterSpacingEm) {
      (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing =
        `${letterSpacingEm}em`;
    }
    const m = ctx.measureText(text);
    return Math.max(
      m.width,
      (m.actualBoundingBoxRight ?? 0) + (m.actualBoundingBoxLeft ?? 0)
    );
  } finally {
    c.width = 0;
    c.height = 0;
  }
}

/**
 * Synchronously masks the original text glyphs of the clicked span/paragraph on the live canvas
 * using immediate above/below column background interpolation so zero double-text overlap flashes
 * during the ~100ms C++ MuPDF background excision pass.
 */
function maskSpanRegionOnCanvas(
  canvas: HTMLCanvasElement,
  span: DetectedTextSpan,
  pageCssW: number,
  pageCssH: number
) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width < 16 || canvas.height < 16) return;
  const dprX = canvas.width / Math.max(1, pageCssW);
  const dprY = canvas.height / Math.max(1, pageCssH);

  const rects =
    span.isParagraph && span.paragraphLines && span.paragraphLines.length > 0
      ? span.paragraphLines.map((l) => ({ nx: l.nx, ny: l.ny, nw: l.nw, nh: l.nh }))
      : [{ nx: span.nx, ny: span.ny, nw: span.nw, nh: span.nh }];

  for (const r of rects) {
    const padX = Math.max(1, Math.round(1.5 * dprX));
    const padY = Math.max(1, Math.round(1.5 * dprY));
    const bx = Math.max(0, Math.floor(r.nx * pageCssW * dprX) - padX);
    const by = Math.max(0, Math.floor(r.ny * pageCssH * dprY) - padY);
    const bw = Math.min(canvas.width - bx, Math.ceil(r.nw * pageCssW * dprX) + padX * 2);
    const bh = Math.min(canvas.height - by, Math.ceil(r.nh * pageCssH * dprY) + padY * 2);
    if (bw < 2 || bh < 2) continue;

    const halo = Math.max(3, Math.round(3 * dprY));
    const band = Math.max(4, Math.round(6 * dprY));
    const syTop = Math.max(0, by - halo - band);
    const syBot = Math.min(canvas.height, by + bh + halo + band);
    const sh = syBot - syTop;
    if (sh <= bh) continue;

    try {
      const img = ctx.getImageData(bx, syTop, bw, sh);
      const data = img.data;
      const topEndRow = by - syTop - halo;
      const botStartRow = by - syTop + bh + halo;

      // Estimate median background brightness per region so adjacent dark ink never smudges in
      let sumLum = 0;
      let lumCount = 0;
      for (let row = 0; row < sh; row++) {
        if (row >= topEndRow && row < botStartRow) continue;
        for (let col = 0; col < bw; col += Math.max(1, Math.floor(bw / 24))) {
          const i = (row * bw + col) * 4;
          sumLum += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
          lumCount++;
        }
      }
      const avgLum = lumCount > 0 ? sumLum / lumCount : 245;
      const inkCutoff = Math.max(90, avgLum - 45);

      const topSamples = new Array<[number, number, number]>(bw);
      const botSamples = new Array<[number, number, number]>(bw);

      for (let col = 0; col < bw; col++) {
        const pickColBg = (rowStart: number, rowEnd: number): [number, number, number] | null => {
          const cands: Array<[number, number, number, number]> = [];
          for (let rIdx = rowStart; rIdx < rowEnd; rIdx++) {
            if (rIdx < 0 || rIdx >= sh) continue;
            const i = (rIdx * bw + col) * 4;
            const lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
            if (lum >= inkCutoff) {
              cands.push([data[i], data[i + 1], data[i + 2], lum]);
            }
          }
          if (cands.length === 0) return null;
          cands.sort((a, b) => a[3] - b[3]);
          const m = cands[Math.floor(cands.length * 0.5)];
          return [m[0], m[1], m[2]];
        };
        const t = pickColBg(0, Math.max(1, topEndRow));
        const b = pickColBg(Math.min(sh - 1, botStartRow), sh);
        topSamples[col] = t || b || [255, 255, 255];
        botSamples[col] = b || t || [255, 255, 255];
      }

      const startPatchRow = Math.max(0, by - syTop);
      const endPatchRow = Math.min(sh, by - syTop + bh);
      const spanRows = Math.max(1, endPatchRow - startPatchRow);
      for (let row = startPatchRow; row < endPatchRow; row++) {
        const tRatio = (row - startPatchRow) / spanRows;
        for (let col = 0; col < bw; col++) {
          const topPx = topSamples[col];
          const botPx = botSamples[col];
          const idx = (row * bw + col) * 4;
          data[idx] = Math.round(topPx[0] + (botPx[0] - topPx[0]) * tRatio);
          data[idx + 1] = Math.round(topPx[1] + (botPx[1] - topPx[1]) * tRatio);
          data[idx + 2] = Math.round(topPx[2] + (botPx[2] - topPx[2]) * tRatio);
          data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, bx, syTop);
    } catch {
      // ignore canvas security or out-of-bounds failures cleanly
    }
  }
}

interface PdfEditorWorkspaceProps {
  pdfBytes: Uint8Array;
  fileName: string;
  initialTab?: EditorTab;
  initialMode?: EditorToolMode;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onExit: () => void;
  registerBackHandler?: (handler: (() => boolean) | null) => void;
}

const DEFAULT_SNAPSHOT: EditorSnapshot = {
  pages: [],
  textPatches: {},
  objects: [],
  watermark: {
    enabled: false,
    text: 'CONFIDENTIAL',
    fontSize: 48,
    color: '#2563EB',
    opacity: 0.22,
    rotation: 45,
  },
  pageNumbers: {
    enabled: false,
    position: 'bottom-center',
    startFrom: 1,
    format: 'page-of-total',
    fontSize: 11,
    color: '#475569',
  },
};

function samplePerimeterBgColor(
  canvas: HTMLCanvasElement,
  nx: number,
  ny: number,
  nw: number,
  nh: number
): string {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '#ffffff';
  const cw = canvas.width;
  const ch = canvas.height;
  const x = Math.max(0, Math.floor(nx * cw));
  const y = Math.max(0, Math.floor(ny * ch));
  const w = Math.max(2, Math.floor(nw * cw));
  const h = Math.max(2, Math.floor(nh * ch));

  const samples: Array<[number, number, number]> = [];
  const samplePoint = (px: number, py: number) => {
    const sx = Math.max(0, Math.min(cw - 1, px));
    const sy = Math.max(0, Math.min(ch - 1, py));
    const d = ctx.getImageData(sx, sy, 1, 1).data;
    samples.push([d[0], d[1], d[2]]);
  };

  for (let i = 0; i <= 6; i++) {
    const tx = x + Math.floor((w * i) / 6);
    const ty = y + Math.floor((h * i) / 6);
    samplePoint(tx, y - 3);
    samplePoint(tx, y + h + 3);
    samplePoint(x - 3, ty);
    samplePoint(x + w + 3, ty);
  }

  const med = (idx: 0 | 1 | 2) => {
    const arr = samples.map((s) => s[idx]).sort((a, b) => a - b);
    return arr[Math.floor(arr.length / 2)] ?? 255;
  };

  return (
    '#' +
    [med(0), med(1), med(2)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

/* -------------------------------------------------------------------------- */
/*  THUMBNAIL ITEM                                                            */
/* -------------------------------------------------------------------------- */
const PageThumbnail: React.FC<{
  mupdf: MupdfModule;
  mupdfDoc: MupdfType.PDFDocument;
  pageState: EditorPageState;
  displayIndex: number;
  totalPages: number;
  isActive: boolean;
  onSelect: () => void;
  onRotate: () => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}> = ({
  mupdf,
  mupdfDoc,
  pageState,
  displayIndex,
  totalPages,
  isActive,
  onSelect,
  onRotate,
  onDelete,
  onMoveUp,
  onMoveDown,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (cancelled || !canvasRef.current) return;
        renderMupdfDocPageToCanvas(
          mupdf,
          mupdfDoc,
          pageState.originalPageIndex,
          canvasRef.current,
          0.24,
          pageState.rotationDelta,
          1.5,
          600
        );
      } catch {
        // ignore thumbnail render race
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mupdf, mupdfDoc, pageState.originalPageIndex, pageState.rotationDelta]);

  return (
    <div
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onSelect();
      }}
      className={`group relative cursor-pointer rounded-xl border p-2 transition-all ${
        isActive
          ? 'border-[#2563EB] bg-blue-50/70 ring-2 ring-blue-500/30 dark:border-blue-500 dark:bg-blue-950/40'
          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/80 dark:hover:border-slate-600'
      }`}
    >
      <div className="flex justify-center overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-900">
        <canvas ref={canvasRef} className="max-w-full object-contain" />
      </div>

      <div className="mt-1.5 flex items-center justify-between px-0.5">
        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
          Page {displayIndex + 1}
        </span>

        <div
          className="flex items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            title="Move up"
            disabled={displayIndex === 0}
            onClick={onMoveUp}
            className="rounded p-0.5 text-slate-500 hover:bg-slate-200 disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-700"
          >
            <ArrowUp className="h-3 w-3" />
          </button>
          <button
            type="button"
            title="Move down"
            disabled={displayIndex === totalPages - 1}
            onClick={onMoveDown}
            className="rounded p-0.5 text-slate-500 hover:bg-slate-200 disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-700"
          >
            <ArrowDown className="h-3 w-3" />
          </button>
          <button
            type="button"
            title="Rotate 90°"
            onClick={onRotate}
            className="rounded p-0.5 text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-700"
          >
            <RotateCw className="h-3 w-3" />
          </button>
          {totalPages > 1 && (
            <button
              type="button"
              title="Delete page"
              onClick={onDelete}
              className="rounded p-0.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/60"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  EDITOR PAGE VIEW                                                          */
/* -------------------------------------------------------------------------- */
interface EditorPageViewProps {
  mupdf: MupdfModule;
  mupdfDoc: MupdfType.PDFDocument;
  workingBytes: Uint8Array;
  pageState: EditorPageState;
  displayPageNum: number;
  totalPages: number;
  zoom: number;
  toolMode: EditorToolMode;
  activeColor: string;
  activeFillColor: string;
  activeStrokeWidth: number;
  whiteoutAutoMatch: boolean;
  snapshot: EditorSnapshot;
  selectedObjectId: string | null;
  activeSpanId: string | null;
  onBecomeVisible: () => void;
  onSelectSpan: (span: DetectedTextSpan) => void;
  onCommitSpan: () => void;
  onUpdateTextPatch: (patch: TextEditPatch) => void;
  onSelectObject: (id: string | null) => void;
  onAddObject: (obj: EditorObject) => void;
  onUpdateObject: (id: string, updates: Partial<EditorObject>, recordHistory?: boolean) => void;
  onSetPageCrop: (crop: CropRect | undefined) => void;
  onOpenPhotoReplace: (frame: DetectedImageFrame, aspectRatio: number, bgColor: string) => void;
  registerPageRef: (el: HTMLDivElement | null) => void;
  ocrLang: AutoOcrLang;
  ocrCacheRef: React.MutableRefObject<Map<string, DetectedTextSpan[]>>;
  onOcrPageInfo?: (info: { pageIndex: number; running: boolean; count: number; isOcr: boolean }) => void;
  isPanMode?: boolean;
}

const EditorPageView: React.FC<EditorPageViewProps> = ({
  mupdf,
  mupdfDoc,
  workingBytes,
  pageState,
  displayPageNum,
  totalPages,
  zoom,
  toolMode,
  activeColor,
  activeFillColor,
  activeStrokeWidth,
  whiteoutAutoMatch,
  snapshot,
  selectedObjectId,
  activeSpanId,
  onBecomeVisible,
  onSelectSpan,
  onCommitSpan,
  onUpdateTextPatch,
  onSelectObject,
  onAddObject,
  onUpdateObject,
  onSetPageCrop,
  onOpenPhotoReplace,
  registerPageRef,
  ocrLang,
  ocrCacheRef,
  onOcrPageInfo,
  isPanMode = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const ocrScanningRef = ocrCacheRef;
  const onOcrPageInfoRef = useRef(onOcrPageInfo);
  onOcrPageInfoRef.current = onOcrPageInfo;
  const pageDimsRef = useRef<{ width: number; height: number }>({ width: 612, height: 792 });
  const lastRenderSigRef = useRef<string>('clean');
  const canvasMaskedSyncRef = useRef<boolean>(false);
  const lastNativeCountRef = useRef<number>(-1);
  const [canvasRenderSeq, setCanvasRenderSeq] = useState(0);
  const [ocrScanning, setOcrScanning] = useState(false);
  const [pageSize, setPageSize] = useState({ width: 612, height: 792 });
  const [detectedSpans, setDetectedSpans] = useState<DetectedTextSpan[]>([]);
  const [detectedImages, setDetectedImages] = useState<DetectedImageFrame[]>([]);
  const [selectedImageFrame, setSelectedImageFrame] = useState<DetectedImageFrame | null>(null);

  // Drawing / Dragging draft state
  const [draftRect, setDraftRect] = useState<{ x: number; y: number; w: number; h: number } | null>(
    null
  );
  const [draftLine, setDraftLine] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(
    null
  );
  const [draftPoints, setDraftPoints] = useState<Array<{ x: number; y: number }>>([]);
  const dragStartRef = useRef<{ nx: number; ny: number } | null>(null);

  // Moving/resizing placed objects
  const objInteractionRef = useRef<{
    id: string;
    kind: 'move' | 'resize';
    startX: number;
    startY: number;
    origNx: number;
    origNy: number;
    origNw: number;
    origNh: number;
  } | null>(null);

  useEffect(() => {
    void ensureBrowserPdfFontsLoaded();
  }, []);

  // Render underlying PDF canvas via C++ MuPDF WASM & extract native StructuredText spans + image bounds
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (cancelled || !canvasRef.current) return;
        const previewDpr = isNativeApp() ? 3.0 : 4.0;
        const previewMaxEdge = isNativeApp() ? 3000 : 3600;
        const dims = renderMupdfDocPageToCanvas(
          mupdf,
          mupdfDoc,
          pageState.originalPageIndex,
          canvasRef.current,
          1,
          pageState.rotationDelta,
          previewDpr,
          previewMaxEdge
        );
        if (cancelled) return;
        pageDimsRef.current = { width: dims.width, height: dims.height };
        lastRenderSigRef.current = 'clean';
        canvasMaskedSyncRef.current = false;
        setPageSize({ width: dims.width, height: dims.height });
        setCanvasRenderSeq((s) => s + 1);

        const { spans, images } = extractMupdfPageMetadata(
          mupdfDoc,
          pageState.originalPageIndex,
          pageState.rotationDelta,
          canvasRef.current,
          1,
          mupdf
        );
        if (!cancelled) {
          lastNativeCountRef.current = spans.length;
          setDetectedImages(images);
          if (spans.length > 0) {
            setDetectedSpans(spans);
            onOcrPageInfoRef.current?.({
              pageIndex: pageState.originalPageIndex,
              running: false,
              count: spans.length,
              isOcr: false,
            });
          } else {
            const cacheKey = `${pageState.originalPageIndex}:${pageState.rotationDelta}:${ocrLang}`;
            const cachedOcr = ocrScanningRef.current.get(cacheKey);
            if (cachedOcr) {
              setDetectedSpans(cachedOcr);
              onOcrPageInfoRef.current?.({
                pageIndex: pageState.originalPageIndex,
                running: false,
                count: cachedOcr.length,
                isOcr: true,
              });
            } else {
              setDetectedSpans([]);
            }
          }
        }
      } catch (err) {
        if (cancelled) return;
        console.error('MuPDF page render error:', err);
        void reportSystemError(
          'PDF Editor',
          err instanceof Error ? err.message : 'PDF page render failed',
          err instanceof Error ? err.stack : undefined
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mupdf, mupdfDoc, pageState.originalPageIndex, pageState.rotationDelta, ocrLang, ocrScanningRef]);

  // Immediately mask old glyph pixels on canvas the instant a text box enters edit mode (zero flash)
  useLayoutEffect(() => {
    if (canvasRenderSeq === 0 || !canvasRef.current || toolMode !== 'edit-text' || !activeSpanId) {
      return;
    }
    const targetSpan = detectedSpans.find((s) => s.id === activeSpanId);
    if (!targetSpan) return;
    maskSpanRegionOnCanvas(
      canvasRef.current,
      targetSpan,
      pageDimsRef.current.width,
      pageDimsRef.current.height
    );
    canvasMaskedSyncRef.current = true;
  }, [activeSpanId, toolMode, detectedSpans, canvasRenderSeq]);

  // Real-time C++ MuPDF content-stream preview rewriter: commits rewrites directly onto canvas & excises active edited run cleanly
  useEffect(() => {
    if (canvasRenderSeq === 0 || !canvasRef.current) return;

    const pagePatches = Object.values(snapshot.textPatches).filter(
      (p) => p.pageIndex === pageState.originalPageIndex
    );
    const activeSpanObj =
      activeSpanId && toolMode === 'edit-text'
        ? detectedSpans.find((s) => s.id === activeSpanId) || null
        : null;
    const activeOnThisPage = activeSpanObj ? activeSpanObj.id : null;

    const committedMods = pagePatches
      .filter(
        (p) =>
          p.spanId !== activeOnThisPage &&
          (p.deleted || p.newText !== p.originalText || Boolean(p.styleChanged))
      )
      .sort((a, b) => a.spanId.localeCompare(b.spanId));

    const nextSig =
      committedMods.length === 0 && !activeOnThisPage
        ? 'clean'
        : JSON.stringify({
            rot: pageState.rotationDelta,
            hide: activeOnThisPage,
            mods: committedMods.map((p) => [
              p.spanId,
              p.newText,
              p.deleted,
              p.fontSizePts,
              p.fontFamily,
              p.fontWeight,
              p.isBold,
              p.isItalic,
              p.textColor,
              p.bgColor,
              p.styleChanged,
            ]),
          });

    if (nextSig === lastRenderSigRef.current && !canvasMaskedSyncRef.current) {
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        if (!canvasRef.current) return;
        const previewDpr = isNativeApp() ? 3.0 : 4.0;
        const previewMaxEdge = isNativeApp() ? 3000 : 3600;
        if (nextSig === 'clean') {
          renderMupdfDocPageToCanvas(
            mupdf,
            mupdfDoc,
            pageState.originalPageIndex,
            canvasRef.current,
            1,
            pageState.rotationDelta,
            previewDpr,
            previewMaxEdge
          );
          if (!cancelled) {
            lastRenderSigRef.current = 'clean';
            canvasMaskedSyncRef.current = false;
          }
          return;
        }

        await renderEditedMupdfPageForPreview({
          pdfBytes: workingBytes,
          pageIndex: pageState.originalPageIndex,
          rotationDelta: pageState.rotationDelta,
          patches: pagePatches,
          activeHideSpanId: activeOnThisPage,
          activeHideSpan: activeSpanObj,
          canvas: canvasRef.current,
          scale: 1,
          renderDpr: previewDpr,
          maxBitmapEdge: previewMaxEdge,
        });
        if (!cancelled) {
          lastRenderSigRef.current = nextSig;
          canvasMaskedSyncRef.current = false;
        }
      } catch (err) {
        if (!cancelled) {
          console.error('MuPDF preview rewrite failed:', err);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    mupdf,
    mupdfDoc,
    workingBytes,
    pageState.originalPageIndex,
    pageState.rotationDelta,
    snapshot.textPatches,
    activeSpanId,
    toolMode,
    detectedSpans,
    canvasRenderSeq,
  ]);

  // Auto-OCR fallback for flattened "Print-to-PDF" & scanned image-only PDFs (runs once per page+lang cleanly)
  useEffect(() => {
    if (toolMode !== 'edit-text') return;
    if (canvasRenderSeq === 0 || lastNativeCountRef.current !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const cacheKey = `${pageState.originalPageIndex}:${pageState.rotationDelta}:${ocrLang}`;
    const existing = ocrScanningRef.current.get(cacheKey);
    if (existing) {
      setDetectedSpans(existing);
      onOcrPageInfoRef.current?.({
        pageIndex: pageState.originalPageIndex,
        running: false,
        count: existing.length,
        isOcr: true,
      });
      return;
    }

    let cancelled = false;
    setOcrScanning(true);
    onOcrPageInfoRef.current?.({
      pageIndex: pageState.originalPageIndex,
      running: true,
      count: 0,
      isOcr: true,
    });

    (async () => {
      try {
        const { extractOcrEditableTextSpans } = await import('../utils/ocrTextDetection');
        if (cancelled) return;
        const dims = pageDimsRef.current;
        const ocrSpans = await extractOcrEditableTextSpans({
          pageIndex: pageState.originalPageIndex,
          rotationDelta: pageState.rotationDelta,
          displayCanvas: canvas,
          displayWidthCss: dims.width,
          displayHeightCss: dims.height,
          pageHeightPts: dims.height,
          renderToOcrCanvas: async (targetCanvas, maxEdge) => {
            const d = renderMupdfDocPageToCanvas(
              mupdf,
              mupdfDoc,
              pageState.originalPageIndex,
              targetCanvas,
              1,
              pageState.rotationDelta,
              3.0,
              maxEdge
            );
            return { widthPts: d.width, heightPts: d.height };
          },
          lang: ocrLang,
        });
        if (!cancelled) {
          ocrScanningRef.current.set(cacheKey, ocrSpans);
          setDetectedSpans(ocrSpans);
          onOcrPageInfoRef.current?.({
            pageIndex: pageState.originalPageIndex,
            running: false,
            count: ocrSpans.length,
            isOcr: true,
          });
        }
      } catch (err) {
        if (!cancelled) {
          onOcrPageInfoRef.current?.({
            pageIndex: pageState.originalPageIndex,
            running: false,
            count: 0,
            isOcr: true,
          });
          void reportSystemError(
            'PDF Editor Auto-OCR',
            err instanceof Error ? err.message : 'Auto-OCR failed',
            err instanceof Error ? err.stack : undefined
          );
        }
      } finally {
        if (!cancelled) setOcrScanning(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mupdf, mupdfDoc, pageState.originalPageIndex, pageState.rotationDelta, toolMode, ocrLang, canvasRenderSeq, ocrScanningRef]);

  const getNormCoords = (clientX: number, clientY: number) => {
    const el = overlayRef.current;
    if (!el) return { nx: 0, ny: 0 };
    const rect = el.getBoundingClientRect();
    return {
      nx: Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width))),
      ny: Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const handleOverlayPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    onBecomeVisible();
    if (e.target !== overlayRef.current) return;

    onSelectObject(null);
    const { nx, ny } = getNormCoords(e.clientX, e.clientY);

    if (toolMode === 'add-text') {
      const id = `obj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newObj: EditorObject = {
        id,
        type: 'text',
        pageIndex: pageState.originalPageIndex,
        nx: Math.min(0.75, nx),
        ny: Math.min(0.9, ny),
        nw: 0.28,
        nh: 0.05,
        text: 'New text',
        fontSizePts: 14,
        fontFamily: 'helvetica',
        isBold: false,
        isItalic: false,
        color: activeColor,
      };
      onAddObject(newObj);
      onSelectObject(id);
      return;
    }

    if (
      toolMode === 'draw' ||
      toolMode === 'highlight' ||
      toolMode === 'rect' ||
      toolMode === 'circle' ||
      toolMode === 'line' ||
      toolMode === 'whiteout' ||
      toolMode === 'redact' ||
      toolMode === 'crop' ||
      toolMode === 'replace-image'
    ) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStartRef.current = { nx, ny };
      if (toolMode === 'draw') {
        setDraftPoints([{ x: nx, y: ny }]);
      } else if (toolMode === 'line') {
        setDraftLine({ x1: nx, y1: ny, x2: nx, y2: ny });
      } else {
        setDraftRect({ x: nx, y: ny, w: 0, h: 0 });
      }
    }
  };

  const handleOverlayPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    // Handle dragging/resizing an existing object
    if (objInteractionRef.current) {
      const inter = objInteractionRef.current;
      const { nx, ny } = getNormCoords(e.clientX, e.clientY);
      const dx = nx - inter.startX;
      const dy = ny - inter.startY;
      if (inter.kind === 'move') {
        onUpdateObject(
          inter.id,
          {
            nx: Math.max(0, Math.min(1 - inter.origNw, inter.origNx + dx)),
            ny: Math.max(0, Math.min(1 - inter.origNh, inter.origNy + dy)),
          },
          false
        );
      } else {
        onUpdateObject(
          inter.id,
          {
            nw: Math.max(0.03, Math.min(1 - inter.origNx, inter.origNw + dx)),
            nh: Math.max(0.02, Math.min(1 - inter.origNy, inter.origNh + dy)),
          },
          false
        );
      }
      return;
    }

    if (!dragStartRef.current) return;
    const { nx, ny } = getNormCoords(e.clientX, e.clientY);
    const start = dragStartRef.current;

    if (toolMode === 'draw') {
      setDraftPoints((prev) => [...prev, { x: nx, y: ny }]);
    } else if (toolMode === 'line') {
      setDraftLine({ x1: start.nx, y1: start.ny, x2: nx, y2: ny });
    } else {
      setDraftRect({
        x: Math.min(start.nx, nx),
        y: Math.min(start.ny, ny),
        w: Math.abs(nx - start.nx),
        h: Math.abs(ny - start.ny),
      });
    }
  };

  const handleOverlayPointerUp = () => {
    if (objInteractionRef.current) {
      objInteractionRef.current = null;
      return;
    }

    if (!dragStartRef.current) return;
    dragStartRef.current = null;

    if (toolMode === 'draw' && draftPoints.length > 1) {
      const xs = draftPoints.map((p) => p.x);
      const ys = draftPoints.map((p) => p.y);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      const maxX = Math.max(...xs);
      const maxY = Math.max(...ys);

      onAddObject({
        id: `obj-${Date.now()}`,
        type: 'draw',
        pageIndex: pageState.originalPageIndex,
        nx: minX,
        ny: minY,
        nw: Math.max(0.01, maxX - minX),
        nh: Math.max(0.01, maxY - minY),
        points: draftPoints,
        color: activeColor,
        strokeWidth: activeStrokeWidth,
      });
      setDraftPoints([]);
      return;
    }

    if (toolMode === 'line' && draftLine) {
      const len = Math.hypot(draftLine.x2 - draftLine.x1, draftLine.y2 - draftLine.y1);
      if (len > 0.01) {
        onAddObject({
          id: `obj-${Date.now()}`,
          type: 'line',
          pageIndex: pageState.originalPageIndex,
          nx: Math.min(draftLine.x1, draftLine.x2),
          ny: Math.min(draftLine.y1, draftLine.y2),
          nw: Math.abs(draftLine.x2 - draftLine.x1),
          nh: Math.abs(draftLine.y2 - draftLine.y1),
          x1: draftLine.x1,
          y1: draftLine.y1,
          x2: draftLine.x2,
          y2: draftLine.y2,
          color: activeColor,
          strokeWidth: activeStrokeWidth,
        });
      }
      setDraftLine(null);
      return;
    }

    if (draftRect && draftRect.w > 0.01 && draftRect.h > 0.008) {
      if (toolMode === 'replace-image') {
        setSelectedImageFrame({
          id: `custom-img-${Date.now()}`,
          pageIndex: pageState.originalPageIndex,
          nx: draftRect.x,
          ny: draftRect.y,
          nw: draftRect.w,
          nh: draftRect.h,
        });
        setDraftRect(null);
        return;
      }
      if (toolMode === 'crop') {
        onSetPageCrop({
          left: Math.min(0.45, draftRect.x),
          top: Math.min(0.45, draftRect.y),
          right: Math.min(0.45, Math.max(0, 1 - (draftRect.x + draftRect.w))),
          bottom: Math.min(0.45, Math.max(0, 1 - (draftRect.y + draftRect.h))),
        });
        setDraftRect(null);
        return;
      }

      let fillColor = activeFillColor;
      if (toolMode === 'whiteout') {
        fillColor =
          whiteoutAutoMatch && canvasRef.current
            ? samplePerimeterBgColor(
                canvasRef.current,
                draftRect.x,
                draftRect.y,
                draftRect.w,
                draftRect.h
              )
            : '#ffffff';
      } else if (toolMode === 'highlight') {
        fillColor = activeColor === '#2563EB' || activeColor === '#0F172A' ? '#FDE047' : activeColor;
      }

      const id = `obj-${Date.now()}`;
      onAddObject({
        id,
        type: toolMode as EditorObject['type'],
        pageIndex: pageState.originalPageIndex,
        nx: draftRect.x,
        ny: draftRect.y,
        nw: draftRect.w,
        nh: draftRect.h,
        color: activeColor,
        fillColor,
        strokeWidth: activeStrokeWidth,
        opacity: toolMode === 'highlight' ? 0.38 : 1,
      });
      onSelectObject(id);
    }

    setDraftRect(null);
    setDraftPoints([]);
    setDraftLine(null);
  };

  const pageObjects = snapshot.objects.filter(
    (o) => o.pageIndex === pageState.originalPageIndex
  );

  const cursorClass = isPanMode
    ? 'cursor-grab active:cursor-grabbing'
    : toolMode === 'edit-text'
      ? 'cursor-text'
      : toolMode === 'select'
        ? zoom > 1.02
          ? 'cursor-grab active:cursor-grabbing'
          : 'cursor-default'
        : 'cursor-crosshair';

  return (
    <div
      ref={registerPageRef}
      onClick={onBecomeVisible}
      className="relative mx-auto my-2.5 overflow-hidden rounded-lg bg-white shadow-xl ring-1 ring-slate-300/80 md:my-5 dark:ring-slate-700"
      style={{
        width: Math.max(1, Math.round(pageSize.width * zoom)),
        height: Math.max(1, Math.round(pageSize.height * zoom)),
      }}
    >
      <div
        style={{
          width: pageSize.width,
          height: pageSize.height,
          transform: `scale(${zoom})`,
          transformOrigin: 'top left',
          willChange: 'transform',
        }}
        className="relative"
      >
        {/* Underlying PDF Canvas */}
        <canvas ref={canvasRef} className="block" />

      {ocrScanning && (
        <div className="pointer-events-none absolute right-3 top-3 z-40 inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-white/95 px-3 py-1 text-[11px] font-bold text-[#2563EB] shadow-md">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>Detecting editable text (Auto-OCR)...</span>
        </div>
      )}

      {/* Cleaned Scan Background Layer (underneath text patches & objects) */}
      {pageObjects
        .filter((o) => o.id.startsWith('clean-bg-') && o.imageDataUrl)
        .map((bg) => (
          <img
            key={bg.id}
            src={bg.imageDataUrl}
            alt=""
            className="pointer-events-none absolute inset-0 h-full w-full object-fill select-none"
          />
        ))}

      {/* Patched / Inline Editable Text Layer */}
      <div className="pointer-events-none absolute inset-0">
        {detectedSpans.map((span) => {
          const patch = snapshot.textPatches[span.id];
          const isEditingThis = toolMode === 'edit-text' && activeSpanId === span.id;
          const spanWeight = resolveFontWeight(span.isBold, span.fontWeight);
          const patchWeight = patch
            ? resolveFontWeight(patch.isBold, patch.fontWeight)
            : spanWeight;
          const isModified = Boolean(
            patch &&
              (patch.deleted ||
                patch.newText !== span.str ||
                patch.fontSizePts !== span.fontSizePts ||
                patch.fontFamily !== span.fontFamily ||
                patchWeight !== spanWeight ||
                patch.isBold !== span.isBold ||
                patch.isItalic !== span.isItalic ||
                patch.textColor !== span.textColor)
          );
          const displayText = patch ? patch.newText : span.str;
          const textColor = patch ? patch.textColor : span.textColor;
          const fontSizePx = patch ? patch.fontSizePts : span.fontSizePts;
          const fontFamily = patch ? patch.fontFamily : span.fontFamily;
          const fontWeight = patchWeight;
          const isBold = fontWeight === 700 || (patch ? patch.isBold : span.isBold);
          const isItalic = patch ? patch.isItalic : span.isItalic;
          const isDevanagariLine = containsDevanagari(displayText);
          const letterSpacingEm = isDevanagariLine
            ? 0
            : (patch?.letterSpacingEm ?? span.letterSpacingEm ?? 0);

          const cssFontFamily =
            fontFamily === 'times'
              ? 'Georgia, "Times New Roman", "Noto Serif", "Noto Sans Devanagari", "Nirmala UI", "Mangal", serif'
              : fontFamily === 'courier'
                ? '"Courier New", "Noto Sans Mono", "Noto Sans Devanagari", monospace'
                : '"Noto Sans", Inter, Helvetica, Arial, "Noto Sans Devanagari", "Nirmala UI", "Mangal", sans-serif';

          const showAsClickable = toolMode === 'edit-text';

          // Leave untouched text 100% untouched (never overlay/split Hindi or English lines)
          if (!isModified && !showAsClickable && !isEditingThis) {
            return null;
          }

          // When committed (!isEditingThis), apply surgical diff so untouched prefix words
          // stay pixel-identical on the underlying PDF canvas
          const surgical =
            isModified && !isEditingThis && !patch?.deleted
              ? computeSurgicalTextDiff({
                  originalText: span.str,
                  newText: displayText,
                  fontSizePts: fontSizePx,
                  fontFamily,
                  fontWeight,
                  isBold,
                  isItalic,
                  srcCanvas: canvasRef.current,
                  nx: span.nx,
                  ny: span.ny,
                  nw: span.nw,
                  nh: span.nh,
                })
              : null;

          const useSurgicalSlice = Boolean(surgical && surgical.prefixLen > 0);
          const effectiveNx = useSurgicalSlice
            ? span.nx + span.nw * surgical!.splitRatio
            : span.nx;
          const effectiveNw = useSurgicalSlice
            ? Math.max(0.002, span.nw * (1 - surgical!.splitRatio))
            : span.nw;
          const renderedDisplayText = useSurgicalSlice ? surgical!.newTailText : displayText;

          const trueFontSizePx = Math.max(5, fontSizePx);
          const baselineRatio = patch?.baselineOffsetRatio ?? span.baselineOffsetRatio ?? 0.82;
          const spanHeightPx = Math.max(6, span.nh * pageSize.height);
          const line0HeightPx =
            span.isParagraph && span.paragraphLines && span.paragraphLines.length > 0
              ? Math.max(6, span.paragraphLines[0].nh * pageSize.height)
              : spanHeightPx;
          const exactBaselineLocalPx = line0HeightPx * baselineRatio;
          const cssBaselineOffsetPx = getCssTextBaselineFromTopPx(
            trueFontSizePx,
            cssFontFamily,
            fontWeight,
            isItalic
          );
          const textTopOffsetPx = Number((exactBaselineLocalPx - cssBaselineOffsetPx).toFixed(2));
          const originalWidthPx = Math.max(
            useSurgicalSlice ? 4 : 10,
            Math.ceil(effectiveNw * pageSize.width)
          );
          const measuredInlineTextPx = measureInlineTextWidthPx(
            renderedDisplayText || ' ',
            trueFontSizePx,
            cssFontFamily,
            fontWeight,
            isItalic,
            letterSpacingEm
          );
          const maxColWidthPx =
            span.maxWidthPts && span.maxWidthPts > 20
              ? Math.ceil(Math.max(originalWidthPx, span.maxWidthPts))
              : null;
          const useWrappedParagraphBox = Boolean(
            span.isParagraph || (maxColWidthPx !== null && measuredInlineTextPx > maxColWidthPx * 0.94)
          );
          const lockedColWidthPx = maxColWidthPx ?? originalWidthPx;
          const inlineInputWidthPx = useWrappedParagraphBox
            ? lockedColWidthPx
            : Math.ceil(Math.max(originalWidthPx, measuredInlineTextPx + 6));
          const paraLineHeightRatio = patch?.lineHeightRatio ?? span.lineHeightRatio ?? 1.24;
          const textareaTopOffsetPx = Number(
            (textTopOffsetPx - (paraLineHeightRatio - 1) * trueFontSizePx * 0.5 - 2).toFixed(2)
          );
          const opaqueEditBg = '#ffffff';
          const activeTextColor = '#111111';

          return (
            <div
              key={span.id}
              onClick={(e) => {
                if (toolMode !== 'edit-text' || isPanMode) return;
                e.stopPropagation();
                onBecomeVisible();
                onSelectObject(null);
                onSelectSpan(span);
              }}
              style={{
                left: `${effectiveNx * 100}%`,
                top: `${span.ny * 100}%`,
                minWidth: `${originalWidthPx}px`,
                width:
                  useWrappedParagraphBox
                    ? `${lockedColWidthPx}px`
                    : isModified || isEditingThis
                      ? `${Math.max(originalWidthPx, inlineInputWidthPx)}px`
                      : `${originalWidthPx}px`,
                maxWidth: useWrappedParagraphBox ? `${lockedColWidthPx}px` : 'none',
                overflow: 'visible',
                minHeight: `${spanHeightPx}px`,
                fontSize: `${trueFontSizePx}px`,
                lineHeight: 1,
                padding: 0,
                backgroundColor: 'transparent',
              }}
              className={`absolute leading-none ${
                showAsClickable && !isPanMode ? 'pointer-events-auto cursor-text' : 'pointer-events-none'
              } ${
                isEditingThis
                  ? 'z-30'
                  : isModified
                    ? 'z-20 rounded hover:bg-blue-500/10 hover:ring-1 hover:ring-blue-500/60'
                    : showAsClickable && !isPanMode
                      ? 'z-10 rounded hover:bg-blue-500/10 hover:ring-1 hover:ring-blue-500/60'
                      : 'z-10'
              }`}
            >
              {isEditingThis ? (
                useWrappedParagraphBox ? (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                    style={{
                      top: `${textareaTopOffsetPx}px`,
                      left: '0px',
                      width: `${lockedColWidthPx}px`,
                      maxWidth: `${lockedColWidthPx}px`,
                      padding: 0,
                      margin: 0,
                    }}
                    className="relative z-20"
                  >
                    <textarea
                      autoFocus
                      ref={(el) => {
                        if (!el) return;
                        el.style.height = 'auto';
                        el.style.height = `${Math.max(spanHeightPx, el.scrollHeight)}px`;
                      }}
                      value={patch ? patch.newText : span.str}
                      rows={Math.max(2, (patch ? patch.newText : span.str).split('\n').length)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
                          e.preventDefault();
                          onCommitSpan();
                        }
                      }}
                      onInput={(e) => {
                        const el = e.currentTarget;
                        el.style.height = 'auto';
                        el.style.height = `${Math.max(spanHeightPx, el.scrollHeight)}px`;
                      }}
                      onChange={(e) => {
                        const base: TextEditPatch = patch ?? {
                          id: span.id,
                          spanId: span.id,
                          pageIndex: span.pageIndex,
                          nx: span.nx,
                          ny: span.ny,
                          nw: span.nw,
                          nh: span.nh,
                          originalText: span.str,
                          newText: span.str,
                          fontSizePts: span.fontSizePts,
                          fontFamily: span.fontFamily,
                          fontWeight: spanWeight,
                          isBold: span.isBold,
                          isItalic: span.isItalic,
                          textColor: span.textColor,
                          bgColor: span.bgColor,
                          baselineOffsetRatio: span.baselineOffsetRatio,
                          letterSpacingEm: span.letterSpacingEm,
                          lineHeightRatio: span.lineHeightRatio,
                          deleted: false,
                          isOcrSpan: span.isOcrSpan,
                          mupdfFontName: span.mupdfFontName,
                          dirX: span.dirX,
                          dirY: span.dirY,
                          baselineOriginX: span.baselineOriginX,
                          baselineOriginY: span.baselineOriginY,
                          charBoxes: span.charBoxes,
                          isParagraph: span.isParagraph,
                          maxWidthPts: span.maxWidthPts,
                          lineHeightPts: span.lineHeightPts,
                          paragraphLines: span.paragraphLines,
                        };
                        onUpdateTextPatch({
                          ...base,
                          newText: e.target.value,
                          deleted: e.target.value.trim().length === 0,
                        });
                      }}
                      style={{
                        fontFamily: cssFontFamily,
                        fontSize: `${trueFontSizePx}px`,
                        fontWeight,
                        fontStyle: isItalic ? 'italic' : 'normal',
                        letterSpacing: letterSpacingEm ? `${letterSpacingEm}em` : 'normal',
                        lineHeight: paraLineHeightRatio,
                        color: activeTextColor,
                        WebkitTextFillColor: activeTextColor,
                        caretColor: '#2563EB',
                        opacity: 1,
                        padding: '1px 3px',
                        margin: 0,
                        border: '1px solid #2563EB',
                        borderRadius: '3px',
                        boxSizing: 'border-box',
                        background: opaqueEditBg,
                        backgroundColor: opaqueEditBg,
                        width: `${lockedColWidthPx}px`,
                        maxWidth: `${lockedColWidthPx}px`,
                        minHeight: `${spanHeightPx + 4}px`,
                        whiteSpace: 'pre-wrap',
                        overflowWrap: 'break-word',
                        wordBreak: 'break-word',
                        overflow: 'hidden',
                        resize: 'none',
                      }}
                      className="block w-full appearance-none rounded-[3px] bg-white text-[#111111] shadow-sm outline-none"
                    />
                    <div className="mt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCommitSpan();
                        }}
                        className="inline-flex items-center gap-0.5 rounded bg-[#2563EB] px-1.5 py-0.5 text-[10px] font-bold text-white shadow hover:bg-[#1D4ED8]"
                      >
                        <Check className="h-2.5 w-2.5" />
                        <span>Done</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                    style={{
                      top: `${textTopOffsetPx - 1}px`,
                      left: '0px',
                      minWidth: `${originalWidthPx}px`,
                      width: 'max-content',
                      maxWidth: 'none',
                      overflow: 'visible',
                      fontSize: `${trueFontSizePx}px`,
                      lineHeight: 1,
                      height: `${trueFontSizePx + 2}px`,
                      padding: 0,
                      margin: 0,
                    }}
                    className="relative z-10 grid w-max grid-cols-1 grid-rows-1 items-start bg-transparent"
                  >
                    {/* Hidden auto-sizer guarantees zero clipping as user types without shifting alignment */}
                    <span
                      aria-hidden="true"
                      style={{
                        fontFamily: cssFontFamily,
                        fontSize: `${trueFontSizePx}px`,
                        fontWeight,
                        fontStyle: isItalic ? 'italic' : 'normal',
                        letterSpacing: letterSpacingEm ? `${letterSpacingEm}em` : 'normal',
                        lineHeight: 1,
                        height: `${trueFontSizePx + 2}px`,
                        padding: '0 4px',
                        margin: 0,
                      }}
                      className="invisible col-start-1 row-start-1 whitespace-pre"
                    >
                      {(patch ? patch.newText : span.str) || ' '}
                    </span>
                    <input
                      type="text"
                      enterKeyHint="done"
                      autoFocus
                      value={patch ? patch.newText : span.str}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === 'Escape') {
                          e.preventDefault();
                          onCommitSpan();
                        }
                      }}
                      onChange={(e) => {
                        const base: TextEditPatch = patch ?? {
                          id: span.id,
                          spanId: span.id,
                          pageIndex: span.pageIndex,
                          nx: span.nx,
                          ny: span.ny,
                          nw: span.nw,
                          nh: span.nh,
                          originalText: span.str,
                          newText: span.str,
                          fontSizePts: span.fontSizePts,
                          fontFamily: span.fontFamily,
                          fontWeight: spanWeight,
                          isBold: span.isBold,
                          isItalic: span.isItalic,
                          textColor: span.textColor,
                          bgColor: span.bgColor,
                          baselineOffsetRatio: span.baselineOffsetRatio,
                          letterSpacingEm: span.letterSpacingEm,
                          lineHeightRatio: span.lineHeightRatio,
                          deleted: false,
                          isOcrSpan: span.isOcrSpan,
                          mupdfFontName: span.mupdfFontName,
                          dirX: span.dirX,
                          dirY: span.dirY,
                          baselineOriginX: span.baselineOriginX,
                          baselineOriginY: span.baselineOriginY,
                          charBoxes: span.charBoxes,
                          isParagraph: span.isParagraph,
                          maxWidthPts: span.maxWidthPts,
                          lineHeightPts: span.lineHeightPts,
                          paragraphLines: span.paragraphLines,
                        };
                        onUpdateTextPatch({
                          ...base,
                          newText: e.target.value,
                          deleted: e.target.value.trim().length === 0,
                        });
                      }}
                      size={Math.max(1, renderedDisplayText.length)}
                      style={{
                        fontFamily: cssFontFamily,
                        fontSize: `${trueFontSizePx}px`,
                        fontWeight,
                        fontStyle: isItalic ? 'italic' : 'normal',
                        letterSpacing: letterSpacingEm ? `${letterSpacingEm}em` : 'normal',
                        lineHeight: 1,
                        height: `${trueFontSizePx + 2}px`,
                        color: activeTextColor,
                        WebkitTextFillColor: activeTextColor,
                        caretColor: '#2563EB',
                        opacity: 1,
                        padding: '0 3px',
                        margin: '0 0 0 -1px',
                        border: '1px solid #2563EB',
                        borderRadius: '2px',
                        boxSizing: 'border-box',
                        background: opaqueEditBg,
                        backgroundColor: opaqueEditBg,
                        minWidth: `${originalWidthPx + 2}px`,
                        width: `${inlineInputWidthPx + 4}px`,
                        maxWidth: 'none',
                      }}
                      className="col-start-1 row-start-1 m-0 appearance-none rounded-[2px] bg-white text-[#111111] shadow-sm outline-none"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCommitSpan();
                      }}
                      className="pointer-events-auto absolute left-0 top-full z-40 mt-1 inline-flex items-center gap-0.5 rounded bg-[#2563EB] px-1.5 py-0.5 text-[10px] font-bold text-white shadow hover:bg-[#1D4ED8]"
                    >
                      <Check className="h-2.5 w-2.5" />
                      <span>Done</span>
                    </button>
                  </div>
                )
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Main Interactive Overlay for Drawing, Shapes, Text, Signatures, Images */}
      <div
        ref={overlayRef}
        data-pan-surface="true"
        onPointerDown={handleOverlayPointerDown}
        onPointerMove={handleOverlayPointerMove}
        onPointerUp={handleOverlayPointerUp}
        className={`absolute inset-0 ${
          isPanMode
            ? 'pointer-events-none'
            : toolMode === 'edit-text'
              ? 'pointer-events-none'
              : 'pointer-events-auto'
        } ${cursorClass}`}
      >
        {/* Existing Vector Freehand & Line SVG layer */}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          {pageObjects
            .filter((o) => o.type === 'draw' && o.points && o.points.length > 1)
            .map((o) => (
              <polyline
                key={o.id}
                fill="none"
                stroke={o.color || '#2563EB'}
                strokeWidth={(o.strokeWidth || 2.5) * 0.25}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={o.points!.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
              />
            ))}

          {pageObjects
            .filter((o) => o.type === 'line' && o.x1 !== undefined)
            .map((o) => (
              <line
                key={o.id}
                x1={(o.x1 || 0) * 100}
                y1={(o.y1 || 0) * 100}
                x2={(o.x2 || 0) * 100}
                y2={(o.y2 || 0) * 100}
                stroke={o.color || '#2563EB'}
                strokeWidth={(o.strokeWidth || 2.5) * 0.25}
                strokeLinecap="round"
              />
            ))}

          {/* Live drafts */}
          {draftPoints.length > 1 && (
            <polyline
              fill="none"
              stroke={activeColor}
              strokeWidth={activeStrokeWidth * 0.25}
              strokeLinecap="round"
              strokeLinejoin="round"
              points={draftPoints.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
            />
          )}
          {draftLine && (
            <line
              x1={draftLine.x1 * 100}
              y1={draftLine.y1 * 100}
              x2={draftLine.x2 * 100}
              y2={draftLine.y2 * 100}
              stroke={activeColor}
              strokeWidth={activeStrokeWidth * 0.25}
              strokeLinecap="round"
            />
          )}
        </svg>

        {/* Box / Text / Image / Highlight / Whiteout / Redact Objects */}
        {pageObjects
          .filter((o) => o.type !== 'draw' && o.type !== 'line' && !o.id.startsWith('clean-bg-'))
          .map((obj) => {
            const isSelected = selectedObjectId === obj.id;
            return (
              <div
                key={obj.id}
                onPointerDown={(e) => {
                  if (toolMode !== 'select' && toolMode !== 'add-text') return;
                  e.stopPropagation();
                  onSelectObject(obj.id);
                  const { nx, ny } = getNormCoords(e.clientX, e.clientY);
                  objInteractionRef.current = {
                    id: obj.id,
                    kind: 'move',
                    startX: nx,
                    startY: ny,
                    origNx: obj.nx,
                    origNy: obj.ny,
                    origNw: obj.nw,
                    origNh: obj.nh,
                  };
                }}
                style={{
                  left: `${obj.nx * 100}%`,
                  top: `${obj.ny * 100}%`,
                  width: `${obj.nw * 100}%`,
                  height: `${obj.nh * 100}%`,
                }}
                className={`pointer-events-auto absolute ${
                  toolMode === 'select' ? 'cursor-move' : ''
                } ${isSelected ? 'z-30 ring-2 ring-[#2563EB]' : 'z-10'}`}
              >
                {obj.type === 'whiteout' && (
                  <div
                    className="h-full w-full"
                    style={{ backgroundColor: obj.fillColor || '#ffffff' }}
                  />
                )}
                {obj.type === 'redact' && <div className="h-full w-full bg-black" />}
                {obj.type === 'highlight' && (
                  <div
                    className="h-full w-full"
                    style={{
                      backgroundColor: obj.fillColor || '#FDE047',
                      opacity: obj.opacity ?? 0.38,
                    }}
                  />
                )}
                {obj.type === 'rect' && (
                  <div
                    className="h-full w-full"
                    style={{
                      border: `${obj.strokeWidth ?? 2}px solid ${obj.color || '#2563EB'}`,
                      backgroundColor:
                        obj.fillColor && obj.fillColor !== 'transparent'
                          ? obj.fillColor
                          : 'transparent',
                      opacity:
                        obj.fillColor && obj.fillColor !== 'transparent' ? 0.85 : 1,
                    }}
                  />
                )}
                {obj.type === 'circle' && (
                  <div
                    className="h-full w-full rounded-full"
                    style={{
                      border: `${obj.strokeWidth ?? 2}px solid ${obj.color || '#2563EB'}`,
                      backgroundColor:
                        obj.fillColor && obj.fillColor !== 'transparent'
                          ? obj.fillColor
                          : 'transparent',
                    }}
                  />
                )}
                {obj.type === 'image' && obj.imageDataUrl && (
                  <img
                    src={obj.imageDataUrl}
                    alt="Inserted PDF object"
                    draggable={false}
                    style={obj.isSignature ? { mixBlendMode: 'multiply' } : undefined}
                    className="h-full w-full object-contain select-none"
                  />
                )}
                {obj.type === 'text' && (
                  <textarea
                    value={obj.text || ''}
                    onChange={(e) => onUpdateObject(obj.id, { text: e.target.value }, false)}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectObject(obj.id);
                    }}
                    style={{
                      fontFamily:
                        obj.fontFamily === 'times'
                          ? 'Georgia, "Times New Roman", "Noto Sans Devanagari", "Nirmala UI", serif'
                          : obj.fontFamily === 'courier'
                            ? '"Courier New", "Noto Sans Mono", "Noto Sans Devanagari", monospace'
                            : 'Inter, Helvetica, Arial, "Noto Sans Devanagari", "Nirmala UI", sans-serif',
                      fontSize: `${obj.fontSizePts || 14}px`,
                      fontWeight: obj.isBold ? 700 : 400,
                      fontStyle: obj.isItalic ? 'italic' : 'normal',
                      color: obj.color || '#111827',
                    }}
                    className="h-full w-full resize-none bg-transparent p-0.5 leading-tight outline-none"
                  />
                )}

                {isSelected && (
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const { nx, ny } = getNormCoords(e.clientX, e.clientY);
                      objInteractionRef.current = {
                        id: obj.id,
                        kind: 'resize',
                        startX: nx,
                        startY: ny,
                        origNx: obj.nx,
                        origNy: obj.ny,
                        origNw: obj.nw,
                        origNh: obj.nh,
                      };
                    }}
                    className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-[#2563EB] shadow"
                  />
                )}
              </div>
            );
          })}

        {/* Live Dragging Rect Preview */}
        {draftRect && (
          <div
            style={{
              left: `${draftRect.x * 100}%`,
              top: `${draftRect.y * 100}%`,
              width: `${draftRect.w * 100}%`,
              height: `${draftRect.h * 100}%`,
            }}
            className={`pointer-events-none absolute border-2 border-dashed ${
              toolMode === 'redact'
                ? 'border-black bg-black/75'
                : toolMode === 'crop'
                  ? 'border-blue-600 bg-blue-500/10'
                  : 'border-[#2563EB] bg-blue-500/15'
            }`}
          />
        )}

        {/* Active Page Crop Preview */}
        {pageState.crop && (
          <div
            style={{
              left: `${pageState.crop.left * 100}%`,
              top: `${pageState.crop.top * 100}%`,
              right: `${pageState.crop.right * 100}%`,
              bottom: `${pageState.crop.bottom * 100}%`,
            }}
            className="pointer-events-none absolute border-2 border-dashed border-emerald-500 shadow-[0_0_0_9999px_rgba(15,23,42,0.28)]"
          />
        )}

        {/* Detected Embedded Image Frames & Custom Photo Replace Frame */}
        {toolMode === 'replace-image' && (
          <>
            {detectedImages.map((frame) => {
              const isSelected = selectedImageFrame?.id === frame.id;
              return (
                <div
                  key={frame.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSelectedImageFrame(frame);
                  }}
                  style={{
                    left: `${frame.nx * 100}%`,
                    top: `${frame.ny * 100}%`,
                    width: `${frame.nw * 100}%`,
                    height: `${frame.nh * 100}%`,
                  }}
                  className={`pointer-events-auto absolute cursor-pointer transition-all ${
                    isSelected
                      ? 'z-30 ring-2 ring-[#2563EB] bg-blue-500/10'
                      : 'z-20 border-2 border-dashed border-blue-400/80 hover:border-[#2563EB] hover:bg-blue-500/10'
                  }`}
                >
                  {isSelected && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        const aspect = (frame.nw * pageSize.width) / Math.max(1, frame.nh * pageSize.height);
                        const bg = canvasRef.current
                          ? samplePerimeterBgColor(canvasRef.current, frame.nx, frame.ny, frame.nw, frame.nh)
                          : '#ffffff';
                        onOpenPhotoReplace(frame, aspect, bg);
                      }}
                      className="absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#2563EB] px-3.5 py-1.5 text-xs font-bold text-white shadow-lg hover:bg-[#1D4ED8]"
                    >
                      Replace Photo
                    </button>
                  )}
                </div>
              );
            })}

            {selectedImageFrame && !detectedImages.some((f) => f.id === selectedImageFrame.id) && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                style={{
                  left: `${selectedImageFrame.nx * 100}%`,
                  top: `${selectedImageFrame.ny * 100}%`,
                  width: `${selectedImageFrame.nw * 100}%`,
                  height: `${selectedImageFrame.nh * 100}%`,
                }}
                className="pointer-events-auto absolute z-30 ring-2 ring-[#2563EB] bg-blue-500/10"
              >
                <button
                  type="button"
                  onClick={() => {
                    const aspect =
                      (selectedImageFrame.nw * pageSize.width) /
                      Math.max(1, selectedImageFrame.nh * pageSize.height);
                    const bg = canvasRef.current
                      ? samplePerimeterBgColor(
                          canvasRef.current,
                          selectedImageFrame.nx,
                          selectedImageFrame.ny,
                          selectedImageFrame.nw,
                          selectedImageFrame.nh
                        )
                      : '#ffffff';
                    onOpenPhotoReplace(selectedImageFrame, aspect, bg);
                  }}
                  className="absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#2563EB] px-3.5 py-1.5 text-xs font-bold text-white shadow-lg hover:bg-[#1D4ED8]"
                >
                  Replace Photo
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Live Watermark WYSIWYG Preview */}
      {snapshot.watermark.enabled && snapshot.watermark.text.trim() && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
          <span
            style={{
              fontSize: `${snapshot.watermark.fontSize}px`,
              color: snapshot.watermark.color,
              opacity: snapshot.watermark.opacity,
              transform: `rotate(${-snapshot.watermark.rotation}deg)`,
            }}
            className="font-display font-extrabold whitespace-nowrap select-none"
          >
            {snapshot.watermark.text}
          </span>
        </div>
      )}

      {/* Live Page Numbers WYSIWYG Preview */}
      {snapshot.pageNumbers.enabled && (
        <div
          style={{
            fontSize: `${snapshot.pageNumbers.fontSize}px`,
            color: snapshot.pageNumbers.color,
          }}
          className={`pointer-events-none absolute font-medium select-none ${
            snapshot.pageNumbers.position === 'bottom-center'
              ? 'bottom-3 left-1/2 -translate-x-1/2'
              : snapshot.pageNumbers.position === 'bottom-left'
                ? 'bottom-3 left-5'
                : snapshot.pageNumbers.position === 'bottom-right'
                  ? 'bottom-3 right-5'
                  : snapshot.pageNumbers.position === 'top-center'
                    ? 'top-3 left-1/2 -translate-x-1/2'
                    : 'top-3 right-5'
          }`}
        >
          {snapshot.pageNumbers.format === 'page-of-total'
            ? `Page ${displayPageNum + snapshot.pageNumbers.startFrom - 1} of ${
                totalPages + snapshot.pageNumbers.startFrom - 1
              }`
            : `${displayPageNum + snapshot.pageNumbers.startFrom - 1}`}
        </div>
      )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  MAIN FULL-SCREEN WORKSPACE                                                */
/* -------------------------------------------------------------------------- */
export const PdfEditorWorkspace: React.FC<PdfEditorWorkspaceProps> = ({
  pdfBytes,
  fileName,
  initialTab = 'edit',
  initialMode = 'edit-text',
  darkMode,
  onToggleDarkMode,
  onExit,
  registerBackHandler,
}) => {
  const { consumeTrialOrRequirePro, isProActive, setShowUpgradeModal } = useAuth();
  const [workingBytes, setWorkingBytes] = useState<Uint8Array>(pdfBytes);
  const [passwordPrompt, setPasswordPrompt] = useState<{
    incorrect: boolean;
    busy: boolean;
    error: string | null;
  } | null>(null);
  const [mupdfEngine, setMupdfEngine] = useState<{
    mupdf: MupdfModule;
    doc: MupdfType.PDFDocument;
  } | null>(null);
  const activeMupdfDocRef = useRef<MupdfType.PDFDocument | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(true);
  const [docError, setDocError] = useState<string | null>(null);
  const [ocrLang, setOcrLang] = useState<AutoOcrLang>('eng');
  const [ocrStatusInfo, setOcrStatusInfo] = useState<{
    running: boolean;
    count: number;
    isOcr: boolean;
  }>({ running: false, count: 0, isOcr: false });
  const ocrCacheRef = useRef<Map<string, DetectedTextSpan[]>>(new Map());

  const [activeTab, setActiveTab] = useState<EditorTab>(initialTab);
  const [toolMode, setToolMode] = useState<EditorToolMode>(initialMode);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [zoom, setZoom] = useState(1.1);
  const [livePinchRatio, setLivePinchRatio] = useState(1);
  const [fitBaseWidth, setFitBaseWidth] = useState(612);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [isSpacePan, setIsSpacePan] = useState(false);
  const [isDraggingPan, setIsDraggingPan] = useState(false);

  // Active tool style controls
  const [activeColor, setActiveColor] = useState('#2563EB');
  const [activeFillColor, setActiveFillColor] = useState('transparent');
  const [activeStrokeWidth, setActiveStrokeWidth] = useState(2.5);
  const [whiteoutAutoMatch, setWhiteoutAutoMatch] = useState(true);

  // Selection & Modals
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [activeSpan, setActiveSpan] = useState<DetectedTextSpan | null>(null);
  const [showSignatureModal, setShowSignatureModal] = useState(initialMode === 'signature');
  const [photoReplaceTarget, setPhotoReplaceTarget] = useState<{
    frame: DetectedImageFrame;
    aspectRatio: number;
    bgColor: string;
  } | null>(null);
  const [showWatermarkPanel, setShowWatermarkPanel] = useState(false);
  const [showPageNumPanel, setShowPageNumPanel] = useState(false);
  const [showStampModal, setShowStampModal] = useState(false);
  const [showCleanScanModal, setShowCleanScanModal] = useState(false);
  const [cleanMode, setCleanMode] = useState<ScanCleanMode>('clean-color');
  const [cleanBusy, setCleanBusy] = useState(false);
  const [cleanPreviewUrls, setCleanPreviewUrls] = useState<{
    original: string;
    cleaned: string;
  } | null>(null);

  const [exporting, setExporting] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportTargetKb, setExportTargetKb] = useState<number | null>(null);
  const [downloadToast, setDownloadToast] = useState<string | null>(null);

  // Undo/Redo Snapshot History
  const [history, setHistory] = useState<EditorSnapshot[]>([DEFAULT_SNAPSHOT]);
  const [historyIdx, setHistoryIdx] = useState(0);

  const snapshot = history[historyIdx] || DEFAULT_SNAPSHOT;
  const pageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const imageInputRef = useRef<HTMLInputElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const pinchRef = useRef<{ dist: number } | null>(null);
  const panStateRef = useRef<{
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
    moved: boolean;
  } | null>(null);
  const suppressNextViewportClickRef = useRef(false);

  const commitSnapshot = useCallback(
    (updater: (prev: EditorSnapshot) => EditorSnapshot, pushHistory = true) => {
      setHistory((prevHist) => {
        const current = prevHist[historyIdx] || DEFAULT_SNAPSHOT;
        const next = updater(current);
        if (!pushHistory) {
          const clone = [...prevHist];
          clone[historyIdx] = next;
          return clone;
        }
        const sliced = prevHist.slice(0, historyIdx + 1);
        const updated = [...sliced, next].slice(-35);
        setHistoryIdx(updated.length - 1);
        return updated;
      });
    },
    [historyIdx]
  );

  useEffect(() => {
    setWorkingBytes(pdfBytes);
    setPasswordPrompt(null);
    ocrCacheRef.current.clear();
    setOcrStatusInfo({ running: false, count: 0, isOcr: false });
  }, [pdfBytes]);

  useEffect(() => {
    return () => {
      if (activeMupdfDocRef.current) {
        try {
          activeMupdfDocRef.current.destroy();
        } catch {
          // ignore cleanup
        }
        activeMupdfDocRef.current = null;
      }
    };
  }, []);

  // Load PDF document asynchronously via C++ MuPDF WebAssembly engine
  useEffect(() => {
    let cancelled = false;
    setLoadingDoc(true);
    setDocError(null);
    openMupdfPdf(workingBytes)
      .then(({ mupdf, doc }) => {
        if (cancelled) {
          doc.destroy();
          return;
        }
        const prior = activeMupdfDocRef.current;
        activeMupdfDocRef.current = doc;
        setMupdfEngine({ mupdf, doc });
        if (prior && prior !== doc) {
          try {
            prior.destroy();
          } catch {
            // ignore prior doc cleanup
          }
        }

        const numPages = Math.max(1, doc.countPages());
        try {
          const sz = getMupdfPageLogicalSize(doc, 0, 0);
          const baseW = sz.width || 612;
          setFitBaseWidth(baseW);
          if (typeof window !== 'undefined' && window.innerWidth < 768) {
            const availW = Math.max(240, window.innerWidth - 16);
            const fitZoom = Number(Math.max(0.35, Math.min(1.5, availW / baseW)).toFixed(2));
            setZoom(fitZoom);
          }
        } catch {
          // fallback to default zoom
        }
        const initialPages: EditorPageState[] = Array.from({ length: numPages }, (_, i) => ({
          id: `page-${i}`,
          originalPageIndex: i,
          rotationDelta: 0,
        }));
        const initSnap: EditorSnapshot = {
          ...DEFAULT_SNAPSHOT,
          pages: initialPages,
        };
        setHistory([initSnap]);
        setHistoryIdx(0);
        setLoadingDoc(false);
      })
      .catch((err) => {
        if (cancelled) return;
        const pwdErr = isMupdfPasswordError(err);
        if (pwdErr) {
          setLoadingDoc(false);
          setPasswordPrompt({
            incorrect: pwdErr === 'incorrect-password',
            busy: false,
            error: null,
          });
          return;
        }
        const msg = err?.message || 'Unable to open this PDF file.';
        setDocError(msg);
        setLoadingDoc(false);
        void reportSystemError('PDF Editor', msg, err instanceof Error ? err.stack : undefined);
      });

    return () => {
      cancelled = true;
    };
  }, [workingBytes]);

  const handlePasswordUnlock = async (enteredPassword: string) => {
    setPasswordPrompt((prev) => (prev ? { ...prev, busy: true, error: null, incorrect: false } : null));
    try {
      // Lossless vector unlock directly via C++ MuPDF WASM
      const unlocked = await unlockPdfWithMupdf(workingBytes, enteredPassword);
      setPasswordPrompt(null);
      setWorkingBytes(unlocked);
    } catch (err) {
      const pwdErr = isMupdfPasswordError(err);
      if (pwdErr === 'incorrect-password' || pwdErr === 'need-password') {
        setPasswordPrompt({
          incorrect: true,
          busy: false,
          error: 'Incorrect password. Please check and try again.',
        });
      } else {
        const msg = err instanceof Error ? err.message : 'Unable to unlock this PDF file.';
        setPasswordPrompt({
          incorrect: false,
          busy: false,
          error: msg,
        });
      }
    }
  };

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx < history.length - 1;

  const handleUndo = useCallback(() => {
    if (canUndo) {
      setHistoryIdx((i) => i - 1);
      setSelectedObjectId(null);
    }
  }, [canUndo]);

  const handleRedo = useCallback(() => {
    if (canRedo) {
      setHistoryIdx((i) => i + 1);
      setSelectedObjectId(null);
    }
  }, [canRedo]);

  // Keyboard shortcuts & Spacebar-drag pan support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isTyping =
        target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
      if (e.code === 'Space' && !isTyping) {
        e.preventDefault();
        setIsSpacePan(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isTyping) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !isTyping) {
        e.preventDefault();
        handleRedo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !isTyping && selectedObjectId) {
        e.preventDefault();
        commitSnapshot((prev) => ({
          ...prev,
          objects: prev.objects.filter((o) => o.id !== selectedObjectId),
        }));
        setSelectedObjectId(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsSpacePan(false);
      }
    };
    const onBlur = () => setIsSpacePan(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [handleUndo, handleRedo, selectedObjectId, commitSnapshot]);

  // Ctrl/Cmd + Mouse Wheel smooth zoom on PDF canvas viewport
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setZoom((z) => Number(Math.max(0.35, Math.min(3.0, z + delta)).toFixed(2)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Desktop drag-to-pan move/up handlers
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const pan = panStateRef.current;
      const vp = viewportRef.current;
      if (!pan || !vp) return;
      const dx = e.clientX - pan.startX;
      const dy = e.clientY - pan.startY;
      if (!pan.moved && Math.hypot(dx, dy) > 3) {
        pan.moved = true;
        setIsDraggingPan(true);
      }
      if (pan.moved) {
        vp.scrollLeft = pan.scrollLeft - dx;
        vp.scrollTop = pan.scrollTop - dy;
      }
    };
    const onPointerUp = () => {
      if (panStateRef.current?.moved) {
        suppressNextViewportClickRef.current = true;
      }
      panStateRef.current = null;
      setIsDraggingPan(false);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  useEffect(() => {
    if (!registerBackHandler) return;
    registerBackHandler(() => {
      if (photoReplaceTarget) {
        setPhotoReplaceTarget(null);
        return true;
      }
      if (showSignatureModal) {
        setShowSignatureModal(false);
        return true;
      }
      if (showStampModal) {
        setShowStampModal(false);
        return true;
      }
      if (showCleanScanModal) {
        setShowCleanScanModal(false);
        return true;
      }
      if (showWatermarkPanel) {
        setShowWatermarkPanel(false);
        return true;
      }
      if (showPageNumPanel) {
        setShowPageNumPanel(false);
        return true;
      }
      return false;
    });
    return () => registerBackHandler(null);
  }, [
    registerBackHandler,
    photoReplaceTarget,
    showSignatureModal,
    showStampModal,
    showCleanScanModal,
    showWatermarkPanel,
    showPageNumPanel,
  ]);

  const handleInsertImageFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
        const nw = 0.28;
        const nh = Math.min(0.4, nw / Math.max(0.2, aspect));
        const targetPage = snapshot.pages[activePageIndex] || snapshot.pages[0];
        if (!targetPage) return;
        const id = `obj-${Date.now()}`;
        commitSnapshot((prev) => ({
          ...prev,
          objects: [
            ...prev.objects,
            {
              id,
              type: 'image',
              pageIndex: targetPage.originalPageIndex,
              nx: 0.35,
              ny: 0.35,
              nw,
              nh,
              imageDataUrl: dataUrl,
            },
          ],
        }));
        setToolMode('select');
        setSelectedObjectId(id);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleApplySignature = (dataUrl: string) => {
    setShowSignatureModal(false);
    const targetPage = snapshot.pages[activePageIndex] || snapshot.pages[0];
    if (!targetPage) return;
    const id = `sig-${Date.now()}`;
    commitSnapshot((prev) => ({
      ...prev,
      objects: [
        ...prev.objects,
        {
          id,
          type: 'image',
          pageIndex: targetPage.originalPageIndex,
          nx: 0.32,
          ny: 0.65,
          nw: 0.28,
          nh: 0.1,
          imageDataUrl: dataUrl,
          isSignature: true,
        },
      ],
    }));
    setToolMode('select');
    setSelectedObjectId(id);
  };

  const handleInsertStamp = (pngDataUrl: string, aspectRatio: number) => {
    setShowStampModal(false);
    const targetPage = snapshot.pages[activePageIndex] || snapshot.pages[0];
    if (!targetPage) return;
    const nw = aspectRatio > 1.3 ? 0.28 : 0.2;
    const nh = Math.min(0.32, Math.max(0.06, (nw * 0.72) / Math.max(0.35, aspectRatio)));
    const id = `stamp-${Date.now()}`;
    commitSnapshot((prev) => ({
      ...prev,
      objects: [
        ...prev.objects,
        {
          id,
          type: 'image',
          pageIndex: targetPage.originalPageIndex,
          nx: Math.max(0.05, 0.5 - nw / 2),
          ny: Math.max(0.05, 0.55 - nh / 2),
          nw,
          nh,
          imageDataUrl: pngDataUrl,
          isSignature: false,
        },
      ],
    }));
    setToolMode('select');
    setSelectedObjectId(id);
  };

  const generateCleanPreview = async (mode: ScanCleanMode) => {
    const targetPage = snapshot.pages[activePageIndex] || snapshot.pages[0];
    if (!mupdfEngine || !targetPage) return;
    setCleanBusy(true);
    const canvas = document.createElement('canvas');
    try {
      renderMupdfDocPageToCanvas(
        mupdfEngine.mupdf,
        mupdfEngine.doc,
        targetPage.originalPageIndex,
        canvas,
        1.85,
        targetPage.rotationDelta
      );
      const original = canvas.toDataURL('image/jpeg', 0.88);
      cleanScanCanvas(canvas, mode);
      const cleaned = canvas.toDataURL('image/jpeg', 0.91);
      setCleanPreviewUrls({ original, cleaned });
    } catch (err) {
      console.error('Failed to preview clean scan in editor:', err);
      void reportSystemError(
        'PDF Editor',
        err instanceof Error ? err.message : 'Clean scan preview error',
        err instanceof Error ? err.stack : undefined
      );
    } finally {
      releaseCanvasMemory(canvas);
      setCleanBusy(false);
    }
  };

  const handleOpenCleanScan = () => {
    setShowCleanScanModal(true);
    void generateCleanPreview(cleanMode);
  };

  const handleApplyCleanPage = async () => {
    const targetPage = snapshot.pages[activePageIndex] || snapshot.pages[0];
    if (!mupdfEngine || !targetPage) return;
    setCleanBusy(true);
    const canvas = document.createElement('canvas');
    try {
      renderMupdfDocPageToCanvas(
        mupdfEngine.mupdf,
        mupdfEngine.doc,
        targetPage.originalPageIndex,
        canvas,
        2.2,
        targetPage.rotationDelta
      );
      cleanScanCanvas(canvas, cleanMode);
      const cleanedDataUrl = canvas.toDataURL('image/jpeg', 0.92);
      const bgPrefix = `clean-bg-${targetPage.originalPageIndex}-`;
      const id = `${bgPrefix}${Date.now()}`;
      commitSnapshot((prev) => ({
        ...prev,
        objects: [
          {
            id,
            type: 'image',
            pageIndex: targetPage.originalPageIndex,
            nx: 0,
            ny: 0,
            nw: 1,
            nh: 1,
            imageDataUrl: cleanedDataUrl,
            isSignature: false,
          },
          ...prev.objects.filter((o) => !o.id.startsWith(bgPrefix)),
        ],
      }));
      setShowCleanScanModal(false);
    } catch (err) {
      console.error('Failed to clean active page:', err);
      void reportSystemError(
        'PDF Editor',
        err instanceof Error ? err.message : 'Clean active page failed',
        err instanceof Error ? err.stack : undefined
      );
    } finally {
      releaseCanvasMemory(canvas);
      setCleanBusy(false);
    }
  };

  const executeDownloadPdf = async (selectedTargetKb: number | null) => {
    if (!(await consumeTrialOrRequirePro())) return;
    setExporting(true);
    try {
      const rawOutBytes = await exportEditedPdfWithMupdf(workingBytes, snapshot);
      const outBytes = await applyTargetKbToPdf(rawOutBytes, selectedTargetKb);
      const outName = fileName.toLowerCase().endsWith('.pdf')
        ? fileName.replace(/\.pdf$/i, '-gear95-edited.pdf')
        : `${fileName}-gear95-edited.pdf`;
      await downloadBytes(outBytes, outName);
      setShowExportModal(false);
      if (!isNativeApp()) {
        setDownloadToast(
          `PDF exported cleanly (${formatFileSize(outBytes.length)}, zero watermarks)!`
        );
        setTimeout(() => setDownloadToast(null), 3500);
      }
    } catch (err) {
      console.error('Export failed:', err);
      void reportSystemError(
        'PDF Editor',
        err instanceof Error ? err.message : 'PDF Export Failed',
        err instanceof Error ? err.stack : undefined
      );
      alert('Failed to export PDF. Please check your edits and try again.');
    } finally {
      setExporting(false);
    }
  };

  const activePatch = activeSpan ? snapshot.textPatches[activeSpan.id] : undefined;
  const selectedObject = selectedObjectId
    ? snapshot.objects.find((o) => o.id === selectedObjectId)
    : undefined;

  const updateActivePatchStyle = (updates: Partial<TextEditPatch>) => {
    if (!activeSpan) return;
    const base: TextEditPatch = activePatch ?? {
      id: activeSpan.id,
      spanId: activeSpan.id,
      pageIndex: activeSpan.pageIndex,
      nx: activeSpan.nx,
      ny: activeSpan.ny,
      nw: activeSpan.nw,
      nh: activeSpan.nh,
      originalText: activeSpan.str,
      newText: activeSpan.str,
      fontSizePts: activeSpan.fontSizePts,
      fontFamily: activeSpan.fontFamily,
      fontWeight: resolveFontWeight(activeSpan.isBold, activeSpan.fontWeight),
      isBold: activeSpan.isBold,
      isItalic: activeSpan.isItalic,
      textColor: activeSpan.textColor,
      bgColor: activeSpan.bgColor,
      baselineOffsetRatio: activeSpan.baselineOffsetRatio,
      letterSpacingEm: activeSpan.letterSpacingEm,
      lineHeightRatio: activeSpan.lineHeightRatio,
      deleted: false,
      isOcrSpan: activeSpan.isOcrSpan,
      mupdfFontName: activeSpan.mupdfFontName,
      dirX: activeSpan.dirX,
      dirY: activeSpan.dirY,
      baselineOriginX: activeSpan.baselineOriginX,
      baselineOriginY: activeSpan.baselineOriginY,
      charBoxes: activeSpan.charBoxes,
      isParagraph: activeSpan.isParagraph,
      maxWidthPts: activeSpan.maxWidthPts,
      lineHeightPts: activeSpan.lineHeightPts,
      paragraphLines: activeSpan.paragraphLines,
    };
    commitSnapshot((prev) => ({
      ...prev,
      textPatches: {
        ...prev.textPatches,
        [activeSpan.id]: { ...base, ...updates, styleChanged: true },
      },
    }));
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-100 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      {/* Hidden Image Upload Input */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleInsertImageFile(f);
          e.target.value = '';
        }}
      />

      {/* Top Editor Action Bar (responsive wrap prevents Download PDF clipping on any viewport width) */}
      <header className="flex min-h-12 w-full shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-2.5 py-1.5 sm:px-4 md:min-h-14 dark:border-slate-800 dark:bg-[#0F172A]">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            onClick={onExit}
            aria-label="Back"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Tools</span>
          </button>

          <div className="hidden min-w-0 items-center gap-2 sm:flex">
            <Gear95Mark className="h-7 w-7 shrink-0" />
            <div className="flex min-w-0 flex-col">
              <span className="max-w-[110px] truncate text-xs font-bold text-slate-900 lg:max-w-[160px] xl:max-w-[220px] dark:text-white">
                {fileName}
              </span>
              <span className="text-[10px] font-medium text-slate-400">
                {snapshot.pages.length} {snapshot.pages.length === 1 ? 'page' : 'pages'} • Local Mode
              </span>
            </div>
          </div>

          <div className="mx-0.5 hidden h-5 w-px bg-slate-200 sm:block dark:bg-slate-700" />

          {/* Undo / Redo */}
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!canRedo}
              title="Redo (Ctrl+Y)"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Right: Fit (Mobile) + Pages + Theme + Download PDF (pinned & never clipped) */}
        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => {
              const availW = Math.max(240, (viewportRef.current?.clientWidth || window.innerWidth) - 16);
              setZoom(Number(Math.max(0.35, Math.min(2.0, availW / fitBaseWidth)).toFixed(2)));
            }}
            title="Fit to Width"
            className="rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-100 md:hidden dark:border-slate-700 dark:text-slate-300"
          >
            Fit
          </button>

          <button
            type="button"
            onClick={() => setSidebarOpen((s) => !s)}
            title={sidebarOpen ? 'Hide Pages' : 'Show Pages'}
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-bold transition-colors ${
              sidebarOpen
                ? 'border-blue-300 bg-blue-50 text-[#2563EB] dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-400'
                : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {sidebarOpen ? (
              <PanelLeftClose className="h-3.5 w-3.5 md:h-4 md:w-4" />
            ) : (
              <PanelLeftOpen className="h-3.5 w-3.5 md:h-4 md:w-4" />
            )}
            <span>Pages</span>
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            title="Toggle Light / Dark Mode"
            className="shrink-0 rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 sm:p-2 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveSpan(null);
              setShowExportModal(true);
            }}
            disabled={exporting || loadingDoc}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#2563EB] px-3 py-1.5 text-xs font-bold text-white shadow-md shadow-blue-600/25 transition-all hover:bg-[#1D4ED8] active:scale-[0.98] disabled:opacity-50 sm:px-4 sm:py-2 sm:text-sm"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin sm:h-4 sm:w-4" />
            ) : (
              <Download className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            )}
            <span className="sm:hidden">Save</span>
            <span className="hidden sm:inline">Download PDF</span>
          </button>
        </div>
      </header>

      {/* Tabbed PDFgear-style Toolbar (Desktop) + Compact Single-Row Scrollable Toolbar (Mobile) */}
      <div className="shrink-0 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {/* Compact Single Horizontally Scrollable Row on Mobile (< 768px) */}
        <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto whitespace-nowrap px-2.5 py-1.5 md:hidden">
          <ToolbarBtn
            active={toolMode === 'select'}
            icon={MousePointer2}
            label="Select"
            onClick={() => setToolMode('select')}
          />
          <ToolbarBtn
            active={toolMode === 'edit-text'}
            icon={FileText}
            label="Edit Text"
            highlight
            onClick={() => setToolMode('edit-text')}
          />
          <ToolbarBtn
            active={toolMode === 'add-text'}
            icon={Type}
            label="Add Text"
            onClick={() => setToolMode('add-text')}
          />
          <ToolbarBtn
            active={toolMode === 'replace-image'}
            icon={RefreshCw}
            label="Replace Image"
            highlight
            onClick={() => setToolMode('replace-image')}
          />
          <ToolbarBtn
            active={toolMode === 'signature'}
            icon={PenTool}
            label="Signature"
            onClick={() => {
              setToolMode('signature');
              setShowSignatureModal(true);
            }}
          />
          <ToolbarBtn
            active={toolMode === 'stamps' || showStampModal}
            icon={ProStampIcon}
            label="Stamps (Pro)"
            highlight
            onClick={() => {
              setToolMode('stamps');
              setShowStampModal(true);
            }}
          />
          <ToolbarBtn
            active={showCleanScanModal}
            icon={CleanSparklesIcon}
            label="Clean Scan"
            onClick={handleOpenCleanScan}
          />
          <ToolbarBtn
            active={toolMode === 'whiteout'}
            icon={Eraser}
            label="Whiteout"
            onClick={() => setToolMode('whiteout')}
          />
          <ToolbarBtn
            active={toolMode === 'highlight'}
            icon={Highlighter}
            label="Highlight"
            onClick={() => setToolMode('highlight')}
          />
          <ToolbarBtn
            active={toolMode === 'draw'}
            icon={Pen}
            label="Draw"
            onClick={() => setToolMode('draw')}
          />
          <ToolbarBtn
            active={toolMode === 'image'}
            icon={ImagePlus}
            label="Image"
            onClick={() => imageInputRef.current?.click()}
          />
          <ToolbarBtn
            active={toolMode === 'rect'}
            icon={Square}
            label="Rect"
            onClick={() => setToolMode('rect')}
          />
          <ToolbarBtn
            active={toolMode === 'redact'}
            icon={EyeOff}
            label="Redact"
            onClick={() => setToolMode('redact')}
          />
          <ToolbarBtn
            active={false}
            icon={RotateCw}
            label="Rotate"
            onClick={() =>
              commitSnapshot((prev) => ({
                ...prev,
                pages: prev.pages.map((p, idx) =>
                  idx === activePageIndex
                    ? { ...p, rotationDelta: (p.rotationDelta + 90) % 360 }
                    : p
                ),
              }))
            }
          />
          <ToolbarBtn
            active={showWatermarkPanel}
            icon={Stamp}
            label="Watermark"
            onClick={() => {
              setShowWatermarkPanel((s) => !s);
              setShowPageNumPanel(false);
            }}
          />
          <ToolbarBtn
            active={showPageNumPanel}
            icon={Hash}
            label="Page #"
            onClick={() => {
              setShowPageNumPanel((s) => !s);
              setShowWatermarkPanel(false);
            }}
          />
          <ToolbarBtn
            active={toolMode === 'crop'}
            icon={Crop}
            label="Crop"
            onClick={() => setToolMode(toolMode === 'crop' ? 'select' : 'crop')}
          />
        </div>

        {/* Mobile Contextual Controls (only shown when editing an inline span or object) */}
        {((toolMode === 'edit-text' && activeSpan) || selectedObject) && (
          <div className="no-scrollbar flex flex-nowrap items-center gap-2 overflow-x-auto whitespace-nowrap border-t border-slate-100 bg-blue-50/50 px-2.5 py-1.5 text-xs md:hidden dark:border-slate-800 dark:bg-slate-800/60">
            {toolMode === 'edit-text' && activeSpan && (
              <>
                <select
                  value={activePatch?.fontFamily ?? activeSpan.fontFamily}
                  onChange={(e) =>
                    updateActivePatchStyle({ fontFamily: e.target.value as PdfStandardFont })
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="helvetica">Sans</option>
                  <option value="times">Serif</option>
                  <option value="courier">Mono</option>
                </select>
                <input
                  type="number"
                  min={6}
                  max={72}
                  value={Math.round(activePatch?.fontSizePts ?? activeSpan.fontSizePts)}
                  onChange={(e) =>
                    updateActivePatchStyle({ fontSizePts: Math.max(6, Number(e.target.value)) })
                  }
                  className="w-12 rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-900"
                />
                <input
                  type="color"
                  title="Text Color"
                  value={activePatch?.textColor ?? activeSpan.textColor}
                  onChange={(e) => updateActivePatchStyle({ textColor: e.target.value })}
                  className="h-6 w-6 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                <input
                  type="color"
                  title="Background Match Color"
                  value={activePatch?.bgColor ?? activeSpan.bgColor}
                  onChange={(e) => updateActivePatchStyle({ bgColor: e.target.value })}
                  className="h-6 w-6 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                <button
                  type="button"
                  onClick={() => updateActivePatchStyle({ newText: '', deleted: true })}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-red-50 px-2 py-1 text-[11px] font-bold text-red-600 dark:bg-red-950/60 dark:text-red-400"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Delete</span>
                </button>
              </>
            )}

            {selectedObject && (
              <>
                <input
                  type="color"
                  value={selectedObject.color || activeColor}
                  onChange={(e) => {
                    setActiveColor(e.target.value);
                    commitSnapshot((prev) => ({
                      ...prev,
                      objects: prev.objects.map((o) =>
                        o.id === selectedObject.id ? { ...o, color: e.target.value } : o
                      ),
                    }));
                  }}
                  className="h-6 w-6 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                <button
                  type="button"
                  onClick={() => {
                    commitSnapshot((prev) => ({
                      ...prev,
                      objects: prev.objects.filter((o) => o.id !== selectedObject.id),
                    }));
                    setSelectedObjectId(null);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-red-50 px-2 py-1 text-[11px] font-bold text-red-600 dark:bg-red-950/60 dark:text-red-400"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Remove</span>
                </button>
              </>
            )}
          </div>
        )}

        {/* Desktop Tabs + Visible Desktop Zoom Controls Row */}
        <div className="hidden flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 pt-1.5 pb-1 md:flex dark:border-slate-800">
          <div className="flex items-center gap-1">
            {[
              { id: 'edit' as const, label: 'Edit' },
              { id: 'annotate' as const, label: 'Annotate' },
              { id: 'insert' as const, label: 'Insert' },
              { id: 'page' as const, label: 'Page' },
              { id: 'security' as const, label: 'Security' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`rounded-t-lg border-b-2 px-4 py-1.5 text-xs font-bold transition-colors ${
                  activeTab === t.id
                    ? 'border-[#2563EB] bg-blue-50/70 text-[#2563EB] dark:bg-blue-950/50 dark:text-blue-400'
                    : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Desktop Zoom Controls (- / Reset 100% / + / Fit) */}
          <div className="flex shrink-0 items-center gap-1.5 text-xs">
            <div className="inline-flex items-center gap-0.5 rounded-xl border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.15).toFixed(2))))}
                title="Zoom Out (Ctrl + Scroll Down)"
                aria-label="Zoom Out"
                className="rounded-lg p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span
                title="Current Zoom (Ctrl + Mouse Wheel to zoom, Space/Select + Drag to pan)"
                className="min-w-[44px] px-1 text-center text-xs font-bold text-slate-700 tabular-nums dark:text-slate-200"
              >
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3.0, Number((z + 0.15).toFixed(2))))}
                title="Zoom In (Ctrl + Scroll Up)"
                aria-label="Zoom In"
                className="rounded-lg p-1.5 text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setZoom(1.0)}
              title="Reset Zoom to 100%"
              className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors ${
                Math.round(zoom * 100) === 100
                  ? 'border-blue-200 bg-blue-50 text-[#2563EB] dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              100%
            </button>
            <button
              type="button"
              onClick={() => {
                const availW = Math.max(
                  320,
                  (viewportRef.current?.clientWidth || window.innerWidth) - 48
                );
                setZoom(Number(Math.max(0.35, Math.min(2.2, availW / fitBaseWidth)).toFixed(2)));
              }}
              title="Fit Page Width"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              Fit
            </button>
          </div>
        </div>

        {/* Desktop Tools Row */}
        <div className="hidden flex-wrap items-center gap-1.5 px-4 py-2 md:flex">
          {/* Quick permanent Select button */}
          <ToolbarBtn
            active={toolMode === 'select'}
            icon={MousePointer2}
            label="Select"
            onClick={() => setToolMode('select')}
          />

          {activeTab === 'edit' && (
            <>
              <ToolbarBtn
                active={toolMode === 'edit-text'}
                icon={FileText}
                label="Edit Text (Inline)"
                highlight
                onClick={() => setToolMode('edit-text')}
              />
              <ToolbarBtn
                active={toolMode === 'add-text'}
                icon={Type}
                label="Add Text"
                onClick={() => setToolMode('add-text')}
              />
              <ToolbarBtn
                active={toolMode === 'whiteout'}
                icon={Eraser}
                label="Whiteout / Bg Match"
                onClick={() => setToolMode('whiteout')}
              />
              <ToolbarBtn
                active={toolMode === 'signature'}
                icon={PenTool}
                label="Signature"
                onClick={() => {
                  setToolMode('signature');
                  setShowSignatureModal(true);
                }}
              />
              <ToolbarBtn
                active={toolMode === 'image'}
                icon={ImagePlus}
                label="Insert Image"
                onClick={() => imageInputRef.current?.click()}
              />
              <ToolbarBtn
                active={toolMode === 'replace-image'}
                icon={RefreshCw}
                label="Edit / Replace Image"
                highlight
                onClick={() => setToolMode('replace-image')}
              />
              <ToolbarBtn
                active={toolMode === 'stamps' || showStampModal}
                icon={ProStampIcon}
                label="Stamps (Pro)"
                highlight
                onClick={() => {
                  setToolMode('stamps');
                  setShowStampModal(true);
                }}
              />
              <ToolbarBtn
                active={showCleanScanModal}
                icon={CleanSparklesIcon}
                label="Clean Scan"
                onClick={handleOpenCleanScan}
              />
            </>
          )}

          {activeTab === 'annotate' && (
            <>
              <ToolbarBtn
                active={toolMode === 'highlight'}
                icon={Highlighter}
                label="Highlight"
                onClick={() => setToolMode('highlight')}
              />
              <ToolbarBtn
                active={toolMode === 'draw'}
                icon={Pen}
                label="Draw / Pen"
                onClick={() => setToolMode('draw')}
              />
              <ToolbarBtn
                active={toolMode === 'rect'}
                icon={Square}
                label="Rectangle"
                onClick={() => setToolMode('rect')}
              />
              <ToolbarBtn
                active={toolMode === 'circle'}
                icon={Circle}
                label="Circle"
                onClick={() => setToolMode('circle')}
              />
              <ToolbarBtn
                active={toolMode === 'line'}
                icon={Minus}
                label="Line"
                onClick={() => setToolMode('line')}
              />
            </>
          )}

          {activeTab === 'insert' && (
            <>
              <ToolbarBtn
                active={toolMode === 'signature'}
                icon={PenTool}
                label="Signature"
                onClick={() => {
                  setToolMode('signature');
                  setShowSignatureModal(true);
                }}
              />
              <ToolbarBtn
                active={toolMode === 'image'}
                icon={ImagePlus}
                label="Insert Image"
                onClick={() => imageInputRef.current?.click()}
              />
              <ToolbarBtn
                active={toolMode === 'replace-image'}
                icon={RefreshCw}
                label="Edit / Replace Image"
                onClick={() => setToolMode('replace-image')}
              />
              <ToolbarBtn
                active={toolMode === 'add-text'}
                icon={Type}
                label="Add Text Box"
                onClick={() => setToolMode('add-text')}
              />
              <ToolbarBtn
                active={toolMode === 'stamps' || showStampModal}
                icon={ProStampIcon}
                label="Stamps & Seals"
                highlight
                onClick={() => {
                  setToolMode('stamps');
                  setShowStampModal(true);
                }}
              />
            </>
          )}

          {activeTab === 'page' && (
            <>
              <ToolbarBtn
                active={showWatermarkPanel}
                icon={Stamp}
                label="Watermark"
                onClick={() => {
                  setShowWatermarkPanel((s) => !s);
                  setShowPageNumPanel(false);
                }}
              />
              <ToolbarBtn
                active={showPageNumPanel}
                icon={Hash}
                label="Page Numbers"
                onClick={() => {
                  setShowPageNumPanel((s) => !s);
                  setShowWatermarkPanel(false);
                }}
              />
              <ToolbarBtn
                active={toolMode === 'crop'}
                icon={Crop}
                label="Crop Page"
                onClick={() => setToolMode(toolMode === 'crop' ? 'select' : 'crop')}
              />
              <ToolbarBtn
                active={showCleanScanModal}
                icon={CleanSparklesIcon}
                label="Clean Scan"
                highlight
                onClick={handleOpenCleanScan}
              />
              {snapshot.pages[activePageIndex]?.crop && (
                <button
                  type="button"
                  onClick={() =>
                    commitSnapshot((prev) => ({
                      ...prev,
                      pages: prev.pages.map((p, idx) =>
                        idx === activePageIndex ? { ...p, crop: undefined } : p
                      ),
                    }))
                  }
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                >
                  Reset Crop
                </button>
              )}
              <ToolbarBtn
                active={false}
                icon={RotateCcw}
                label="Rotate Left"
                onClick={() =>
                  commitSnapshot((prev) => ({
                    ...prev,
                    pages: prev.pages.map((p, idx) =>
                      idx === activePageIndex
                        ? { ...p, rotationDelta: (p.rotationDelta + 270) % 360 }
                        : p
                    ),
                  }))
                }
              />
              <ToolbarBtn
                active={false}
                icon={RotateCw}
                label="Rotate Right"
                onClick={() =>
                  commitSnapshot((prev) => ({
                    ...prev,
                    pages: prev.pages.map((p, idx) =>
                      idx === activePageIndex
                        ? { ...p, rotationDelta: (p.rotationDelta + 90) % 360 }
                        : p
                    ),
                  }))
                }
              />
            </>
          )}

          {activeTab === 'security' && (
            <>
              <ToolbarBtn
                active={toolMode === 'redact'}
                icon={EyeOff}
                label="Redact Sensitive Info"
                highlight
                onClick={() => setToolMode('redact')}
              />
              <ToolbarBtn
                active={toolMode === 'whiteout'}
                icon={Eraser}
                label="Whiteout / Bg Match"
                onClick={() => setToolMode('whiteout')}
              />
            </>
          )}

          {/* Contextual Properties Strip */}
          <div className="ml-auto flex flex-wrap items-center gap-2 border-l border-slate-200 pl-3 dark:border-slate-700">
            {toolMode === 'edit-text' && activeSpan && (
              <>
                <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                  Inline Text:
                </span>
                <select
                  value={activePatch?.fontFamily ?? activeSpan.fontFamily}
                  onChange={(e) =>
                    updateActivePatchStyle({ fontFamily: e.target.value as PdfStandardFont })
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="helvetica">Sans (Helvetica)</option>
                  <option value="times">Serif (Times)</option>
                  <option value="courier">Mono (Courier)</option>
                </select>
                <input
                  type="number"
                  min={6}
                  max={72}
                  value={Math.round(activePatch?.fontSizePts ?? activeSpan.fontSizePts)}
                  onChange={(e) =>
                    updateActivePatchStyle({ fontSizePts: Math.max(6, Number(e.target.value)) })
                  }
                  className="w-14 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
                />
                <select
                  aria-label="Font Weight"
                  value={resolveFontWeight(
                    activePatch?.isBold ?? activeSpan.isBold,
                    activePatch?.fontWeight ?? activeSpan.fontWeight
                  )}
                  onChange={(e) => {
                    const w = Number(e.target.value) as PdfFontWeight;
                    updateActivePatchStyle({ fontWeight: w, isBold: w === 700 });
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value={400}>Regular (400)</option>
                  <option value={500}>Medium (500)</option>
                  <option value={700}>Bold (700)</option>
                </select>
                <button
                  type="button"
                  title="Bold (700)"
                  onClick={() => {
                    const curW = resolveFontWeight(
                      activePatch?.isBold ?? activeSpan.isBold,
                      activePatch?.fontWeight ?? activeSpan.fontWeight
                    );
                    const nextW: PdfFontWeight = curW === 700 ? 400 : 700;
                    updateActivePatchStyle({ fontWeight: nextW, isBold: nextW === 700 });
                  }}
                  className={`rounded-lg p-1.5 ${
                    resolveFontWeight(
                      activePatch?.isBold ?? activeSpan.isBold,
                      activePatch?.fontWeight ?? activeSpan.fontWeight
                    ) === 700
                      ? 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300'
                  }`}
                >
                  <Bold className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateActivePatchStyle({
                      isItalic: !(activePatch?.isItalic ?? activeSpan.isItalic),
                    })
                  }
                  className={`rounded-lg p-1.5 ${
                    (activePatch?.isItalic ?? activeSpan.isItalic)
                      ? 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300'
                  }`}
                >
                  <Italic className="h-3.5 w-3.5" />
                </button>
                <label className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Text
                  <input
                    type="color"
                    value={activePatch?.textColor ?? activeSpan.textColor}
                    onChange={(e) => updateActivePatchStyle({ textColor: e.target.value })}
                    className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                </label>
                <label
                  title="Auto-sampled surrounding background color"
                  className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400"
                >
                  Bg Match
                  <input
                    type="color"
                    value={activePatch?.bgColor ?? activeSpan.bgColor}
                    onChange={(e) => updateActivePatchStyle({ bgColor: e.target.value })}
                    className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => updateActivePatchStyle({ newText: '', deleted: true })}
                  title="Delete text"
                  className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-100 dark:bg-red-950/60 dark:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </button>
              </>
            )}

            {toolMode === 'edit-text' && !activeSpan && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {ocrStatusInfo.running
                    ? 'Auto-OCR scanning Print/Image PDF words...'
                    : ocrStatusInfo.isOcr
                      ? `Print/Scan PDF: ${ocrStatusInfo.count} editable words detected`
                      : 'Click any word or line to edit seamlessly with cloned card background'}
                </span>
                {ocrStatusInfo.isOcr && !ocrStatusInfo.running && (
                  <button
                    type="button"
                    onClick={() => setOcrLang((l) => (l === 'eng' ? 'eng+hin' : 'eng'))}
                    className="rounded-lg border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-[#2563EB] hover:bg-blue-100"
                  >
                    {ocrLang === 'eng' ? 'Include Hindi OCR' : 'Hindi + Eng Active'}
                  </button>
                )}
              </div>
            )}

            {toolMode === 'replace-image' && (
              <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                Click any detected image or drag a frame over a photo/logo to replace it in-place
              </span>
            )}

            {toolMode === 'whiteout' && (
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={whiteoutAutoMatch}
                  onChange={(e) => setWhiteoutAutoMatch(e.target.checked)}
                  className="rounded accent-[#2563EB]"
                />
                <span>Auto-Sample Background Color</span>
              </label>
            )}

            {(toolMode === 'draw' ||
              toolMode === 'highlight' ||
              toolMode === 'rect' ||
              toolMode === 'circle' ||
              toolMode === 'line' ||
              toolMode === 'add-text' ||
              selectedObject) && (
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Color
                  <input
                    type="color"
                    value={selectedObject?.color || activeColor}
                    onChange={(e) => {
                      setActiveColor(e.target.value);
                      if (selectedObject) {
                        commitSnapshot((prev) => ({
                          ...prev,
                          objects: prev.objects.map((o) =>
                            o.id === selectedObject.id ? { ...o, color: e.target.value } : o
                          ),
                        }));
                      }
                    }}
                    className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                </label>

                {(toolMode === 'rect' || toolMode === 'circle') && (
                  <button
                    type="button"
                    onClick={() =>
                      setActiveFillColor((f) => (f === 'transparent' ? '#DBEAFE' : 'transparent'))
                    }
                    className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                  >
                    Fill: {activeFillColor === 'transparent' ? 'None' : 'Tinted'}
                  </button>
                )}

                {selectedObject?.type === 'text' && (
                  <input
                    type="number"
                    min={8}
                    max={64}
                    value={selectedObject.fontSizePts || 14}
                    onChange={(e) =>
                      commitSnapshot((prev) => ({
                        ...prev,
                        objects: prev.objects.map((o) =>
                          o.id === selectedObject.id
                            ? { ...o, fontSizePts: Number(e.target.value) }
                            : o
                        ),
                      }))
                    }
                    className="w-14 rounded-lg border border-slate-200 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                )}

                {(toolMode === 'draw' ||
                  toolMode === 'rect' ||
                  toolMode === 'circle' ||
                  toolMode === 'line') && (
                  <label className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Width
                    <input
                      type="range"
                      min={1}
                      max={10}
                      step={0.5}
                      value={activeStrokeWidth}
                      onChange={(e) => setActiveStrokeWidth(Number(e.target.value))}
                      className="w-16 accent-[#2563EB]"
                    />
                  </label>
                )}

                {selectedObject && (
                  <button
                    type="button"
                    onClick={() => {
                      commitSnapshot((prev) => ({
                        ...prev,
                        objects: prev.objects.filter((o) => o.id !== selectedObject.id),
                      }));
                      setSelectedObjectId(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-100 dark:bg-red-950/60 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Inline Watermark / Page Number Config Drawers */}
        {showWatermarkPanel && (
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 bg-blue-50/50 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/50">
            <label className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-white">
              <input
                type="checkbox"
                checked={snapshot.watermark.enabled}
                onChange={(e) =>
                  commitSnapshot((prev) => ({
                    ...prev,
                    watermark: { ...prev.watermark, enabled: e.target.checked },
                  }))
                }
                className="rounded accent-[#2563EB]"
              />
              Enable Watermark
            </label>
            <input
              type="text"
              value={snapshot.watermark.text}
              onChange={(e) =>
                commitSnapshot((prev) => ({
                  ...prev,
                  watermark: { ...prev.watermark, enabled: true, text: e.target.value },
                }))
              }
              placeholder="Watermark text"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <label className="flex items-center gap-1">
              Size
              <input
                type="number"
                min={14}
                max={120}
                value={snapshot.watermark.fontSize}
                onChange={(e) =>
                  commitSnapshot((prev) => ({
                    ...prev,
                    watermark: { ...prev.watermark, fontSize: Number(e.target.value) },
                  }))
                }
                className="w-14 rounded-lg border border-slate-200 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
              />
            </label>
            <label className="flex items-center gap-1">
              Opacity
              <input
                type="range"
                min={0.05}
                max={0.8}
                step={0.05}
                value={snapshot.watermark.opacity}
                onChange={(e) =>
                  commitSnapshot((prev) => ({
                    ...prev,
                    watermark: { ...prev.watermark, opacity: Number(e.target.value) },
                  }))
                }
                className="w-20 accent-[#2563EB]"
              />
            </label>
            <input
              type="color"
              value={snapshot.watermark.color}
              onChange={(e) =>
                commitSnapshot((prev) => ({
                  ...prev,
                  watermark: { ...prev.watermark, color: e.target.value },
                }))
              }
              className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent"
            />
          </div>
        )}

        {showPageNumPanel && (
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 bg-blue-50/50 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/50">
            <label className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-white">
              <input
                type="checkbox"
                checked={snapshot.pageNumbers.enabled}
                onChange={(e) =>
                  commitSnapshot((prev) => ({
                    ...prev,
                    pageNumbers: { ...prev.pageNumbers, enabled: e.target.checked },
                  }))
                }
                className="rounded accent-[#2563EB]"
              />
              Enable Page Numbers
            </label>
            <select
              value={snapshot.pageNumbers.position}
              onChange={(e) =>
                commitSnapshot((prev) => ({
                  ...prev,
                  pageNumbers: {
                    ...prev.pageNumbers,
                    enabled: true,
                    position: e.target.value as EditorSnapshot['pageNumbers']['position'],
                  },
                }))
              }
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="bottom-center">Bottom Center</option>
              <option value="bottom-right">Bottom Right</option>
              <option value="bottom-left">Bottom Left</option>
              <option value="top-center">Top Center</option>
              <option value="top-right">Top Right</option>
            </select>
            <select
              value={snapshot.pageNumbers.format}
              onChange={(e) =>
                commitSnapshot((prev) => ({
                  ...prev,
                  pageNumbers: {
                    ...prev.pageNumbers,
                    enabled: true,
                    format: e.target.value as 'number' | 'page-of-total',
                  },
                }))
              }
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="page-of-total">Page 1 of N</option>
              <option value="number">1, 2, 3...</option>
            </select>
            <label className="flex items-center gap-1">
              Start #
              <input
                type="number"
                min={1}
                value={snapshot.pageNumbers.startFrom}
                onChange={(e) =>
                  commitSnapshot((prev) => ({
                    ...prev,
                    pageNumbers: { ...prev.pageNumbers, startFrom: Math.max(1, Number(e.target.value)) },
                  }))
                }
                className="w-14 rounded-lg border border-slate-200 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
              />
            </label>
          </div>
        )}
      </div>

      {/* Workspace Body */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Mobile Backdrop for Pages Drawer */}
        {sidebarOpen && mupdfEngine && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 z-30 bg-slate-950/45 md:hidden"
          />
        )}

        {/* Collapsible Left Page-Thumbnail Sidebar (Slide-over drawer on mobile, side column on desktop) */}
        {sidebarOpen && mupdfEngine && (
          <aside className="fixed inset-y-0 left-0 z-40 mt-12 w-56 shrink-0 overflow-y-auto border-r border-slate-200 bg-slate-50/95 p-3 shadow-2xl backdrop-blur md:static md:mt-0 md:w-52 md:shadow-none dark:border-slate-800 dark:bg-slate-900/95">
            <div className="mb-2.5 flex items-center justify-between px-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Layers className="h-3.5 w-3.5" />
                Pages ({snapshot.pages.length})
              </span>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="rounded-md px-1.5 py-0.5 text-[11px] font-bold text-slate-500 hover:bg-slate-200 md:hidden dark:text-slate-400"
              >
                Close
              </button>
            </div>

            <div className="space-y-3">
              {snapshot.pages.map((p, idx) => (
                <PageThumbnail
                  key={p.id}
                  mupdf={mupdfEngine.mupdf}
                  mupdfDoc={mupdfEngine.doc}
                  pageState={p}
                  displayIndex={idx}
                  totalPages={snapshot.pages.length}
                  isActive={activePageIndex === idx}
                  onSelect={() => {
                    setActivePageIndex(idx);
                    pageRefs.current[p.id]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    if (typeof window !== 'undefined' && window.innerWidth < 768) {
                      setSidebarOpen(false);
                    }
                  }}
                  onRotate={() =>
                    commitSnapshot((prev) => ({
                      ...prev,
                      pages: prev.pages.map((pg, i) =>
                        i === idx ? { ...pg, rotationDelta: (pg.rotationDelta + 90) % 360 } : pg
                      ),
                    }))
                  }
                  onDelete={() =>
                    commitSnapshot((prev) => ({
                      ...prev,
                      pages: prev.pages.filter((_, i) => i !== idx),
                    }))
                  }
                  onMoveUp={() => {
                    if (idx === 0) return;
                    commitSnapshot((prev) => {
                      const next = [...prev.pages];
                      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                      return { ...prev, pages: next };
                    });
                  }}
                  onMoveDown={() => {
                    if (idx === snapshot.pages.length - 1) return;
                    commitSnapshot((prev) => {
                      const next = [...prev.pages];
                      [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                      return { ...prev, pages: next };
                    });
                  }}
                />
              ))}
            </div>
          </aside>
        )}

        {/* Main Scrollable PDF Canvas Viewport (Auto Fit-Width + Pinch-to-Zoom + Ctrl+Wheel + Drag-to-Pan) */}
        <div
          ref={viewportRef}
          onPointerDown={(e) => {
            const vp = viewportRef.current;
            if (!vp) return;
            const targetEl = e.target as HTMLElement | null;
            const isInput =
              targetEl &&
              (targetEl.tagName === 'INPUT' ||
                targetEl.tagName === 'TEXTAREA' ||
                targetEl.tagName === 'BUTTON');
            if (isInput) return;

            const shouldPan =
              e.button === 1 ||
              isSpacePan ||
              (e.button === 0 &&
                toolMode === 'select' &&
                (e.target === vp || targetEl?.dataset?.panSurface === 'true' || zoom > 1.02));

            if (shouldPan) {
              if (e.button === 1) e.preventDefault();
              panStateRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                scrollLeft: vp.scrollLeft,
                scrollTop: vp.scrollTop,
                moved: false,
              };
            }
          }}
          onTouchStart={(e) => {
            if (e.touches.length === 2) {
              const dist = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
              );
              pinchRef.current = { dist };
            }
          }}
          onTouchMove={(e) => {
            if (e.touches.length === 2 && pinchRef.current) {
              const dist = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
              );
              const ratio = Math.max(0.5, Math.min(2.2, dist / Math.max(10, pinchRef.current.dist)));
              setLivePinchRatio(ratio);
            }
          }}
          onTouchEnd={() => {
            if (pinchRef.current) {
              pinchRef.current = null;
              if (Math.abs(livePinchRatio - 1) > 0.04) {
                setZoom((z) =>
                  Number(Math.max(0.35, Math.min(3.0, z * livePinchRatio)).toFixed(2))
                );
              }
              setLivePinchRatio(1);
            }
          }}
          className={`flex-1 overflow-auto bg-slate-200/75 px-2 py-2 md:px-4 md:py-4 dark:bg-[#090E1A] ${
            isDraggingPan ? 'cursor-grabbing select-none' : isSpacePan ? 'cursor-grab' : ''
          }`}
          onClick={() => {
            if (suppressNextViewportClickRef.current) {
              suppressNextViewportClickRef.current = false;
              return;
            }
            if (toolMode === 'edit-text') setActiveSpan(null);
          }}
        >
          {loadingDoc && (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="h-8 w-8 animate-spin text-[#2563EB]" />
              <span className="text-sm font-medium">Rendering PDF pages &amp; text layer...</span>
            </div>
          )}

          {docError && (
            <div className="mx-auto mt-16 max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow dark:border-red-900 dark:bg-slate-900">
              <p className="font-bold text-red-600">{docError}</p>
              <button
                type="button"
                onClick={onExit}
                className="mt-4 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white"
              >
                Back to Tools
              </button>
            </div>
          )}

          <div
            style={
              livePinchRatio !== 1
                ? { transform: `scale(${livePinchRatio})`, transformOrigin: 'top center' }
                : undefined
            }
          >
            {!loadingDoc &&
              !docError &&
              mupdfEngine &&
              snapshot.pages.map((p, idx) => (
              <EditorPageView
                key={p.id}
                mupdf={mupdfEngine.mupdf}
                mupdfDoc={mupdfEngine.doc}
                workingBytes={workingBytes}
                pageState={p}
                displayPageNum={idx + 1}
                totalPages={snapshot.pages.length}
                zoom={zoom}
                toolMode={toolMode}
                activeColor={activeColor}
                activeFillColor={activeFillColor}
                activeStrokeWidth={activeStrokeWidth}
                whiteoutAutoMatch={whiteoutAutoMatch}
                snapshot={snapshot}
                selectedObjectId={selectedObjectId}
                activeSpanId={activeSpan?.id || null}
                onBecomeVisible={() => setActivePageIndex(idx)}
                onSelectSpan={(span) => setActiveSpan(span)}
                onCommitSpan={() => setActiveSpan(null)}
                isPanMode={isSpacePan || isDraggingPan}
                onUpdateTextPatch={(patch) =>
                  commitSnapshot(
                    (prev) => ({
                      ...prev,
                      textPatches: { ...prev.textPatches, [patch.spanId]: patch },
                    }),
                    false
                  )
                }
                onSelectObject={(id) => setSelectedObjectId(id)}
                onAddObject={(obj) =>
                  commitSnapshot((prev) => ({
                    ...prev,
                    objects: [...prev.objects, obj],
                  }))
                }
                onUpdateObject={(id, updates, pushHist = true) =>
                  commitSnapshot(
                    (prev) => ({
                      ...prev,
                      objects: prev.objects.map((o) => (o.id === id ? { ...o, ...updates } : o)),
                    }),
                    pushHist
                  )
                }
                onSetPageCrop={(crop) =>
                  commitSnapshot((prev) => ({
                    ...prev,
                    pages: prev.pages.map((pg, i) => (i === idx ? { ...pg, crop } : pg)),
                  }))
                }
                onOpenPhotoReplace={(frame, aspectRatio, bgColor) =>
                  setPhotoReplaceTarget({ frame, aspectRatio, bgColor })
                }
                registerPageRef={(el) => {
                  pageRefs.current[p.id] = el;
                }}
                ocrLang={ocrLang}
                ocrCacheRef={ocrCacheRef}
                onOcrPageInfo={(info) => {
                  if (info.pageIndex === (snapshot.pages[activePageIndex]?.originalPageIndex ?? 0)) {
                    setOcrStatusInfo({ running: info.running, count: info.count, isOcr: info.isOcr });
                  }
                }}
              />
            ))}
          </div>
        </div>
      </div>

      {showSignatureModal && (
        <SignatureModal
          onClose={() => setShowSignatureModal(false)}
          onApplySignature={handleApplySignature}
        />
      )}

      {showStampModal && (
        <StampGeneratorModal
          isProActive={isProActive}
          onClose={() => {
            setShowStampModal(false);
            setToolMode('select');
          }}
          onInsertStamp={handleInsertStamp}
          onRequireProUpgrade={() => {
            setShowStampModal(false);
            setShowUpgradeModal(true);
          }}
        />
      )}

      {showCleanScanModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
                  <CleanSparklesIcon className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Clean & Whiten Current Page
                  </h3>
                  <p className="text-xs text-slate-500">
                    Remove camera shadows, gray lighting & yellow paper tint offline
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCleanScanModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <CleanCloseIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'clean-color' as const, label: 'Clean Color' },
                  { id: 'strong-whiten' as const, label: 'Strong Whiten' },
                  { id: 'crisp-bw' as const, label: 'Crisp Document B&W' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setCleanMode(opt.id);
                      void generateCleanPreview(opt.id);
                    }}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition-all ${
                      cleanMode === opt.id
                        ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-2.5 text-center">
                  <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Before
                  </div>
                  <div className="flex h-52 items-center justify-center overflow-hidden rounded-xl bg-white">
                    {cleanPreviewUrls ? (
                      <img
                        src={cleanPreviewUrls.original}
                        alt="Before cleaning"
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <CleanLoaderIcon className="h-6 w-6 animate-spin text-[#2563EB]" />
                    )}
                  </div>
                </div>
                <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-2.5 text-center">
                  <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#2563EB]">
                    After (Crisp White)
                  </div>
                  <div className="flex h-52 items-center justify-center overflow-hidden rounded-xl bg-white">
                    {cleanBusy ? (
                      <CleanLoaderIcon className="h-6 w-6 animate-spin text-[#2563EB]" />
                    ) : cleanPreviewUrls ? (
                      <img
                        src={cleanPreviewUrls.cleaned}
                        alt="After cleaning"
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCleanScanModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={cleanBusy}
                  onClick={handleApplyCleanPage}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-xs font-bold text-white shadow-md hover:bg-[#1D4ED8] disabled:opacity-60"
                >
                  {cleanBusy && <CleanLoaderIcon className="h-3.5 w-3.5 animate-spin" />}
                  Apply Clean Scan to Page
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {photoReplaceTarget && (
        <PhotoReplaceModal
          frameAspectRatio={photoReplaceTarget.aspectRatio}
          onClose={() => setPhotoReplaceTarget(null)}
          onApplyPhoto={(pngDataUrl) => {
            const { frame, bgColor } = photoReplaceTarget;
            const bgObjId = `bg-${Date.now()}`;
            const imgObjId = `img-${Date.now() + 1}`;
            commitSnapshot((prev) => ({
              ...prev,
              objects: [
                ...prev.objects,
                {
                  id: bgObjId,
                  type: 'whiteout',
                  pageIndex: frame.pageIndex,
                  nx: frame.nx,
                  ny: frame.ny,
                  nw: frame.nw,
                  nh: frame.nh,
                  fillColor: bgColor,
                },
                {
                  id: imgObjId,
                  type: 'image',
                  pageIndex: frame.pageIndex,
                  nx: frame.nx,
                  ny: frame.ny,
                  nw: frame.nw,
                  nh: frame.nh,
                  imageDataUrl: pngDataUrl,
                },
              ],
            }));
            setPhotoReplaceTarget(null);
            setToolMode('select');
            setSelectedObjectId(imgObjId);
          }}
        />
      )}

      {showExportModal && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!exporting) setShowExportModal(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                  Export &amp; Download PDF
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  File: <span className="font-semibold text-slate-700 dark:text-slate-200">{fileName}</span>
                </p>
              </div>
              <button
                type="button"
                disabled={exporting}
                onClick={() => setShowExportModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <CleanCloseIcon className="h-4 w-4" />
              </button>
            </div>

            <TargetKbSelector
              targetKb={exportTargetKb}
              onChange={setExportTargetKb}
              label="Target File Size (KB) Before Download"
            />

            <div className="mt-5 flex items-center gap-2.5">
              <button
                type="button"
                disabled={exporting}
                onClick={() => setShowExportModal(false)}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void executeDownloadPdf(exportTargetKb)}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-xs font-bold text-white shadow-md hover:bg-[#1D4ED8] disabled:opacity-60"
              >
                {exporting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{exportTargetKb ? 'Optimizing KB...' : 'Exporting PDF...'}</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    <span>Download PDF</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {downloadToast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-xl">
          <Check className="h-4 w-4" />
          <span>{downloadToast}</span>
        </div>
      )}

      {passwordPrompt && (
        <PdfPasswordModal
          fileName={fileName}
          incorrectPassword={passwordPrompt.incorrect}
          busy={passwordPrompt.busy}
          errorMessage={passwordPrompt.error}
          onSubmit={(pwd) => void handlePasswordUnlock(pwd)}
          onCancel={() => {
            setPasswordPrompt(null);
            onExit();
          }}
        />
      )}
    </div>
  );
};

const ToolbarBtn: React.FC<{
  active: boolean;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  highlight?: boolean;
  onClick: () => void;
}> = ({ active, icon: Icon, label, highlight, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all md:px-3 ${
      active
        ? 'bg-[#2563EB] text-white shadow-sm shadow-blue-600/25'
        : highlight
          ? 'border border-blue-200 bg-blue-50/70 text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
          : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
    }`}
  >
    <Icon className="h-3.5 w-3.5" />
    <span>{label}</span>
  </button>
);
