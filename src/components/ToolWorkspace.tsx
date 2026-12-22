import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FilePlus,
  FileUp,
  Loader2,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
  Archive,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import type { ToolDefinition } from '../types/pdf';
import { ToolIcon } from './ToolIcon';
import { TargetKbSelector } from './TargetKbSelector';
import { PdfPasswordModal } from './PdfPasswordModal';
import {
  createSamplePdf,
  downloadBytes,
  formatFileSize,
  isPdfPasswordError,
  loadPdfJsDocument,
  renderPdfPageToCanvas,
} from '../utils/pdfWorker';
import {
  confirmLargeFileOnMobile,
  releaseCanvasMemory,
} from '../utils/pdfCanvasCore';
import { reportSystemError } from '../utils/systemErrorTracker';
import { isNativeApp } from '../utils/nativeFile';
import { useAuth } from '../contexts/AuthContext';
import {
  applyTargetKbToPdf,
  compressPdf,
  docxToPdf,
  htmlOrTextToPdf,
  imagesToPdf,
  mergePdfs,
  pdfToCsvTables,
  pdfToImages,
  pdfToPlainText,
  pdfToWordDocx,
  protectPdfWithPassword,
  splitPdf,
  transformPdfPages,
  unlockPdfWithPassword,
  type CompressLevel,
  type RenderedPageImage,
} from '../utils/pdfTools';
import {
  cleanImageDataUrl,
  cleanPdfAllPages,
  type ScanCleanMode,
} from '../utils/indianPdfTools';

interface ToolWorkspaceProps {
  tool: ToolDefinition;
  onBack: () => void;
  onOpenInEditor: (bytes: Uint8Array, name: string) => void;
}

interface LoadedFileItem {
  id: string;
  name: string;
  size: number;
  bytes: Uint8Array;
  file: File;
  pageCount?: number;
}

interface VisualPageTile {
  id: string;
  originalIndex: number;
  rotationDelta: number;
  selected: boolean;
}

const PageThumbTile: React.FC<{
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  tile: VisualPageTile;
  displayNum: number;
  mode: 'delete-pages' | 'extract-pages' | 'rotate-pdf' | 'rearrange-pages';
  canMoveLeft: boolean;
  canMoveRight: boolean;
  onToggleSelect: () => void;
  onRotate: (delta: number) => void;
  onMove: (dir: -1 | 1) => void;
}> = ({
  pdfDoc,
  tile,
  displayNum,
  mode,
  canMoveLeft,
  canMoveRight,
  onToggleSelect,
  onRotate,
  onMove,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const page = await pdfDoc.getPage(tile.originalIndex + 1);
        if (cancelled || !canvasRef.current) return;
        await renderPdfPageToCanvas(page, canvasRef.current, 0.28, tile.rotationDelta);
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, tile.originalIndex, tile.rotationDelta]);

  const isSelectMode = mode === 'delete-pages' || mode === 'extract-pages';
  const borderCls =
    mode === 'delete-pages' && tile.selected
      ? 'border-red-500 bg-red-50/70 ring-2 ring-red-400/40 dark:bg-red-950/30'
      : mode === 'extract-pages' && tile.selected
        ? 'border-[#2563EB] bg-blue-50/70 ring-2 ring-blue-500/40 dark:bg-blue-950/30'
        : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800';

  return (
    <div
      onClick={() => {
        if (isSelectMode) onToggleSelect();
      }}
      className={`group relative flex flex-col rounded-2xl border p-3 transition-all ${
        isSelectMode ? 'cursor-pointer' : ''
      } ${borderCls}`}
    >
      {isSelectMode && (
        <span
          className={`absolute right-2.5 top-2.5 z-10 flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold shadow ${
            tile.selected
              ? mode === 'delete-pages'
                ? 'bg-red-600 text-white'
                : 'bg-[#2563EB] text-white'
              : 'border border-slate-300 bg-white/90 text-slate-400 dark:border-slate-600 dark:bg-slate-900'
          }`}
        >
          {tile.selected ? (mode === 'delete-pages' ? '✕' : '✓') : ''}
        </span>
      )}

      <div className="flex h-44 items-center justify-center overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-900">
        <canvas ref={canvasRef} className="max-h-full max-w-full object-contain" />
      </div>

      <div className="mt-2.5 flex items-center justify-between">
        <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
          Page {displayNum}{' '}
          {displayNum !== tile.originalIndex + 1 && (
            <span className="text-[10px] text-slate-400">(orig {tile.originalIndex + 1})</span>
          )}
        </span>

        {mode === 'rotate-pdf' && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onRotate(270)}
              title="Rotate Left"
              className="rounded-lg border border-slate-200 p-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onRotate(90)}
              title="Rotate Right"
              className="rounded-lg border border-slate-200 p-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-700"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {mode === 'rearrange-pages' && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!canMoveLeft}
              onClick={() => onMove(-1)}
              className="rounded-lg border border-slate-200 px-1.5 py-0.5 text-xs font-bold hover:bg-slate-100 disabled:opacity-30 dark:border-slate-700 dark:hover:bg-slate-700"
            >
              ←
            </button>
            <button
              type="button"
              disabled={!canMoveRight}
              onClick={() => onMove(1)}
              className="rounded-lg border border-slate-200 px-1.5 py-0.5 text-xs font-bold hover:bg-slate-100 disabled:opacity-30 dark:border-slate-700 dark:hover:bg-slate-700"
            >
              →
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export const ToolWorkspace: React.FC<ToolWorkspaceProps> = ({
  tool,
  onBack,
  onOpenInEditor,
}) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [files, setFiles] = useState<LoadedFileItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Tool-specific states
  const [dpiScale, setDpiScale] = useState(2);
  const [renderedImages, setRenderedImages] = useState<RenderedPageImage[]>([]);
  const [imagesZip, setImagesZip] = useState<Blob | null>(null);

  const [extractedText, setExtractedText] = useState('');
  const [copiedText, setCopiedText] = useState(false);

  const [csvResult, setCsvResult] = useState<{
    csv: string;
    previewRows: string[][];
    totalRows: number;
  } | null>(null);

  const [imagePageMode, setImagePageMode] = useState<'a4' | 'letter' | 'fit'>('a4');

  const [htmlInput, setHtmlInput] = useState(
    `<h1>Gear95 Sample Report</h1>\n<p>Convert clean HTML or plain text directly into a paginated PDF inside your browser.</p>\n<ul>\n  <li>100% Client-Side Generation</li>\n  <li>No Watermarks or Server Uploads</li>\n</ul>`
  );
  const [htmlMode, setHtmlMode] = useState<'html' | 'text'>('html');

  const [splitMode, setSplitMode] = useState<'all' | 'ranges'>('all');
  const [splitRanges, setSplitRanges] = useState('1-1, 2-2');
  const [splitResults, setSplitResults] = useState<{
    files: Array<{ name: string; bytes: Uint8Array }>;
    zipBlob: Blob;
  } | null>(null);

  const [compressLevel, setCompressLevel] = useState<CompressLevel>('under-250kb');
  const [customTargetKb, setCustomTargetKb] = useState<number>(150);
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [compressedResult, setCompressedResult] = useState<{
    bytes: Uint8Array;
    origSize: number;
    newSize: number;
    previewUrl?: string | null;
  } | null>(null);

  const [scanCleanMode, setScanCleanMode] = useState<ScanCleanMode>('clean-color');
  const [cleanedScanResult, setCleanedScanResult] = useState<{
    pdfBytes: Uint8Array;
    jpgBlob?: Blob;
    pages: Array<{ pageNumber: number; originalDataUrl: string; cleanedDataUrl: string }>;
  } | null>(null);

  // Visual Page Tiles (for Delete, Extract, Rotate, Rearrange)
  const [pdfJsDoc, setPdfJsDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageTiles, setPageTiles] = useState<VisualPageTile[]>([]);

  // Protect / Unlock PDF
  const [securityAction, setSecurityAction] = useState<'protect' | 'unlock'>(
    tool.id === 'unlock-pdf' ? 'unlock' : 'protect'
  );
  const [password, setPassword] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [allowPrint, setAllowPrint] = useState(true);
  const [allowCopy, setAllowCopy] = useState(true);
  const [allowModify, setAllowModify] = useState(true);
  const [lockedPdfQueue, setLockedPdfQueue] = useState<Array<{
    file: File;
    bytes: Uint8Array;
    incorrect: boolean;
    busy: boolean;
    error: string | null;
  }>>([]);
  const [generatedPdf, setGeneratedPdf] = useState<{
    bytes: Uint8Array;
    name: string;
    previewUrl?: string | null;
    isEncrypted?: boolean;
  } | null>(null);
  const [generatedDocx, setGeneratedDocx] = useState<{ blob: Blob; name: string } | null>(null);

  // Reset tool outputs when switching tools
  useEffect(() => {
    setFiles([]);
    setErrorMsg(null);
    setStatusMsg(null);
    setRenderedImages([]);
    setImagesZip(null);
    setExtractedText('');
    setCsvResult(null);
    setSplitResults(null);
    setCompressedResult(null);
    setCleanedScanResult(null);
    setPdfJsDoc(null);
    setPageTiles([]);
    setGeneratedPdf(null);
    setGeneratedDocx(null);
    setPassword('');
    setOwnerPassword('');
    setTargetKb(null);
    setSecurityAction(tool.id === 'unlock-pdf' ? 'unlock' : 'protect');
  }, [tool.id]);

  const isVisualPageTool =
    tool.id === 'delete-pages' ||
    tool.id === 'extract-pages' ||
    tool.id === 'rotate-pdf' ||
    tool.id === 'rearrange-pages';

  const isPdfSingleInput =
    tool.coreGroup === 'convert-from' ||
    tool.id === 'split-pdf' ||
    tool.id === 'compress-pdf' ||
    tool.id === 'protect-pdf' ||
    tool.id === 'unlock-pdf' ||
    isVisualPageTool;

  const loadFiles = async (incoming: FileList | File[]) => {
    if (!requireAuthForAction()) return;
    setErrorMsg(null);
    setStatusMsg(null);
    const list = Array.from(incoming);
    if (list.length === 0) return;
    if (!confirmLargeFileOnMobile(list)) return;

    const loaded: LoadedFileItem[] = [];
    const needUnlock: Array<{
      file: File;
      bytes: Uint8Array;
      incorrect: boolean;
      busy: boolean;
      error: string | null;
    }> = [];
    for (const f of list) {
      const buf = new Uint8Array(await f.arrayBuffer());
      let pageCount: number | undefined;
      if (f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf') {
        try {
          const doc = await loadPdfJsDocument(buf);
          pageCount = doc.numPages;
          if (isVisualPageTool) {
            setPdfJsDoc(doc);
            setPageTiles(
              Array.from({ length: doc.numPages }, (_, i) => ({
                id: `tile-${i}-${Date.now()}`,
                originalIndex: i,
                rotationDelta: 0,
                selected: false,
              }))
            );
          }
          loaded.push({
            id: `${f.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: f.name,
            size: f.size,
            bytes: buf,
            file: f,
            pageCount,
          });
        } catch (err) {
          const pwdErr = isPdfPasswordError(err);
          if (pwdErr && tool.id !== 'unlock-pdf') {
            needUnlock.push({
              file: f,
              bytes: buf,
              incorrect: pwdErr === 'incorrect-password',
              busy: false,
              error: null,
            });
          } else if (tool.id === 'unlock-pdf') {
            loaded.push({
              id: `${f.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: f.name,
              size: f.size,
              bytes: buf,
              file: f,
              pageCount,
            });
          } else {
            const msg = err instanceof Error ? err.message : `Unable to open ${f.name}`;
            setErrorMsg(msg);
          }
        }
      } else {
        loaded.push({
          id: `${f.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: f.name,
          size: f.size,
          bytes: buf,
          file: f,
          pageCount,
        });
      }
    }
    if (needUnlock.length > 0) {
      setLockedPdfQueue((prev) => [...prev, ...needUnlock]);
    }

    if (tool.multiple) {
      if (loaded.length > 0) setFiles((prev) => [...prev, ...loaded]);
    } else if (loaded[0]) {
      setFiles([loaded[0]]);
    }

    if (tool.id === 'html-to-pdf' && loaded[0]) {
      const text = new TextDecoder().decode(loaded[0].bytes);
      setHtmlInput(text);
      setHtmlMode(loaded[0].name.toLowerCase().endsWith('.txt') ? 'text' : 'html');
    }
  };

  const handleLoadSamplePdf = async () => {
    if (!requireAuthForAction()) return;
    setErrorMsg(null);
    try {
      const sampleBytes = await createSamplePdf();
      const file = new File([sampleBytes.slice()], 'gear95-sample.pdf', {
        type: 'application/pdf',
      });
      await loadFiles([file]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create sample PDF.';
      setErrorMsg(msg);
      void reportSystemError(
        tool.name,
        msg,
        err instanceof Error ? err.stack : undefined
      );
    }
  };

  const primaryFile = files[0];

  const safeDownload = async (
    data: Uint8Array | Blob,
    fileName: string,
    mimeType = 'application/pdf'
  ) => {
    try {
      if (!(await consumeTrialOrRequirePro())) return;
      await downloadBytes(data, fileName, mimeType);
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Failed to export ${fileName}.`;
      setErrorMsg(msg);
      void reportSystemError(
        tool.name,
        msg,
        err instanceof Error ? err.stack : undefined
      );
    }
  };

  const renderFirstPagePreview = async (bytes: Uint8Array): Promise<string | null> => {
    const canvas = document.createElement('canvas');
    try {
      const pdf = await loadPdfJsDocument(bytes);
      const page = await pdf.getPage(1);
      await renderPdfPageToCanvas(page, canvas, 1.35);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      await pdf.cleanup?.();
      return dataUrl;
    } catch {
      return null;
    } finally {
      releaseCanvasMemory(canvas);
    }
  };

  const setReadyPdfPreview = async (
    bytes: Uint8Array,
    name: string,
    isEncrypted = false
  ) => {
    const finalBytes = isEncrypted ? bytes : await applyTargetKbToPdf(bytes, targetKb);
    const previewUrl = isEncrypted ? null : await renderFirstPagePreview(finalBytes);
    setGeneratedPdf({ bytes: finalBytes, name, previewUrl, isEncrypted });
  };

  const handleRunAction = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setGeneratedPdf(null);
    setGeneratedDocx(null);
    setCleanedScanResult(null);

    if (tool.id === 'delete-pages' && pageTiles.filter((t) => !t.selected).length === 0) {
      setErrorMsg('You cannot delete every page of the PDF.');
      return;
    }
    if (tool.id === 'extract-pages' && pageTiles.filter((t) => t.selected).length === 0) {
      setErrorMsg('Select at least one page to extract.');
      return;
    }
    if ((tool.id === 'protect-pdf' || tool.id === 'unlock-pdf') && !password.trim()) {
      setErrorMsg(
        securityAction === 'protect'
          ? 'Please enter a password to encrypt this PDF.'
          : 'Please enter the PDF password to unlock it.'
      );
      return;
    }
    if (!requireAuthForAction()) return;
    setProcessing(true);
    try {
      switch (tool.id) {
        case 'pdf-to-word': {
          if (!primaryFile) break;
          const blob = await pdfToWordDocx(primaryFile.bytes);
          const outName = primaryFile.name.replace(/\.pdf$/i, '') + '.docx';
          setGeneratedDocx({ blob, name: outName });
          setStatusMsg(`Ready: ${outName} (${formatFileSize(blob.size)}). Review & Download below.`);
          break;
        }
        case 'pdf-to-jpg':
        case 'pdf-to-png': {
          if (!primaryFile) break;
          const fmt = tool.id === 'pdf-to-jpg' ? 'jpeg' : 'png';
          const res = await pdfToImages(
            primaryFile.bytes,
            fmt,
            dpiScale,
            0.92,
            primaryFile.name.replace(/\.pdf$/i, '')
          );
          setRenderedImages(res.images);
          setImagesZip(res.zipBlob);
          setStatusMsg(`Rendered ${res.images.length} ${fmt.toUpperCase()} preview(s).`);
          break;
        }
        case 'pdf-to-excel': {
          if (!primaryFile) break;
          const res = await pdfToCsvTables(primaryFile.bytes);
          setCsvResult(res);
          setStatusMsg(`Extracted ${res.totalRows} table rows completely offline. Preview ready!`);
          break;
        }
        case 'pdf-to-text': {
          if (!primaryFile) break;
          const txt = await pdfToPlainText(primaryFile.bytes);
          setExtractedText(txt);
          setStatusMsg('Text extracted cleanly. Preview ready!');
          break;
        }
        case 'clean-scan': {
          if (!primaryFile) break;
          const isPdf =
            primaryFile.name.toLowerCase().endsWith('.pdf') ||
            primaryFile.file.type === 'application/pdf';
          if (isPdf) {
            const res = await cleanPdfAllPages(primaryFile.bytes, scanCleanMode);
            const sizedPdf = await applyTargetKbToPdf(res.pdfBytes, targetKb);
            setCleanedScanResult({ pdfBytes: sizedPdf, pages: res.pages });
            setStatusMsg(
              `Cleaned & whitened ${res.pages.length} scanned page(s) (${formatFileSize(sizedPdf.length)}). Preview ready!`
            );
          } else {
            const dataUrl = await new Promise<string>((resolve, reject) => {
              const r = new FileReader();
              r.onload = () => resolve(String(r.result || ''));
              r.onerror = () => reject(new Error('Failed to read image file.'));
              r.readAsDataURL(primaryFile.file);
            });
            const res = await cleanImageDataUrl(dataUrl, scanCleanMode);
            const sizedPdf = await applyTargetKbToPdf(res.pdfBytes, targetKb);
            setCleanedScanResult({
              pdfBytes: sizedPdf,
              jpgBlob: res.jpgBlob,
              pages: [
                {
                  pageNumber: 1,
                  originalDataUrl: res.originalDataUrl,
                  cleanedDataUrl: res.cleanedDataUrl,
                },
              ],
            });
            setStatusMsg('Removed shadows & background tint! Compare Before/After below.');
          }
          break;
        }
        case 'word-to-pdf': {
          if (!primaryFile) break;
          const { pdfBytes } = await docxToPdf(primaryFile.file);
          const outName = primaryFile.name.replace(/\.docx$/i, '') + '.pdf';
          await setReadyPdfPreview(pdfBytes, outName);
          setStatusMsg(`Converted ${primaryFile.name} cleanly. Preview ready!`);
          break;
        }
        case 'jpg-to-pdf':
        case 'png-to-pdf': {
          if (files.length === 0) break;
          const pdfBytes = await imagesToPdf(
            files.map((f) => f.file),
            imagePageMode
          );
          const outName = 'gear95-images.pdf';
          await setReadyPdfPreview(pdfBytes, outName);
          setStatusMsg(`Created PDF from ${files.length} image(s). Preview ready!`);
          break;
        }
        case 'html-to-pdf': {
          const pdfBytes = await htmlOrTextToPdf(htmlInput, htmlMode === 'html');
          const outName = 'gear95-document.pdf';
          await setReadyPdfPreview(pdfBytes, outName);
          setStatusMsg('PDF generated cleanly. Preview ready!');
          break;
        }
        case 'merge-pdf': {
          if (files.length < 2) {
            setErrorMsg('Please add at least 2 PDF files to merge.');
            break;
          }
          const pdfBytes = await mergePdfs(files.map((f) => f.bytes));
          const outName = 'gear95-merged.pdf';
          await setReadyPdfPreview(pdfBytes, outName);
          setStatusMsg(`Merged ${files.length} PDFs into ${outName}. Preview ready!`);
          break;
        }
        case 'split-pdf': {
          if (!primaryFile) break;
          const res = await splitPdf(primaryFile.bytes, splitMode, splitRanges);
          if (res.files.length === 0) {
            setErrorMsg('No valid page ranges matched this PDF.');
            break;
          }
          setSplitResults(res);
          setStatusMsg(`Split into ${res.files.length} PDF file(s). Ready to download!`);
          break;
        }
        case 'compress-pdf': {
          if (!primaryFile) break;
          const compressed = await compressPdf(primaryFile.bytes, compressLevel, customTargetKb);
          const previewUrl = await renderFirstPagePreview(compressed);
          setCompressedResult({
            bytes: compressed,
            origSize: primaryFile.size,
            newSize: compressed.length,
            previewUrl,
          });
          setStatusMsg('Compression complete! Inspect quality & size below before downloading.');
          break;
        }
        case 'delete-pages': {
          if (!primaryFile) break;
          const remaining = pageTiles.filter((t) => !t.selected);
          if (remaining.length === 0) {
            setErrorMsg('You cannot delete every page of the PDF.');
            break;
          }
          const out = await transformPdfPages(
            primaryFile.bytes,
            remaining.map((t) => ({
              originalIndex: t.originalIndex,
              rotationDelta: t.rotationDelta,
            }))
          );
          const outName = primaryFile.name.replace(/\.pdf$/i, '-pages-deleted.pdf');
          await setReadyPdfPreview(out, outName);
          setStatusMsg(`Updated PDF with ${remaining.length} page(s). Preview ready!`);
          break;
        }
        case 'extract-pages': {
          if (!primaryFile) break;
          const picked = pageTiles.filter((t) => t.selected);
          if (picked.length === 0) {
            setErrorMsg('Select at least one page to extract.');
            break;
          }
          const out = await transformPdfPages(
            primaryFile.bytes,
            picked.map((t) => ({
              originalIndex: t.originalIndex,
              rotationDelta: t.rotationDelta,
            }))
          );
          const outName = primaryFile.name.replace(/\.pdf$/i, '-extracted.pdf');
          await setReadyPdfPreview(out, outName);
          setStatusMsg(`Extracted ${picked.length} page(s). Preview ready!`);
          break;
        }
        case 'rotate-pdf':
        case 'rearrange-pages': {
          if (!primaryFile) break;
          const out = await transformPdfPages(
            primaryFile.bytes,
            pageTiles.map((t) => ({
              originalIndex: t.originalIndex,
              rotationDelta: t.rotationDelta,
            }))
          );
          const suffix = tool.id === 'rotate-pdf' ? '-rotated.pdf' : '-reordered.pdf';
          const outName = primaryFile.name.replace(/\.pdf$/i, suffix);
          await setReadyPdfPreview(out, outName);
          setStatusMsg(`Updated ${outName}. Preview ready!`);
          break;
        }
        case 'protect-pdf':
        case 'unlock-pdf': {
          if (!primaryFile) break;
          if (!password.trim()) {
            setErrorMsg('Please enter the PDF password.');
            break;
          }
          if (securityAction === 'protect') {
            const encrypted = await protectPdfWithPassword(
              primaryFile.bytes,
              password,
              ownerPassword || password,
              { printing: allowPrint, copying: allowCopy, modifying: allowModify }
            );
            const outName = primaryFile.name.replace(/\.pdf$/i, '-protected.pdf');
            await setReadyPdfPreview(encrypted, outName, true);
            setStatusMsg(`Encrypted with AES-256 (${formatFileSize(encrypted.length)}). Ready to download!`);
          } else {
            const unlocked = await unlockPdfWithPassword(primaryFile.bytes, password);
            const outName = primaryFile.name.replace(/\.pdf$/i, '-unlocked.pdf');
            await setReadyPdfPreview(unlocked, outName, false);
            setStatusMsg(`Unlocked cleanly (${formatFileSize(unlocked.length)}). Preview ready!`);
          }
          break;
        }
      }
    } catch (err: unknown) {
      const pwdErr = isPdfPasswordError(err);
      if (pwdErr && primaryFile) {
        if (tool.id === 'unlock-pdf') {
          setErrorMsg('Incorrect PDF password. Please check the password and try again.');
        } else {
          setLockedPdfQueue([
            {
              file: primaryFile.file,
              bytes: primaryFile.bytes,
              incorrect: pwdErr === 'incorrect-password',
              busy: false,
              error: null,
            },
          ]);
        }
      } else {
        const msg = err instanceof Error ? err.message : 'An unexpected error occurred.';
        setErrorMsg(msg);
        void reportSystemError(
          tool.name,
          msg,
          err instanceof Error ? err.stack : undefined
        );
      }
    } finally {
      setProcessing(false);
    }
  };

  const canRun =
    tool.id === 'html-to-pdf'
      ? htmlInput.trim().length > 0
      : tool.id === 'merge-pdf'
        ? files.length >= 2
        : files.length >= 1;

  const isNative = isNativeApp();

  return (
    <main className={`mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 ${isNative ? 'pb-24' : ''}`}>
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>All PDF Tools</span>
      </button>

      {/* Header */}
      <div className="mb-8 flex flex-col items-center text-center">
        <div
          className={`mb-3 flex h-14 w-14 items-center justify-center rounded-2xl shadow-sm ${tool.accentBg} ${tool.accentText}`}
        >
          <ToolIcon name={tool.iconName} className="h-7 w-7" />
        </div>
        <h1 className="font-display text-3xl font-extrabold text-slate-900 dark:text-white">
          {tool.name}
        </h1>
        <p className="mt-1.5 max-w-xl text-sm text-slate-600 dark:text-slate-400">
          {tool.shortDesc}
        </p>
        <span className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          <ShieldCheck className="h-4 w-4" />
          100% Client-Side • Zero Uploads
        </span>
      </div>

      {/* Main Card */}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-lg shadow-slate-200/50 sm:p-8 dark:border-slate-800 dark:bg-slate-900/90 dark:shadow-none">
        {/* HTML / Text to PDF Editor Input */}
        {tool.id === 'html-to-pdf' && (
          <div className="mb-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHtmlMode('html')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                    htmlMode === 'html'
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  HTML Markup
                </button>
                <button
                  type="button"
                  onClick={() => setHtmlMode('text')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                    htmlMode === 'text'
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  Plain Text
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!requireAuthForAction()) return;
                  fileInputRef.current?.click();
                }}
                className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                Or load .html / .txt file
              </button>
            </div>
            <textarea
              rows={9}
              value={htmlInput}
              onChange={(e) => setHtmlInput(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        )}

        {/* Upload Dropzone */}
        <input
          ref={fileInputRef}
          type="file"
          accept={tool.acceptedFiles}
          multiple={Boolean(tool.multiple)}
          className="hidden"
          onChange={(e) => {
            if (e.target.files) loadFiles(e.target.files);
            e.target.value = '';
          }}
        />

        {(files.length === 0 || tool.multiple) && tool.id !== 'html-to-pdf' && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (e.dataTransfer.files) loadFiles(e.dataTransfer.files);
            }}
            onClick={() => {
              if (!requireAuthForAction()) return;
              fileInputRef.current?.click();
            }}
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition-all ${
              dragging
                ? 'border-[#2563EB] bg-blue-50/70 dark:bg-blue-950/30'
                : 'border-blue-300/80 bg-slate-50/70 hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800/40'
            }`}
          >
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow">
              {tool.multiple && files.length > 0 ? (
                <FilePlus className="h-6 w-6" />
              ) : (
                <FileUp className="h-6 w-6" />
              )}
            </div>
            <p className="text-sm font-bold text-slate-800 dark:text-white">
              {tool.multiple && files.length > 0
                ? 'Add more files to combine'
                : `Select or drop ${
                    tool.id === 'word-to-pdf'
                      ? 'DOCX'
                      : tool.id === 'jpg-to-pdf'
                        ? 'JPG'
                        : tool.id === 'png-to-pdf'
                          ? 'PNG'
                          : tool.id === 'clean-scan'
                            ? 'Scanned PDF or Photo'
                            : 'PDF'
                  } file${tool.multiple ? 's' : ''}`}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Processed locally in your browser
            </p>

            {isPdfSingleInput && files.length === 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleLoadSamplePdf();
                }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-blue-600 shadow-xs hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400"
              >
                <Wand2 className="h-3.5 w-3.5" />
                <span>Test with Sample PDF</span>
              </button>
            )}
          </div>
        )}

        {/* Selected Files List */}
        {files.length > 0 && tool.id !== 'html-to-pdf' && (
          <div className="mt-5 space-y-2.5">
            {files.map((item, idx) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/60"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-800 dark:text-white">
                    {tool.multiple ? `${idx + 1}. ` : ''}
                    {item.name}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {formatFileSize(item.size)}
                    {item.pageCount ? ` • ${item.pageCount} pages` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  {tool.multiple && (
                    <>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          setFiles((prev) => {
                            const next = [...prev];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            return next;
                          })
                        }
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-700"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === files.length - 1}
                        onClick={() =>
                          setFiles((prev) => {
                            const next = [...prev];
                            [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                            return next;
                          })
                        }
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-700"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setFiles((prev) => prev.filter((f) => f.id !== item.id));
                      if (!tool.multiple) {
                        setPdfJsDoc(null);
                        setPageTiles([]);
                      }
                    }}
                    className="rounded-lg p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/60"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Tool-specific Option Panels */}
        {(tool.id === 'pdf-to-jpg' || tool.id === 'pdf-to-png') && primaryFile && (
          <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Render Quality:
            </span>
            {[
              { label: 'Standard (72 DPI)', val: 1 },
              { label: 'High (150 DPI)', val: 2 },
              { label: 'Ultra (220 DPI)', val: 3 },
            ].map((opt) => (
              <button
                key={opt.val}
                type="button"
                onClick={() => setDpiScale(opt.val)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  dpiScale === opt.val
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-white text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {(tool.id === 'jpg-to-pdf' || tool.id === 'png-to-pdf') && files.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Page Layout:
            </span>
            {[
              { id: 'a4' as const, label: 'A4 Portrait' },
              { id: 'letter' as const, label: 'US Letter' },
              { id: 'fit' as const, label: 'Fit to Image' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setImagePageMode(opt.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  imagePageMode === opt.id
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-white text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {tool.id === 'split-pdf' && primaryFile && (
          <div className="mt-5 space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSplitMode('all')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold ${
                  splitMode === 'all'
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-white text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                Split Every Page
              </button>
              <button
                type="button"
                onClick={() => setSplitMode('ranges')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold ${
                  splitMode === 'ranges'
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-white text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                Custom Page Ranges
              </button>
            </div>
            {splitMode === 'ranges' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Comma-separated ranges (each group becomes one PDF):
                </label>
                <input
                  type="text"
                  value={splitRanges}
                  onChange={(e) => setSplitRanges(e.target.value)}
                  placeholder="e.g. 1-2, 3-5"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            )}
          </div>
        )}

        {tool.id === 'clean-scan' && primaryFile && (
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {[
              {
                id: 'clean-color' as const,
                title: 'Auto Clean & Whiten (Color)',
                desc: 'Turns gray shadows & yellow tint crystal white while keeping stamps/photos vivid.',
              },
              {
                id: 'strong-whiten' as const,
                title: 'Strong Shadow Removal',
                desc: 'Best for dim lighting, camera glare & folded document backgrounds.',
              },
              {
                id: 'crisp-bw' as const,
                title: 'Crisp B&W Print Ink',
                desc: 'Razor-sharp black ink on pure white paper for xerox-quality printing.',
              },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setScanCleanMode(m.id)}
                className={`rounded-xl border p-3.5 text-left transition-all ${
                  scanCleanMode === m.id
                    ? 'border-[#2563EB] bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                    : 'border-slate-200 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-800/40'
                }`}
              >
                <div className="text-xs font-bold text-slate-900 dark:text-white">{m.title}</div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{m.desc}</div>
              </button>
            ))}
          </div>
        )}

        {tool.id === 'compress-pdf' && primaryFile && (
          <div className="mt-5 space-y-3">
            <div className="grid gap-2.5 sm:grid-cols-3">
              {[
                {
                  id: 'under-50kb' as const,
                  title: 'Under 50 KB (Target)',
                  desc: 'Ultra-compact micro size for strict govt portal limits.',
                },
                {
                  id: 'under-100kb' as const,
                  title: 'Under 100 KB (Target)',
                  desc: 'Best for SSC / UPSC / Scholarship & Govt portal PDF uploads.',
                },
                {
                  id: 'under-200kb' as const,
                  title: 'Under 200 KB (Target)',
                  desc: 'Crisp readable multi-page documents under 200 KB.',
                },
                {
                  id: 'under-250kb' as const,
                  title: 'Under 250 KB (Target)',
                  desc: 'Ideal for portal forms, job applications & e-District docs.',
                },
                {
                  id: 'under-500kb' as const,
                  title: 'Under 500 KB (Target)',
                  desc: 'High-clarity marksheets & forms under 500 KB.',
                },
                {
                  id: 'custom-kb' as const,
                  title: 'Custom Target KB',
                  desc: 'Enter your exact portal maximum KB size limit.',
                },
                {
                  id: 'lossless' as const,
                  title: 'Original (Lossless Optimize)',
                  desc: 'Optimizes PDF object streams without changing image quality.',
                },
              ].map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => setCompressLevel(lvl.id)}
                  className={`rounded-xl border p-3 text-left transition-all ${
                    compressLevel === lvl.id
                      ? 'border-[#2563EB] bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                      : 'border-slate-200 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-800/40'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-white">{lvl.title}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {lvl.desc}
                  </div>
                </button>
              ))}
            </div>

            {compressLevel === 'custom-kb' && (
              <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50/50 px-4 py-2.5">
                <label className="text-xs font-bold text-slate-700">Target Max Size (KB):</label>
                <input
                  type="number"
                  min={10}
                  max={5000}
                  value={customTargetKb}
                  onChange={(e) => setCustomTargetKb(Math.max(10, Number(e.target.value) || 50))}
                  className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-900"
                />
                <span className="text-[11px] font-medium text-slate-500">KB</span>
              </div>
            )}
          </div>
        )}

        {/* Visual Page Grid (Delete, Extract, Rotate, Rearrange) */}
        {isVisualPageTool && pdfJsDoc && pageTiles.length > 0 && (
          <div className="mt-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {tool.id === 'delete-pages' && 'Click pages to mark them for deletion:'}
                {tool.id === 'extract-pages' && 'Click pages you want to extract into a new PDF:'}
                {tool.id === 'rotate-pdf' && 'Rotate individual pages or rotate the entire PDF:'}
                {tool.id === 'rearrange-pages' && 'Use arrows to reorder pages:'}
              </p>
              {tool.id === 'rotate-pdf' && (
                <button
                  type="button"
                  onClick={() =>
                    setPageTiles((prev) =>
                      prev.map((t) => ({ ...t, rotationDelta: (t.rotationDelta + 90) % 360 }))
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Rotate All +90°
                </button>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-3 md:grid-cols-4">
              {pageTiles.map((tile, idx) => (
                <PageThumbTile
                  key={tile.id}
                  pdfDoc={pdfJsDoc}
                  tile={tile}
                  displayNum={idx + 1}
                  mode={tool.id as 'delete-pages' | 'extract-pages' | 'rotate-pdf' | 'rearrange-pages'}
                  canMoveLeft={idx > 0}
                  canMoveRight={idx < pageTiles.length - 1}
                  onToggleSelect={() =>
                    setPageTiles((prev) =>
                      prev.map((t) => (t.id === tile.id ? { ...t, selected: !t.selected } : t))
                    )
                  }
                  onRotate={(delta) =>
                    setPageTiles((prev) =>
                      prev.map((t) =>
                        t.id === tile.id
                          ? { ...t, rotationDelta: (t.rotationDelta + delta) % 360 }
                          : t
                      )
                    )
                  }
                  onMove={(dir) =>
                    setPageTiles((prev) => {
                      const next = [...prev];
                      const target = idx + dir;
                      if (target < 0 || target >= next.length) return prev;
                      [next[idx], next[target]] = [next[target], next[idx]];
                      return next;
                    })
                  }
                />
              ))}
            </div>
          </div>
        )}

        {/* Protect / Unlock PDF Inputs */}
        {(tool.id === 'protect-pdf' || tool.id === 'unlock-pdf') && primaryFile && (
          <div className="mt-5 space-y-4 rounded-2xl bg-slate-50 p-5 dark:bg-slate-800/50">
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
              <button
                type="button"
                onClick={() => setSecurityAction('protect')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                  securityAction === 'protect'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Lock / Protect PDF
              </button>
              <button
                type="button"
                onClick={() => setSecurityAction('unlock')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                  securityAction === 'unlock'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Unlock / Remove Password
              </button>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200">
                {securityAction === 'protect'
                  ? 'Set Document Open Password (AES-256 Encryption)'
                  : 'Enter Current PDF Password'}
              </label>
              <div className="relative">
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter strong password..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 pr-10 text-sm outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {securityAction === 'protect' && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Owner Permissions Password (optional)
                  </label>
                  <input
                    type={showPwd ? 'text' : 'password'}
                    value={ownerPassword}
                    onChange={(e) => setOwnerPassword(e.target.value)}
                    placeholder="Defaults to open password if left blank"
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={allowPrint}
                      onChange={(e) => setAllowPrint(e.target.checked)}
                      className="rounded accent-[#2563EB]"
                    />
                    Allow Printing
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={allowCopy}
                      onChange={(e) => setAllowCopy(e.target.checked)}
                      className="rounded accent-[#2563EB]"
                    />
                    Allow Copying Text
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={allowModify}
                      onChange={(e) => setAllowModify(e.target.checked)}
                      className="rounded accent-[#2563EB]"
                    />
                    Allow Editing
                  </label>
                </div>
              </>
            )}
          </div>
        )}

        {/* Universal Target File Size (KB) Option across PDF & Conversion Tools */}
        {canRun &&
          [
            'jpg-to-pdf',
            'png-to-pdf',
            'merge-pdf',
            'word-to-pdf',
            'html-to-pdf',
            'clean-scan',
            'delete-pages',
            'extract-pages',
            'rotate-pdf',
            'rearrange-pages',
          ].includes(tool.id) && (
            <div className="mt-5">
              <TargetKbSelector targetKb={targetKb} onChange={setTargetKb} />
            </div>
          )}

        {/* Primary Action Button */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={!canRun || processing}
            onClick={handleRunAction}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all hover:bg-[#1D4ED8] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {processing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>{processing ? 'Processing Locally...' : `Generate Preview (${tool.name})`}</span>
          </button>
        </div>

        {/* Status / Errors */}
        {errorMsg && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {statusMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
            <Check className="h-4 w-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {/* Tool Results Panels */}
        {/* Preview-First Results Panels (Consume Trial / Prompt ₹19 Pro on Download) */}
        {generatedPdf && (
          <div className="mt-6 flex flex-col items-center justify-between gap-4 rounded-2xl border border-blue-200 bg-blue-50/50 p-5 sm:flex-row">
            <div className="flex items-center gap-4">
              {generatedPdf.previewUrl ? (
                <img
                  src={generatedPdf.previewUrl}
                  alt="Generated PDF preview"
                  className="h-32 w-24 shrink-0 rounded-lg border border-slate-200 bg-white object-contain shadow-xs"
                />
              ) : (
                <div className="flex h-28 w-24 shrink-0 flex-col items-center justify-center rounded-lg border border-blue-200 bg-white text-center text-[11px] font-bold text-[#2563EB]">
                  <ShieldCheck className="mb-1 h-6 w-6" />
                  {generatedPdf.isEncrypted ? 'AES-256 Locked' : 'PDF Ready'}
                </div>
              )}
              <div>
                <div className="text-sm font-extrabold text-slate-900">{generatedPdf.name}</div>
                <div className="mt-0.5 text-xs font-semibold text-slate-500">
                  Size: {formatFileSize(generatedPdf.bytes.length)} • Live Preview Ready
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void safeDownload(generatedPdf.bytes, generatedPdf.name)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-xs font-bold text-white shadow hover:bg-[#1D4ED8]"
              >
                <Download className="h-4 w-4" />
                <span>Download PDF</span>
              </button>
              {!generatedPdf.isEncrypted && (
                <button
                  type="button"
                  onClick={() => onOpenInEditor(generatedPdf.bytes, generatedPdf.name)}
                  className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-white px-4 py-2.5 text-xs font-bold text-[#2563EB] hover:bg-blue-50"
                >
                  <span>Edit in Workspace</span>
                </button>
              )}
            </div>
          </div>
        )}

        {generatedDocx && (
          <div className="mt-6 flex flex-col items-center justify-between gap-4 rounded-2xl border border-blue-200 bg-blue-50/50 p-5 sm:flex-row">
            <div>
              <div className="text-sm font-extrabold text-slate-900">{generatedDocx.name}</div>
              <div className="text-xs font-semibold text-slate-500">
                Word DOCX Ready • {formatFileSize(generatedDocx.blob.size)}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                void safeDownload(
                  generatedDocx.blob,
                  generatedDocx.name,
                  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                )
              }
              className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-xs font-bold text-white shadow hover:bg-[#1D4ED8]"
            >
              <Download className="h-4 w-4" />
              <span>Download Word (.docx)</span>
            </button>
          </div>
        )}

        {cleanedScanResult && (
          <div className="mt-6 space-y-4 border-t border-slate-200 pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900">
                  Before &amp; After Scan Clean Preview ({cleanedScanResult.pages.length} page{cleanedScanResult.pages.length > 1 ? 's' : ''})
                </h3>
                <p className="text-xs text-slate-500">
                  Shadows &amp; paper tint removed completely offline • Print-ready white background
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void safeDownload(
                      cleanedScanResult.pdfBytes,
                      (primaryFile?.name.replace(/\.[^.]+$/, '') || 'gear95-scan') + '-cleaned.pdf'
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8]"
                >
                  <Download className="h-4 w-4" />
                  <span>Download Clean PDF</span>
                </button>
                {cleanedScanResult.jpgBlob && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!cleanedScanResult.jpgBlob) return;
                      void safeDownload(
                        cleanedScanResult.jpgBlob,
                        (primaryFile?.name.replace(/\.[^.]+$/, '') || 'gear95-scan') + '-cleaned.jpg',
                        'image/jpeg'
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-bold text-[#2563EB] hover:bg-blue-100"
                  >
                    <Download className="h-4 w-4" />
                    <span>Download Clean JPG</span>
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-4">
              {cleanedScanResult.pages.map((pg) => (
                <div
                  key={pg.pageNumber}
                  className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2"
                >
                  <div>
                    <div className="mb-1.5 text-[11px] font-bold uppercase text-slate-500">
                      Original (Page {pg.pageNumber})
                    </div>
                    <img
                      src={pg.originalDataUrl}
                      alt={`Original page ${pg.pageNumber}`}
                      className="max-h-72 w-full rounded-xl border border-slate-200 bg-white object-contain"
                    />
                  </div>
                  <div>
                    <div className="mb-1.5 text-[11px] font-bold uppercase text-emerald-700">
                      Cleaned Print-White (Page {pg.pageNumber})
                    </div>
                    <img
                      src={pg.cleanedDataUrl}
                      alt={`Cleaned page ${pg.pageNumber}`}
                      className="max-h-72 w-full rounded-xl border border-emerald-300 bg-white object-contain"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {renderedImages.length > 0 && (
          <div className="mt-6 space-y-4 border-t border-slate-200 pt-6 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">
                Rendered Images ({renderedImages.length})
              </h3>
              {imagesZip && (
                <button
                  type="button"
                  onClick={() => void safeDownload(imagesZip, 'gear95-images.zip', 'application/zip')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8]"
                >
                  <Archive className="h-4 w-4" />
                  <span>Download All (ZIP)</span>
                </button>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
              {renderedImages.map((img) => (
                <div
                  key={img.pageNumber}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-800"
                >
                  <img
                    src={img.dataUrl}
                    alt={`Page ${img.pageNumber}`}
                    className="h-44 w-full rounded-lg bg-white object-contain"
                  />
                  <div className="mt-2 flex items-center justify-between px-1">
                    <span className="text-xs font-semibold">Page {img.pageNumber}</span>
                    <button
                      type="button"
                      onClick={() => void safeDownload(img.blob, img.filename, img.blob.type)}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-600 hover:bg-blue-100 dark:bg-blue-950 dark:text-blue-400"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Save
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {extractedText && (
          <div className="mt-6 space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Extracted Plain Text</h3>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    if (!(await consumeTrialOrRequirePro())) return;
                    await navigator.clipboard.writeText(extractedText);
                    setCopiedText(true);
                    setTimeout(() => setCopiedText(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold dark:border-slate-700"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{copiedText ? 'Copied!' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void safeDownload(
                      new Blob([extractedText], { type: 'text/plain;charset=utf-8' }),
                      (primaryFile?.name.replace(/\.pdf$/i, '') || 'gear95') + '.txt',
                      'text/plain'
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-bold text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download .txt</span>
                </button>
              </div>
            </div>
            <textarea
              rows={10}
              readOnly
              value={extractedText}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        )}

        {csvResult && (
          <div className="mt-6 space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold">Extracted Table Preview</h3>
                <p className="text-[11px] text-slate-500">
                  Showing {csvResult.previewRows.length} of {csvResult.totalRows} detected rows
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  void safeDownload(
                    new Blob([csvResult.csv], { type: 'text/csv;charset=utf-8' }),
                    (primaryFile?.name.replace(/\.pdf$/i, '') || 'gear95-table') + '.csv',
                    'text/csv'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8]"
              >
                <Download className="h-4 w-4" />
                <span>Download Excel CSV</span>
              </button>
            </div>
            <div className="max-h-72 overflow-auto rounded-xl border border-slate-200 dark:border-slate-700">
              <table className="w-full text-left text-xs">
                <tbody>
                  {csvResult.previewRows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className="border-b border-slate-100 odd:bg-slate-50/70 dark:border-slate-800 dark:odd:bg-slate-800/40"
                    >
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-3 py-2 whitespace-nowrap">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {splitResults && (
          <div className="mt-6 space-y-3 border-t border-slate-200 pt-6 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">
                Split PDF Files ({splitResults.files.length})
              </h3>
              <button
                type="button"
                onClick={() =>
                  void safeDownload(splitResults.zipBlob, 'gear95-split.zip', 'application/zip')
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white"
              >
                <Archive className="h-4 w-4" />
                <span>Download All (ZIP)</span>
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {splitResults.files.map((sf) => (
                <div
                  key={sf.name}
                  className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs dark:border-slate-700"
                >
                  <span className="truncate font-semibold">{sf.name}</span>
                  <button
                    type="button"
                    onClick={() => void safeDownload(sf.bytes, sf.name)}
                    className="rounded-lg bg-blue-50 px-2.5 py-1 font-bold text-blue-600 dark:bg-blue-950 dark:text-blue-400"
                  >
                    Download
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {compressedResult && (
          <div className="mt-6 flex flex-col items-center justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 sm:flex-row dark:border-emerald-900 dark:bg-emerald-950/30">
            <div className="flex items-center gap-4">
              {compressedResult.previewUrl && (
                <img
                  src={compressedResult.previewUrl}
                  alt="Compressed PDF page 1 preview"
                  className="h-28 w-20 shrink-0 rounded-lg border border-slate-200 bg-white object-contain shadow-xs"
                />
              )}
              <div>
                <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {formatFileSize(compressedResult.origSize)} →{' '}
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {formatFileSize(compressedResult.newSize)}
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {compressedResult.newSize < compressedResult.origSize
                    ? `Reduced by ${Math.round(
                        ((compressedResult.origSize - compressedResult.newSize) /
                          compressedResult.origSize) *
                          100
                      )}% • Live Preview Ready`
                    : 'Document was already tightly optimized'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                void safeDownload(
                  compressedResult.bytes,
                  (primaryFile?.name.replace(/\.pdf$/i, '') || 'gear95') + '-compressed.pdf'
                )
              }
              className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-xs font-bold text-white shadow hover:bg-[#1D4ED8]"
            >
              <Download className="h-4 w-4" />
              <span>Download Compressed PDF</span>
            </button>
          </div>
        )}
      </div>

      {lockedPdfQueue.length > 0 && (
        <PdfPasswordModal
          fileName={lockedPdfQueue[0].file.name}
          incorrectPassword={lockedPdfQueue[0].incorrect}
          busy={lockedPdfQueue[0].busy}
          errorMessage={lockedPdfQueue[0].error}
          onCancel={() => setLockedPdfQueue((prev) => prev.slice(1))}
          onSubmit={async (pwd) => {
            const head = lockedPdfQueue[0];
            if (!head) return;
            setLockedPdfQueue((prev) =>
              prev.map((item, idx) =>
                idx === 0 ? { ...item, busy: true, incorrect: false, error: null } : item
              )
            );
            try {
              const testDoc = await loadPdfJsDocument(head.bytes, pwd);
              await testDoc.cleanup?.();
              await testDoc.destroy?.();
              const unlocked = await unlockPdfWithPassword(head.bytes, pwd);
              const doc = await loadPdfJsDocument(unlocked);
              const item: LoadedFileItem = {
                id: `${head.file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: head.file.name,
                size: unlocked.length,
                bytes: unlocked,
                file: new File([unlocked.slice()], head.file.name, { type: 'application/pdf' }),
                pageCount: doc.numPages,
              };
              if (isVisualPageTool) {
                setPdfJsDoc(doc);
                setPageTiles(
                  Array.from({ length: doc.numPages }, (_, i) => ({
                    id: `tile-${i}-${Date.now()}`,
                    originalIndex: i,
                    rotationDelta: 0,
                    selected: false,
                  }))
                );
              }
              setFiles((prev) => (tool.multiple ? [...prev, item] : [item]));
              setErrorMsg(null);
              setStatusMsg(`Unlocked "${head.file.name}" cleanly and ready to process.`);
              setLockedPdfQueue((prev) => prev.slice(1));
            } catch (err) {
              const pwdErr = isPdfPasswordError(err);
              setLockedPdfQueue((prev) =>
                prev.map((item, idx) =>
                  idx === 0
                    ? {
                        ...item,
                        busy: false,
                        incorrect: Boolean(pwdErr),
                        error: pwdErr
                          ? 'Incorrect password. Please check carefully and try again.'
                          : err instanceof Error
                            ? err.message
                            : 'Unable to unlock PDF.',
                      }
                    : item
                )
              );
            }
          }}
        />
      )}
    </main>
  );
};
