import React, { useEffect, useState } from 'react';
import { FileText } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { hapticTap } from '../../utils/haptics';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolPdfSafely } from '../../utils/toolExportHelper';
import {
  LETTER_TEMPLATES,
  generateFormalLetterPdf,
  type LetterTemplate,
} from '../../utils/formsLegalPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface LetterApplicationViewProps {
  onBack: () => void;
}

export const LetterApplicationView: React.FC<LetterApplicationViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [selectedTplId, setSelectedTplId] = useState(LETTER_TEMPLATES[0].id);
  const [language, setLanguage] = useState<'en' | 'hi'>(LETTER_TEMPLATES[0].language);
  const [toBlock, setToBlock] = useState(LETTER_TEMPLATES[0].toBlock);
  const [dateText, setDateText] = useState(() => new Date().toLocaleDateString('en-IN'));
  const [subject, setSubject] = useState(LETTER_TEMPLATES[0].subject);
  const [body, setBody] = useState(LETTER_TEMPLATES[0].body);
  const [senderName, setSenderName] = useState('Rajesh Kumar');
  const [senderContact, setSenderContact] = useState('Mob: +91 98765 43210 • A/c: XXXX-1234');
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<Awaited<ReturnType<typeof generateFormalLetterPdf>> | null>(
    null
  );

  const applyTemplate = (tpl: LetterTemplate) => {
    if (!requireAuthForAction()) return;
    hapticTap('light');
    setSelectedTplId(tpl.id);
    setLanguage(tpl.language);
    setToBlock(tpl.toBlock);
    setSubject(tpl.subject);
    setBody(tpl.body);
  };

  const rebuild = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await generateFormalLetterPdf({
        language,
        toBlock,
        dateText,
        subject,
        body,
        senderName,
        senderContact,
      });
      setOutput(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to build letter PDF.';
      setErrorMsg(msg);
      void reportSystemError('Letter & Application Maker', msg, err instanceof Error ? err.stack : undefined);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      void rebuild();
    }, 180);
    return () => clearTimeout(t);
  }, [language, toBlock, dateText, subject, body, senderName, senderContact]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'Letter & Application Maker',
      pdfBytes: output.pdfBytes,
      fileName: `Letter-${selectedTplId}.pdf`,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="Ready-Made Application & Letter Maker (Hindi + English)"
      subtitle="Instant editable templates for Bank KYC/ATM requests, Leave letters, Affidavits, and Government applications in Hindi & English."
      icon={FileText}
      accentClass="bg-blue-50 text-[#2563EB]"
      onBack={onBack}
    >
      <div className="mb-4 flex flex-wrap justify-center gap-2">
        {LETTER_TEMPLATES.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => applyTemplate(tpl)}
            className={`rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
              selectedTplId === tpl.id
                ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {tpl.label}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-700">Language Label</span>
            <div className="inline-flex rounded-xl border border-slate-200 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`rounded-lg px-3 py-1 ${language === 'en' ? 'bg-[#2563EB] text-white' : 'text-slate-600'}`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLanguage('hi')}
                className={`rounded-lg px-3 py-1 ${language === 'hi' ? 'bg-[#2563EB] text-white' : 'text-slate-600'}`}
              >
                हिन्दी
              </button>
            </div>
          </div>

          <textarea
            rows={4}
            value={toBlock}
            onChange={(e) => setToBlock(e.target.value)}
            placeholder="Recipient Address Block (To / सेवा में)"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none focus:border-[#2563EB]"
          />

          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              value={dateText}
              onChange={(e) => setDateText(e.target.value)}
              placeholder="Date"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject / विषय"
              className="col-span-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none focus:border-[#2563EB]"
            />
          </div>

          <textarea
            rows={8}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Main Application Body"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs leading-relaxed outline-none focus:border-[#2563EB]"
          />

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Applicant Name"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
            />
            <input
              type="text"
              value={senderContact}
              onChange={(e) => setSenderContact(e.target.value)}
              placeholder="Phone / A/c / Address"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="lg:col-span-7 space-y-3">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}
          <DocPreviewCard
            title="Formal Letter & Application A4 Preview"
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
