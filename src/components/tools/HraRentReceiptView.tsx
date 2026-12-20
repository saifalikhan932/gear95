import React, { useEffect, useState } from 'react';
import { Home } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolPdfSafely } from '../../utils/toolExportHelper';
import { generateHraRentReceiptsPdf } from '../../utils/formsLegalPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface HraRentReceiptViewProps {
  onBack: () => void;
}

export const HraRentReceiptView: React.FC<HraRentReceiptViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [tenantName, setTenantName] = useState('Prashant Kulkarni');
  const [landlordName, setLandlordName] = useState('Shri Mahendra Deshmukh');
  const [landlordPan, setLandlordPan] = useState('ABCDE1234F');
  const [propertyAddress, setPropertyAddress] = useState(
    'Flat 302, Green Valley Apartments, Kothrud, Pune - 411038'
  );
  const [monthlyRent, setMonthlyRent] = useState(14500);
  const [financialYear, setFinancialYear] = useState('FY 2025-26');
  const [startReceiptNo, setStartReceiptNo] = useState(1);
  const [includeRevenueStampBox, setIncludeRevenueStampBox] = useState(true);
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<
    Awaited<ReturnType<typeof generateHraRentReceiptsPdf>> | null
  >(null);

  const rebuild = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await generateHraRentReceiptsPdf({
        tenantName,
        landlordName,
        landlordPan,
        propertyAddress,
        monthlyRent,
        financialYear,
        includeRevenueStampBox,
        startReceiptNo,
      });
      setOutput(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate HRA rent receipts PDF.';
      setErrorMsg(msg);
      void reportSystemError('HRA Rent Receipt', msg, err instanceof Error ? err.stack : undefined);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      void rebuild();
    }, 180);
    return () => clearTimeout(t);
  }, [
    tenantName,
    landlordName,
    landlordPan,
    propertyAddress,
    monthlyRent,
    financialYear,
    includeRevenueStampBox,
    startReceiptNo,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'HRA Rent Receipt',
      pdfBytes: output.pdfBytes,
      fileName: `HRA-Rent-Receipts-12Months-${financialYear.replace(/\s+/g, '-')}.pdf`,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="HRA Rent Receipt Generator (12-Month Tax Saving PDF)"
      subtitle="Generate all 12 monthly Income Tax HRA rent receipts (Apr–Mar) with Landlord PAN & ₹1 Revenue Stamp boxes across 3 clean A4 pages."
      icon={Home}
      accentClass="bg-emerald-50 text-emerald-600"
      onBack={onBack}
    >
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              Employee / Tenant Full Name
            </label>
            <input
              type="text"
              value={tenantName}
              onChange={(e) => setTenantName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none focus:border-[#2563EB]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Landlord Full Name
              </label>
              <input
                type="text"
                value={landlordName}
                onChange={(e) => setLandlordName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Landlord PAN Card No
              </label>
              <input
                type="text"
                value={landlordPan}
                onChange={(e) => setLandlordPan(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold uppercase outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              Rented House / Flat Address
            </label>
            <textarea
              rows={2}
              value={propertyAddress}
              onChange={(e) => setPropertyAddress(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Monthly Rent ₹
              </label>
              <input
                type="number"
                value={monthlyRent}
                onChange={(e) => setMonthlyRent(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-extrabold outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Financial Year
              </label>
              <select
                value={financialYear}
                onChange={(e) => setFinancialYear(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-2 py-2 text-xs font-bold outline-none"
              >
                <option value="FY 2024-25">FY 2024-25</option>
                <option value="FY 2025-26">FY 2025-26</option>
                <option value="FY 2026-27">FY 2026-27</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Start Receipt #
              </label>
              <input
                type="number"
                min={1}
                value={startReceiptNo}
                onChange={(e) => setStartReceiptNo(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-bold outline-none"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-2xl bg-slate-50 p-3 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={includeRevenueStampBox}
              onChange={(e) => setIncludeRevenueStampBox(e.target.checked)}
              className="rounded accent-[#2563EB]"
            />
            <span>Include ₹1 Revenue Stamp placeholder box on every receipt</span>
          </label>
        </div>

        <div className="lg:col-span-7 space-y-3">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}
          <DocPreviewCard
            title="12-Month HRA Rent Receipts Preview (3 A4 Pages • 4 per page)"
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
            onRefreshPreview={() => {
              if (!requireAuthForAction()) return;
              void rebuild();
            }}
            onDownloadPdf={handleDownloadPdf}
            pdfLabel="Download 12-Month HRA PDF"
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
