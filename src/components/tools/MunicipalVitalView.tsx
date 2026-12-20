import React, { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import { generateMunicipalVitalPackPdf } from '../../utils/shopLegalAdvancedPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface MunicipalVitalViewProps {
  onBack: () => void;
}

const RECORD_TYPES = [
  'Birth Certificate Registration',
  'Death Certificate Registration',
  'Marriage Registration Pack',
] as const;

export const MunicipalVitalView: React.FC<MunicipalVitalViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [recordType, setRecordType] = useState<(typeof RECORD_TYPES)[number]>(
    'Birth Certificate Registration'
  );
  const [language, setLanguage] = useState<'en' | 'hi'>('hi');
  const [authorityName, setAuthorityName] = useState('नगर निगम / Municipal Corporation, Bhopal');
  const [applicantName, setApplicantName] = useState('Rakesh Sahu');
  const [subjectPersonName, setSubjectPersonName] = useState('Aarav Sahu');
  const [eventDate, setEventDate] = useState('14/08/2025');
  const [eventPlace, setEventPlace] = useState('District Hospital, Bhopal');
  const [guardianOrSpouseName, setGuardianOrSpouseName] = useState('Smt. Pooja Sahu');
  const [address, setAddress] = useState('Ward 18, Arera Colony, Bhopal');
  const [witness1, setWitness1] = useState('Mahesh Tiwari (Mob: 9826100112)');
  const [witness2, setWitness2] = useState('Deepak Joshi (Mob: 9993011223)');
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<
    Awaited<ReturnType<typeof generateMunicipalVitalPackPdf>> | null
  >(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setBusy(true);
      setErrorMsg(null);
      generateMunicipalVitalPackPdf({
        recordType,
        language,
        authorityName,
        applicantName,
        subjectPersonName,
        eventDate,
        eventPlace,
        guardianOrSpouseName,
        address,
        witness1,
        witness2,
      })
        .then((res) => setOutput(res))
        .catch((err) => {
          const msg = err instanceof Error ? err.message : 'Failed to build municipal pack PDF.';
          setErrorMsg(msg);
          void reportSystemError(
            'Municipal Vital Registration',
            msg,
            err instanceof Error ? err.stack : undefined
          );
        })
        .finally(() => setBusy(false));
    }, 180);
    return () => clearTimeout(timer);
  }, [
    recordType,
    language,
    authorityName,
    applicantName,
    subjectPersonName,
    eventDate,
    eventPlace,
    guardianOrSpouseName,
    address,
    witness1,
    witness2,
  ]);

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'Municipal Vital Registration',
      pdfBytes: output.pdfBytes,
      fileName: 'Municipal-Vital-Application-Pack.pdf',
      targetKb,
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadJpg = async () => {
    if (!output) return;
    await exportToolBlobSafely({
      toolName: 'Municipal Vital Registration',
      data: output.jpgBlob,
      fileName: 'Municipal-Vital-Application-Pack.jpg',
      mimeType: 'image/jpeg',
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="Birth / Death / Marriage Municipal & Witness Pack"
      subtitle="Ready-to-print Municipal Corporation / Gram Panchayat application letter combined with a 2-Local-Witness verification declaration block."
      icon={Building2}
      accentClass="bg-purple-50 text-purple-600"
      onBack={onBack}
    >
      <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
        <strong>Legal Draft Disclaimer:</strong> Provided for informational &amp; typing convenience only; not legal advice. Attach hospital slip / ID proofs and follow local Registrar guidelines before submission.
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Application Type</label>
            <select
              value={recordType}
              onChange={(e) => setRecordType(e.target.value as (typeof RECORD_TYPES)[number])}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
            >
              {RECORD_TYPES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'hi', label: 'हिंदी आवेदन + गवाह' },
                { id: 'en', label: 'English Format' },
              ] as const
            ).map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setLanguage(l.id)}
                className={`rounded-xl border py-2 text-xs font-bold ${
                  language === l.id
                    ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Authority (Nagar Nigam / Panchayat)</label>
            <input
              type="text"
              value={authorityName}
              onChange={(e) => setAuthorityName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Applicant Name</label>
              <input
                type="text"
                value={applicantName}
                onChange={(e) => setApplicantName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Subject Person Name</label>
              <input
                type="text"
                value={subjectPersonName}
                onChange={(e) => setSubjectPersonName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Event Date</label>
              <input
                type="text"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Mother / Spouse Name</label>
              <input
                type="text"
                value={guardianOrSpouseName}
                onChange={(e) => setGuardianOrSpouseName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Hospital / Event Place</label>
            <input
              type="text"
              value={eventPlace}
              onChange={(e) => setEventPlace(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Applicant Full Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Local Witness 1</label>
              <input
                type="text"
                value={witness1}
                onChange={(e) => setWitness1(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Local Witness 2</label>
              <input
                type="text"
                value={witness2}
                onChange={(e) => setWitness2(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-3">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}
          <DocPreviewCard
            title="Municipal Registration & Witness Pack Preview"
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
