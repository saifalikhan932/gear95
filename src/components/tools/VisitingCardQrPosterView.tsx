import React, { useEffect, useRef, useState } from 'react';
import { CreditCard, ImagePlus, QrCode } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { shareDocumentWhatsAppOrNative } from '../../utils/pdfCanvasCore';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import {
  generateShopUpiPosterPdf,
  generateVisitingCardSheetPdf,
} from '../../utils/businessToolsPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface VisitingCardQrPosterViewProps {
  onBack: () => void;
}

export const VisitingCardQrPosterView: React.FC<VisitingCardQrPosterViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [mode, setMode] = useState<'visiting-card' | 'upi-poster'>('visiting-card');

  // Visiting Card state
  const [businessName, setBusinessName] = useState('SHARMA DIGITAL STUDIO & CSC');
  const [services, setServices] = useState('PAN Card • Passport Print • Online Forms • Lamination');
  const [ownerName, setOwnerName] = useState('Vikram Sharma');
  const [roleTitle, setRoleTitle] = useState('Proprietor / Authorized CSC VLE');
  const [phone, setPhone] = useState('+91 98765 43210');
  const [emailOrWeb, setEmailOrWeb] = useState('sharma.csc@gmail.com');
  const [address, setAddress] = useState('Shop No. 12, Near Bus Stand Road');
  const [themeColor, setThemeColor] = useState('#2563EB');
  const [includeQr, setIncludeQr] = useState(true);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);

  // Shop UPI QR Poster state
  const [upiShopName, setUpiShopName] = useState('BALAJI KIRANA & GENERAL STORE');
  const [upiId, setUpiId] = useState('balajistore@okaxis');
  const [upiTagline, setUpiTagline] = useState('Scan & Pay Safely Using Any UPI App');
  const [fixedAmount, setFixedAmount] = useState<string>('');
  const [posterColor, setPosterColor] = useState('#2563EB');

  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<
    Awaited<ReturnType<typeof generateVisitingCardSheetPdf>> | null
  >(null);
  const logoRef = useRef<HTMLInputElement>(null);

  const rebuild = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res =
        mode === 'visiting-card'
          ? await generateVisitingCardSheetPdf({
              businessName,
              ownerName,
              roleTitle,
              phone,
              emailOrWeb,
              address,
              services,
              themeColor,
              includeQr,
              logoDataUrl: logoUrl,
            })
          : await generateShopUpiPosterPdf({
              shopName: upiShopName,
              upiId,
              tagline: upiTagline,
              fixedAmount: Number(fixedAmount) > 0 ? Number(fixedAmount) : undefined,
              themeColor: posterColor,
            });
      setOutput(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to build visiting card / UPI poster.';
      setErrorMsg(msg);
      void reportSystemError(
        'Visiting Card & UPI QR Poster',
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
    mode,
    businessName,
    services,
    ownerName,
    roleTitle,
    phone,
    emailOrWeb,
    address,
    themeColor,
    includeQr,
    logoUrl,
    upiShopName,
    upiId,
    upiTagline,
    fixedAmount,
    posterColor,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'Visiting Card & UPI QR Poster',
      pdfBytes: output.pdfBytes,
      fileName:
        mode === 'visiting-card'
          ? 'Visiting-Cards-10-per-A4.pdf'
          : `UPI-QR-Poster-${upiShopName.slice(0, 18)}.pdf`,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadJpg = async () => {
    if (!output) return;
    await exportToolBlobSafely({
      toolName: 'Visiting Card & UPI QR Poster',
      data: output.jpgBlob,
      fileName: mode === 'visiting-card' ? 'Visiting-Cards-10-per-A4.jpg' : 'UPI-QR-Poster.jpg',
      mimeType: 'image/jpeg',
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="Visiting Card (10/Page) & Shop UPI QR Poster Maker"
      subtitle="Print 10-per-page A4 visiting cards with cut crop lines, or design a crisp scannable Shop UPI Payment Standee poster."
      icon={mode === 'visiting-card' ? CreditCard : QrCode}
      accentClass="bg-indigo-50 text-indigo-600"
      onBack={onBack}
    >
      <input
        ref={logoRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && requireAuthForAction()) {
            const fr = new FileReader();
            fr.onload = () => setLogoUrl(String(fr.result || ''));
            fr.readAsDataURL(f);
          }
          e.target.value = '';
        }}
      />

      <div className="mb-5 flex justify-center">
        <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              setMode('visiting-card');
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
              mode === 'visiting-card' ? 'bg-[#2563EB] text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <CreditCard className="h-4 w-4" />
            <span>Visiting Cards (10/Page A4)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              setMode('upi-poster');
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
              mode === 'upi-poster' ? 'bg-[#2563EB] text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <QrCode className="h-4 w-4" />
            <span>Shop UPI QR Poster</span>
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          {mode === 'visiting-card' ? (
            <>
              <input
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Shop / Company Name"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none focus:border-[#2563EB]"
              />
              <input
                type="text"
                value={services}
                onChange={(e) => setServices(e.target.value)}
                placeholder="Services / Tagline"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Your Name"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
                />
                <input
                  type="text"
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  placeholder="Designation"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Mobile No"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
                />
                <input
                  type="text"
                  value={emailOrWeb}
                  onChange={(e) => setEmailOrWeb(e.target.value)}
                  placeholder="Email or Website"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
              </div>
              <textarea
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Shop Address"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => logoRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span>{logoUrl ? 'Change Photo/Logo' : 'Upload Logo/Photo'}</span>
                </button>
                <div className="flex items-center gap-1.5">
                  {['#2563EB', '#0D9488', '#9F1239', '#0F172A', '#6D28D9'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setThemeColor(c)}
                      style={{ backgroundColor: c }}
                      className={`h-6 w-6 rounded-full ${
                        themeColor === c ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                      }`}
                    />
                  ))}
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={includeQr}
                  onChange={(e) => setIncludeQr(e.target.checked)}
                  className="rounded accent-[#2563EB]"
                />
                <span>Print scannable Contact QR code on each card</span>
              </label>
            </>
          ) : (
            <>
              <input
                type="text"
                value={upiShopName}
                onChange={(e) => setUpiShopName(e.target.value)}
                placeholder="Merchant / Shop Name"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none focus:border-[#2563EB]"
              />
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Merchant UPI ID (VPA)
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="example@okaxis"
                  className="w-full rounded-xl border border-blue-200 bg-blue-50/40 px-3 py-2 text-sm font-extrabold text-[#2563EB] outline-none"
                />
              </div>
              <input
                type="text"
                value={upiTagline}
                onChange={(e) => setUpiTagline(e.target.value)}
                placeholder="Poster Subtitle"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
              />
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Optional Fixed Amount ₹ (Leave empty for Any Amount)
                </label>
                <input
                  type="number"
                  min={0}
                  value={fixedAmount}
                  onChange={(e) => setFixedAmount(e.target.value)}
                  placeholder="e.g. 50 or blank"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
                />
              </div>
              <div className="flex items-center gap-2 pt-1">
                <span className="text-xs font-bold text-slate-600">Poster Theme:</span>
                {['#2563EB', '#16A34A', '#6D28D9', '#0F172A', '#DC2626'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setPosterColor(c)}
                    style={{ backgroundColor: c }}
                    className={`h-6 w-6 rounded-full ${
                      posterColor === c ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                    }`}
                  />
                ))}
              </div>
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
              mode === 'visiting-card'
                ? '10-Per-Page Visiting Card Sheet (300 DPI A4)'
                : 'Printable Shop UPI QR Standee Poster'
            }
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
            onRefreshPreview={() => {
              if (!requireAuthForAction()) return;
              void rebuild();
            }}
            onDownloadPdf={handleDownloadPdf}
            onDownloadJpg={handleDownloadJpg}
            onShareWhatsApp={async () => {
              if (!output) return;
              if (!(await consumeTrialOrRequirePro())) return;
              try {
                await shareDocumentWhatsAppOrNative(
                  mode === 'visiting-card' ? businessName : `${upiShopName} UPI QR`,
                  mode === 'upi-poster' ? `Pay ${upiShopName} via UPI ID: ${upiId}` : `${businessName} - ${phone}`,
                  output.blob,
                  mode === 'visiting-card' ? 'Visiting-Cards.pdf' : 'UPI-QR-Poster.pdf'
                );
              } catch (err) {
                const msg = err instanceof Error ? err.message : 'Failed to share document.';
                setErrorMsg(msg);
                void reportSystemError(
                  'Visiting Card & UPI QR Poster',
                  msg,
                  err instanceof Error ? err.stack : undefined
                );
              }
            }}
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
