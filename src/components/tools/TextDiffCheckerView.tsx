import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  FileDiff,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  shareDocumentWhatsAppOrNative,
  type GeneratedDocOutput,
} from '../../utils/pdfCanvasCore';
import { generateTextDiffPdf, type DiffLineEntry } from '../../utils/superAppToolsPdf';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface TextDiffCheckerViewProps {
  onBack: () => void;
}

const SAMPLE_LEFT = `SERVICE AGREEMENT - DRAFT v1
Client Name: Sharma Enterprises
Subscription Plan: Gear95 Standard Monthly
Monthly Fee: INR 19
Support Hours: Mon-Fri 10 AM to 6 PM
Data Processing: Cloud Backup Included`;

const SAMPLE_RIGHT = `SERVICE AGREEMENT - FINAL v2
Client Name: Sharma Enterprises Pvt Ltd
Subscription Plan: Gear95 Pro Annual
Annual Fee: INR 149 (Save 35%)
Support Hours: 24x7 Priority Email Support
Data Processing: 100% Offline On-Device Privacy`;

function computeLineDiff(
  leftLines: string[],
  rightLines: string[],
  ignoreCase: boolean,
  trimWhitespace: boolean
): DiffLineEntry[] {
  const norm = (s: string) => {
    let out = trimWhitespace ? s.trim() : s;
    if (ignoreCase) out = out.toLowerCase();
    return out;
  };

  const n = leftLines.length;
  const m = rightLines.length;

  // Guard huge inputs against O(N*M) memory explosion while staying accurate up to 450 lines
  if (n * m > 180000) {
    const out: DiffLineEntry[] = [];
    const maxLen = Math.max(n, m);
    for (let i = 0; i < maxLen; i++) {
      const l = leftLines[i];
      const r = rightLines[i];
      if (l !== undefined && r !== undefined && norm(l) === norm(r)) {
        out.push({ kind: 'same', text: r });
      } else {
        if (l !== undefined) out.push({ kind: 'remove', text: l });
        if (r !== undefined) out.push({ kind: 'add', text: r });
      }
    }
    return out;
  }

  // Standard LCS dynamic programming table
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    const lKey = norm(leftLines[i]);
    for (let j = m - 1; j >= 0; j--) {
      if (lKey === norm(rightLines[j])) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const diff: DiffLineEntry[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (norm(leftLines[i]) === norm(rightLines[j])) {
      diff.push({ kind: 'same', text: rightLines[j] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      diff.push({ kind: 'remove', text: leftLines[i] });
      i++;
    } else {
      diff.push({ kind: 'add', text: rightLines[j] });
      j++;
    }
  }
  while (i < n) {
    diff.push({ kind: 'remove', text: leftLines[i++] });
  }
  while (j < m) {
    diff.push({ kind: 'add', text: rightLines[j++] });
  }
  return diff;
}

export const TextDiffCheckerView: React.FC<TextDiffCheckerViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const leftFileRef = useRef<HTMLInputElement | null>(null);
  const rightFileRef = useRef<HTMLInputElement | null>(null);

  const [leftText, setLeftText] = useState(SAMPLE_LEFT);
  const [rightText, setRightText] = useState(SAMPLE_RIGHT);
  const [leftLabel, setLeftLabel] = useState('Original Text');
  const [rightLabel, setRightLabel] = useState('Changed Text');
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [trimWhitespace, setTrimWhitespace] = useState(true);
  const [copiedNotice, setCopiedNotice] = useState(false);

  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [docOut, setDocOut] = useState<GeneratedDocOutput | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const seqRef = useRef(0);

  const { diffLines, addedCount, removedCount, sameCount } = useMemo(() => {
    const lArr = leftText.split(/\r?\n/);
    const rArr = rightText.split(/\r?\n/);
    const entries = computeLineDiff(lArr, rArr, ignoreCase, trimWhitespace);
    let add = 0;
    let rem = 0;
    let same = 0;
    entries.forEach((e) => {
      if (e.kind === 'add') add++;
      else if (e.kind === 'remove') rem++;
      else same++;
    });
    return { diffLines: entries, addedCount: add, removedCount: rem, sameCount: same };
  }, [ignoreCase, leftText, rightText, trimWhitespace]);

  const rebuildPdf = useCallback(async () => {
    const seq = ++seqRef.current;
    setBusy(true);
    setErrorMsg(null);
    try {
      const out = await generateTextDiffPdf({
        leftLabel,
        rightLabel,
        addedCount,
        removedCount,
        sameCount,
        lines: diffLines,
      });
      if (seq === seqRef.current) {
        setDocOut(out);
      }
    } catch (err) {
      if (seq === seqRef.current) {
        const msg = err instanceof Error ? err.message : 'Failed to build diff report PDF.';
        setErrorMsg(msg);
        void reportSystemError('Text Difference Checker', msg, err instanceof Error ? err.stack : undefined);
      }
    } finally {
      if (seq === seqRef.current) {
        setBusy(false);
      }
    }
  }, [addedCount, diffLines, leftLabel, removedCount, rightLabel, sameCount]);

  useEffect(() => {
    const t = window.setTimeout(() => void rebuildPdf(), 320);
    return () => window.clearTimeout(t);
  }, [rebuildPdf]);

  const handleLoadTextFile = async (
    file: File | undefined,
    setContent: (s: string) => void,
    setTitle: (s: string) => void
  ) => {
    if (!file) return;
    try {
      const txt = await file.text();
      setContent(txt.slice(0, 200000));
      setTitle(file.name);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to read text file.';
      setErrorMsg(msg);
      void reportSystemError('Text Difference Checker', msg, err instanceof Error ? err.stack : undefined);
    }
  };

  const handleCopyDiffSummary = async () => {
    const formatted = diffLines
      .map((ln) => `${ln.kind === 'add' ? '+ ' : ln.kind === 'remove' ? '- ' : '  '}${ln.text}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(formatted);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleDownloadPatchTxt = async () => {
    const header = `--- ${leftLabel}\n+++ ${rightLabel}\n@@ +${addedCount} added / -${removedCount} removed @@\n`;
    const body = diffLines
      .map((ln) => `${ln.kind === 'add' ? '+' : ln.kind === 'remove' ? '-' : ' '} ${ln.text}`)
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/plain;charset=utf-8' });
    await exportToolBlobSafely({
      toolName: 'Text Difference Checker',
      data: blob,
      fileName: 'Gear95-Text-Diff.txt',
      mimeType: 'text/plain',
      source: 'converted',
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadPdf = async () => {
    if (!docOut) return;
    await exportToolPdfSafely({
      toolName: 'Text Difference Checker',
      pdfBytes: docOut.pdfBytes,
      fileName: 'Gear95-Text-Diff-Report.pdf',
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
      toolName: 'Text Difference Checker',
      data: docOut.jpgBlob,
      fileName: 'Gear95-Text-Diff-Report.jpg',
      mimeType: 'image/jpeg',
      source: 'converted',
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleShare = async () => {
    const msg = `Text Comparison (${leftLabel} vs ${rightLabel}): +${addedCount} added, -${removedCount} removed, ${sameCount} unchanged — Compared offline on Gear95.`;
    await shareDocumentWhatsAppOrNative(
      'Gear95 Text Difference Report',
      msg,
      docOut?.jpgBlob,
      'Gear95-Text-Diff.jpg'
    );
  };

  return (
    <ToolPageShell
      title="Text Difference Checker & Comparison Report"
      subtitle="Compare contracts, code snippets, notes, or JSON files line-by-line with green additions and red deletions — export a printable diff PDF offline."
      icon={FileDiff}
      accentClass="bg-slate-100 text-slate-800"
      badgeText="100% Offline • LCS Diff Engine • Zero Data Sent to Server"
      onBack={onBack}
    >
      <div className="space-y-6">
        <input
          ref={leftFileRef}
          type="file"
          accept=".txt,.md,.csv,.json,.log,.xml"
          className="hidden"
          onChange={(e) => void handleLoadTextFile(e.target.files?.[0], setLeftText, setLeftLabel)}
        />
        <input
          ref={rightFileRef}
          type="file"
          accept=".txt,.md,.csv,.json,.log,.xml"
          className="hidden"
          onChange={(e) => void handleLoadTextFile(e.target.files?.[0], setRightText, setRightLabel)}
        />

        {/* Options & Stats Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700">
              <input
                type="checkbox"
                checked={ignoreCase}
                onChange={(e) => setIgnoreCase(e.target.checked)}
                className="h-4 w-4 rounded accent-blue-600"
              />
              <span>Ignore Case</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700">
              <input
                type="checkbox"
                checked={trimWhitespace}
                onChange={(e) => setTrimWhitespace(e.target.checked)}
                className="h-4 w-4 rounded accent-blue-600"
              />
              <span>Trim Extra Spaces</span>
            </label>
            <button
              type="button"
              onClick={() => {
                setLeftText(SAMPLE_LEFT);
                setRightText(SAMPLE_RIGHT);
                setLeftLabel('Original Text');
                setRightLabel('Changed Text');
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              <span>Load Sample</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-extrabold text-emerald-700">
              +{addedCount} Added
            </span>
            <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-extrabold text-rose-700">
              -{removedCount} Removed
            </span>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
              {sameCount} Unchanged
            </span>
          </div>
        </div>

        {/* Dual Text Editors */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <input
                type="text"
                value={leftLabel}
                onChange={(e) => setLeftLabel(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-extrabold text-slate-800"
              />
              <button
                type="button"
                onClick={() => leftFileRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Load .TXT</span>
              </button>
            </div>
            <textarea
              rows={8}
              value={leftText}
              onChange={(e) => setLeftText(e.target.value)}
              placeholder="Paste original text here..."
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900 outline-none focus:border-blue-500"
            />
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <input
                type="text"
                value={rightLabel}
                onChange={(e) => setRightLabel(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-extrabold text-slate-800"
              />
              <button
                type="button"
                onClick={() => rightFileRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Load .TXT</span>
              </button>
            </div>
            <textarea
              rows={8}
              value={rightText}
              onChange={(e) => setRightText(e.target.value)}
              placeholder="Paste modified text here..."
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900 outline-none focus:border-blue-500"
            />
          </div>
        </div>

        {/* Side-by-side Result Viewer & PDF Preview */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-900">Highlighted Diff Output</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyDiffSummary()}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{copiedNotice ? 'Copied!' : 'Copy Diff'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadPatchTxt()}
                  className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
                >
                  Download .TXT
                </button>
              </div>
            </div>

            <div className="max-h-[460px] overflow-auto rounded-2xl border border-slate-200 bg-slate-50 font-mono text-xs">
              {diffLines.map((ln, idx) => (
                <div
                  key={idx}
                  className={`flex gap-2 border-b border-slate-100 px-3 py-1.5 ${
                    ln.kind === 'add'
                      ? 'bg-emerald-50 text-emerald-900'
                      : ln.kind === 'remove'
                        ? 'bg-rose-50 text-rose-900'
                        : 'bg-white text-slate-700'
                  }`}
                >
                  <span className="w-4 shrink-0 font-black select-none">
                    {ln.kind === 'add' ? '+' : ln.kind === 'remove' ? '-' : ' '}
                  </span>
                  <span className="whitespace-pre-wrap break-words">{ln.text || ' '}</span>
                </div>
              ))}
            </div>

            {errorMsg && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
                {errorMsg}
              </div>
            )}
          </div>

          <div className="lg:col-span-6">
            <DocPreviewCard
              title="Live Printable Diff Comparison PDF"
              previewUrls={docOut?.previewDataUrls ?? []}
              busy={busy}
              onRefreshPreview={() => void rebuildPdf()}
              onDownloadPdf={() => void handleDownloadPdf()}
              onDownloadJpg={() => void handleDownloadJpg()}
              onShareWhatsApp={() => void handleShare()}
              pdfLabel="Download Diff Report PDF"
              jpgLabel="Save Report JPG"
              targetKb={targetKb}
              onTargetKbChange={setTargetKb}
            />
          </div>
        </div>
      </div>
    </ToolPageShell>
  );
};
export default TextDiffCheckerView;
