import React, { useEffect, useState } from 'react';
import { Landmark } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolPdfSafely } from '../../utils/toolExportHelper';
import { generateBankDbtKycPdf } from '../../utils/mpCscToolsPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface BankDbtKycViewProps {
  onBack: () => void;
}

export const BankDbtKycView: React.FC<BankDbtKycViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [formType, setFormType] = useState<'mobile-change' | 'aadhaar-dbt' | 're-kyc'>(
    'aadhaar-dbt'
  );
  const [language, setLanguage] = useState<'en' | 'hi'>('hi');
  const [bankName, setBankName] = useState('State Bank of India (भारतीय स्टेट बैंक)');
  const [branchName, setBranchName] = useState('Main Market Branch');
  const [accountHolder, setAccountHolder] = useState('Suresh Kumar Meena');
  const [accountNumber, setAccountNumber] = useState('34567890123');
  const [oldMobile, setOldMobile] = useState('9826011000');
  const [newMobile, setNewMobile] = useState('9893055667');
  const [aadhaarLast4, setAadhaarLast4] = useState('4489');
  const [panNumber, setPanNumber] = useState('ABCDE1234F');
  const [dateText, setDateText] = useState(() => new Date().toLocaleDateString('en-IN'));

  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<Awaited<ReturnType<typeof generateBankDbtKycPdf>> | null>(
    null
  );

  const rebuild = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await generateBankDbtKycPdf({
        formType,
        bankName,
        branchName,
        accountHolder,
        accountNumber,
        oldMobile,
        newMobile,
        aadhaarLast4,
        panNumber,
        dateText,
        language,
      });
      setOutput(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to build bank KYC/DBT form PDF.';
      setErrorMsg(msg);
      void reportSystemError(
        'Bank DBT & Re-KYC Form',
        msg,
        err instanceof Error ? err.stack : undefined
      );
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
    formType,
    language,
    bankName,
    branchName,
    accountHolder,
    accountNumber,
    oldMobile,
    newMobile,
    aadhaarLast4,
    panNumber,
    dateText,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'Bank DBT & Re-KYC Form',
      pdfBytes: output.pdfBytes,
      fileName: `Bank-${formType}-${accountHolder.slice(0, 14)}.pdf`,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="Bank Mobile, Aadhaar DBT Link & Re-KYC Form Maker"
      subtitle="Generate clean filled Hindi & English bank applications for Mobile Number Update, Aadhaar NPCI DBT Link, or Account Re-KYC."
      icon={Landmark}
      accentClass="bg-amber-50 text-amber-700"
      onBack={onBack}
    >
      <div className="mb-4 flex flex-wrap justify-center gap-2">
        {[
          { id: 'aadhaar-dbt' as const, label: 'Aadhaar DBT / NPCI Link' },
          { id: 'mobile-change' as const, label: 'Mobile Number Update' },
          { id: 're-kyc' as const, label: 'Account Re-KYC Form' },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              setFormType(f.id);
            }}
            className={`rounded-xl border px-3.5 py-2 text-xs font-extrabold ${
              formType === f.id
                ? 'border-[#2563EB] bg-[#2563EB] text-white'
                : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-700">Form Language</span>
            <div className="inline-flex rounded-xl border border-slate-200 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setLanguage('hi')}
                className={`rounded-lg px-2.5 py-1 ${language === 'hi' ? 'bg-[#2563EB] text-white' : 'text-slate-600'}`}
              >
                हिन्दी
              </button>
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`rounded-lg px-2.5 py-1 ${language === 'en' ? 'bg-[#2563EB] text-white' : 'text-slate-600'}`}
              >
                English
              </button>
            </div>
          </div>

          <input
            type="text"
            value={bankName}
            onChange={(e) => setBankName(e.target.value)}
            placeholder="Bank Name"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
          />
          <input
            type="text"
            value={branchName}
            onChange={(e) => setBranchName(e.target.value)}
            placeholder="Branch City / Address"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={accountHolder}
              onChange={(e) => setAccountHolder(e.target.value)}
              placeholder="Account Holder Name"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
            />
            <input
              type="text"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              placeholder="Account Number"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
            />
            <input
              type="text"
              value={oldMobile}
              onChange={(e) => setOldMobile(e.target.value)}
              placeholder="Old Mobile No"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={newMobile}
              onChange={(e) => setNewMobile(e.target.value)}
              placeholder="New / Active Mobile No"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
            />
            <input
              type="text"
              maxLength={4}
              value={aadhaarLast4}
              onChange={(e) => setAadhaarLast4(e.target.value.replace(/\D/g, ''))}
              placeholder="Aadhaar Last 4"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
            />
            <input
              type="text"
              value={panNumber}
              onChange={(e) => setPanNumber(e.target.value)}
              placeholder="PAN No"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold uppercase"
            />
          </div>
          <input
            type="text"
            value={dateText}
            onChange={(e) => setDateText(e.target.value)}
            placeholder="Application Date"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
          />
        </div>

        <div className="lg:col-span-7 space-y-3">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}
          <DocPreviewCard
            title="Formatted Bank Application Preview"
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
            onRefreshPreview={() => {
              if (!requireAuthForAction()) return;
              void rebuild();
            }}
            onDownloadPdf={handleDownloadPdf}
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
