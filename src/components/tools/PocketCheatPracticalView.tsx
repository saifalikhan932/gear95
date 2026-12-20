import React, { useEffect, useState } from 'react';
import { BookOpen, NotebookPen } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolPdfSafely } from '../../utils/toolExportHelper';
import {
  generateBtechPracticalFilePdf,
  generateFourColumnCheatSheetPdf,
} from '../../utils/studentToolsPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface PocketCheatPracticalViewProps {
  onBack: () => void;
}

export const PocketCheatPracticalView: React.FC<PocketCheatPracticalViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [tab, setTab] = useState<'cheat' | 'practical'>('cheat');

  // 4-Column Pocket Cheat Sheet
  const [cheatTitle, setCheatTitle] = useState('ENGINEERING MATHS & PHYSICS QUICK FORMULAS');
  const [subjectCode, setSubjectCode] = useState('SEM-V • 4-Col Pocket Sheet');
  const [fontSizePx, setFontSizePx] = useState(17);
  const [notesText, setNotesText] = useState(
    '# UNIT 1: CALCULUS & MATRICES\nBayes Theorem: P(A|B) = P(B|A)P(A) / P(B)\nEigenvalues: det(A - λI) = 0\nCayley-Hamilton: Every square matrix satisfies its own characteristic eqn.\nGauss Divergence: ∫∫ F·n dS = ∫∫∫ div(F) dV\n\n# UNIT 2: THERMODYNAMICS\nFirst Law: dQ = dU + dW\nCarnot Efficiency: η = 1 - T2/T1\nIdeal Gas: PV = nRT (R = 8.314 J/mol·K)\n\n# UNIT 3: ALGORITHMS & DBMS\nBinary Search: O(log n)\nMerge Sort: O(n log n) worst case\nBCNF: Every determinant is a candidate key\nACID: Atomicity, Consistency, Isolation, Durability.'
  );

  // B.Tech Practical File
  const [collegeName, setCollegeName] = useState('RAJIV GANDHI PROUDYOGIKI ENGINEERING COLLEGE');
  const [department, setDepartment] = useState('Department of Computer Science & Engineering');
  const [subjectNameCode, setSubjectNameCode] = useState('CS-502: Database Management Systems Lab');
  const [studentName, setStudentName] = useState('Siddharth Joshi');
  const [rollNo, setRollNo] = useState('0101CS231042');
  const [semesterBranch, setSemesterBranch] = useState('5th Semester / CSE');
  const [submittedTo, setSubmittedTo] = useState('Prof. A. K. Mishra');
  const [experimentNo, setExperimentNo] = useState('01');
  const [aim, setAim] = useState(
    'Write SQL queries to create Employee table, insert sample records, apply PRIMARY KEY constraints, and perform GROUP BY aggregate queries.'
  );
  const [apparatusOrTech, setApparatusOrTech] = useState('MySQL Server 8.0 / PostgreSQL 16 / PC Terminal');
  const [codeOrAlgorithm, setCodeOrAlgorithm] = useState(
    'CREATE TABLE Employee (\n  emp_id INT PRIMARY KEY,\n  name VARCHAR(60) NOT NULL,\n  dept VARCHAR(30),\n  salary DECIMAL(10,2)\n);\n\nSELECT dept, COUNT(*), AVG(salary)\nFROM Employee\nGROUP BY dept;'
  );
  const [outputSummary, setOutputSummary] = useState(
    'The Employee table and SQL aggregate queries executed cleanly with 0 errors and verified department-wise salary averages.'
  );

  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<
    Awaited<ReturnType<typeof generateFourColumnCheatSheetPdf>> | null
  >(null);

  const rebuild = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res =
        tab === 'cheat'
          ? await generateFourColumnCheatSheetPdf({
              title: cheatTitle,
              subjectCode,
              notesText,
              fontSizePx,
            })
          : await generateBtechPracticalFilePdf({
              collegeName,
              department,
              subjectNameCode,
              studentName,
              rollNo,
              semesterBranch,
              submittedTo,
              experimentNo,
              aim,
              apparatusOrTech,
              codeOrAlgorithm,
              outputSummary,
            });
      setOutput(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to build study sheet PDF.';
      setErrorMsg(msg);
      void reportSystemError(
        'Pocket Cheat Sheet & Practical File',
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
    cheatTitle,
    subjectCode,
    fontSizePx,
    notesText,
    collegeName,
    department,
    subjectNameCode,
    studentName,
    rollNo,
    semesterBranch,
    submittedTo,
    experimentNo,
    aim,
    apparatusOrTech,
    codeOrAlgorithm,
    outputSummary,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'Pocket Cheat Sheet & Practical File',
      pdfBytes: output.pdfBytes,
      fileName:
        tab === 'cheat' ? '4-Column-Pocket-Sheet.pdf' : `Practical-Exp-${experimentNo}-${rollNo}.pdf`,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="4-Column Pocket Cheat Sheet & B.Tech Practical File"
      subtitle="Print ultra-compact 4-column revision formula sheets on 1 A4 page or format ready-to-submit B.Tech college Practical Lab File PDFs."
      icon={tab === 'cheat' ? NotebookPen : BookOpen}
      accentClass="bg-emerald-50 text-emerald-600"
      onBack={onBack}
    >
      <div className="mb-5 flex justify-center">
        <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              setTab('cheat');
            }}
            className={`rounded-xl px-4 py-2 text-xs font-extrabold ${
              tab === 'cheat' ? 'bg-[#2563EB] text-white' : 'text-slate-600'
            }`}
          >
            4-Column Pocket Sheet
          </button>
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              setTab('practical');
            }}
            className={`rounded-xl px-4 py-2 text-xs font-extrabold ${
              tab === 'practical' ? 'bg-[#2563EB] text-white' : 'text-slate-600'
            }`}
          >
            B.Tech Practical Lab File
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          {tab === 'cheat' ? (
            <>
              <input
                type="text"
                value={cheatTitle}
                onChange={(e) => setCheatTitle(e.target.value)}
                placeholder="Sheet Heading"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={subjectCode}
                  onChange={(e) => setSubjectCode(e.target.value)}
                  placeholder="Subject / Tag"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
                <div className="text-[11px] font-bold text-slate-600">
                  Density Size ({fontSizePx}px)
                  <input
                    type="range"
                    min={13}
                    max={23}
                    value={fontSizePx}
                    onChange={(e) => setFontSizePx(Number(e.target.value))}
                    className="mt-1 w-full accent-[#2563EB]"
                  />
                </div>
              </div>
              <textarea
                rows={13}
                value={notesText}
                onChange={(e) => setNotesText(e.target.value)}
                placeholder="Paste formulas & bullet points (# Headings highlight automatically)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs leading-relaxed outline-none focus:border-[#2563EB]"
              />
            </>
          ) : (
            <>
              <input
                type="text"
                value={collegeName}
                onChange={(e) => setCollegeName(e.target.value)}
                placeholder="College / University Name"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="Department"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                />
                <input
                  type="text"
                  value={subjectNameCode}
                  onChange={(e) => setSubjectNameCode(e.target.value)}
                  placeholder="Subject Code & Lab"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
                <input
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Student Name"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
                <input
                  type="text"
                  value={rollNo}
                  onChange={(e) => setRollNo(e.target.value)}
                  placeholder="Enrollment / Roll No"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
                <input
                  type="text"
                  value={semesterBranch}
                  onChange={(e) => setSemesterBranch(e.target.value)}
                  placeholder="Sem / Branch"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={submittedTo}
                  onChange={(e) => setSubmittedTo(e.target.value)}
                  placeholder="Submitted To"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={experimentNo}
                  onChange={(e) => setExperimentNo(e.target.value)}
                  placeholder="Exp No"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
                <input
                  type="text"
                  value={apparatusOrTech}
                  onChange={(e) => setApparatusOrTech(e.target.value)}
                  placeholder="Software / Apparatus"
                  className="col-span-2 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <textarea
                rows={2}
                value={aim}
                onChange={(e) => setAim(e.target.value)}
                placeholder="Aim / Objective"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <textarea
                rows={5}
                value={codeOrAlgorithm}
                onChange={(e) => setCodeOrAlgorithm(e.target.value)}
                placeholder="Program Code / Algorithm"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs"
              />
              <textarea
                rows={2}
                value={outputSummary}
                onChange={(e) => setOutputSummary(e.target.value)}
                placeholder="Result & Output"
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
            title={
              tab === 'cheat'
                ? '4-Column Pocket Formula Print Preview'
                : 'B.Tech Practical File (Cover + Experiment Sheet)'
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
