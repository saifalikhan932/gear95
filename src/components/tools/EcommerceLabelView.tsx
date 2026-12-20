import React, { useEffect, useRef, useState } from 'react';
import { FileUp, PackageCheck, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import {
  cropEcommerceLabelsPdf,
  getEcommerceCropPreset,
  type EcommercePlatform,
} from '../../utils/shopLegalAdvancedPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface EcommerceLabelViewProps {
  onBack: () => void;
}

export const EcommerceLabelView: React.FC<EcommerceLabelViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [platform, setPlatform] = useState<EcommercePlatform>('meesho');
  const [crop, setCrop] = useState(() => getEcommerceCropPreset('meesho'));
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [output, setOutput] = useState<Awaited<ReturnType<typeof cropEcommerceLabelsPdf>> | null>(
    null
  );

  const fileRef = useRef<HTMLInputElement>(null);

  const selectPlatform = (p: EcommercePlatform) => {
    setPlatform(p);
    setCrop(getEcommerceCropPreset(p));
  };

  useEffect(() => {
    if (files.length === 0) {
      setOutput(null);
      return;
    }
    let cancelled = false;
    setBusy(true);
    setErr('');
    cropEcommerceLabelsPdf(files, crop)
      .then((res) => {
        if (!cancelled) {
          setOutput(res);
          setBusy(false);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          const msg = e instanceof Error ? e.message : 'Failed to crop shipping labels.';
          setErr(msg);
          setBusy(false);
          void reportSystemError('E-Commerce Label Cropper', msg, e instanceof Error ? e.stack : undefined);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [files, crop]);

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'E-Commerce Label Cropper',
      pdfBytes: output.pdfBytes,
      fileName: `${platform}-4x6-labels.pdf`,
      targetKb,
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErr,
    });
  };

  const handleDownloadJpg = async () => {
    if (!output) return;
    await exportToolBlobSafely({
      toolName: 'E-Commerce Label Cropper',
      data: output.jpgBlob,
      fileName: `${platform}-4x6-label-page1.jpg`,
      mimeType: 'image/jpeg',
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErr,
    });
  };

  return (
    <ToolPageShell
      title="E-Commerce Shipping Label Cropper (4×6)"
      subtitle="Automatically crop and resize Meesho, Amazon, or Flipkart A4 label PDFs into clean 4×6 thermal printer labels (barcodes stay razor-sharp)."
      icon={PackageCheck}
      accentClass="bg-emerald-50 text-emerald-600"
      onBack={onBack}
    >
      <input
        ref={fileRef}
        type="file"
        multiple
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const picked = Array.from(e.target.files || []);
          if (picked.length > 0 && requireAuthForAction()) {
            setFiles((prev) => [...prev, ...picked]);
          }
          e.target.value = '';
        }}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div>
            <label className="mb-2 block text-xs font-bold text-slate-700">Marketplace Preset</label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'meesho', label: 'Meesho Label' },
                  { id: 'flipkart', label: 'Flipkart Label' },
                  { id: 'amazon', label: 'Amazon EasyShip' },
                  { id: 'custom', label: 'Custom 4×6 Crop' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectPlatform(item.id)}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-bold ${
                    platform === item.id
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              fileRef.current?.click();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-emerald-200 bg-emerald-50/50 px-4 py-4 text-sm font-bold text-emerald-700 hover:bg-emerald-50"
          >
            <FileUp className="h-5 w-5" />
            <span>Add Label PDFs ({files.length} added)</span>
          </button>

          {files.length > 0 && (
            <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-2xl border border-slate-100 bg-slate-50 p-2.5">
              {files.map((f, idx) => (
                <div
                  key={`${f.name}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs"
                >
                  <span className="truncate">{f.name}</span>
                  <button
                    type="button"
                    onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-rose-500 hover:text-rose-700"
                    title="Remove file"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 text-[11px] font-bold text-slate-600">
            <div>
              Trim Left ({Math.round(crop.left * 100)}%)
              <input
                type="range"
                min={0}
                max={45}
                value={Math.round(crop.left * 100)}
                onChange={(e) => setCrop((c) => ({ ...c, left: Number(e.target.value) / 100 }))}
                className="w-full accent-[#2563EB]"
              />
            </div>
            <div>
              Trim Right ({Math.round(crop.right * 100)}%)
              <input
                type="range"
                min={0}
                max={45}
                value={Math.round(crop.right * 100)}
                onChange={(e) => setCrop((c) => ({ ...c, right: Number(e.target.value) / 100 }))}
                className="w-full accent-[#2563EB]"
              />
            </div>
            <div>
              Trim Top ({Math.round(crop.top * 100)}%)
              <input
                type="range"
                min={0}
                max={45}
                value={Math.round(crop.top * 100)}
                onChange={(e) => setCrop((c) => ({ ...c, top: Number(e.target.value) / 100 }))}
                className="w-full accent-[#2563EB]"
              />
            </div>
            <div>
              Trim Bottom ({Math.round(crop.bottom * 100)}%)
              <input
                type="range"
                min={0}
                max={75}
                value={Math.round(crop.bottom * 100)}
                onChange={(e) => setCrop((c) => ({ ...c, bottom: Number(e.target.value) / 100 }))}
                className="w-full accent-[#2563EB]"
              />
            </div>
          </div>

          {err && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {err}
            </div>
          )}
        </div>

        <div className="lg:col-span-7">
          <DocPreviewCard
            title="4×6 Thermal Label Print Sheet (300 DPI)"
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
            emptyText="Upload one or more Meesho, Flipkart, or Amazon label PDFs to auto-crop into 4×6 shipping labels."
            onDownloadPdf={handleDownloadPdf}
            onDownloadJpg={handleDownloadJpg}
            pdfLabel="Download 4×6 Labels PDF"
            jpgLabel="Download Page 1 JPG"
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
