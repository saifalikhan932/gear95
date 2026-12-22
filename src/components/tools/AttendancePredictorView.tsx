import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Plus,
  Share2,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { shareDocumentWhatsAppOrNative, type GeneratedDocOutput } from '../../utils/pdfCanvasCore';
import {
  generateAttendanceStatusPdf,
  type AttendanceSubjectRow,
} from '../../utils/superAppToolsPdf';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface AttendancePredictorViewProps {
  onBack: () => void;
}

const DEFAULT_SUBJECTS: AttendanceSubjectRow[] = [
  { subject: 'Engineering Mathematics', attended: 28, total: 35 },
  { subject: 'Data Structures', attended: 24, total: 30 },
  { subject: 'Operating Systems', attended: 19, total: 28 },
  { subject: 'Database Management', attended: 22, total: 26 },
];

export const AttendancePredictorView: React.FC<AttendancePredictorViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();

  const [studentName, setStudentName] = useState('Aarav Sharma');
  const [collegeOrCourse, setCollegeOrCourse] = useState('B.Tech CSE • Semester IV');
  const [targetPct, setTargetPct] = useState<number>(75);
  const [calcMode, setCalcMode] = useState<'quick' | 'subjects'>('quick');
  const [quickAttended, setQuickAttended] = useState<number>(68);
  const [quickTotal, setQuickTotal] = useState<number>(95);
  const [subjects, setSubjects] = useState<AttendanceSubjectRow[]>(DEFAULT_SUBJECTS);

  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [docOut, setDocOut] = useState<GeneratedDocOutput | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const renderSeqRef = useRef(0);

  const { overallAttended, overallTotal } = useMemo(() => {
    if (calcMode === 'quick') {
      const tot = Math.max(0, Math.round(quickTotal || 0));
      const att = Math.max(0, Math.min(tot, Math.round(quickAttended || 0)));
      return { overallAttended: att, overallTotal: tot };
    }
    return subjects.reduce(
      (acc, s) => {
        const tot = Math.max(0, Math.round(s.total || 0));
        const att = Math.max(0, Math.min(tot, Math.round(s.attended || 0)));
        return {
          overallAttended: acc.overallAttended + att,
          overallTotal: acc.overallTotal + tot,
        };
      },
      { overallAttended: 0, overallTotal: 0 }
    );
  }, [calcMode, quickAttended, quickTotal, subjects]);

  const stats = useMemo(() => {
    const safeTarget = Math.max(1, Math.min(99, Number(targetPct) || 75));
    const currentPct = overallTotal > 0 ? (overallAttended / overallTotal) * 100 : 0;
    const t = safeTarget / 100;
    const safeBunks =
      currentPct >= safeTarget
        ? Math.max(0, Math.floor(overallAttended / t - overallTotal))
        : 0;
    const classesNeeded =
      currentPct < safeTarget
        ? Math.max(0, Math.ceil((t * overallTotal - overallAttended) / Math.max(0.01, 1 - t)))
        : 0;
    return {
      safeTarget,
      currentPct,
      isSafe: currentPct >= safeTarget,
      safeBunks,
      classesNeeded,
      ifMiss1Pct: overallTotal + 1 > 0 ? (overallAttended / (overallTotal + 1)) * 100 : 0,
      ifAttend1Pct: overallTotal + 1 > 0 ? ((overallAttended + 1) / (overallTotal + 1)) * 100 : 100,
    };
  }, [overallAttended, overallTotal, targetPct]);

  const rebuildPreview = useCallback(async () => {
    const seq = ++renderSeqRef.current;
    setBusy(true);
    setErrorMsg(null);
    try {
      const out = await generateAttendanceStatusPdf({
        studentName: studentName.trim() || 'Student',
        collegeOrCourse: collegeOrCourse.trim() || 'Semester Overview',
        targetPct: stats.safeTarget,
        overallAttended,
        overallTotal,
        subjects,
      });
      if (seq === renderSeqRef.current) {
        setDocOut(out);
      }
    } catch (err) {
      if (seq === renderSeqRef.current) {
        const msg = err instanceof Error ? err.message : 'Failed to build attendance report preview.';
        setErrorMsg(msg);
        void reportSystemError('75% Attendance Predictor', msg, err instanceof Error ? err.stack : undefined);
      }
    } finally {
      if (seq === renderSeqRef.current) {
        setBusy(false);
      }
    }
  }, [collegeOrCourse, overallAttended, overallTotal, stats.safeTarget, studentName, subjects]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void rebuildPreview();
    }, 280);
    return () => window.clearTimeout(timer);
  }, [rebuildPreview]);

  const handleUpdateSubject = (index: number, patch: Partial<AttendanceSubjectRow>) => {
    setSubjects((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  };

  const handleAddSubject = () => {
    setSubjects((prev) => [
      ...prev,
      { subject: `Subject ${prev.length + 1}`, attended: 15, total: 20 },
    ]);
  };

  const handleRemoveSubject = (index: number) => {
    setSubjects((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));
  };

  const handleDownloadPdf = async () => {
    if (!docOut) return;
    await exportToolPdfSafely({
      toolName: '75% Attendance Predictor',
      pdfBytes: docOut.pdfBytes,
      fileName: `Gear95-Attendance-${stats.safeTarget}pct.pdf`,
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
      toolName: '75% Attendance Predictor',
      data: docOut.jpgBlob,
      fileName: `Gear95-Attendance-${stats.safeTarget}pct.jpg`,
      mimeType: 'image/jpeg',
      source: 'converted',
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleShareWhatsApp = async () => {
    const verdict = stats.isSafe
      ? `Safe Zone (${stats.currentPct.toFixed(1)}%): Can safely bunk ${stats.safeBunks} more class(es)!`
      : `Low Attendance (${stats.currentPct.toFixed(1)}%): Need ${stats.classesNeeded} straight classes to reach ${stats.safeTarget}%!`;
    const msg = `Attendance Report (${studentName || 'Student'}): ${overallAttended}/${overallTotal} classes • ${verdict} — Calculated offline on Gear95`;
    await shareDocumentWhatsAppOrNative(
      'Gear95 Attendance Predictor',
      msg,
      docOut?.jpgBlob,
      'Gear95-Attendance-Card.jpg'
    );
  };

  return (
    <ToolPageShell
      title="75% Attendance Predictor & Bunk Planner"
      subtitle="Calculate instantly how many classes to attend to hit 75% (or any college target) or how many you can safely bunk — shareable status card & A4 PDF."
      icon={Calculator}
      accentClass="bg-emerald-50 text-emerald-600"
      badgeText="100% Offline • Instant Bunk Calculator • Print & WhatsApp Ready"
      onBack={onBack}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Controls */}
        <div className="space-y-5 lg:col-span-6">
          {/* Live Status Card */}
          <div
            className={`rounded-3xl border p-5 shadow-xs ${
              stats.isSafe
                ? 'border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-50/70'
                : 'border-rose-200 bg-gradient-to-br from-rose-50 to-orange-50/70'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold ${
                    stats.isSafe
                      ? 'bg-emerald-600 text-white'
                      : 'bg-rose-600 text-white'
                  }`}
                >
                  {stats.isSafe ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5" />
                  )}
                  <span>{stats.isSafe ? 'SAFE ZONE' : 'SHORTAGE ALERT'}</span>
                </span>
                <div
                  className={`mt-2 font-display text-4xl font-black sm:text-5xl ${
                    stats.isSafe ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {stats.currentPct.toFixed(1)}%
                </div>
                <p className="mt-1 text-xs font-semibold text-slate-600">
                  {overallAttended} attended out of {overallTotal} classes (Target: {stats.safeTarget}%)
                </p>
              </div>

              <div className="flex flex-col gap-1.5 text-right">
                <span className="rounded-xl bg-white/90 px-3 py-1.5 text-xs font-bold text-slate-700 shadow-2xs">
                  Attend next +1: {stats.ifAttend1Pct.toFixed(1)}%
                </span>
                <span className="rounded-xl bg-white/90 px-3 py-1.5 text-xs font-bold text-slate-700 shadow-2xs">
                  Miss next +1: {stats.ifMiss1Pct.toFixed(1)}%
                </span>
              </div>
            </div>

            <div className="mt-4 rounded-2xl bg-white/90 p-3.5 text-sm font-bold text-slate-800 shadow-2xs">
              {stats.isSafe ? (
                <span>
                  You can safely bunk up to{' '}
                  <strong className="text-emerald-700">{stats.safeBunks} next class(es)</strong> and
                  still stay above {stats.safeTarget}%.
                </span>
              ) : (
                <span>
                  Attend{' '}
                  <strong className="text-rose-700">{stats.classesNeeded} consecutive class(es)</strong>{' '}
                  without missing to reach {stats.safeTarget}%.
                </span>
              )}
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleShareWhatsApp}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>Share Status Card</span>
              </button>
            </div>
          </div>

          {/* Student & Target Form */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Student Name</label>
                <input
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-blue-500"
                  placeholder="Your Name"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  College / Semester
                </label>
                <input
                  type="text"
                  value={collegeOrCourse}
                  onChange={(e) => setCollegeOrCourse(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-blue-500"
                  placeholder="B.Tech / B.Com / Sem IV"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">Required Target Percentage</span>
                <span className="text-xs font-extrabold text-blue-600">{stats.safeTarget}%</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {[65, 75, 80, 85].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setTargetPct(pct)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                      targetPct === pct
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
                <input
                  type="number"
                  min={10}
                  max={99}
                  value={targetPct}
                  onChange={(e) => setTargetPct(Math.max(10, Math.min(99, Number(e.target.value) || 75)))}
                  aria-label="Custom target percentage"
                  className="w-20 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-extrabold text-slate-900 outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {/* Mode Switch: Quick Totals vs Subject-Wise */}
            <div className="flex rounded-2xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setCalcMode('quick')}
                className={`flex-1 rounded-xl py-2 text-xs font-bold transition-all ${
                  calcMode === 'quick'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Quick Total Classes
              </button>
              <button
                type="button"
                onClick={() => setCalcMode('subjects')}
                className={`flex-1 rounded-xl py-2 text-xs font-bold transition-all ${
                  calcMode === 'subjects'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Calculate From Subjects
              </button>
            </div>

            {calcMode === 'quick' && (
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-blue-100 bg-blue-50/40 p-3.5">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Classes Attended
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={quickAttended}
                    onChange={(e) => setQuickAttended(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base font-extrabold text-slate-900 outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Total Conducted
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={quickTotal}
                    onChange={(e) => setQuickTotal(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base font-extrabold text-slate-900 outline-none focus:border-blue-500"
                  />
                </div>
                <div className="col-span-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setQuickAttended((v) => v + 1);
                      setQuickTotal((v) => v + 1);
                    }}
                    className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    +1 Present
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickTotal((v) => v + 1)}
                    className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    +1 Bunk / Absent
                  </button>
                </div>
              </div>
            )}

            {/* Subject-wise Breakdown Table */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-800">
                  Subject Breakdown ({subjects.length})
                </span>
                <button
                  type="button"
                  onClick={handleAddSubject}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Subject</span>
                </button>
              </div>
              <div className="space-y-2">
                {subjects.map((row, idx) => {
                  const pct = row.total > 0 ? (row.attended / row.total) * 100 : 0;
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-12 items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5"
                    >
                      <input
                        type="text"
                        value={row.subject}
                        onChange={(e) => handleUpdateSubject(idx, { subject: e.target.value })}
                        placeholder="Subject"
                        className="col-span-5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none focus:border-blue-500"
                      />
                      <input
                        type="number"
                        min={0}
                        value={row.attended}
                        onChange={(e) =>
                          handleUpdateSubject(idx, { attended: Math.max(0, Number(e.target.value) || 0) })
                        }
                        aria-label="Attended"
                        className="col-span-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center text-xs font-extrabold text-slate-900 outline-none focus:border-blue-500"
                      />
                      <input
                        type="number"
                        min={0}
                        value={row.total}
                        onChange={(e) =>
                          handleUpdateSubject(idx, { total: Math.max(0, Number(e.target.value) || 0) })
                        }
                        aria-label="Total"
                        className="col-span-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center text-xs font-extrabold text-slate-900 outline-none focus:border-blue-500"
                      />
                      <span
                        className={`col-span-2 text-center text-xs font-extrabold ${
                          pct >= stats.safeTarget ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {pct.toFixed(0)}%
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveSubject(idx)}
                        aria-label="Remove subject"
                        className="col-span-1 flex justify-center text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Right Live Preview & Export */}
        <div className="lg:col-span-6">
          <DocPreviewCard
            title="Live 300-DPI Attendance Card & Report"
            previewUrls={docOut?.previewDataUrls ?? []}
            busy={busy}
            onRefreshPreview={() => void rebuildPreview()}
            onDownloadPdf={() => void handleDownloadPdf()}
            onDownloadJpg={() => void handleDownloadJpg()}
            onShareWhatsApp={() => void handleShareWhatsApp()}
            pdfLabel="Download Attendance PDF"
            jpgLabel="Save Status Card JPG"
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
export default AttendancePredictorView;
