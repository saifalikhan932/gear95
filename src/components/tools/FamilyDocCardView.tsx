import React, { useEffect, useState } from 'react';
import { ImagePlus, Plus, Trash2, Users } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import {
  generateFamilyDocCardPdf,
  type FamilyMemberEntry,
} from '../../utils/shopLegalAdvancedPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface FamilyDocCardViewProps {
  onBack: () => void;
}

const createMember = (idx: number): FamilyMemberEntry => ({
  id: `${Date.now()}-${idx}`,
  name: idx === 1 ? 'Rajendra Prasad' : idx === 2 ? 'Sunita Devi' : `Member ${idx}`,
  relation: idx === 1 ? 'Head of Family' : idx === 2 ? 'Spouse' : 'Child',
  dob: idx === 1 ? '12/04/1978' : '08/09/1982',
  idLabel: 'Aadhaar: XXXX-XXXX-1234 | Blood: O+',
  photoDataUrl: null,
});

export const FamilyDocCardView: React.FC<FamilyDocCardViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [familyTitle, setFamilyTitle] = useState('Prasad Family Document Directory');
  const [familyIdOrRation, setFamilyIdOrRation] = useState('SAMAGRA-10482931 / RATION-904');
  const [address, setAddress] = useState('B-18 Vidya Nagar, Indore (M.P.)');
  const [emergencyPhone, setEmergencyPhone] = useState('98260-44556');
  const [members, setMembers] = useState<FamilyMemberEntry[]>([createMember(1), createMember(2)]);
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<
    Awaited<ReturnType<typeof generateFamilyDocCardPdf>> | null
  >(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setBusy(true);
      setErrorMsg(null);
      generateFamilyDocCardPdf({
        familyTitle,
        familyIdOrRation,
        address,
        emergencyPhone,
        members,
      })
        .then((res) => setOutput(res))
        .catch((err) => {
          const msg = err instanceof Error ? err.message : 'Failed to build family directory PDF.';
          setErrorMsg(msg);
          void reportSystemError(
            'Family Document Card',
            msg,
            err instanceof Error ? err.stack : undefined
          );
        })
        .finally(() => setBusy(false));
    }, 180);
    return () => clearTimeout(timer);
  }, [familyTitle, familyIdOrRation, address, emergencyPhone, members]);

  const updateMember = (id: string, patch: Partial<FamilyMemberEntry>) => {
    setMembers((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const handlePhotoUpload = (id: string, file?: File) => {
    if (!file) return;
    if (!requireAuthForAction()) return;
    const reader = new FileReader();
    reader.onload = () => {
      updateMember(id, { photoDataUrl: String(reader.result || '') });
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'Family Document Card',
      pdfBytes: output.pdfBytes,
      fileName: 'Family-Document-Directory-A4.pdf',
      targetKb,
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadJpg = async () => {
    if (!output) return;
    await exportToolBlobSafely({
      toolName: 'Family Document Card',
      data: output.jpgBlob,
      fileName: 'Family-Document-Directory-A4.jpg',
      mimeType: 'image/jpeg',
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="Family Document & ID Summary Card"
      subtitle="Combine up to 6 family members' photos, Samagra/Aadhaar last-4 IDs, DOB, and emergency blood groups onto one clean printable A4 card."
      icon={Users}
      accentClass="bg-blue-50 text-[#2563EB]"
      onBack={onBack}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Directory Heading</label>
            <input
              type="text"
              value={familyTitle}
              onChange={(e) => setFamilyTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Samagra / Ration ID</label>
              <input
                type="text"
                value={familyIdOrRation}
                onChange={(e) => setFamilyIdOrRation(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Emergency Contact</label>
              <input
                type="text"
                value={emergencyPhone}
                onChange={(e) => setEmergencyPhone(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Home Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs font-extrabold text-slate-800">
              Members ({members.length}/6)
            </span>
            {members.length < 6 && (
              <button
                type="button"
                onClick={() => setMembers((prev) => [...prev, createMember(prev.length + 1)])}
                className="inline-flex items-center gap-1 rounded-xl bg-blue-50 px-3 py-1.5 text-xs font-bold text-[#2563EB] hover:bg-blue-100"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Member</span>
              </button>
            )}
          </div>

          <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
            {members.map((m, i) => (
              <div key={m.id} className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold text-[#2563EB]">
                    MEMBER #{i + 1}
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-slate-700 shadow-2xs hover:bg-blue-50">
                      <ImagePlus className="h-3 w-3 text-[#2563EB]" />
                      <span>{m.photoDataUrl ? 'Change Photo' : 'Photo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          handlePhotoUpload(m.id, e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {members.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setMembers((prev) => prev.filter((x) => x.id !== m.id))}
                        className="text-rose-500 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={m.name}
                    onChange={(e) => updateMember(m.id, { name: e.target.value })}
                    placeholder="Name"
                    className="col-span-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
                  />
                  <input
                    type="text"
                    value={m.relation}
                    onChange={(e) => updateMember(m.id, { relation: e.target.value })}
                    placeholder="Relation"
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={m.dob}
                    onChange={(e) => updateMember(m.id, { dob: e.target.value })}
                    placeholder="DOB"
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={m.idLabel}
                    onChange={(e) => updateMember(m.id, { idLabel: e.target.value })}
                    placeholder="Aadhaar / PAN / Blood"
                    className="col-span-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 space-y-3">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}
          <DocPreviewCard
            title="Family Document Summary Sheet (A4 Print)"
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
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
