import React, { useRef, useState } from 'react';
import { Download, FilePlus2, ImagePlus, Stamp, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { hapticNotify, hapticTap } from '../../utils/haptics';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import { batchApplyWatermarkAndStamp } from '../../utils/businessToolsPdf';
import { STAMP_COLORS, STAMP_PRESETS, type StampShape } from '../../utils/stampRenderer';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface BatchWatermarkStampViewProps {
  onBack: () => void;
}

export const BatchWatermarkStampView: React.FC<BatchWatermarkStampViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [files, setFiles] = useState<Array<{ name: string; bytes: Uint8Array }>>([]);
  const [mode, setMode] = useState<'stamp' | 'text' | 'logo'>('stamp');
  const [text, setText] = useState('CONFIDENTIAL');
  const [stampPrimary, setStampPrimary] = useState('PAID');
  const [stampSecondary, setStampSecondary] = useState('VERIFIED & APPROVED');
  const [stampShape, setStampShape] = useState<StampShape>('rect');
  const [colorHex, setColorHex] = useState('#16A34A');
  const [opacity, setOpacity] = useState(0.75);
  const [rotationDeg, setRotationDeg] = useState(15);
  const [position, setPosition] = useState<'center' | 'bottom-right' | 'top-right'>('bottom-right');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [targetKb, setTargetKb] = useState<number | null>(null);

  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<
    Awaited<ReturnType<typeof batchApplyWatermarkAndStamp>> | null
  >(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pdfRef = useRef<HTMLInputElement>(null);
  const logoRef = useRef<HTMLInputElement>(null);

  const handleAddPdfs = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    if (!requireAuthForAction()) return;
    setErrorMsg(null);
    try {
      const next: Array<{ name: string; bytes: Uint8Array }> = [];
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        next.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
      }
      setFiles((prev) => [...prev, ...next]);
      setResult(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to read selected PDF file.';
      setErrorMsg(msg);
      void reportSystemError('Batch Watermark & Stamp', msg, err instanceof Error ? err.stack : undefined);
    }
  };

  const handleRunBatch = async () => {
    if (!requireAuthForAction()) return;
    if (files.length === 0) {
      setErrorMsg('Please select at least 1 PDF file.');
      return;
    }
    hapticTap('medium');
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await batchApplyWatermarkAndStamp(files, {
        mode,
        text,
        opacity,
        rotationDeg,
        colorHex,
        position,
        stampPrimary,
        stampSecondary,
        stampShape,
        logoDataUrl: logoUrl,
      });
      setResult(res);
      hapticNotify('success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Batch stamping failed.';
      setErrorMsg(msg);
      void reportSystemError('Batch Watermark & Stamp', msg, err instanceof Error ? err.stack : undefined);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadAll = async () => {
    if (!result) return;
    if (result.files.length === 1) {
      await exportToolPdfSafely({
        toolName: 'Batch Watermark & Stamp',
        pdfBytes: result.files[0].pdfBytes,
        fileName: result.files[0].fileName,
        targetKb,
        consumeTrialOrRequirePro,
        onError: setErrorMsg,
      });
    } else {
      await exportToolBlobSafely({
        toolName: 'Batch Watermark & Stamp',
        data: result.zipBlob,
        fileName: `Gear95-Batch-Stamped-${result.files.length}files.zip`,
        mimeType: 'application/zip',
        consumeTrialOrRequirePro,
        onError: setErrorMsg,
      });
    }
  };

  return (
    <ToolPageShell
      title="Batch Watermark & Stamp Multiple PDFs"
      subtitle="Stamp 'PAID / APPROVED / COPY', custom logos, or tilted text watermarks across every page of multiple PDFs in 1 click offline."
      icon={Stamp}
      accentClass="bg-purple-50 text-purple-600"
      onBack={onBack}
    >
      <input
        ref={pdfRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleAddPdfs(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={logoRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && requireAuthForAction()) {
            const fr = new FileReader();
            fr.onload = () => setLogoUrl(String(fr.result || ''));
            fr.readAsDataURL(f);
          }
          e.target.value = '';
        }}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              pdfRef.current?.click();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-4 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-[#1D4ED8]"
          >
            <FilePlus2 className="h-4 w-4" />
            <span>Select Multiple PDF Files ({files.length} Selected)</span>
          </button>

          {files.length > 0 && (
            <div className="max-h-32 space-y-1.5 overflow-y-auto rounded-2xl bg-slate-50 p-2.5">
              {files.map((f, idx) => (
                <div key={`${f.name}-${idx}`} className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span className="truncate">{f.name}</span>
                  <button
                    type="button"
                    onClick={() => setFiles((arr) => arr.filter((_, i) => i !== idx))}
                    className="text-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'stamp' as const, label: 'Rubber Stamp' },
              { id: 'text' as const, label: 'Text Watermark' },
              { id: 'logo' as const, label: 'Logo Image' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`rounded-xl border py-2 text-xs font-bold ${
                  mode === m.id ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]' : 'border-slate-200 text-slate-700'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {mode === 'stamp' && (
            <div className="space-y-2.5 rounded-2xl bg-slate-50 p-3">
              <div className="flex flex-wrap gap-1.5">
                {STAMP_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setStampPrimary(p.label);
                      setStampSecondary(p.subText);
                      setColorHex(p.color);
                      setStampShape(p.shape);
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-[#2563EB]"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={stampPrimary}
                  onChange={(e) => setStampPrimary(e.target.value)}
                  placeholder="Stamp Title"
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold uppercase"
                />
                <input
                  type="text"
                  value={stampSecondary}
                  onChange={(e) => setStampSecondary(e.target.value)}
                  placeholder="Subtitle"
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold uppercase"
                />
              </div>
              <div className="flex items-center justify-between">
                <select
                  value={stampShape}
                  onChange={(e) => setStampShape(e.target.value as StampShape)}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                >
                  <option value="rect">Rectangular Stamp</option>
                  <option value="circle">Circular Seal</option>
                </select>
                <div className="flex gap-1.5">
                  {STAMP_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColorHex(c)}
                      style={{ backgroundColor: c }}
                      className={`h-5 w-5 rounded-full ${colorHex === c ? 'ring-2 ring-slate-900 ring-offset-1' : ''}`}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {mode === 'text' && (
            <div className="space-y-2 rounded-2xl bg-slate-50 p-3">
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Watermark Text (e.g. COPY / CONFIDENTIAL)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold uppercase"
              />
              <div className="flex items-center gap-2">
                {STAMP_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColorHex(c)}
                    style={{ backgroundColor: c }}
                    className={`h-5 w-5 rounded-full ${colorHex === c ? 'ring-2 ring-slate-900 ring-offset-1' : ''}`}
                  />
                ))}
              </div>
            </div>
          )}

          {mode === 'logo' && (
            <button
              type="button"
              onClick={() => logoRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-blue-300 bg-blue-50/40 py-3 text-xs font-bold text-[#2563EB]"
            >
              <ImagePlus className="h-4 w-4" />
              <span>{logoUrl ? 'Logo Loaded (Click to Replace)' : 'Upload Logo PNG / JPG'}</span>
            </button>
          )}

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div>
              <span className="font-bold text-slate-600">Position</span>
              <select
                value={position}
                onChange={(e) =>
                  setPosition(e.target.value as 'center' | 'bottom-right' | 'top-right')
                }
                className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-1.5 text-xs font-bold"
              >
                <option value="bottom-right">Bottom Right</option>
                <option value="top-right">Top Right</option>
                <option value="center">Center Page</option>
              </select>
            </div>
            <div>
              <span className="font-bold text-slate-600">Opacity {Math.round(opacity * 100)}%</span>
              <input
                type="range"
                min={15}
                max={100}
                value={Math.round(opacity * 100)}
                onChange={(e) => setOpacity(Number(e.target.value) / 100)}
                className="mt-2 w-full accent-[#2563EB]"
              />
            </div>
            <div>
              <span className="font-bold text-slate-600">Tilt {rotationDeg}°</span>
              <input
                type="range"
                min={-45}
                max={45}
                value={rotationDeg}
                onChange={(e) => setRotationDeg(Number(e.target.value))}
                className="mt-2 w-full accent-[#2563EB]"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={busy || files.length === 0}
            onClick={handleRunBatch}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 py-3.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Stamp className="h-4 w-4 text-emerald-400" />
            <span>Apply Stamp &amp; Preview ({files.length} PDFs)</span>
          </button>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <DocPreviewCard
            title="Stamped PDF Batch Preview"
            previewUrls={
              result?.files.map((f) => f.previewUrl).filter(Boolean) || []
            }
            busy={busy}
            emptyText="Upload one or more PDF files and click 'Apply Stamp & Preview' to preview every stamped file."
            onRefreshPreview={files.length > 0 ? handleRunBatch : undefined}
            onDownloadPdf={result ? handleDownloadAll : undefined}
            pdfLabel={
              result && result.files.length > 1
                ? `Download All ${result.files.length} Stamped PDFs (.ZIP)`
                : 'Download Stamped PDF'
            }
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
          {result && result.files.length > 1 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="mb-2 text-xs font-extrabold text-slate-700">
                Individual Downloads
              </div>
              <div className="flex flex-wrap gap-2">
                {result.files.map((f) => (
                  <button
                    key={f.fileName}
                    type="button"
                    onClick={() =>
                      void exportToolPdfSafely({
                        toolName: 'Batch Watermark & Stamp',
                        pdfBytes: f.pdfBytes,
                        fileName: f.fileName,
                        targetKb,
                        consumeTrialOrRequirePro,
                        onError: setErrorMsg,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-blue-50"
                  >
                    <Download className="h-3.5 w-3.5 text-[#2563EB]" />
                    <span>{f.fileName}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </ToolPageShell>
  );
};
