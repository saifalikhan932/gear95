import React, { useEffect, useState } from 'react';
import { Scale } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import { generateNameMismatchAffidavitPdf } from '../../utils/shopLegalAdvancedPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface NameMismatchAffidavitViewProps {
  onBack: () => void;
}

export const NameMismatchAffidavitView: React.FC<NameMismatchAffidavitViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [language, setLanguage] = useState<'en' | 'hi'>('hi');
  const [deponentName, setDeponentName] = useState('Rajesh Kumar Verma');
  const [guardianName, setGuardianName] = useState('Mahesh Chandra Verma');
  const [age, setAge] = useState('27');
  const [address, setAddress] = useState('45 Shastri Colony, Bhopal (M.P.)');
  const [correctName, setCorrectName] = useState('Rajesh Kumar Verma');
  const [wrongName, setWrongName] = useState('Rajesh Verma');
  const [doc1Name, setDoc1Name] = useState('आधार कार्ड (Aadhaar Card)');
  const [doc2Name, setDoc2Name] = useState('10वीं अंकसूची / वोटर आईडी');
  const [place, setPlace] = useState('Bhopal');
  const [dateText, setDateText] = useState(() => new Date().toLocaleDateString('en-IN'));
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<
    Awaited<ReturnType<typeof generateNameMismatchAffidavitPdf>> | null
  >(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setBusy(true);
      setErrorMsg(null);
      generateNameMismatchAffidavitPdf({
        language,
        deponentName,
        guardianName,
        age,
        address,
        correctName,
        wrongName,
        doc1Name,
        doc2Name,
        place,
        dateText,
      })
        .then((res) => setOutput(res))
        .catch((err) => {
          const msg = err instanceof Error ? err.message : 'Failed to build affidavit PDF.';
          setErrorMsg(msg);
          void reportSystemError(
            'Name-Mismatch Affidavit',
            msg,
            err instanceof Error ? err.stack : undefined
          );
        })
        .finally(() => setBusy(false));
    }, 180);
    return () => clearTimeout(timer);
  }, [language, deponentName, guardianName, age, address, correctName, wrongName, doc1Name, doc2Name, place, dateText]);

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'Name-Mismatch Affidavit',
      pdfBytes: output.pdfBytes,
      fileName: 'Name-Mismatch-Affidavit-Draft.pdf',
      targetKb,
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadJpg = async () => {
    if (!output) return;
    await exportToolBlobSafely({
      toolName: 'Name-Mismatch Affidavit',
      data: output.jpgBlob,
      fileName: 'Name-Mismatch-Affidavit-Draft.jpg',
      mimeType: 'image/jpeg',
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="Aadhaar / Voter / Marksheet Name-Mismatch Affidavit Maker"
      subtitle='Draft clean Hindi or English "One & Same Person" affidavits formatted cleanly for stamp paper or notary printing.'
      icon={Scale}
      accentClass="bg-rose-50 text-rose-600"
      onBack={onBack}
    >
      <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
        <strong>Legal Draft Disclaimer:</strong> Provided for informational and typing convenience only; not legal advice. Always verify applicable stamp paper value, notarization, and local authority requirements before submission.
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'hi', label: 'हिंदी शपथ पत्र' },
                { id: 'en', label: 'English Affidavit' },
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Deponent Full Name</label>
              <input
                type="text"
                value={deponentName}
                onChange={(e) => setDeponentName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Age (Years)</label>
              <input
                type="text"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Father / Husband Name</label>
            <input
              type="text"
              value={guardianName}
              onChange={(e) => setGuardianName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Residential Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-emerald-700">Correct Name</label>
              <input
                type="text"
                value={correctName}
                onChange={(e) => setCorrectName(e.target.value)}
                className="w-full rounded-xl border border-emerald-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-rose-700">Mismatched / Old Name</label>
              <input
                type="text"
                value={wrongName}
                onChange={(e) => setWrongName(e.target.value)}
                className="w-full rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Doc With Correct Name</label>
              <input
                type="text"
                value={doc1Name}
                onChange={(e) => setDoc1Name(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Doc With Mismatch</label>
              <input
                type="text"
                value={doc2Name}
                onChange={(e) => setDoc2Name(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Place</label>
              <input
                type="text"
                value={place}
                onChange={(e) => setPlace(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Date</label>
              <input
                type="text"
                value={dateText}
                onChange={(e) => setDateText(e.target.value)}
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
            title="Affidavit Draft Preview (A4 Print Sheet)"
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
