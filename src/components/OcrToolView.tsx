import React, { useRef, useState } from 'react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { createWorker } from 'tesseract.js';
import {
  ArrowLeft,
  Camera as CameraIcon,
  Check,
  Copy,
  Download,
  FileEdit,
  FileText,
  ImagePlus,
  Loader2,
  ScanText,
  Sparkles,
} from 'lucide-react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { isNativeApp } from '../utils/nativeFile';
import {
  downloadBytes,
  isPdfPasswordError,
  loadPdfJsDocument,
  renderPdfPageToCanvas,
} from '../utils/pdfWorker';
import { PdfPasswordModal } from './PdfPasswordModal';
import { applyTargetKbToPdf, htmlOrTextToPdf } from '../utils/pdfTools';
import { cleanImageDataUrl } from '../utils/indianPdfTools';
import { renderWordDocToPdf, type EditableWordDoc } from '../utils/ooxmlOffice';
import { releaseCanvasMemory } from '../utils/pdfCanvasCore';
import { hapticNotify, hapticTap } from '../utils/haptics';
import { reportSystemError } from '../utils/systemErrorTracker';
import { useAuth } from '../contexts/AuthContext';
import { TargetKbSelector } from './TargetKbSelector';

interface OcrToolViewProps {
  onBack: () => void;
  onOpenInEditor: (bytes: Uint8Array, fileName: string) => void;
  onOpenInWordEditor?: (doc: EditableWordDoc) => void;
  handwritingMode?: boolean;
}

type OcrLang = 'eng' | 'hin' | 'eng+hin';

async function sampleDominantAccentHex(dataUrl: string): Promise<string> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load error'));
      el.src = dataUrl;
    });
    const c = document.createElement('canvas');
    c.width = 48;
    c.height = 48;
    const ctx = c.getContext('2d');
    if (!ctx) {
      releaseCanvasMemory(c);
      return '#2563EB';
    }
    ctx.drawImage(img, 0, 0, 48, 48);
    const data = ctx.getImageData(0, 0, 48, 48).data;
    releaseCanvasMemory(c);
    let bestSat = 0;
    let bestHex = '#2563EB';
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = max - min;
      if (sat > bestSat && luma > 30 && luma < 215) {
        bestSat = sat;
        bestHex =
          '#' +
          [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
      }
    }
    return bestSat >= 35 ? bestHex : '#2563EB';
  } catch {
    return '#2563EB';
  }
}

export const OcrToolView: React.FC<OcrToolViewProps> = ({
  onBack,
  onOpenInEditor,
  onOpenInWordEditor,
  handwritingMode = false,
}) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [language, setLanguage] = useState<OcrLang>('eng');
  const [enhanceHandwriting, setEnhanceHandwriting] = useState<boolean>(handwritingMode);
  const [noteTitle, setNoteTitle] = useState('CLEAN DIGITAL NOTES');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [extractedText, setExtractedText] = useState('');
  const [detectedAccentHex, setDetectedAccentHex] = useState('#2563EB');
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockedPdf, setLockedPdf] = useState<{
    name: string;
    bytes: Uint8Array;
    incorrect: boolean;
    busy: boolean;
    error: string | null;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleCaptureCamera = async () => {
    hapticTap('medium');
    setErrorMsg(null);
    if (!requireAuthForAction()) return;
    if (!isNativeApp()) {
      fileInputRef.current?.click();
      return;
    }
    try {
      const photo = await Camera.getPhoto({
        quality: 92,
        allowEditing: false,
        resultType: CameraResultType.DataUrl,
        source: CameraSource.Prompt,
        correctOrientation: true,
      });
      if (photo.dataUrl) {
        setImageUrl(photo.dataUrl);
        setExtractedText('');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg && !/cancel/i.test(msg)) {
        setErrorMsg('Camera unavailable. Please pick an image or PDF file.');
        void reportSystemError(
          handwritingMode ? 'Handwriting to Digital Text' : 'OCR Image to Text',
          msg,
          err instanceof Error ? err.stack : undefined
        );
      }
    }
  };

  const handleFileUpload = async (file: File) => {
    if (!requireAuthForAction()) return;
    setErrorMsg(null);
    setExtractedText('');

    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      const buf = new Uint8Array(await file.arrayBuffer());
      try {
        const doc = await loadPdfJsDocument(buf);
        const page = await doc.getPage(1);
        const canvas = document.createElement('canvas');
        await renderPdfPageToCanvas(page, canvas, 2.4);
        setImageUrl(canvas.toDataURL('image/png'));
        canvas.width = 0;
        canvas.height = 0;
      } catch (err) {
        const pwdErr = isPdfPasswordError(err);
        if (pwdErr) {
          setLockedPdf({
            name: file.name,
            bytes: buf,
            incorrect: pwdErr === 'incorrect-password',
            busy: false,
            error: null,
          });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Could not render PDF page for OCR.';
        setErrorMsg(msg);
        void reportSystemError(
          handwritingMode ? 'Handwriting to Digital Text' : 'OCR Image to Text',
          msg,
          err instanceof Error ? err.stack : undefined
        );
      }
      return;
    }

    const reader = new FileReader();
    reader.onload = () => setImageUrl(reader.result as string);
    reader.readAsDataURL(file);
  };

  const runOcr = async () => {
    if (!imageUrl) return;
    hapticTap('medium');
    if (!requireAuthForAction()) return;
    setRunning(true);
    setProgress(0);
    setStatusLabel('Initializing OCR engine...');
    setErrorMsg(null);

    try {
      const recognitionInput = enhanceHandwriting
        ? (await cleanImageDataUrl(imageUrl, 'strong-whiten')).cleanedDataUrl
        : imageUrl;
      const [accent, worker] = await Promise.all([
        sampleDominantAccentHex(imageUrl),
        createWorker(language, 1, {
          logger: (m) => {
            if (m.status) setStatusLabel(m.status);
            if (typeof m.progress === 'number') {
              setProgress(Math.round(m.progress * 100));
            }
          },
        }),
      ]);
      setDetectedAccentHex(accent);
      const {
        data: { text },
      } = await worker.recognize(recognitionInput);
      await worker.terminate();

      setExtractedText(text.trim());
      hapticNotify('success');
      if (!text.trim()) {
        setErrorMsg('No readable text detected. Try a sharper or higher-contrast photo.');
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'OCR failed. Ensure language data loaded cleanly.';
      setErrorMsg(msg);
      void reportSystemError(
        handwritingMode ? 'Handwriting to Digital Text' : 'OCR Image to Text',
        msg,
        err instanceof Error ? err.stack : undefined
      );
    } finally {
      setRunning(false);
    }
  };

  const buildWordDocFromOcr = (): EditableWordDoc => {
    const rawLines = extractedText
      .split(/\r?\n/)
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    const derivedTitle =
      (handwritingMode ? noteTitle.trim() : '') ||
      (rawLines[0]?.length <= 64 ? rawLines[0] : 'Camera Document Extract');
    const bodyLines: string[] = [];
    const tableRows: string[][] = [];

    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      if (i === 0 && line === derivedTitle) continue;
      const cols = line.split(/\t|\s{3,}/).map((c) => c.trim()).filter(Boolean);
      if (cols.length >= 2 && cols.length <= 5) {
        tableRows.push(cols);
      } else {
        bodyLines.push(line.trim());
      }
    }

    const colWidth = tableRows.length > 0 ? Math.max(...tableRows.map((r) => r.length)) : 3;
    const normalizedTable =
      tableRows.length > 0
        ? tableRows.map((r) => Array.from({ length: colWidth }, (_, idx) => r[idx] || ''))
        : [
            ['Extracted Key / Label', 'Value / Notes'],
            ['Document Date', new Date().toLocaleDateString('en-IN')],
          ];

    return {
      title: derivedTitle,
      subtitle: `Full-Color Document OCR • ${new Date().toLocaleDateString('en-IN')}`,
      bodyText: bodyLines.join('\n') || extractedText,
      tableRows: normalizedTable,
      headerImageDataUrl: imageUrl || undefined,
      accentHex: detectedAccentHex,
    };
  };

  const handleOpenInWordEditor = () => {
    if (!extractedText || !onOpenInWordEditor) return;
    hapticTap('medium');
    if (!requireAuthForAction()) return;
    onOpenInWordEditor(buildWordDocFromOcr());
  };

  const handleSaveTxt = async () => {
    if (!extractedText) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    try {
      const blob = new Blob([extractedText], { type: 'text/plain;charset=utf-8' });
      await downloadBytes(blob, `Gear95-OCR-${Date.now()}.txt`, 'text/plain', 'converted');
      hapticNotify('success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save .txt file.';
      setErrorMsg(msg);
      void reportSystemError(
        handwritingMode ? 'Handwriting to Digital Text' : 'OCR Image to Text',
        msg,
        err instanceof Error ? err.stack : undefined
      );
    }
  };

  /**
   * Opens full-color 300-DPI photo directly inside the Live PDF Editor (when an image is loaded)
   * so background texture cloning, Auto-OCR word clicking, and original colors stay 100% authentic.
   */
  const handleCreatePdf = async () => {
    if (!extractedText && !imageUrl) return;
    hapticTap('medium');
    if (!requireAuthForAction()) return;
    try {
      if (imageUrl) {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Image load failed'));
          el.src = imageUrl;
        });
        const nw = Math.max(1, img.naturalWidth || 1200);
        const nh = Math.max(1, img.naturalHeight || 1600);
        const maxSidePts = 842;
        const scale = Math.min(maxSidePts / nw, maxSidePts / nh);
        const pageW = Math.max(240, nw * scale);
        const pageH = Math.max(240, nh * scale);

        const doc = await PDFDocument.create();
        const page = doc.addPage([pageW, pageH]);
        const isPng = imageUrl.startsWith('data:image/png');
        const isJpg = imageUrl.startsWith('data:image/jpeg') || imageUrl.startsWith('data:image/jpg');
        if (isPng || isJpg) {
          const buf = await fetch(imageUrl).then((r) => r.arrayBuffer());
          const embedded = isPng ? await doc.embedPng(buf) : await doc.embedJpg(buf);
          page.drawImage(embedded, { x: 0, y: 0, width: pageW, height: pageH });
        } else {
          const c = document.createElement('canvas');
          c.width = nw;
          c.height = nh;
          c.getContext('2d')?.drawImage(img, 0, 0);
          const jpgBlob = await new Promise<Blob | null>((res) =>
            c.toBlob((b) => res(b), 'image/jpeg', 0.94)
          );
          releaseCanvasMemory(c);
          if (jpgBlob) {
            const embedded = await doc.embedJpg(await jpgBlob.arrayBuffer());
            page.drawImage(embedded, { x: 0, y: 0, width: pageW, height: pageH });
          }
        }
        // Keep a tiny invisible metadata footer if WinAnsi only
        if (extractedText.trim() && !/[^\x20-\x7E\xA0-\xFF\n]/.test(extractedText.slice(0, 120))) {
          const f = await doc.embedFont(StandardFonts.Helvetica);
          page.drawText(' ', { x: 2, y: 2, size: 1, font: f, color: rgb(1, 1, 1), opacity: 0.001 });
        }
        const rawBytes = await doc.save({ useObjectStreams: true });
        onOpenInEditor(rawBytes, `Gear95-ColorPhoto-OCR-${Date.now()}.pdf`);
        return;
      }

      const bytes = await htmlOrTextToPdf(extractedText, false);
      onOpenInEditor(bytes, `Gear95-OCR-${Date.now()}.pdf`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create editable PDF.';
      setErrorMsg(msg);
      void reportSystemError(
        handwritingMode ? 'Handwriting to Digital Text' : 'OCR Image to Text',
        msg,
        err instanceof Error ? err.stack : undefined
      );
    }
  };

  const handleDownloadFormattedPdf = async () => {
    if (!extractedText) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;

    try {
      const docDraft = buildWordDocFromOcr();
      const out = await renderWordDocToPdf(docDraft);
      const finalBytes = await applyTargetKbToPdf(out.pdfBytes, targetKb);
      await downloadBytes(finalBytes, `Gear95-Color-OCR-300DPI-${Date.now()}.pdf`, 'application/pdf', 'converted');
      hapticNotify('success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to download clean OCR PDF.';
      setErrorMsg(msg);
      void reportSystemError(
        handwritingMode ? 'Handwriting to Digital Text' : 'OCR Image to Text',
        msg,
        err instanceof Error ? err.stack : undefined
      );
    }
  };

  return (
    <main className={`mx-auto max-w-4xl px-4 py-6 sm:px-6 ${isNativeApp() ? 'pb-28' : 'pb-12'}`}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileUpload(f);
          e.target.value = '';
        }}
      />

      <button
        type="button"
        onClick={() => {
          hapticTap('light');
          onBack();
        }}
        className="mb-5 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back</span>
      </button>

      {/* Header */}
      <div className="mb-6 flex flex-col items-center text-center">
        <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-400">
          <ScanText className="h-7 w-7" />
        </div>
        <h1 className="font-display text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
          {handwritingMode ? 'Handwriting to Clean Digital Text' : 'OCR Image to Text'}
        </h1>
        <p className="mt-1 text-xs text-slate-500 sm:text-sm dark:text-slate-400">
          {handwritingMode
            ? 'Convert handwritten notebook pages into editable English & Hindi digital text and printable A4 PDF offline.'
            : 'Extract copyable English & Hindi text from photos, scans, or PDFs directly on-device.'}
        </p>
      </div>

      {/* Source & Language Controls */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleCaptureCamera}
            className="flex items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-4 py-3.5 text-sm font-bold text-white shadow-md shadow-blue-600/20 hover:bg-[#1D4ED8] active:scale-[0.98]"
          >
            <CameraIcon className="h-4 w-4" />
            <span>{isNativeApp() ? 'Capture / Pick Photo' : 'Select Image or PDF'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              fileInputRef.current?.click();
            }}
            className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm font-bold text-slate-800 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <ImagePlus className="h-4 w-4 text-[#2563EB] dark:text-blue-400" />
            <span>Upload Image / PDF</span>
          </button>
        </div>

        {/* Language Picker */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/50">
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
            OCR Language:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'eng' as const, label: 'English' },
              { id: 'hin' as const, label: 'Hindi (हिन्दी)' },
              { id: 'eng+hin' as const, label: 'English + Hindi' },
            ].map((lang) => (
              <button
                key={lang.id}
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setLanguage(lang.id);
                }}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                  language === lang.id
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {lang.label}
              </button>
            ))}
          </div>
        </div>

        <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={enhanceHandwriting}
            onChange={(e) => setEnhanceHandwriting(e.target.checked)}
            className="rounded accent-[#2563EB]"
          />
          <span>Pre-whiten lined paper &amp; boost pen ink contrast before OCR</span>
        </label>

        {/* Image Preview + Run Button */}
        {imageUrl && (
          <div className="mt-5 space-y-4">
            <div className="flex max-h-64 justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 p-2 dark:border-slate-800 dark:bg-slate-950">
              <img src={imageUrl} alt="OCR source" className="max-h-60 object-contain" />
            </div>

            <button
              type="button"
              disabled={running}
              onClick={runOcr}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-600/25 hover:opacity-95 disabled:opacity-60"
            >
              {running ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>{running ? `Recognizing (${progress}%)...` : 'Extract Text (OCR)'}</span>
            </button>
          </div>
        )}

        {running && (
          <div className="mt-4 space-y-1.5">
            <div className="flex justify-between text-[11px] font-semibold text-slate-500">
              <span className="capitalize">{statusLabel}</span>
              <span>{progress}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-[#2563EB] transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {/* Extracted Result */}
        {extractedText && (
          <div className="mt-6 space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Extracted Text
              </h3>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    navigator.clipboard.writeText(extractedText);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold dark:border-slate-700"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveTxt}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Save .txt</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadFormattedPdf}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>300-DPI Full-Color PDF</span>
                </button>
                {onOpenInWordEditor && (
                  <button
                    type="button"
                    onClick={handleOpenInWordEditor}
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Edit as Word (.docx)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCreatePdf}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#2563EB] px-3 py-1.5 text-xs font-bold text-white"
                >
                  <FileEdit className="h-3.5 w-3.5" />
                  <span>Open in Live PDF Editor</span>
                </button>
              </div>
            </div>

            {handwritingMode && (
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Clean PDF Document Title"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-[#2563EB]"
              />
            )}

            <textarea
              rows={9}
              value={extractedText}
              onChange={(e) => setExtractedText(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <TargetKbSelector compact targetKb={targetKb} onChange={setTargetKb} />
          </div>
        )}
      </div>

      {lockedPdf && (
        <PdfPasswordModal
          fileName={lockedPdf.name}
          incorrectPassword={lockedPdf.incorrect}
          busy={lockedPdf.busy}
          errorMessage={lockedPdf.error}
          onCancel={() => setLockedPdf(null)}
          onSubmit={async (pwd) => {
            setLockedPdf((prev) => (prev ? { ...prev, busy: true, incorrect: false, error: null } : null));
            const canvas = document.createElement('canvas');
            try {
              const doc = await loadPdfJsDocument(lockedPdf.bytes, pwd);
              const page = await doc.getPage(1);
              await renderPdfPageToCanvas(page, canvas, 2.4);
              setImageUrl(canvas.toDataURL('image/png'));
              setLockedPdf(null);
            } catch (err) {
              const pwdErr = isPdfPasswordError(err);
              setLockedPdf((prev) =>
                prev
                  ? {
                      ...prev,
                      busy: false,
                      incorrect: Boolean(pwdErr),
                      error: pwdErr
                        ? 'Incorrect password. Please check carefully and try again.'
                        : err instanceof Error
                          ? err.message
                          : 'Could not unlock PDF.',
                    }
                  : null
              );
            } finally {
              canvas.width = 0;
              canvas.height = 0;
            }
          }}
        />
      )}
    </main>
  );
};
