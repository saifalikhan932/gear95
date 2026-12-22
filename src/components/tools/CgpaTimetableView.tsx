import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  GraduationCap,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { shareDocumentWhatsAppOrNative, type GeneratedDocOutput } from '../../utils/pdfCanvasCore';
import {
  generateCgpaReportPdf,
  generateStudyTimetablePdf,
  type StudySlot,
} from '../../utils/superAppToolsPdf';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface CgpaTimetableViewProps {
  onBack: () => void;
}

type FormulaKey = 'cbse' | 'vtu' | 'mumbai' | 'scale10' | 'custom';

interface SemesterEntry {
  label: string;
  sgpa: number;
  credits: number;
}

const TIMETABLE_PRESETS: Record<string, { title: string; examGoal: string; slots: StudySlot[] }> = {
  upsc: {
    title: 'UPSC / State PSC Daily Mastery Plan',
    examGoal: 'Prelims + Mains Consistency',
    slots: [
      { timeSlot: '06:00 AM - 07:30 AM', subject: 'Current Affairs & Newspaper', goal: 'The Hindu editorial notes + PIB revision' },
      { timeSlot: '08:30 AM - 11:30 AM', subject: 'GS Core Subject Block', goal: 'Polity / History conceptual chapters' },
      { timeSlot: '12:30 PM - 02:30 PM', subject: 'Optional Subject Paper', goal: 'Read 20 pages + solve 2 PYQs' },
      { timeSlot: '04:30 PM - 06:30 PM', subject: 'Answer Writing Practice', goal: 'Write 3 timed GS answers & self-review' },
      { timeSlot: '08:00 PM - 09:30 PM', subject: 'CSAT + Daily Revision', goal: '25 MCQs + flashcard recall' },
    ],
  },
  jee: {
    title: 'JEE / NEET High-Rank Schedule',
    examGoal: 'Target 99+ Percentile / 650+ Score',
    slots: [
      { timeSlot: '06:30 AM - 08:30 AM', subject: 'Physics Numericals', goal: 'Solve 45 mixed mechanics/electrodynamics Qs' },
      { timeSlot: '09:30 AM - 12:00 PM', subject: 'Chemistry (Org + Inor)', goal: 'NCERT reactions + 50 MCQ sprint' },
      { timeSlot: '02:00 PM - 04:30 PM', subject: 'Mathematics / Biology', goal: 'Concept drills + speed accuracy' },
      { timeSlot: '05:30 PM - 07:30 PM', subject: 'Mock Test Analysis', goal: 'Re-solve every wrong & skipped question' },
      { timeSlot: '08:30 PM - 09:45 PM', subject: 'Formula & Error Notebook', goal: 'Revise short notes before sleep' },
    ],
  },
  semester: {
    title: 'University Semester Crunch Planner',
    examGoal: '9.0+ SGPA Target',
    slots: [
      { timeSlot: '07:00 AM - 09:00 AM', subject: 'Unit 1 & 2 Theory', goal: 'Complete handwritten summary sheets' },
      { timeSlot: '10:00 AM - 01:00 PM', subject: 'Previous 5 Year Papers', goal: 'Highlight repeated 7-mark questions' },
      { timeSlot: '03:00 PM - 05:30 PM', subject: 'Lab / Numerical Practice', goal: 'Practice diagrams, code & derivations' },
      { timeSlot: '07:30 PM - 09:30 PM', subject: 'Full Mock Recall', goal: 'Write 1 timed model paper' },
    ],
  },
  ssc: {
    title: 'SSC / Banking / Vyapam Selection Plan',
    examGoal: 'Speed + 95% Accuracy',
    slots: [
      { timeSlot: '07:00 AM - 08:30 AM', subject: 'Maths Speed Drill', goal: 'Tables, squares, % & 40 DI/Arithmetic Qs' },
      { timeSlot: '09:30 AM - 11:00 AM', subject: 'Reasoning Puzzles', goal: '25 seating/syllogism sets in 45 min' },
      { timeSlot: '12:00 PM - 01:30 PM', subject: 'English Grammar & Vocab', goal: '30 idioms + 2 cloze tests' },
      { timeSlot: '04:00 PM - 05:30 PM', subject: 'GS / MP GK & Static', goal: 'Polity, Geography & Lucent revision' },
      { timeSlot: '07:30 PM - 09:00 PM', subject: 'Full Timed CBT Mock', goal: '100 Qs test + percentile review' },
    ],
  },
};

export const CgpaTimetableView: React.FC<CgpaTimetableViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [activeTab, setActiveTab] = useState<'cgpa' | 'timetable'>('cgpa');

  // CGPA state
  const [studentName, setStudentName] = useState('Priya Verma');
  const [formula, setFormula] = useState<FormulaKey>('cbse');
  const [customMult, setCustomMult] = useState<number>(9.5);
  const [customOffset, setCustomOffset] = useState<number>(0);
  const [cgpaInputMode, setCgpaInputMode] = useState<'direct' | 'semesters'>('semesters');
  const [directCgpa, setDirectCgpa] = useState<number>(8.64);
  const [semesters, setSemesters] = useState<SemesterEntry[]>([
    { label: 'Semester 1', sgpa: 8.2, credits: 20 },
    { label: 'Semester 2', sgpa: 8.5, credits: 22 },
    { label: 'Semester 3', sgpa: 8.9, credits: 24 },
    { label: 'Semester 4', sgpa: 8.8, credits: 24 },
  ]);

  // Timetable state
  const [ttTitle, setTtTitle] = useState(TIMETABLE_PRESETS.semester.title);
  const [ttGoal, setTtGoal] = useState(TIMETABLE_PRESETS.semester.examGoal);
  const [slots, setSlots] = useState<StudySlot[]>(TIMETABLE_PRESETS.semester.slots);

  // Preview & export state
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [docOut, setDocOut] = useState<GeneratedDocOutput | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const seqRef = useRef(0);

  const computedCgpa = useMemo(() => {
    if (cgpaInputMode === 'direct') {
      return Math.max(0, Math.min(10, Number(directCgpa) || 0));
    }
    let weighted = 0;
    let totalCred = 0;
    semesters.forEach((s) => {
      const cred = Math.max(0, Number(s.credits) || 0);
      const sg = Math.max(0, Math.min(10, Number(s.sgpa) || 0));
      weighted += sg * cred;
      totalCred += cred;
    });
    return totalCred > 0 ? weighted / totalCred : 0;
  }, [cgpaInputMode, directCgpa, semesters]);

  const { formulaLabel, percentage } = useMemo(() => {
    let pct = 0;
    let label = 'CBSE (CGPA x 9.5)';
    if (formula === 'cbse') {
      pct = computedCgpa * 9.5;
      label = 'CBSE Standard (CGPA × 9.5)';
    } else if (formula === 'vtu') {
      pct = (computedCgpa - 0.75) * 10;
      label = 'VTU / RGPV ((CGPA - 0.75) × 10)';
    } else if (formula === 'mumbai') {
      pct = 7.1 * computedCgpa + 11;
      label = 'Mumbai Univ (7.1 × CGPA + 11)';
    } else if (formula === 'scale10') {
      pct = computedCgpa * 10;
      label = 'Direct 10-Point (CGPA × 10)';
    } else {
      pct = computedCgpa * (Number(customMult) || 0) + (Number(customOffset) || 0);
      label = `Custom (${customMult} × CGPA + ${customOffset})`;
    }
    return {
      formulaLabel: label,
      percentage: Math.max(0, Math.min(100, pct)),
    };
  }, [computedCgpa, customMult, customOffset, formula]);

  const divisionLabel = useMemo(() => {
    if (percentage >= 75) return 'First Class with Distinction';
    if (percentage >= 60) return 'First Class / Division';
    if (percentage >= 50) return 'Second Class / Division';
    return 'Pass Class';
  }, [percentage]);

  const rebuildPreview = useCallback(async () => {
    const seq = ++seqRef.current;
    setBusy(true);
    setErrorMsg(null);
    try {
      const out =
        activeTab === 'cgpa'
          ? await generateCgpaReportPdf({
              studentName: studentName.trim() || 'Student',
              formulaLabel,
              cgpa: computedCgpa,
              percentage,
              semesters,
            })
          : await generateStudyTimetablePdf({
              title: ttTitle.trim() || 'DAILY STUDY TIMETABLE',
              examGoal: ttGoal.trim() || '100% Consistency',
              slots,
            });
      if (seq === seqRef.current) {
        setDocOut(out);
      }
    } catch (err) {
      if (seq === seqRef.current) {
        const msg = err instanceof Error ? err.message : 'Failed to build PDF preview.';
        setErrorMsg(msg);
        void reportSystemError('CGPA & Study Timetable Maker', msg, err instanceof Error ? err.stack : undefined);
      }
    } finally {
      if (seq === seqRef.current) {
        setBusy(false);
      }
    }
  }, [
    activeTab,
    computedCgpa,
    formulaLabel,
    percentage,
    semesters,
    slots,
    studentName,
    ttGoal,
    ttTitle,
  ]);

  useEffect(() => {
    const t = window.setTimeout(() => void rebuildPreview(), 280);
    return () => window.clearTimeout(t);
  }, [rebuildPreview]);

  const moveSlot = (index: number, dir: -1 | 1) => {
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= slots.length) return;
    setSlots((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[nextIdx];
      copy[nextIdx] = temp;
      return copy;
    });
  };

  const handleDownloadPdf = async () => {
    if (!docOut) return;
    await exportToolPdfSafely({
      toolName: 'CGPA & Study Timetable Maker',
      pdfBytes: docOut.pdfBytes,
      fileName:
        activeTab === 'cgpa'
          ? 'Gear95-CGPA-Percentage-Report.pdf'
          : 'Gear95-Study-Timetable.pdf',
      targetKb,
      source: 'converted',
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadJpg = async () => {
    if (!docOut) return;
    await exportToolBlobSafely({
      toolName: 'CGPA & Study Timetable Maker',
      data: docOut.jpgBlob,
      fileName:
        activeTab === 'cgpa'
          ? 'Gear95-CGPA-Percentage-Report.jpg'
          : 'Gear95-Study-Timetable.jpg',
      mimeType: 'image/jpeg',
      source: 'converted',
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleShare = async () => {
    const text =
      activeTab === 'cgpa'
        ? `CGPA Report (${studentName || 'Student'}): ${computedCgpa.toFixed(2)} CGPA = ${percentage.toFixed(2)}% (${formulaLabel}) — Created offline with Gear95`
        : `My Study Timetable (${ttTitle}): ${slots.length} daily blocks for ${ttGoal} — Created with Gear95`;
    await shareDocumentWhatsAppOrNative(
      activeTab === 'cgpa' ? 'Gear95 CGPA Percentage Report' : 'Gear95 Study Timetable',
      text,
      docOut?.jpgBlob,
      activeTab === 'cgpa' ? 'Gear95-CGPA.jpg' : 'Gear95-Timetable.jpg'
    );
  };

  return (
    <ToolPageShell
      title="CGPA & SGPA Calculator + Study Timetable Maker"
      subtitle="Convert university CGPA/SGPA into accurate percentage reports (CBSE, VTU, RGPV, Mumbai Univ) or generate colorful printable study timetables in seconds."
      icon={GraduationCap}
      accentClass="bg-indigo-50 text-indigo-600"
      badgeText="100% Offline • Multi-University Rules • A4 Print PDF"
      onBack={onBack}
    >
      {/* Top 2-Tab Switch */}
      <div className="mx-auto mb-6 flex max-w-md rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs">
        <button
          type="button"
          onClick={() => setActiveTab('cgpa')}
          className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold transition-all ${
            activeTab === 'cgpa'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <GraduationCap className="h-4 w-4" />
          <span>CGPA / SGPA %</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('timetable')}
          className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold transition-all ${
            activeTab === 'timetable'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <CalendarClock className="h-4 w-4" />
          <span>Study Timetable</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-6">
          {activeTab === 'cgpa' ? (
            <>
              {/* Highlight Score Box */}
              <div className="rounded-3xl border border-indigo-200 bg-gradient-to-br from-indigo-50 via-blue-50 to-white p-5 shadow-xs">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-700">
                      Aggregate CGPA
                    </span>
                    <div className="mt-1 font-display text-4xl font-black text-slate-900">
                      {computedCgpa.toFixed(2)}
                    </div>
                    <span className="text-xs font-semibold text-slate-500">Out of 10.00</span>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
                      Equivalent %
                    </span>
                    <div className="mt-1 font-display text-4xl font-black text-emerald-600">
                      {percentage.toFixed(2)}%
                    </div>
                    <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                      {divisionLabel}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Student Name</label>
                  <input
                    type="text"
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">
                    Board / University Conversion Formula
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'cbse', label: 'CBSE (× 9.5)' },
                      { id: 'vtu', label: 'VTU / RGPV ((c-0.75)×10)' },
                      { id: 'mumbai', label: 'Mumbai Univ (7.1c + 11)' },
                      { id: 'scale10', label: 'Direct (× 10)' },
                      { id: 'custom', label: 'Custom Formula' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFormula(opt.id as FormulaKey)}
                        className={`rounded-xl px-3 py-2 text-left text-xs font-bold transition-all ${
                          formula === opt.id
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {formula === 'custom' && (
                  <div className="grid grid-cols-2 gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-700">
                        Multiplier (a × CGPA)
                      </label>
                      <input
                        type="number"
                        step={0.1}
                        value={customMult}
                        onChange={(e) => setCustomMult(Number(e.target.value) || 0)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-700">
                        Offset (+ b)
                      </label>
                      <input
                        type="number"
                        step={0.5}
                        value={customOffset}
                        onChange={(e) => setCustomOffset(Number(e.target.value) || 0)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
                      />
                    </div>
                  </div>
                )}

                <div className="flex rounded-2xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setCgpaInputMode('semesters')}
                    className={`flex-1 rounded-xl py-2 text-xs font-bold ${
                      cgpaInputMode === 'semesters'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Multi-Semester SGPA
                  </button>
                  <button
                    type="button"
                    onClick={() => setCgpaInputMode('direct')}
                    className={`flex-1 rounded-xl py-2 text-xs font-bold ${
                      cgpaInputMode === 'direct'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Quick Direct CGPA
                  </button>
                </div>

                {cgpaInputMode === 'direct' ? (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-700">Enter CGPA (0–10)</label>
                      <span className="text-xs font-extrabold text-indigo-600">
                        {directCgpa.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="number"
                      step={0.01}
                      min={0}
                      max={10}
                      value={directCgpa}
                      onChange={(e) =>
                        setDirectCgpa(Math.max(0, Math.min(10, Number(e.target.value) || 0)))
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base font-extrabold text-slate-900 outline-none focus:border-indigo-500"
                    />
                  </div>
                ) : (
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-extrabold text-slate-800">
                        Semesters ({semesters.length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSemesters((prev) => [
                            ...prev,
                            { label: `Semester ${prev.length + 1}`, sgpa: 8.5, credits: 22 },
                          ])
                        }
                        className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add Sem</span>
                      </button>
                    </div>
                    <div className="space-y-2">
                      {semesters.map((sem, idx) => (
                        <div
                          key={idx}
                          className="grid grid-cols-12 items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-2"
                        >
                          <input
                            type="text"
                            value={sem.label}
                            onChange={(e) =>
                              setSemesters((prev) =>
                                prev.map((s, i) => (i === idx ? { ...s, label: e.target.value } : s))
                              )
                            }
                            className="col-span-5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
                          />
                          <div className="col-span-3">
                            <input
                              type="number"
                              step={0.01}
                              min={0}
                              max={10}
                              value={sem.sgpa}
                              onChange={(e) =>
                                setSemesters((prev) =>
                                  prev.map((s, i) =>
                                    i === idx
                                      ? { ...s, sgpa: Math.max(0, Math.min(10, Number(e.target.value) || 0)) }
                                      : s
                                  )
                                )
                              }
                              aria-label="SGPA"
                              className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center text-xs font-extrabold text-slate-900"
                            />
                          </div>
                          <div className="col-span-3">
                            <input
                              type="number"
                              min={1}
                              max={60}
                              value={sem.credits}
                              onChange={(e) =>
                                setSemesters((prev) =>
                                  prev.map((s, i) =>
                                    i === idx
                                      ? { ...s, credits: Math.max(1, Number(e.target.value) || 1) }
                                      : s
                                  )
                                )
                              }
                              aria-label="Credits"
                              className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center text-xs font-extrabold text-slate-900"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setSemesters((prev) =>
                                prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev
                              )
                            }
                            className="col-span-1 flex justify-center text-slate-400 hover:text-rose-600"
                            aria-label="Remove semester"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div>
                <span className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                  <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                  <span>1-Click Exam Schedule Presets</span>
                </span>
                <div className="flex flex-wrap gap-2">
                  {[
                    { key: 'semester', label: 'Semester Exams' },
                    { key: 'upsc', label: 'UPSC / PSC' },
                    { key: 'jee', label: 'JEE / NEET' },
                    { key: 'ssc', label: 'SSC / Banking / Vyapam' },
                  ].map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => {
                        const preset = TIMETABLE_PRESETS[p.key];
                        setTtTitle(preset.title);
                        setTtGoal(preset.examGoal);
                        setSlots(preset.slots.map((s) => ({ ...s })));
                      }}
                      className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Timetable Heading
                  </label>
                  <input
                    type="text"
                    value={ttTitle}
                    onChange={(e) => setTtTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Target Exam / Goal
                  </label>
                  <input
                    type="text"
                    value={ttGoal}
                    onChange={(e) => setTtGoal(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-800">
                    Daily Study Blocks ({slots.length}/12)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSlots((prev) =>
                        prev.length >= 12
                          ? prev
                          : [
                              ...prev,
                              {
                                timeSlot: '09:00 PM - 10:00 PM',
                                subject: 'Quick Revision',
                                goal: 'Summary notes & checklist',
                              },
                            ]
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Time Slot</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {slots.map((slot, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={slot.timeSlot}
                          onChange={(e) =>
                            setSlots((prev) =>
                              prev.map((s, i) => (i === idx ? { ...s, timeSlot: e.target.value } : s))
                            )
                          }
                          placeholder="06:00 AM - 08:00 AM"
                          className="w-44 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-indigo-700"
                        />
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveSlot(idx, -1)}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                            aria-label="Move up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveSlot(idx, 1)}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                            aria-label="Move down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSlots((prev) =>
                                prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev
                              )
                            }
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:text-rose-600"
                            aria-label="Delete slot"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          value={slot.subject}
                          onChange={(e) =>
                            setSlots((prev) =>
                              prev.map((s, i) => (i === idx ? { ...s, subject: e.target.value } : s))
                            )
                          }
                          placeholder="Subject / Topic"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
                        />
                        <input
                          type="text"
                          value={slot.goal}
                          onChange={(e) =>
                            setSlots((prev) =>
                              prev.map((s, i) => (i === idx ? { ...s, goal: e.target.value } : s))
                            )
                          }
                          placeholder="Action Goal"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="lg:col-span-6">
          <DocPreviewCard
            title={
              activeTab === 'cgpa'
                ? 'Live 300-DPI CGPA & Percentage Report'
                : 'Live Landscape Wall-Print Timetable'
            }
            previewUrls={docOut?.previewDataUrls ?? []}
            busy={busy}
            onRefreshPreview={() => void rebuildPreview()}
            onDownloadPdf={() => void handleDownloadPdf()}
            onDownloadJpg={() => void handleDownloadJpg()}
            onShareWhatsApp={() => void handleShare()}
            pdfLabel={activeTab === 'cgpa' ? 'Download CGPA PDF' : 'Download Timetable PDF'}
            jpgLabel="Save Image JPG"
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
export default CgpaTimetableView;
