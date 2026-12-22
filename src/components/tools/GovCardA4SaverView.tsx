import React, { useEffect, useRef, useState } from 'react';
import { CreditCard, FilePlus2, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import {
  extractGovCardFileAsImages,
  generateGovCardsA4PrintSheet,
  getDefaultGovCardCrops,
  type GovCardPairInput,
  type GovCardType,
} from '../../utils/businessToolsPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';
import { PdfPasswordModal } from '../PdfPasswordModal';
import { isPdfPasswordError } from '../../utils/pdfWorker';

interface GovCardA4SaverViewProps {
  onBack: () => void;
}

const CARD_TYPE_OPTIONS: Array<{ id: GovCardType; label: string }> = [
  { id: 'eshram', label: 'E-Shram Card' },
  { id: 'ayushman', label: 'Ayushman Bharat Card' },
  { id: 'voter', label: 'Voter ID (EPIC PDF)' },
  { id: 'ration', label: 'Ration Card' },
  { id: 'generic', label: 'Full Photo / Custom Card' },
];

export const GovCardA4SaverView: React.FC<GovCardA4SaverViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [cards, setCards] = useState<GovCardPairInput[]>([]);
  const [activeType, setActiveType] = useState<GovCardType>('eshram');
  const [showCutLines, setShowCutLines] = useState(true);
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<
    Awaited<ReturnType<typeof generateGovCardsA4PrintSheet>> | null
  >(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockedFile, setLockedFile] = useState<{
    file: File;
    incorrect: boolean;
    busy: boolean;
    error: string | null;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (!requireAuthForAction()) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const added: GovCardPairInput[] = [];
      const slotsLeft = Math.max(0, 5 - cards.length);
      const count = Math.min(slotsLeft, fileList.length);
      for (let i = 0; i < count; i++) {
        const f = fileList?.[i];
        if (!f) continue;
        const safeName = (f?.name || `card-${i + 1}.pdf`).replace(/\.[^.]+$/, '');
        try {
          const { frontDataUrl, backDataUrl } = await extractGovCardFileAsImages(f);
          const defaults = getDefaultGovCardCrops(activeType);
          added.push({
            id: `gov-${Date.now()}-${i}`,
            label: safeName || 'Card',
            cardType: activeType,
            frontDataUrl,
            backDataUrl,
            frontCrop: defaults.frontCrop,
            backCrop: defaults.backCrop,
            cleanBackground: true,
          });
        } catch (fileErr) {
          const pwdErr = isPdfPasswordError(fileErr);
          if (pwdErr) {
            setLockedFile({
              file: f,
              incorrect: pwdErr === 'incorrect-password',
              busy: false,
              error: null,
            });
          } else {
            throw fileErr;
          }
        }
      }
      if (fileList.length > slotsLeft) {
        setErrorMsg('Maximum 5 Front+Back card pairs fit cleanly on one A4 print sheet.');
      }
      if (added.length > 0) {
        setCards((prev) => [...prev, ...added]);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to extract card pages.';
      setErrorMsg(msg);
      void reportSystemError('Gov Card A4 Saver', msg, err instanceof Error ? err.stack : undefined);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (cards.length === 0) {
      setOutput(null);
      return;
    }
    let cancelled = false;
    setBusy(true);
    generateGovCardsA4PrintSheet(cards, showCutLines)
      .then((res) => {
        if (!cancelled) {
          setOutput(res);
          setBusy(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Failed to render A4 sheet.';
          setErrorMsg(msg);
          setBusy(false);
          void reportSystemError('Gov Card A4 Saver', msg, err instanceof Error ? err.stack : undefined);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [cards, showCutLines]);

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'Gov Card A4 Saver',
      pdfBytes: output.pdfBytes,
      fileName: `Gov-Cards-${cards.length}-on-A4.pdf`,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadJpg = async () => {
    if (!output) return;
    await exportToolBlobSafely({
      toolName: 'Gov Card A4 Saver',
      data: output.jpgBlob,
      fileName: `Gov-Cards-${cards.length}-on-A4.jpg`,
      mimeType: 'image/jpeg',
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="E-Shram / Ayushman / Voter / Ration Card A4 Saver"
      subtitle="Upload up to 5 downloaded card PDFs or photos, auto-crop Front & Back regions, and arrange them neatly on 1 printable A4 sheet."
      icon={CreditCard}
      accentClass="bg-blue-50 text-[#2563EB]"
      onBack={onBack}
    >
      <input
        ref={fileRef}
        type="file"
        accept=".pdf,application/pdf,image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target?.files ?? null;
          if (files?.[0]) {
            void handleUpload(files);
          }
          if (e.target) {
            e.target.value = '';
          }
        }}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700">
              Card Auto-Crop Preset (For Next Upload)
            </label>
            <select
              value={activeType}
              onChange={(e) => setActiveType(e.target.value as GovCardType)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-[#2563EB]"
            >
              {CARD_TYPE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={cards.length >= 5}
            onClick={() => {
              if (!requireAuthForAction()) return;
              fileRef.current?.click();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-4 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            <FilePlus2 className="h-4 w-4" />
            <span>Add Card PDF / Photo ({cards.length}/5)</span>
          </button>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={showCutLines}
              onChange={(e) => setShowCutLines(e.target.checked)}
              className="rounded accent-[#2563EB]"
            />
            <span>Draw dotted scissor cut lines around every card</span>
          </label>

          {cards.length > 0 && (
            <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
              {cards.map((card, idx) => (
                <div key={card.id} className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-extrabold text-slate-800">
                      #{idx + 1} {card.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCards((prev) => prev.filter((c) => c.id !== card.id))}
                      className="rounded p-1 text-red-500 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={card.cardType}
                      onChange={(e) => {
                        const nextType = e.target.value as GovCardType;
                        const def = getDefaultGovCardCrops(nextType);
                        setCards((prev) =>
                          prev.map((c) =>
                            c.id === card.id
                              ? {
                                  ...c,
                                  cardType: nextType,
                                  frontCrop: def.frontCrop,
                                  backCrop: def.backCrop,
                                }
                              : c
                          )
                        );
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold outline-none"
                    >
                      {CARD_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-slate-600">
                      <input
                        type="checkbox"
                        checked={card.cleanBackground}
                        onChange={(e) =>
                          setCards((prev) =>
                            prev.map((c) =>
                              c.id === card.id ? { ...c, cleanBackground: e.target.checked } : c
                            )
                          )
                        }
                        className="rounded accent-[#2563EB]"
                      />
                      <span>Clean BG</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[10px] font-bold text-slate-600">
                    <div>
                      Front Trim Top/Bottom ({Math.round(card.frontCrop.top * 100)}%/{Math.round(card.frontCrop.bottom * 100)}%)
                      <input
                        type="range"
                        min={0}
                        max={45}
                        value={Math.round(card.frontCrop.top * 100)}
                        onChange={(e) => {
                          const v = Number(e.target.value) / 100;
                          setCards((prev) =>
                            prev.map((c) =>
                              c.id === card.id
                                ? { ...c, frontCrop: { ...c.frontCrop, top: v } }
                                : c
                            )
                          );
                        }}
                        className="w-full accent-[#2563EB]"
                      />
                    </div>
                    <div>
                      Back Trim Left/Right ({Math.round(card.backCrop.left * 100)}%/{Math.round(card.backCrop.right * 100)}%)
                      <input
                        type="range"
                        min={0}
                        max={60}
                        value={Math.round(card.backCrop.left * 100)}
                        onChange={(e) => {
                          const v = Number(e.target.value) / 100;
                          setCards((prev) =>
                            prev.map((c) =>
                              c.id === card.id
                                ? { ...c, backCrop: { ...c.backCrop, left: v } }
                                : c
                            )
                          );
                        }}
                        className="w-full accent-[#2563EB]"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="lg:col-span-7">
          <DocPreviewCard
            title={`300-DPI A4 Card Sheet (${cards.length} Front+Back Cards)`}
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
            emptyText="Upload 1 to 5 E-Shram, Ayushman, Voter ID, or Ration Card PDFs/images to print cleanly on 1 A4 sheet."
            onDownloadPdf={handleDownloadPdf}
            onDownloadJpg={handleDownloadJpg}
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>

      {lockedFile?.file && (
        <PdfPasswordModal
          fileName={lockedFile.file?.name || 'Protected Card.pdf'}
          incorrectPassword={lockedFile.incorrect}
          busy={lockedFile.busy}
          errorMessage={lockedFile.error}
          onCancel={() => setLockedFile(null)}
          onSubmit={async (pwd) => {
            if (!lockedFile?.file) return;
            const targetFile = lockedFile.file;
            setLockedFile((prev) => (prev ? { ...prev, busy: true, incorrect: false, error: null } : null));
            try {
              const { frontDataUrl, backDataUrl } = await extractGovCardFileAsImages(
                targetFile,
                pwd
              );
              const defaults = getDefaultGovCardCrops(activeType);
              setCards((prev) => [
                ...prev,
                {
                  id: `gov-${Date.now()}`,
                  label: (targetFile?.name || 'Card').replace(/\.[^.]+$/, ''),
                  cardType: activeType,
                  frontDataUrl,
                  backDataUrl,
                  frontCrop: defaults.frontCrop,
                  backCrop: defaults.backCrop,
                  cleanBackground: true,
                },
              ]);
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
