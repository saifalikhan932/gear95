import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Images } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import {
  generatePassportPhotoSheet,
  type PassportBgMode,
  type PassportPaperSize,
  type SuitOverlayType,
} from '../../utils/studentToolsPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface PassportPhotoSheetViewProps {
  onBack: () => void;
}

export const PassportPhotoSheetView: React.FC<PassportPhotoSheetViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [count, setCount] = useState<8 | 12 | 24>(12);
  const [paper, setPaper] = useState<PassportPaperSize>('a4');
  const [bgMode, setBgMode] = useState<PassportBgMode>('white');
  const [suitOverlay, setSuitOverlay] = useState<SuitOverlayType>('none');
  const [suitOffsetY, setSuitOffsetY] = useState<number>(0);
  const [showCutBorders, setShowCutBorders] = useState(true);
  const [captionText, setCaptionText] = useState('');
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<Awaited<ReturnType<typeof generatePassportPhotoSheet>> | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = (file?: File) => {
    if (!file) return;
    if (!requireAuthForAction()) return;
    setErrorMsg(null);
    const fr = new FileReader();
    fr.onload = () => setSourceUrl(String(fr.result || ''));
    fr.readAsDataURL(file);
  };

  useEffect(() => {
    if (!sourceUrl) {
      setOutput(null);
      return;
    }
    let cancelled = false;
    setBusy(true);
    setErrorMsg(null);
    generatePassportPhotoSheet({
      imageDataUrl: sourceUrl,
      count,
      paper,
      bgMode,
      suitOverlay,
      suitOffsetY,
      showCutBorders,
      captionText,
    })
      .then((res) => {
        if (!cancelled) {
          setOutput(res);
          setBusy(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Failed to build passport sheet.';
          setErrorMsg(msg);
          setBusy(false);
          void reportSystemError('Passport Photo Sheet', msg, err instanceof Error ? err.stack : undefined);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [sourceUrl, count, paper, bgMode, suitOverlay, suitOffsetY, showCutBorders, captionText]);

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'Passport Photo Sheet',
      pdfBytes: output.pdfBytes,
      fileName: `Passport-Sheet-${count}-${paper}.pdf`,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadJpg = async () => {
    if (!output) return;
    await exportToolBlobSafely({
      toolName: 'Passport Photo Sheet',
      data: output.jpgBlob,
      fileName: `Passport-Sheet-${count}-${paper}.jpg`,
      mimeType: 'image/jpeg',
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="Passport Photo + Suit & Blue/White BG Changer"
      subtitle="Add a formal suit/blazer overlay, change studio background to White or Passport Blue, and tile 8, 12, or 24 photos on A4 or 4×6 print paper."
      icon={Images}
      accentClass="bg-indigo-50 text-indigo-600"
      onBack={onBack}
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              fileRef.current?.click();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-4 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-[#1D4ED8]"
          >
            <ImagePlus className="h-4 w-4" />
            <span>{sourceUrl ? 'Change Portrait Photo' : 'Upload Portrait Photo'}</span>
          </button>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700">
              Photos Per Sheet
            </label>
            <div className="grid grid-cols-3 gap-2">
              {([8, 12, 24] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setCount(n)}
                  className={`rounded-xl border py-2.5 text-xs font-extrabold ${
                    count === n
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {n} Photos
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700">
              Print Paper Format
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'a4' as const, label: 'A4 Sheet (210×297mm)' },
                { id: '4x6' as const, label: '4×6 Photo Paper' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPaper(p.id)}
                  className={`rounded-xl border py-2.5 text-xs font-bold ${
                    paper === p.id
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700">
              Studio Background Replacement
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'white' as const, label: 'Studio White' },
                { id: 'blue' as const, label: 'Passport Royal Blue' },
                { id: 'sky-blue' as const, label: 'Soft Sky Blue' },
                { id: 'original' as const, label: 'Keep Original' },
              ].map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBgMode(b.id)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                    bgMode === b.id
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <label className="block text-xs font-extrabold text-slate-800">
              Formal Suit / Shirt Studio Overlay
            </label>
            <select
              value={suitOverlay}
              onChange={(e) => setSuitOverlay(e.target.value as SuitOverlayType)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 outline-none"
            >
              <option value="none">Original Clothing (No Overlay)</option>
              <option value="mens-navy-suit">Men&apos;s Navy Business Suit &amp; Tie</option>
              <option value="mens-black-suit">Men&apos;s Classic Black Suit &amp; Tie</option>
              <option value="womens-blazer">Formal Blazer &amp; Collared Shirt</option>
              <option value="formal-shirt">Crisp White Formal Shirt</option>
            </select>
            {suitOverlay !== 'none' && (
              <div className="text-[11px] font-bold text-slate-600">
                Collar Position Adjust ({suitOffsetY > 0 ? `+${suitOffsetY}` : suitOffsetY}%)
                <input
                  type="range"
                  min={-12}
                  max={12}
                  value={suitOffsetY}
                  onChange={(e) => setSuitOffsetY(Number(e.target.value))}
                  className="mt-1 w-full accent-[#2563EB]"
                />
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              Optional Sheet Header Label
            </label>
            <input
              type="text"
              value={captionText}
              onChange={(e) => setCaptionText(e.target.value)}
              placeholder="e.g. Rahul Sharma - Passport Prints"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-[#2563EB]"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={showCutBorders}
              onChange={(e) => setShowCutBorders(e.target.checked)}
              className="rounded accent-[#2563EB]"
            />
            <span>Draw dashed scissor cut borders around every photo</span>
          </label>

          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="lg:col-span-7">
          <DocPreviewCard
            title={`300-DPI Print Sheet Preview (${count} Photos • ${paper.toUpperCase()})`}
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
            emptyText="Upload a portrait photo to apply formal suit attire, Blue/White BG, and arrange 8, 12, or 24 copies."
            onDownloadPdf={handleDownloadPdf}
            onDownloadJpg={handleDownloadJpg}
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
