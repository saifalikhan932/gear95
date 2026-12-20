import React, { useEffect, useRef, useState } from 'react';
import { Download, FileUp, Layers, Printer } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolPdfSafely } from '../../utils/toolExportHelper';
import { convertPdfToThermalStrip, splitPdfForManualDuplex } from '../../utils/shopLegalAdvancedPdf';
import { TargetKbSelector } from '../TargetKbSelector';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface ThermalDuplexViewProps {
  onBack: () => void;
}

export const ThermalDuplexView: React.FC<ThermalDuplexViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [mode, setMode] = useState<'thermal' | 'duplex'>('thermal');
  const [rollMm, setRollMm] = useState<58 | 80>(80);
  const [padBlankEven, setPadBlankEven] = useState(true);
  const [fileName, setFileName] = useState('');
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [targetKb, setTargetKb] = useState<number | null>(null);

  const [thermalRes, setThermalRes] = useState<
    Awaited<ReturnType<typeof convertPdfToThermalStrip>> | null
  >(null);
  const [duplexRes, setDuplexRes] = useState<
    Awaited<ReturnType<typeof splitPdfForManualDuplex>> | null
  >(null);

  const fileRef = useRef<HTMLInputElement>(null);

  const handleFilePick = async (file?: File) => {
    if (!file) return;
    if (!requireAuthForAction()) return;
    setErr('');
    try {
      setFileName(file.name.replace(/\.pdf$/i, ''));
      const bytes = new Uint8Array(await file.arrayBuffer());
      setPdfBytes(bytes);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unable to read selected PDF.';
      setErr(msg);
      void reportSystemError('Thermal & Duplex Printer', msg, e instanceof Error ? e.stack : undefined);
    }
  };

  useEffect(() => {
    if (!pdfBytes) {
      setThermalRes(null);
      setDuplexRes(null);
      return;
    }
    let cancelled = false;
    setBusy(true);
    setErr('');

    if (mode === 'thermal') {
      convertPdfToThermalStrip(pdfBytes, rollMm)
        .then((res) => {
          if (!cancelled) {
            setThermalRes(res);
            setBusy(false);
          }
        })
        .catch((e) => {
          if (!cancelled) {
            const msg = e instanceof Error ? e.message : 'Failed to convert thermal strip.';
            setErr(msg);
            setBusy(false);
            void reportSystemError('Thermal & Duplex Printer', msg, e instanceof Error ? e.stack : undefined);
          }
        });
    } else {
      splitPdfForManualDuplex(pdfBytes, padBlankEven)
        .then((res) => {
          if (!cancelled) {
            setDuplexRes(res);
            setBusy(false);
          }
        })
        .catch((e) => {
          if (!cancelled) {
            const msg = e instanceof Error ? e.message : 'Failed to split PDF for duplex.';
            setErr(msg);
            setBusy(false);
            void reportSystemError('Thermal & Duplex Printer', msg, e instanceof Error ? e.stack : undefined);
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [pdfBytes, mode, rollMm, padBlankEven]);

  const handleDownloadThermal = async () => {
    if (!thermalRes) return;
    await exportToolPdfSafely({
      toolName: 'Thermal & Duplex Printer',
      pdfBytes: thermalRes.pdfBytes,
      fileName: `${fileName || 'receipt'}-${rollMm}mm-thermal.pdf`,
      targetKb,
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErr,
    });
  };

  const handleDownloadDuplexPart = async (part: 'odd' | 'even') => {
    if (!duplexRes) return;
    const bytes = part === 'odd' ? duplexRes.oddBytes : duplexRes.evenReversedBytes;
    const suffix = part === 'odd' ? 'STEP1-Odd-Pages' : 'STEP2-Even-Reversed';
    await exportToolPdfSafely({
      toolName: 'Thermal & Duplex Printer',
      pdfBytes: bytes,
      fileName: `${fileName || 'document'}-${suffix}.pdf`,
      targetKb,
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErr,
    });
  };

  return (
    <ToolPageShell
      title="Thermal Printer (58mm / 80mm) & Duplex Assistant"
      subtitle="Convert A4 invoices/tokens to crisp 58mm or 80mm POS thermal roll PDFs, or split multi-page PDFs into Odd & Reversed-Even sheets for single-side printers."
      icon={Printer}
      accentClass="bg-amber-50 text-amber-600"
      onBack={onBack}
    >
      <input
        ref={fileRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          void handleFilePick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <div className="mb-5 flex justify-center">
        <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setMode('thermal')}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition-all ${
              mode === 'thermal' ? 'bg-[#2563EB] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            58mm / 80mm Thermal Roll
          </button>
          <button
            type="button"
            onClick={() => setMode('duplex')}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition-all ${
              mode === 'duplex' ? 'bg-[#2563EB] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Single-Side Duplex (Odd / Even)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              fileRef.current?.click();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-blue-200 bg-blue-50/50 px-4 py-4 text-sm font-bold text-[#2563EB] hover:bg-blue-50"
          >
            <FileUp className="h-5 w-5" />
            <span>{fileName ? `Selected: ${fileName}.pdf` : 'Upload PDF File'}</span>
          </button>

          {mode === 'thermal' ? (
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-700">Thermal Roll Width</label>
              <div className="grid grid-cols-2 gap-2.5">
                {[58, 80].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setRollMm(w as 58 | 80)}
                    className={`rounded-2xl border px-3 py-3 text-xs font-bold ${
                      rollMm === w
                        ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {w}mm POS Roll ({w === 58 ? 'Pocket / 2-inch' : 'Shop / 3-inch'})
                  </button>
                ))}
              </div>
              <p className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
                Applies crisp black-and-white contrast Enhancement so tiny barcodes, UPI QRs, and bill totals print dark and legible on thermal paper.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={padBlankEven}
                  onChange={(e) => setPadBlankEven(e.target.checked)}
                  className="rounded accent-[#2563EB]"
                />
                <span>Insert blank parity page when total pages is odd (prevents misaligned backs)</span>
              </label>

              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900">
                <div className="mb-1 flex items-center gap-1.5 font-extrabold">
                  <Layers className="h-4 w-4" />
                  <span>How Single-Side Duplex Works:</span>
                </div>
                1. Download & print <strong>Step 1: Odd Pages</strong> (1, 3, 5...).
                <br />
                2. Flip the printed stack and put it back in your printer tray.
                <br />
                3. Download & print <strong>Step 2: Reversed Even Pages</strong>!
              </div>
            </div>
          )}

          {err && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {err}
            </div>
          )}
        </div>

        <div className="lg:col-span-7">
          {mode === 'thermal' ? (
            <DocPreviewCard
              title={`${rollMm}mm Thermal Strip Preview`}
              previewUrls={thermalRes?.previewUrls || []}
              busy={busy}
              emptyText="Upload any PDF bill, ticket, or receipt to optimize for a 58mm or 80mm thermal printer."
              onDownloadPdf={handleDownloadThermal}
              pdfLabel={`Download ${rollMm}mm Thermal PDF`}
              targetKb={targetKb}
              onTargetKbChange={setTargetKb}
            />
          ) : (
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-sm font-bold text-slate-800">
                2-Step Manual Duplex Split ({duplexRes ? `${duplexRes.totalPages} Pages` : 'Ready'})
              </h2>
              {duplexRes && (
                <div className="mb-4">
                  <TargetKbSelector compact targetKb={targetKb} onChange={setTargetKb} />
                </div>
              )}
              {!duplexRes ? (
                <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-6 text-center text-xs font-medium text-slate-500">
                  {busy ? 'Splitting pages into Odd and Reversed Even decks...' : 'Upload a multi-page PDF to prepare Odd + Reverse-Even print files.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="mb-2 text-xs font-extrabold text-slate-800">Step 1: Odd Pages (1, 3, 5...)</div>
                    {duplexRes.oddPreviewUrl && (
                      <img
                        src={duplexRes.oddPreviewUrl}
                        alt="Odd pages first sheet"
                        className="mb-3 max-h-56 w-full rounded-xl border border-slate-200 bg-white object-contain"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDownloadDuplexPart('odd')}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#1D4ED8]"
                    >
                      <Download className="h-4 w-4" />
                      <span>Download Odd PDF</span>
                    </button>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="mb-2 text-xs font-extrabold text-slate-800">Step 2: Even Pages (Reversed)</div>
                    {duplexRes.evenPreviewUrl ? (
                      <>
                        <img
                          src={duplexRes.evenPreviewUrl}
                          alt="Even reversed first sheet"
                          className="mb-3 max-h-56 w-full rounded-xl border border-slate-200 bg-white object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => void handleDownloadDuplexPart('even')}
                          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700"
                        >
                          <Download className="h-4 w-4" />
                          <span>Download Reverse-Even PDF</span>
                        </button>
                      </>
                    ) : (
                      <div className="flex h-48 items-center justify-center text-center text-xs text-slate-500">
                        Only 1 page detected — no backside pages needed.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </ToolPageShell>
  );
};
