import React, { useEffect, useRef, useState } from 'react';
import { Briefcase, HeartHandshake, ImagePlus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import {
  generateMarriageBiodataPdf,
  generateResumePdf,
} from '../../utils/formsLegalPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface ResumeBiodataViewProps {
  onBack: () => void;
}

export const ResumeBiodataView: React.FC<ResumeBiodataViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [tab, setTab] = useState<'resume' | 'biodata'>('resume');

  // Job Resume state
  const [resumeTpl, setResumeTpl] = useState<'classic-blue' | 'modern-slate'>('classic-blue');
  const [rName, setRName] = useState('Anjali Verma');
  const [rHeadline, setRHeadline] = useState('B.Com Graduate • Accounts & Tally Prime Executive');
  const [rPhone, setRPhone] = useState('+91 98765 43210');
  const [rEmail, setREmail] = useState('anjali.verma@gmail.com');
  const [rLocation, setRLocation] = useState('Bhopal, Madhya Pradesh');
  const [rSummary, setRSummary] = useState(
    'Detail-oriented Accounting & GST billing professional with 2+ years of hands-on experience in Tally Prime, GST return filing, Excel MIS reporting, and client ledger reconciliation.'
  );
  const [rExp, setRExp] = useState(
    '• Accounts Executive — Jain Associates (2024 – Present): Managed daily GST invoicing, GSTR-1/3B reconciliation & payroll.\n• Junior Accountant — Metro Traders (2022 – 2024): Handled inventory vouchers and bank reconciliation.'
  );
  const [rEdu, setREdu] = useState(
    '• B.Com (Honours) — Barkatullah University (2022) — 74%\n• Class XII (Commerce, CBSE) — 86%  |  DCA & Tally Prime Certified'
  );
  const [rSkills, setRSkills] = useState(
    'Tally Prime, GST Billing, Advanced Excel, TDS Filing, MS Office, Hindi & English Typing'
  );
  const [rLang, setRLang] = useState('Hindi (Native), English (Fluent) • DOB: 12-05-2001');
  const [rPhoto, setRPhoto] = useState<string | null>(null);

  // Marriage Biodata state
  const [bioTpl, setBioTpl] = useState<'royal-gold' | 'crimson-heritage'>('royal-gold');
  const [bioLang, setBioLang] = useState<'en' | 'hi'>('en');
  const [invocation, setInvocation] = useState('|| श्री गणेशाय नमः ||');
  const [bName, setBName] = useState('Vikram Aditya Tiwari');
  const [bDob, setBDob] = useState('18 August 1998');
  const [bTimePlace, setBTimePlace] = useState('07:45 AM • Indore (M.P.)');
  const [bHeightWeight, setBHeightWeight] = useState('5 ft 10 in • 70 kg');
  const [bComplexion, setBComplexion] = useState('Fair');
  const [bCasteGotra, setBCasteGotra] = useState('Hindu / Brahmin • Bhardwaj Gotra');
  const [bManglik, setBManglik] = useState('Non-Manglik');
  const [bEdu, setBEdu] = useState('B.Tech (Computer Science) + MBA');
  const [bOcc, setBOcc] = useState('Senior Software Engineer (₹16 LPA), Pune');
  const [bFather, setBFather] = useState('Shri Rajesh Tiwari (Senior Bank Manager)');
  const [bMother, setBMother] = useState('Smt. Sunita Tiwari (Homemaker)');
  const [bSiblings, setBSiblings] = useState('1 Younger Sister (Pursuing MBBS)');
  const [bPhone, setBPhone] = useState('+91 98260 55443');
  const [bAddr, setBAddr] = useState('42, Vijay Nagar, Indore (M.P.)');
  const [bPhoto, setBPhoto] = useState<string | null>(null);
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<Awaited<ReturnType<typeof generateResumePdf>> | null>(null);
  const photoRef = useRef<HTMLInputElement>(null);

  const rebuild = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res =
        tab === 'resume'
          ? await generateResumePdf({
              template: resumeTpl,
              fullName: rName,
              headline: rHeadline,
              phone: rPhone,
              email: rEmail,
              location: rLocation,
              summary: rSummary,
              skills: rSkills,
              experienceText: rExp,
              educationText: rEdu,
              languages: rLang,
              photoDataUrl: rPhoto,
            })
          : await generateMarriageBiodataPdf({
              template: bioTpl,
              language: bioLang,
              invocation,
              fullName: bName,
              dob: bDob,
              birthTimePlace: bTimePlace,
              heightWeight: bHeightWeight,
              complexion: bComplexion,
              religionCasteGotra: bCasteGotra,
              manglik: bManglik,
              education: bEdu,
              occupationIncome: bOcc,
              fatherNameOccupation: bFather,
              motherNameOccupation: bMother,
              siblings: bSiblings,
              contactPhone: bPhone,
              address: bAddr,
              photoDataUrl: bPhoto,
            });
      setOutput(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to build Resume/Biodata PDF.';
      setErrorMsg(msg);
      void reportSystemError(
        'Resume & Marriage Biodata',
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
    resumeTpl,
    rName,
    rHeadline,
    rPhone,
    rEmail,
    rLocation,
    rSummary,
    rExp,
    rEdu,
    rSkills,
    rLang,
    rPhoto,
    bioTpl,
    bioLang,
    invocation,
    bName,
    bDob,
    bTimePlace,
    bHeightWeight,
    bComplexion,
    bCasteGotra,
    bManglik,
    bEdu,
    bOcc,
    bFather,
    bMother,
    bSiblings,
    bPhone,
    bAddr,
    bPhoto,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'Resume & Marriage Biodata',
      pdfBytes: output.pdfBytes,
      fileName:
        tab === 'resume'
          ? `Resume-${rName.slice(0, 18).replace(/\s+/g, '-')}.pdf`
          : `Marriage-Biodata-${bName.slice(0, 18).replace(/\s+/g, '-')}.pdf`,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadJpg = async () => {
    if (!output) return;
    await exportToolBlobSafely({
      toolName: 'Resume & Marriage Biodata',
      data: output.jpgBlob,
      fileName: tab === 'resume' ? 'Job-Resume.jpg' : 'Marriage-Biodata.jpg',
      mimeType: 'image/jpeg',
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="1-Click Job Resume & Marriage Biodata Maker"
      subtitle="Create clean A4 job resumes with skill badges or ornamental Indian Marriage Biodata PDFs (English & Hindi)."
      icon={tab === 'resume' ? Briefcase : HeartHandshake}
      accentClass="bg-rose-50 text-rose-600"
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
            fr.onload = () => {
              const url = String(fr.result || '');
              if (tab === 'resume') setRPhoto(url);
              else setBPhoto(url);
            };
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
              setTab('resume');
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
              tab === 'resume' ? 'bg-[#2563EB] text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Briefcase className="h-4 w-4" />
            <span>Job Resume Maker</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              setTab('biodata');
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
              tab === 'biodata' ? 'bg-[#2563EB] text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <HeartHandshake className="h-4 w-4" />
            <span>Marriage Biodata (शादी बायोडाटा)</span>
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => photoRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 px-3 py-2 text-xs font-bold text-[#2563EB]"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              <span>{(tab === 'resume' ? rPhoto : bPhoto) ? 'Change Photo' : 'Add Photo'}</span>
            </button>
            {tab === 'resume' ? (
              <div className="flex gap-1">
                {(['classic-blue', 'modern-slate'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setResumeTpl(t)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                      resumeTpl === t ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]' : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    {t === 'classic-blue' ? 'Classic Blue' : 'Modern Slate'}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setBioTpl((t) => (t === 'royal-gold' ? 'crimson-heritage' : 'royal-gold'))}
                  className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800"
                >
                  {bioTpl === 'royal-gold' ? 'Royal Gold' : 'Crimson Border'}
                </button>
                <button
                  type="button"
                  onClick={() => setBioLang((l) => (l === 'en' ? 'hi' : 'en'))}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700"
                >
                  {bioLang === 'en' ? 'English Labels' : 'हिन्दी लेबल'}
                </button>
              </div>
            )}
          </div>

          {tab === 'resume' ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={rName}
                  onChange={(e) => setRName(e.target.value)}
                  placeholder="Full Name"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
                <input
                  type="text"
                  value={rHeadline}
                  onChange={(e) => setRHeadline(e.target.value)}
                  placeholder="Job Title / Headline"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                />
                <input
                  type="text"
                  value={rPhone}
                  onChange={(e) => setRPhone(e.target.value)}
                  placeholder="Mobile No"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                />
                <input
                  type="text"
                  value={rEmail}
                  onChange={(e) => setREmail(e.target.value)}
                  placeholder="Email Address"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                />
              </div>
              <input
                type="text"
                value={rLocation}
                onChange={(e) => setRLocation(e.target.value)}
                placeholder="City / State"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
              <textarea
                rows={2}
                value={rSummary}
                onChange={(e) => setRSummary(e.target.value)}
                placeholder="Career Objective / Profile Summary"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <textarea
                rows={3}
                value={rExp}
                onChange={(e) => setRExp(e.target.value)}
                placeholder="Work Experience"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <textarea
                rows={2}
                value={rEdu}
                onChange={(e) => setREdu(e.target.value)}
                placeholder="Education & Degrees"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={rSkills}
                onChange={(e) => setRSkills(e.target.value)}
                placeholder="Skills (comma separated)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
              <input
                type="text"
                value={rLang}
                onChange={(e) => setRLang(e.target.value)}
                placeholder="Languages & Personal Details"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={invocation}
                  onChange={(e) => setInvocation(e.target.value)}
                  placeholder="Top Sacred Text"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
                <input
                  type="text"
                  value={bName}
                  onChange={(e) => setBName(e.target.value)}
                  placeholder="Candidate Full Name"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
                <input
                  type="text"
                  value={bDob}
                  onChange={(e) => setBDob(e.target.value)}
                  placeholder="Date of Birth"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={bTimePlace}
                  onChange={(e) => setBTimePlace(e.target.value)}
                  placeholder="Birth Time & Place"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={bHeightWeight}
                  onChange={(e) => setBHeightWeight(e.target.value)}
                  placeholder="Height / Weight"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={bComplexion}
                  onChange={(e) => setBComplexion(e.target.value)}
                  placeholder="Complexion"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={bCasteGotra}
                  onChange={(e) => setBCasteGotra(e.target.value)}
                  placeholder="Religion / Caste / Gotra"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={bManglik}
                  onChange={(e) => setBManglik(e.target.value)}
                  placeholder="Manglik Status"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <input
                type="text"
                value={bEdu}
                onChange={(e) => setBEdu(e.target.value)}
                placeholder="Education"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
              <input
                type="text"
                value={bOcc}
                onChange={(e) => setBOcc(e.target.value)}
                placeholder="Occupation / Package / Company"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
              <input
                type="text"
                value={bFather}
                onChange={(e) => setBFather(e.target.value)}
                placeholder="Father Name & Occupation"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={bMother}
                onChange={(e) => setBMother(e.target.value)}
                placeholder="Mother Name & Occupation"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={bSiblings}
                  onChange={(e) => setBSiblings(e.target.value)}
                  placeholder="Siblings"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={bPhone}
                  onChange={(e) => setBPhone(e.target.value)}
                  placeholder="Contact Mobile"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <input
                type="text"
                value={bAddr}
                onChange={(e) => setBAddr(e.target.value)}
                placeholder="Residential Address"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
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
            title={tab === 'resume' ? 'A4 Job Resume Preview' : 'Ornamental Marriage Biodata Preview'}
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
            onRefreshPreview={() => {
              if (!requireAuthForAction()) return;
              void rebuild();
            }}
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
