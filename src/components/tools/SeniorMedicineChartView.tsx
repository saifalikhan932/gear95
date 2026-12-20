import React, { useEffect, useState } from 'react';
import { Pill, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { downloadBytes } from '../../utils/pdfWorker';
import { hapticNotify, hapticTap } from '../../utils/haptics';
import {
  generateSeniorMedicineChartPdf,
  type MedicineScheduleEntry,
} from '../../utils/lifeHackToolsPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface SeniorMedicineChartViewProps {
  onBack: () => void;
}

const STARTER_MEDS: MedicineScheduleEntry[] = [
  {
    id: 'm1',
    name: 'Telma 40 (BP Tablet)',
    dosage: '1 Tablet',
    morning: true,
    afternoon: false,
    night: false,
    mealTiming: 'After Meal',
    notes: 'With lukewarm water',
  },
  {
    id: 'm2',
    name: 'Pan-D (Acidity Capsule)',
    dosage: '1 Capsule',
    morning: true,
    afternoon: false,
    night: false,
    mealTiming: 'Empty Stomach',
    notes: '30 mins before breakfast',
  },
  {
    id: 'm3',
    name: 'Metformin 500mg (Sugar)',
    dosage: '1 Tablet',
    morning: true,
    afternoon: false,
    night: true,
    mealTiming: 'After Meal',
    notes: '',
  },
];

export const SeniorMedicineChartView: React.FC<SeniorMedicineChartViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [language, setLanguage] = useState<'en' | 'hi'>('hi');
  const [patientName, setPatientName] = useState('Shri Hariprasad Verma (Age 68)');
  const [doctorClinic, setDoctorClinic] = useState('Dr. A.K. Saxena • City Care Clinic');
  const [dateText, setDateText] = useState(() => new Date().toLocaleDateString('en-IN'));
  const [medicines, setMedicines] = useState<MedicineScheduleEntry[]>(STARTER_MEDS);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<
    Awaited<ReturnType<typeof generateSeniorMedicineChartPdf>> | null
  >(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setBusy(true);
      generateSeniorMedicineChartPdf({
        patientName,
        doctorClinic,
        dateText,
        language,
        medicines,
      })
        .then(setOutput)
        .finally(() => setBusy(false));
    }, 180);
    return () => clearTimeout(t);
  }, [patientName, doctorClinic, dateText, language, medicines]);

  const updateMed = (id: string, patch: Partial<MedicineScheduleEntry>) => {
    setMedicines((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const addMed = () => {
    if (medicines.length >= 10) return;
    setMedicines((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}`,
        name: `New Medicine ${prev.length + 1}`,
        dosage: '1 Tablet',
        morning: true,
        afternoon: false,
        night: false,
        mealTiming: 'After Meal',
        notes: '',
      },
    ]);
  };

  const handleDownloadPdf = async () => {
    if (!output) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    await downloadBytes(output.pdfBytes, 'Daily-Medicine-Chart-LargePrint.pdf', 'application/pdf');
    hapticNotify('success');
  };

  const handleDownloadJpg = async () => {
    if (!output) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    await downloadBytes(output.jpgBlob, 'Daily-Medicine-Chart-LargePrint.jpg', 'image/jpeg');
    hapticNotify('success');
  };

  return (
    <ToolPageShell
      title="Visual Daily Medicine Chart for Seniors"
      subtitle="Build a clear Morning / Afternoon / Night fridge-printable PDF schedule with Sun & Moon icons and Before/After Meal badges for parents & elders."
      icon={Pill}
      accentClass="bg-teal-50 text-teal-700"
      onBack={onBack}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-3.5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'hi', label: 'हिंदी + सरल चार्ट' },
                { id: 'en', label: 'English Large Print' },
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

          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-700">Patient Name</label>
            <input
              type="text"
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Doctor / Clinic</label>
              <input
                type="text"
                value={doctorClinic}
                onChange={(e) => setDoctorClinic(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">Date</label>
              <input
                type="text"
                value={dateText}
                onChange={(e) => setDateText(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs font-extrabold text-slate-800">
              Medicines ({medicines.length}/10)
            </span>
            {medicines.length < 10 && (
              <button
                type="button"
                onClick={addMed}
                className="inline-flex items-center gap-1 rounded-xl bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-700 hover:bg-teal-100"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Medicine</span>
              </button>
            )}
          </div>

          <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
            {medicines.map((m, idx) => (
              <div key={m.id} className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold text-teal-700">MEDICINE #{idx + 1}</span>
                  {medicines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setMedicines((prev) => prev.filter((x) => x.id !== m.id))}
                      className="text-rose-500 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={m.name}
                    onChange={(e) => updateMed(m.id, { name: e.target.value })}
                    placeholder="Medicine Name"
                    className="col-span-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                  />
                  <input
                    type="text"
                    value={m.dosage}
                    onChange={(e) => updateMed(m.id, { dosage: e.target.value })}
                    placeholder="1 Tab"
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                  <div className="flex items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 text-amber-800">
                      <input
                        type="checkbox"
                        checked={m.morning}
                        onChange={(e) => updateMed(m.id, { morning: e.target.checked })}
                      />
                      <span>Morning</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-orange-50 px-2 py-1 text-orange-800">
                      <input
                        type="checkbox"
                        checked={m.afternoon}
                        onChange={(e) => updateMed(m.id, { afternoon: e.target.checked })}
                      />
                      <span>Noon</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-indigo-800">
                      <input
                        type="checkbox"
                        checked={m.night}
                        onChange={(e) => updateMed(m.id, { night: e.target.checked })}
                      />
                      <span>Night</span>
                    </label>
                  </div>

                  <select
                    value={m.mealTiming}
                    onChange={(e) =>
                      updateMed(m.id, {
                        mealTiming: e.target.value as MedicineScheduleEntry['mealTiming'],
                      })
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold"
                  >
                    <option value="After Meal">After Meal</option>
                    <option value="Before Meal">Before Meal</option>
                    <option value="Empty Stomach">Empty Stomach</option>
                    <option value="Bedtime">Bedtime</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7">
          <DocPreviewCard
            title="Visual Daily Medicine Schedule (300-DPI Print PDF)"
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
            onDownloadPdf={handleDownloadPdf}
            onDownloadJpg={handleDownloadJpg}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
