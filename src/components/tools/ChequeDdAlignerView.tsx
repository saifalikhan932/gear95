import React, { useEffect, useState } from 'react';
import { Banknote } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { amountInWords } from '../../utils/pdfCanvasCore';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import { generateChequeDdPrintPdf, type BankChequePreset } from '../../utils/shopLegalAdvancedPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface ChequeDdAlignerViewProps {
  onBack: () => void;
}

const getTodayDdmmyyyy = () => {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = String(d.getFullYear());
  return `${dd}${mm}${yyyy}`;
};

export const ChequeDdAlignerView: React.FC<ChequeDdAlignerViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [bank, setBank] = useState<BankChequePreset>('SBI');
  const [instrumentType, setInstrumentType] = useState<'Cheque' | 'Demand Draft Application / Slip'>('Cheque');
  const [payeeName, setPayeeName] = useState('Ramesh Enterprises');
  const [amount, setAmount] = useState(25000);
  const [dateDigits, setDateDigits] = useState(getTodayDdmmyyyy);
  const [acPayeeOnly, setAcPayeeOnly] = useState(true);
  const [showGuideGrid, setShowGuideGrid] = useState(true);
  const [nudgeXMm, setNudgeXMm] = useState(0);
  const [nudgeYMm, setNudgeYMm] = useState(0);
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<Awaited<ReturnType<typeof generateChequeDdPrintPdf>> | null>(
    null
  );

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    generateChequeDdPrintPdf({
      bank,
      instrumentType,
      payeeName,
      amount: Math.max(0, Number(amount) || 0),
      dateDigits,
      acPayeeOnly,
      showGuideGrid,
      nudgeXMm,
      nudgeYMm,
    })
      .then((res) => {
        if (!cancelled) {
          setErr('');
          setOutput(res);
          setBusy(false);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          const msg = e instanceof Error ? e.message : 'Failed to build cheque alignment PDF.';
          setErr(msg);
          setBusy(false);
          void reportSystemError('Cheque & DD Aligner', msg, e instanceof Error ? e.stack : undefined);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [bank, instrumentType, payeeName, amount, dateDigits, acPayeeOnly, showGuideGrid, nudgeXMm, nudgeYMm]);

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'Cheque & DD Aligner',
      pdfBytes: output.pdfBytes,
      fileName: `${bank}-CTS2010-Cheque-Print.pdf`,
      targetKb,
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErr,
    });
  };

  const handleDownloadJpg = async () => {
    if (!output) return;
    await exportToolBlobSafely({
      toolName: 'Cheque & DD Aligner',
      data: output.jpgBlob,
      fileName: `${bank}-CTS2010-Cheque-Preview.jpg`,
      mimeType: 'image/jpeg',
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErr,
    });
  };

  return (
    <ToolPageShell
      title="CTS-2010 Cheque & Demand Draft Print Aligner"
      subtitle="Print neat A/C Payee cheques & DD entries aligned for SBI, HDFC, Bank of Baroda, and PNB CTS-2010 leaves with millimeter nudge calibration."
      icon={Banknote}
      accentClass="bg-indigo-50 text-indigo-600"
      onBack={onBack}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700">Select Bank Preset</label>
            <div className="grid grid-cols-4 gap-2">
              {(['SBI', 'HDFC', 'BOB', 'PNB'] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBank(b)}
                  className={`rounded-xl border py-2 text-xs font-extrabold ${
                    bank === b
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(['Cheque', 'Demand Draft Application / Slip'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setInstrumentType(t)}
                className={`rounded-xl border px-2.5 py-2 text-[11px] font-bold ${
                  instrumentType === t
                    ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Payee Name (Pay)</label>
            <input
              type="text"
              value={payeeName}
              onChange={(e) => setPayeeName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
              placeholder="e.g. Bharat Traders"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Amount (₹)</label>
              <input
                type="number"
                min={1}
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Date (DDMMYYYY)</label>
              <input
                type="text"
                maxLength={8}
                value={dateDigits}
                onChange={(e) => setDateDigits(e.target.value.replace(/\D/g, ''))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-bold tracking-widest"
              />
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-600">
            In Words: <span className="font-bold text-slate-800">{amountInWords(Number(amount) || 0)}</span>
          </div>

          <div className="space-y-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={acPayeeOnly}
                onChange={(e) => setAcPayeeOnly(e.target.checked)}
                className="rounded accent-[#2563EB]"
              />
              <span>Print &quot;A/C PAYEE ONLY&quot; crossing on top-left corner</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={showGuideGrid}
                onChange={(e) => setShowGuideGrid(e.target.checked)}
                className="rounded accent-[#2563EB]"
              />
              <span>Show calibration guide boxes (uncheck before printing on real cheque leaf)</span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3 text-[11px] font-bold text-slate-600">
            <div>
              X Offset ({nudgeXMm > 0 ? `+${nudgeXMm}` : nudgeXMm} mm)
              <input
                type="range"
                min={-15}
                max={15}
                step={0.5}
                value={nudgeXMm}
                onChange={(e) => setNudgeXMm(Number(e.target.value))}
                className="w-full accent-[#2563EB]"
              />
            </div>
            <div>
              Y Offset ({nudgeYMm > 0 ? `+${nudgeYMm}` : nudgeYMm} mm)
              <input
                type="range"
                min={-15}
                max={15}
                step={0.5}
                value={nudgeYMm}
                onChange={(e) => setNudgeYMm(Number(e.target.value))}
                className="w-full accent-[#2563EB]"
              />
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800">
            Tip: First test-print once on plain A4 paper and hold it behind your cheque leaf against light to verify alignment.
          </div>
          {err && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {err}
            </div>
          )}
        </div>

        <div className="lg:col-span-7">
          <DocPreviewCard
            title={`${bank} CTS-2010 Alignment Sheet (A4 Landscape)`}
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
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
