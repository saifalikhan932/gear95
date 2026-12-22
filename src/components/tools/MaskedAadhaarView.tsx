import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, ShieldAlert, UserCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import { resizeImageToExactKb, type ResizedPhotoResult } from '../../utils/indianPdfTools';
import { extractGovCardFileAsImages } from '../../utils/businessToolsPdf';
import { generateMaskedAadhaarPrintPdf } from '../../utils/mpCscToolsPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';
import { PdfPasswordModal } from '../PdfPasswordModal';
import { isPdfPasswordError } from '../../utils/pdfWorker';

interface MaskedAadhaarViewProps {
  onBack: () => void;
}

export const MaskedAadhaarView: React.FC<MaskedAadhaarViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [tab, setTab] = useState<'mask-card' | 'biometric-photo'>('mask-card');

  // Masked Card State
  const [frontUrl, setFrontUrl] = useState<string | null>(null);
  const [backUrl, setBackUrl] = useState<string | null>(null);
  const [last4, setLast4] = useState('1234');
  const [maskX, setMaskX] = useState(25);
  const [maskY, setMaskY] = useState(74);
  const [maskW, setMaskW] = useState(50);
  const [maskH, setMaskH] = useState(11);
  const [cleanBg, setCleanBg] = useState(true);
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockedFile, setLockedFile] = useState<{
    file: File;
    target: 'front' | 'back';
    incorrect: boolean;
    busy: boolean;
    error: string | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [cardOutput, setCardOutput] = useState<
    Awaited<ReturnType<typeof generateMaskedAadhaarPrintPdf>> | null
  >(null);

  // Biometric Photo Fixer (200x230px <50KB)
  const [bioSrcUrl, setBioSrcUrl] = useState<string | null>(null);
  const [bioRes, setBioRes] = useState<ResizedPhotoResult | null>(null);

  const frontRef = useRef<HTMLInputElement>(null);
  const backRef = useRef<HTMLInputElement>(null);
  const bioRef = useRef<HTMLInputElement>(null);

  const handleFrontUpload = async (file?: File) => {
    if (!file) return;
    if (!requireAuthForAction()) return;
    setErrorMsg(null);
    try {
      const { frontDataUrl, backDataUrl } = await extractGovCardFileAsImages(file);
      setFrontUrl(frontDataUrl);
      if (backDataUrl && backDataUrl !== frontDataUrl) {
        setBackUrl(backDataUrl);
      }
    } catch (err) {
      const pwdErr = isPdfPasswordError(err);
      if (pwdErr) {
        setLockedFile({
          file,
          target: 'front',
          incorrect: pwdErr === 'incorrect-password',
          busy: false,
          error: null,
        });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unable to read ID card photo/PDF.';
      setErrorMsg(msg);
      void reportSystemError('Masked Aadhaar & Biometric', msg, err instanceof Error ? err.stack : undefined);
    }
  };

  useEffect(() => {
    if (tab !== 'mask-card' || !frontUrl) {
      setCardOutput(null);
      return;
    }
    let cancelled = false;
    setBusy(true);
    generateMaskedAadhaarPrintPdf({
      sourceDataUrl: frontUrl,
      maskBoxLeftPct: maskX,
      maskBoxTopPct: maskY,
      maskBoxWidthPct: maskW,
      maskBoxHeightPct: maskH,
      lastFourDigits: last4,
      cleanBg,
      backDataUrl: backUrl,
    })
      .then((res) => {
        if (!cancelled) {
          setCardOutput(res);
          setBusy(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Failed to build masked Aadhaar PDF.';
          setErrorMsg(msg);
          setBusy(false);
          void reportSystemError('Masked Aadhaar & Biometric', msg, err instanceof Error ? err.stack : undefined);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [tab, frontUrl, backUrl, last4, maskX, maskY, maskW, maskH, cleanBg]);

  useEffect(() => {
    if (tab !== 'biometric-photo' || !bioSrcUrl) {
      setBioRes(null);
      return;
    }
    let cancelled = false;
    setBusy(true);
    resizeImageToExactKb(bioSrcUrl, 200, 230, 15, 48, {
      fitMode: 'cover',
      sharpen: true,
    })
      .then((r) => {
        if (!cancelled) {
          setBioRes(r);
          setBusy(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Failed to process biometric photo.';
          setErrorMsg(msg);
          setBusy(false);
          void reportSystemError('Masked Aadhaar & Biometric', msg, err instanceof Error ? err.stack : undefined);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [tab, bioSrcUrl]);

  const handleDownloadCard = async () => {
    if (!cardOutput) return;
    await exportToolPdfSafely({
      toolName: 'Masked Aadhaar & Biometric',
      pdfBytes: cardOutput.pdfBytes,
      fileName: `Masked-ID-Print-${last4}.pdf`,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadBio = async () => {
    if (!bioRes) return;
    await exportToolBlobSafely({
      toolName: 'Masked Aadhaar & Biometric',
      data: bioRes.blob,
      fileName: `Biometric-Photo-200x230-${bioRes.kb}kb.jpg`,
      mimeType: 'image/jpeg',
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="Masked Aadhaar / PAN Safe Print & Biometric Photo Fixer"
      subtitle="Mask first 8 digits (XXXX-XXXX-1234) before sharing/printing Aadhaar for hotels or KYC, or resize biometric photos to exact 200×230px (<50KB)."
      icon={tab === 'mask-card' ? ShieldAlert : UserCheck}
      accentClass="bg-rose-50 text-rose-600"
      onBack={onBack}
    >
      <input
        ref={frontRef}
        type="file"
        accept="image/*,.pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          void handleFrontUpload(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={backRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && requireAuthForAction()) {
            const fr = new FileReader();
            fr.onload = () => setBackUrl(String(fr.result || ''));
            fr.readAsDataURL(f);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={bioRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && requireAuthForAction()) {
            const fr = new FileReader();
            fr.onload = () => setBioSrcUrl(String(fr.result || ''));
            fr.readAsDataURL(f);
          }
          e.target.value = '';
        }}
      />

      <div className="mb-5 flex justify-center">
        <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setTab('mask-card')}
            className={`rounded-xl px-4 py-2 text-xs font-extrabold ${
              tab === 'mask-card' ? 'bg-[#2563EB] text-white' : 'text-slate-600'
            }`}
          >
            Masked Aadhaar Safe Print
          </button>
          <button
            type="button"
            onClick={() => setTab('biometric-photo')}
            className={`rounded-xl px-4 py-2 text-xs font-extrabold ${
              tab === 'biometric-photo' ? 'bg-[#2563EB] text-white' : 'text-slate-600'
            }`}
          >
            Biometric Photo (200×230, &lt;50KB)
          </button>
        </div>
      </div>

      {tab === 'mask-card' ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!requireAuthForAction()) return;
                  frontRef.current?.click();
                }}
                className="flex items-center justify-center gap-1.5 rounded-2xl bg-[#2563EB] px-3 py-3 text-xs font-bold text-white shadow-sm hover:bg-[#1D4ED8]"
              >
                <ImagePlus className="h-4 w-4" />
                <span>{frontUrl ? 'Replace Front Card' : 'Upload Aadhaar/PAN'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!requireAuthForAction()) return;
                  backRef.current?.click();
                }}
                className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs font-bold text-slate-700"
              >
                <ImagePlus className="h-4 w-4 text-[#2563EB]" />
                <span>{backUrl ? 'Replace Back' : 'Optional Back'}</span>
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Visible Last 4 Digits (e.g. XXXX XXXX {last4})
              </label>
              <input
                type="text"
                maxLength={4}
                value={last4}
                onChange={(e) => setLast4(e.target.value.replace(/\D/g, ''))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-extrabold tracking-widest"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 text-[11px] font-bold text-slate-600">
              <div>
                Mask Left ({maskX}%)
                <input type="range" min={5} max={70} value={maskX} onChange={(e) => setMaskX(Number(e.target.value))} className="w-full accent-[#2563EB]" />
              </div>
              <div>
                Mask Top ({maskY}%)
                <input type="range" min={10} max={88} value={maskY} onChange={(e) => setMaskY(Number(e.target.value))} className="w-full accent-[#2563EB]" />
              </div>
              <div>
                Mask Width ({maskW}%)
                <input type="range" min={15} max={80} value={maskW} onChange={(e) => setMaskW(Number(e.target.value))} className="w-full accent-[#2563EB]" />
              </div>
              <div>
                Mask Height ({maskH}%)
                <input type="range" min={5} max={25} value={maskH} onChange={(e) => setMaskH(Number(e.target.value))} className="w-full accent-[#2563EB]" />
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={cleanBg}
                onChange={(e) => setCleanBg(e.target.checked)}
                className="rounded accent-[#2563EB]"
              />
              <span>Auto-whiten scan background for crisp hotel/KYC print</span>
            </label>
            {errorMsg && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {errorMsg}
              </div>
            )}
          </div>

          <div className="lg:col-span-7">
            <DocPreviewCard
              title="Masked Privacy ID Safe Print Sheet (85.6×54mm)"
              previewUrls={cardOutput?.previewDataUrls || []}
              busy={busy}
              emptyText="Upload an Aadhaar / PAN photo or PDF and position the XXXX-XXXX mask over the number."
              onDownloadPdf={handleDownloadCard}
              targetKb={targetKb}
              onTargetKbChange={setTargetKb}
            />
          </div>
        </div>
      ) : (
        <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              bioRef.current?.click();
            }}
            className="inline-flex items-center gap-2 rounded-2xl bg-[#2563EB] px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-[#1D4ED8]"
          >
            <ImagePlus className="h-4 w-4" />
            <span>{bioSrcUrl ? 'Change Photo' : 'Upload Passport / Webcam Photo'}</span>
          </button>

          {bioRes && (
            <div className="mt-5 space-y-3">
              <div className="text-xs font-extrabold text-emerald-700">
                Fixed: {bioRes.width}×{bioRes.height} px • {bioRes.kb} KB (&lt;50KB Biometric Valid)
              </div>
              <img
                src={bioRes.dataUrl}
                alt="Biometric photo preview"
                className="mx-auto rounded-xl border border-slate-200 shadow-sm"
              />
              <button
                type="button"
                onClick={handleDownloadBio}
                className="inline-flex items-center gap-2 rounded-2xl bg-[#2563EB] px-6 py-3 text-sm font-bold text-white shadow-md hover:bg-[#1D4ED8]"
              >
                <span>Download Biometric JPG ({bioRes.kb} KB)</span>
              </button>
            </div>
          )}
        </div>
      )}

      {lockedFile && (
        <PdfPasswordModal
          fileName={lockedFile.file.name}
          incorrectPassword={lockedFile.incorrect}
          busy={lockedFile.busy}
          errorMessage={lockedFile.error}
          onCancel={() => setLockedFile(null)}
          onSubmit={async (pwd) => {
            setLockedFile((prev) => (prev ? { ...prev, busy: true, incorrect: false, error: null } : null));
            try {
              const { frontDataUrl, backDataUrl } = await extractGovCardFileAsImages(
                lockedFile.file,
                pwd
              );
              setFrontUrl(frontDataUrl);
              if (backDataUrl && backDataUrl !== frontDataUrl) {
                setBackUrl(backDataUrl);
              }
              setLockedFile(null);
            } catch (err) {
              const pwdErr = isPdfPasswordError(err);
              setLockedFile((prev) =>
                prev
                  ? {
                      ...prev,
                      busy: false,
                      incorrect: Boolean(pwdErr),
                      error: pwdErr
                        ? 'Incorrect password. Please check carefully and try again.'
                        : err instanceof Error
                          ? err.message
                          : 'Could not unlock PDF.',
                    }
                  : null
              );
            }
          }}
        />
      )}
    </ToolPageShell>
  );
};
