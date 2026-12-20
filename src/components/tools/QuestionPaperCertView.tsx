import React, { useEffect, useState } from 'react';
import { Award, GraduationCap, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import {
  generateCertificatePdf,
  generateQuestionPaperPdf,
  type QuestionPaperSection,
} from '../../utils/studentToolsPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface QuestionPaperCertViewProps {
  onBack: () => void;
}

export const QuestionPaperCertView: React.FC<QuestionPaperCertViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [tab, setTab] = useState<'paper' | 'certificate'>('paper');

  // Question Paper State
  const [instituteName, setInstituteName] = useState('SARASWATI COACHING & PUBLIC SCHOOL');
  const [subHeader, setSubHeader] = useState('Affiliated Study Center • Term Evaluation Test');
  const [examTitle, setExamTitle] = useState('HALF-YEARLY EXAMINATION 2026');
  const [subjectClass, setSubjectClass] = useState('Subject: Science & Mathematics • Class X');
  const [duration, setDuration] = useState('3 Hours');
  const [maxMarks, setMaxMarks] = useState('80');
  const [instructions, setInstructions] = useState(
    '1. All questions are compulsory.\n2. Marks are indicated against each section.\n3. Draw neat labelled diagrams wherever necessary.'
  );
  const [footerText, setFooterText] = useState('*** BEST OF LUCK • GEAR95 EXAM SUITE ***');
  const [sections, setSections] = useState<QuestionPaperSection[]>([
    {
      heading: 'SECTION A: Multiple Choice / Very Short Questions',
      marksLabel: '(5 × 1 = 5 Marks)',
      itemsText:
        'Q1. State Ohm’s Law and write its mathematical expression.\nQ2. What is the SI unit of electrical resistance?\nQ3. Balance the chemical equation: Fe + H2O -> Fe3O4 + H2.\nQ4. Define focal length of a concave mirror.\nQ5. Write the molecular formula of Baking Soda.',
    },
    {
      heading: 'SECTION B: Short & Long Answer Questions',
      marksLabel: '(3 × 5 = 15 Marks)',
      itemsText:
        'Q6. Explain the working of an electric generator with a neat diagram.\nQ7. Derive the mirror formula for a spherical mirror.\nQ8. Describe double circulation in human beings and its importance.',
    },
  ]);

  // Certificate State
  const [certInst, setCertInst] = useState('EXCEL COMPUTER & SKILL ACADEMY');
  const [certTitle, setCertTitle] = useState('CERTIFICATE OF COMPLETION');
  const [certSubtitle, setCertSubtitle] = useState('THIS CERTIFICATE IS PROUDLY PRESENTED TO');
  const [recipientName, setRecipientName] = useState('Priya Verma');
  const [certBody, setCertBody] = useState(
    'in recognition of dedication, attendance, and successful completion of'
  );
  const [courseName, setCourseName] = useState('Diploma in Computer Applications (DCA) - Grade A+');
  const [issueDate, setIssueDate] = useState(() => new Date().toLocaleDateString('en-IN'));
  const [sigLeft, setSigLeft] = useState('Course Coordinator');
  const [sigRight, setSigRight] = useState('Principal / Director');
  const [certColor, setCertColor] = useState('#1D4ED8');
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<
    Awaited<ReturnType<typeof generateQuestionPaperPdf>> | null
  >(null);

  const buildPreview = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res =
        tab === 'paper'
          ? await generateQuestionPaperPdf({
              instituteName,
              subHeader,
              examTitle,
              subjectClass,
              duration,
              maxMarks,
              instructions,
              sections,
              footerText,
            })
          : await generateCertificatePdf({
              instituteName: certInst,
              certificateTitle: certTitle,
              subtitle: certSubtitle,
              recipientName,
              bodyText: certBody,
              courseOrAchievement: courseName,
              issueDate,
              signatoryLeftTitle: sigLeft,
              signatoryRightTitle: sigRight,
              accentColor: certColor,
            });
      setOutput(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to build document preview.';
      setErrorMsg(msg);
      void reportSystemError(
        'Question Paper & Certificate Generator',
        msg,
        err instanceof Error ? err.stack : undefined
      );
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      void buildPreview();
    }, 180);
    return () => clearTimeout(t);
  }, [
    tab,
    instituteName,
    subHeader,
    examTitle,
    subjectClass,
    duration,
    maxMarks,
    instructions,
    sections,
    footerText,
    certInst,
    certTitle,
    certSubtitle,
    recipientName,
    certBody,
    courseName,
    issueDate,
    sigLeft,
    sigRight,
    certColor,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownloadPdf = async () => {
    if (!output) return;
    const fname =
      tab === 'paper'
        ? `Question-Paper-${examTitle.slice(0, 20).replace(/\s+/g, '-')}.pdf`
        : `Certificate-${recipientName.trim() || 'Award'}.pdf`;
    await exportToolPdfSafely({
      toolName: 'Question Paper & Certificate Generator',
      pdfBytes: output.pdfBytes,
      fileName: fname,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadJpg = async () => {
    if (!output) return;
    await exportToolBlobSafely({
      toolName: 'Question Paper & Certificate Generator',
      data: output.jpgBlob,
      fileName:
        tab === 'paper' ? 'Question-Paper.jpg' : `Certificate-${recipientName.trim() || 'Award'}.jpg`,
      mimeType: 'image/jpeg',
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="Question Paper & Certificate Generator"
      subtitle="Format multi-section coaching exam papers or ornamental A4 landscape completion certificates cleanly offline."
      icon={tab === 'paper' ? GraduationCap : Award}
      accentClass="bg-amber-50 text-amber-600"
      onBack={onBack}
    >
      <div className="mb-5 flex justify-center">
        <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              setTab('paper');
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
              tab === 'paper' ? 'bg-[#2563EB] text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <GraduationCap className="h-4 w-4" />
            <span>Exam Question Paper</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              setTab('certificate');
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
              tab === 'certificate' ? 'bg-[#2563EB] text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Award className="h-4 w-4" />
            <span>Completion Certificate</span>
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          {tab === 'paper' ? (
            <>
              <input
                type="text"
                value={instituteName}
                onChange={(e) => setInstituteName(e.target.value)}
                placeholder="School / Coaching Name"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-[#2563EB]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={examTitle}
                  onChange={(e) => setExamTitle(e.target.value)}
                  placeholder="Exam Title"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#2563EB]"
                />
                <input
                  type="text"
                  value={subjectClass}
                  onChange={(e) => setSubjectClass(e.target.value)}
                  placeholder="Subject & Class"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#2563EB]"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  placeholder="Time (3 Hrs)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#2563EB]"
                />
                <input
                  type="text"
                  value={maxMarks}
                  onChange={(e) => setMaxMarks(e.target.value)}
                  placeholder="Max Marks"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#2563EB]"
                />
                <input
                  type="text"
                  value={subHeader}
                  onChange={(e) => setSubHeader(e.target.value)}
                  placeholder="Subheading"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#2563EB]"
                />
              </div>
              <textarea
                rows={2}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="General instructions"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium outline-none focus:border-[#2563EB]"
              />

              <div className="space-y-3 border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-700">Question Sections</span>
                  <button
                    type="button"
                    onClick={() =>
                      setSections((s) => [
                        ...s,
                        {
                          heading: `SECTION ${String.fromCharCode(65 + s.length)}: Descriptive`,
                          marksLabel: '(10 Marks)',
                          itemsText: 'Q1. Write your question here.',
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#2563EB]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Section</span>
                  </button>
                </div>

                {sections.map((sec, idx) => (
                  <div key={idx} className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={sec.heading}
                        onChange={(e) =>
                          setSections((arr) =>
                            arr.map((it, i) => (i === idx ? { ...it, heading: e.target.value } : it))
                          )
                        }
                        className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold outline-none"
                      />
                      <input
                        type="text"
                        value={sec.marksLabel}
                        onChange={(e) =>
                          setSections((arr) =>
                            arr.map((it, i) =>
                              i === idx ? { ...it, marksLabel: e.target.value } : it
                            )
                          )
                        }
                        placeholder="Marks"
                        className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold outline-none"
                      />
                      {sections.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setSections((arr) => arr.filter((_, i) => i !== idx))}
                          className="rounded-lg p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={4}
                      value={sec.itemsText}
                      onChange={(e) =>
                        setSections((arr) =>
                          arr.map((it, i) => (i === idx ? { ...it, itemsText: e.target.value } : it))
                        )
                      }
                      placeholder="Enter one question per line..."
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none"
                    />
                  </div>
                ))}
              </div>
              <input
                type="text"
                value={footerText}
                onChange={(e) => setFooterText(e.target.value)}
                placeholder="Footer Text"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
              />
            </>
          ) : (
            <>
              <input
                type="text"
                value={certInst}
                onChange={(e) => setCertInst(e.target.value)}
                placeholder="Institute / Academy Name"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none focus:border-[#2563EB]"
              />
              <input
                type="text"
                value={certTitle}
                onChange={(e) => setCertTitle(e.target.value)}
                placeholder="Certificate Title"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none focus:border-[#2563EB]"
              />
              <input
                type="text"
                value={certSubtitle}
                onChange={(e) => setCertSubtitle(e.target.value)}
                placeholder="Subtitle"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
              />
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Recipient / Student Full Name
                </label>
                <input
                  type="text"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-extrabold text-[#2563EB] outline-none focus:border-[#2563EB]"
                />
              </div>
              <textarea
                rows={2}
                value={certBody}
                onChange={(e) => setCertBody(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium outline-none"
              />
              <input
                type="text"
                value={courseName}
                onChange={(e) => setCourseName(e.target.value)}
                placeholder="Course / Event / Achievement"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  placeholder="Date"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                />
                <input
                  type="text"
                  value={sigLeft}
                  onChange={(e) => setSigLeft(e.target.value)}
                  placeholder="Left Signatory"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                />
                <input
                  type="text"
                  value={sigRight}
                  onChange={(e) => setSigRight(e.target.value)}
                  placeholder="Right Signatory"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                />
              </div>
              <div className="flex items-center gap-2 pt-1">
                <span className="text-xs font-bold text-slate-600">Border Color:</span>
                {['#1D4ED8', '#0F766E', '#9F1239', '#6D28D9', '#0F172A'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCertColor(c)}
                    style={{ backgroundColor: c }}
                    className={`h-6 w-6 rounded-full ${
                      certColor === c ? 'ring-2 ring-slate-900 ring-offset-2' : ''
                    }`}
                  />
                ))}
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
            title={tab === 'paper' ? 'Formatted Question Paper Preview' : 'Certificate A4 Landscape Preview'}
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
            onRefreshPreview={() => {
              if (!requireAuthForAction()) return;
              void buildPreview();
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
