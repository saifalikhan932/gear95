import React, { useEffect, useState } from 'react';
import { Home } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { downloadBytes } from '../../utils/pdfWorker';
import { hapticNotify, hapticTap } from '../../utils/haptics';
import { generateLandlordNocPackPdf } from '../../utils/shopLegalAdvancedPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface LandlordNocViewProps {
  onBack: () => void;
}

const PURPOSES = [
  'Aadhaar Address Update',
  'Gas / Electricity Connection',
  'Bank / GST Registration',
  'All Official Purposes',
] as const;

export const LandlordNocView: React.FC<LandlordNocViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [landlordName, setLandlordName] = useState('Harishankar Patel');
  const [landlordGuardian, setLandlordGuardian] = useState('Late Shri Ramcharan Patel');
  const [tenantName, setTenantName] = useState('Amitabh Sharma');
  const [propertyAddress, setPropertyAddress] = useState('House No. 214, Sector C, Indrapuri, Bhopal - 462022');
  const [purpose, setPurpose] = useState<(typeof PURPOSES)[number]>('Aadhaar Address Update');
  const [sinceDate, setSinceDate] = useState('01 June 2024');
  const [landlordPhone, setLandlordPhone] = useState('9826012345');
  const [issueDate, setIssueDate] = useState(() => new Date().toLocaleDateString('en-IN'));

  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<Awaited<ReturnType<typeof generateLandlordNocPackPdf>> | null>(
    null
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      setBusy(true);
      generateLandlordNocPackPdf({
        landlordName,
        landlordGuardian,
        tenantName,
        propertyAddress,
        purpose,
        sinceDate,
        landlordPhone,
        issueDate,
      })
        .then((res) => setOutput(res))
        .finally(() => setBusy(false));
    }, 180);
    return () => clearTimeout(timer);
  }, [landlordName, landlordGuardian, tenantName, propertyAddress, purpose, sinceDate, landlordPhone, issueDate]);

  const handleDownloadPdf = async () => {
    if (!output) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    await downloadBytes(output.pdfBytes, 'Landlord-NOC-Address-Proof.pdf', 'application/pdf');
    hapticNotify('success');
  };

  const handleDownloadJpg = async () => {
    if (!output) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    await downloadBytes(output.jpgBlob, 'Landlord-NOC-Address-Proof.jpg', 'image/jpeg');
    hapticNotify('success');
  };

  return (
    <ToolPageShell
      title="Landlord NOC & Address Change Pack"
      subtitle="Generate a clean Landlord No Objection Certificate (NOC) formatted for tenant Aadhaar address update, gas/electricity meter, bank KYC, or GST."
      icon={Home}
      accentClass="bg-emerald-50 text-emerald-700"
      onBack={onBack}
    >
      <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
        <strong>Legal Draft Disclaimer:</strong> Provided for informational &amp; typing convenience only; not legal advice. Attach self-attested owner ID/utility bill and verify UIDAI / authority rules before submission.
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">NOC Purpose</label>
            <select
              value={purpose}
              onChange={(e) => setPurpose(e.target.value as (typeof PURPOSES)[number])}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
            >
              {PURPOSES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Landlord / Owner Name</label>
              <input
                type="text"
                value={landlordName}
                onChange={(e) => setLandlordName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Owner Father Name</label>
              <input
                type="text"
                value={landlordGuardian}
                onChange={(e) => setLandlordGuardian(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Tenant / Applicant Full Name</label>
            <input
              type="text"
              value={tenantName}
              onChange={(e) => setTenantName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Rented Property Full Address</label>
            <textarea
              rows={2}
              value={propertyAddress}
              onChange={(e) => setPropertyAddress(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Residing Since</label>
              <input
                type="text"
                value={sinceDate}
                onChange={(e) => setSinceDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Owner Phone</label>
              <input
                type="text"
                value={landlordPhone}
                onChange={(e) => setLandlordPhone(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Issue Date</label>
              <input
                type="text"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold"
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <DocPreviewCard
            title="Landlord NOC Letter Preview (A4 Print)"
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
            onDownloadPdf={handleDownloadPdf}
            onDownloadJpg={handleDownloadJpg}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
