import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Sparkles, TrainFront, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { downloadBytes } from '../../utils/pdfWorker';
import { shareDocumentWhatsAppOrNative } from '../../utils/pdfCanvasCore';
import { hapticNotify, hapticTap } from '../../utils/haptics';
import {
  generateTrainJourneyCardPdf,
  parseTrainSmsText,
  type TrainJourneyInput,
} from '../../utils/lifeHackToolsPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface TrainJourneyCardViewProps {
  onBack: () => void;
}

export const TrainJourneyCardView: React.FC<TrainJourneyCardViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [smsRaw, setSmsRaw] = useState('');
  const [form, setForm] = useState<TrainJourneyInput>({
    passengerNames: 'Shri Ramesh Kumar Sharma (Age 64), Smt. Sunita Sharma',
    pnrNumber: '8429104721',
    trainNoName: '12002 - Bhopal Shatabdi Exp',
    journeyDate: '24-Dec-2026',
    departureTime: '06:00 AM',
    arrivalTime: '02:20 PM',
    fromStation: 'NDLS (New Delhi)',
    toStation: 'BPL (Bhopal Jn)',
    coach: 'C4',
    seatBerth: '32 (Window)',
    platform: '1',
    boardingPoint: 'New Delhi (NDLS)',
    screenshotDataUrl: null,
  });

  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<
    Awaited<ReturnType<typeof generateTrainJourneyCardPdf>> | null
  >(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleAutoParseSms = () => {
    const parsed = parseTrainSmsText(smsRaw);
    setForm((prev) => ({
      ...prev,
      ...(parsed.pnrNumber ? { pnrNumber: parsed.pnrNumber } : {}),
      ...(parsed.trainNoName ? { trainNoName: parsed.trainNoName } : {}),
      ...(parsed.journeyDate ? { journeyDate: parsed.journeyDate } : {}),
      ...(parsed.departureTime ? { departureTime: parsed.departureTime } : {}),
      ...(parsed.coach ? { coach: parsed.coach } : {}),
      ...(parsed.seatBerth ? { seatBerth: parsed.seatBerth } : {}),
      ...(parsed.fromStation ? { fromStation: parsed.fromStation, boardingPoint: parsed.fromStation } : {}),
      ...(parsed.toStation ? { toStation: parsed.toStation } : {}),
      ...(parsed.platform ? { platform: parsed.platform } : {}),
    }));
  };

  useEffect(() => {
    const t = setTimeout(() => {
      setBusy(true);
      generateTrainJourneyCardPdf(form)
        .then(setOutput)
        .finally(() => setBusy(false));
    }, 180);
    return () => clearTimeout(t);
  }, [form]);

  const handleDownloadPdf = async () => {
    if (!output) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    await downloadBytes(output.pdfBytes, `Train-Card-${form.pnrNumber || 'Ticket'}.pdf`, 'application/pdf');
    hapticNotify('success');
  };

  const handleDownloadJpg = async () => {
    if (!output) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    await downloadBytes(output.jpgBlob, `Train-Card-${form.pnrNumber || 'Ticket'}.jpg`, 'image/jpeg');
    hapticNotify('success');
  };

  const handleShare = async () => {
    if (!output) return;
    if (!requireAuthForAction()) return;
    const summary = `Train: ${form.trainNoName}\nDate: ${form.journeyDate} (${form.departureTime})\nFrom: ${form.fromStation} -> ${form.toStation}\nCoach: ${form.coach} | Seat: ${form.seatBerth} | PF: ${form.platform || '-'}\nPNR: ${form.pnrNumber}`;
    await shareDocumentWhatsAppOrNative(
      'Easy-Read Train Journey Card',
      summary,
      output.jpgBlob,
      `Train-Card-${form.pnrNumber || 'Ticket'}.jpg`
    );
  };

  return (
    <ToolPageShell
      title="Easy-Read Train Journey Ticket Card"
      subtitle="Paste IRCTC SMS/ticket details or attach a screenshot to generate an extra-large-print Coach, Seat, Platform & Time card for elders and WhatsApp sharing."
      icon={TrainFront}
      accentClass="bg-blue-50 text-[#2563EB]"
      onBack={onBack}
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && requireAuthForAction()) {
            const r = new FileReader();
            r.onload = () => setForm((p) => ({ ...p, screenshotDataUrl: String(r.result || '') }));
            r.readAsDataURL(f);
          }
          e.target.value = '';
        }}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-3.5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-3">
            <label className="mb-1 block text-xs font-extrabold text-slate-800">
              Quick Paste IRCTC SMS / PNR Text (Auto-Fill)
            </label>
            <textarea
              rows={2}
              value={smsRaw}
              onChange={(e) => setSmsRaw(e.target.value)}
              placeholder="e.g. PNR:8429104721, Train:12002, DOJ:24-Dec-2026, Dep:06:00 AM, NDLS to BPL, C4/32, PF 1"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            />
            <button
              type="button"
              onClick={handleAutoParseSms}
              disabled={!smsRaw.trim()}
              className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-45"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Auto-Extract Coach, Seat &amp; PNR</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Coach</label>
              <input
                type="text"
                value={form.coach}
                onChange={(e) => setForm((p) => ({ ...p, coach: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-black text-[#2563EB]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Seat / Berth</label>
              <input
                type="text"
                value={form.seatBerth}
                onChange={(e) => setForm((p) => ({ ...p, seatBerth: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-black text-emerald-700"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Platform</label>
              <input
                type="text"
                value={form.platform}
                onChange={(e) => setForm((p) => ({ ...p, platform: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-black text-amber-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Train No. &amp; Name</label>
              <input
                type="text"
                value={form.trainNoName}
                onChange={(e) => setForm((p) => ({ ...p, trainNoName: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">PNR Number</label>
              <input
                type="text"
                value={form.pnrNumber}
                onChange={(e) => setForm((p) => ({ ...p, pnrNumber: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">From Station</label>
              <input
                type="text"
                value={form.fromStation}
                onChange={(e) => setForm((p) => ({ ...p, fromStation: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">To Station</label>
              <input
                type="text"
                value={form.toStation}
                onChange={(e) => setForm((p) => ({ ...p, toStation: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Date</label>
              <input
                type="text"
                value={form.journeyDate}
                onChange={(e) => setForm((p) => ({ ...p, journeyDate: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Departure</label>
              <input
                type="text"
                value={form.departureTime}
                onChange={(e) => setForm((p) => ({ ...p, departureTime: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Arrival</label>
              <input
                type="text"
                value={form.arrivalTime}
                onChange={(e) => setForm((p) => ({ ...p, arrivalTime: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-700">Passenger Names</label>
            <input
              type="text"
              value={form.passengerNames}
              onChange={(e) => setForm((p) => ({ ...p, passengerNames: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                if (!requireAuthForAction()) return;
                fileRef.current?.click();
              }}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <ImagePlus className="h-4 w-4 text-[#2563EB]" />
              <span>{form.screenshotDataUrl ? 'Replace Ticket Screenshot' : 'Optional: Attach Screenshot'}</span>
            </button>
            {form.screenshotDataUrl && (
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, screenshotDataUrl: null }))}
                className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-rose-600"
                title="Remove screenshot"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-7">
          <DocPreviewCard
            title="Senior-Friendly Large-Print Train Card"
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
            onDownloadPdf={handleDownloadPdf}
            onDownloadJpg={handleDownloadJpg}
            onShareWhatsApp={handleShare}
            pdfLabel="Download Vector PDF"
            jpgLabel="Download WhatsApp Image"
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
