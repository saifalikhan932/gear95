import React, { useEffect, useRef, useState } from 'react';
import { CreditCard, FileText, ImagePlus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolPdfSafely } from '../../utils/toolExportHelper';
import {
  generateSamagraPocketCardPdf,
  generateSwaghoshnaPatraPdf,
} from '../../utils/mpCscToolsPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface SamagraRationViewProps {
  onBack: () => void;
}

export const SamagraRationView: React.FC<SamagraRationViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [tab, setTab] = useState<'card' | 'swaghoshna'>('card');

  // Samagra Card state
  const [cardKind, setCardKind] = useState<
    'समग्र परिवार आईडी (Samagra ID)' | 'राशन कार्ड (Ration Card)'
  >('समग्र परिवार आईडी (Samagra ID)');
  const [familyId, setFamilyId] = useState('45891234');
  const [headName, setHeadName] = useState('रमेश प्रसाद वर्मा');
  const [guardianName, setGuardianName] = useState('श्री रामप्रसाद वर्मा');
  const [category, setCategory] = useState('OBC / BPL प्राथमिकता परिवार');
  const [districtWard, setDistrictWard] = useState('वार्ड 14, सीहोर (म.प्र.)');
  const [membersText, setMembersText] = useState(
    'रमेश प्रसाद वर्मा - मुखिया (44 वर्ष) - ID: 112233445\nसुनीता वर्मा - पत्नी (40 वर्ष) - ID: 112233446\nअंकित वर्मा - पुत्र (18 वर्ष) - ID: 112233447\nप्रिया वर्मा - पुत्री (15 वर्ष) - ID: 112233448'
  );
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);

  // Swaghoshna Patra state
  const [purposeTitle, setPurposeTitle] = useState(
    'आय प्रमाण / समग्र सदस्य / निवास सत्यापन स्व-घोषणा पत्र'
  );
  const [applicantName, setApplicantName] = useState('रमेश प्रसाद वर्मा');
  const [swGuardian, setSwGuardian] = useState('श्री रामप्रसाद वर्मा');
  const [age, setAge] = useState('44');
  const [samagraOrAadhaar, setSamagraOrAadhaar] = useState('45891234 / XXXX-XXXX-8821');
  const [address, setAddress] = useState('ग्राम/वार्ड 14, तहसील व जिला सीहोर (म.प्र.)');
  const [annualIncomeOrFact, setAnnualIncomeOrFact] = useState(
    'मेरे परिवार की समस्त स्रोतों से कुल वार्षिक आय ₹72,000/- (बहत्तर हजार रुपये) मात्र है एवं मैं इस स्थान का मूल निवासी हूँ।'
  );
  const [place, setPlace] = useState('सीहोर (म.प्र.)');
  const [dateText, setDateText] = useState(() => new Date().toLocaleDateString('en-IN'));

  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<
    Awaited<ReturnType<typeof generateSamagraPocketCardPdf>> | null
  >(null);
  const photoRef = useRef<HTMLInputElement>(null);

  const rebuild = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res =
        tab === 'card'
          ? await generateSamagraPocketCardPdf({
              cardKind,
              familyId,
              headName,
              guardianName,
              category,
              districtWard,
              membersText,
              photoDataUrl,
            })
          : await generateSwaghoshnaPatraPdf({
              purposeTitle,
              applicantName,
              guardianName: swGuardian,
              age,
              samagraOrAadhaar,
              address,
              annualIncomeOrFact,
              place,
              dateText,
            });
      setOutput(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate Samagra/Swaghoshna PDF.';
      setErrorMsg(msg);
      void reportSystemError(
        'Samagra Card / Swaghoshna',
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
    tab,
    cardKind,
    familyId,
    headName,
    guardianName,
    category,
    districtWard,
    membersText,
    photoDataUrl,
    purposeTitle,
    applicantName,
    swGuardian,
    age,
    samagraOrAadhaar,
    address,
    annualIncomeOrFact,
    place,
    dateText,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'Samagra Card / Swaghoshna',
      pdfBytes: output.pdfBytes,
      fileName:
        tab === 'card' ? `Samagra-Pocket-Card-${familyId}.pdf` : 'Hindi-Swaghoshna-Patra.pdf',
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="Samagra ID / Ration Pocket Card + Swaghoshna Patra"
      subtitle="Print Front & Back Family Samagra/Ration pocket cards on A4 or create instant printable Hindi स्व-घोषणा पत्र PDF."
      icon={tab === 'card' ? CreditCard : FileText}
      accentClass="bg-emerald-50 text-emerald-600"
      onBack={onBack}
    >
      <input
        ref={photoRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && requireAuthForAction()) {
            const fr = new FileReader();
            fr.onload = () => setPhotoDataUrl(String(fr.result || ''));
            fr.readAsDataURL(f);
          }
          e.target.value = '';
        }}
      />

      <div className="mb-5 flex justify-center">
        <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              setTab('card');
            }}
            className={`rounded-xl px-4 py-2 text-xs font-extrabold ${
              tab === 'card' ? 'bg-[#2563EB] text-white' : 'text-slate-600'
            }`}
          >
            Samagra / Ration Pocket Card
          </button>
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              setTab('swaghoshna');
            }}
            className={`rounded-xl px-4 py-2 text-xs font-extrabold ${
              tab === 'swaghoshna' ? 'bg-[#2563EB] text-white' : 'text-slate-600'
            }`}
          >
            Hindi स्व-घोषणा पत्र
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          {tab === 'card' ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <select
                  value={cardKind}
                  onChange={(e) =>
                    setCardKind(
                      e.target.value as
                        | 'समग्र परिवार आईडी (Samagra ID)'
                        | 'राशन कार्ड (Ration Card)'
                    )
                  }
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
                >
                  <option value="समग्र परिवार आईडी (Samagra ID)">Samagra ID Pocket Card</option>
                  <option value="राशन कार्ड (Ration Card)">Ration Card Pocket Card</option>
                </select>
                <button
                  type="button"
                  onClick={() => photoRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-xl bg-blue-50 px-3 py-2 text-xs font-bold text-[#2563EB]"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>{photoDataUrl ? 'Change Photo' : 'Head Photo'}</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={familyId}
                  onChange={(e) => setFamilyId(e.target.value)}
                  placeholder="Family / Ration ID"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
                <input
                  type="text"
                  value={headName}
                  onChange={(e) => setHeadName(e.target.value)}
                  placeholder="मुखिया नाम"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
                <input
                  type="text"
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  placeholder="पिता / पति का नाम"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="श्रेणी / BPL / APL"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <input
                type="text"
                value={districtWard}
                onChange={(e) => setDistrictWard(e.target.value)}
                placeholder="जिला / ग्राम / वार्ड"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <textarea
                rows={5}
                value={membersText}
                onChange={(e) => setMembersText(e.target.value)}
                placeholder="One family member per line"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs leading-relaxed"
              />
            </>
          ) : (
            <>
              <input
                type="text"
                value={purposeTitle}
                onChange={(e) => setPurposeTitle(e.target.value)}
                placeholder="स्व-घोषणा विषय"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={applicantName}
                  onChange={(e) => setApplicantName(e.target.value)}
                  placeholder="आवेदक का नाम"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
                <input
                  type="text"
                  value={swGuardian}
                  onChange={(e) => setSwGuardian(e.target.value)}
                  placeholder="पिता / पति"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="आयु"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={samagraOrAadhaar}
                  onChange={(e) => setSamagraOrAadhaar(e.target.value)}
                  placeholder="समग्र / आधार क्रमांक"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="पूरा पता"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <textarea
                rows={4}
                value={annualIncomeOrFact}
                onChange={(e) => setAnnualIncomeOrFact(e.target.value)}
                placeholder="मुख्य घोषणा तथ्य (आय/निवास आदि)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={place}
                  onChange={(e) => setPlace(e.target.value)}
                  placeholder="स्थान"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={dateText}
                  onChange={(e) => setDateText(e.target.value)}
                  placeholder="दिनांक"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
            </>
          )}
        </div>

        <div className="lg:col-span-7 space-y-3">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}
          <DocPreviewCard
            title={
              tab === 'card'
                ? 'Samagra / Ration Pocket Card A4 Sheet'
                : 'Hindi स्व-घोषणा पत्र PDF Preview'
            }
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
