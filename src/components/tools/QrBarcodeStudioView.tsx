import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Barcode, QrCode, RefreshCw } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  buildUpiUri,
  canvasToBlob,
  createCanvas,
  generateQrDataUrl,
  releaseCanvasMemory,
  shareDocumentWhatsAppOrNative,
  UI_FONT_STACK,
  type GeneratedDocOutput,
} from '../../utils/pdfCanvasCore';
import {
  drawBarcodeToCanvas,
  generateBarcodeStickerSheetPdf,
  generateQrCardPdf,
} from '../../utils/superAppToolsPdf';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface QrBarcodeStudioViewProps {
  onBack: () => void;
}

type StudioTab = 'qr' | 'barcode';
type QrKind = 'url' | 'whatsapp' | 'wifi' | 'vcard' | 'upi';

const ACCENT_SWATCHES = ['#2563EB', '#0F766E', '#7C3AED', '#DC2626', '#0F172A'];

export const QrBarcodeStudioView: React.FC<QrBarcodeStudioViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [studioTab, setStudioTab] = useState<StudioTab>('qr');

  // QR Studio fields
  const [qrKind, setQrKind] = useState<QrKind>('upi');
  const [cardTitle, setCardTitle] = useState('SCAN & PAY VIA UPI');
  const [cardSubtitle, setCardSubtitle] = useState('Gear95 Digital Store • Instant Payment');
  const [accentColor, setAccentColor] = useState('#2563EB');

  const [urlValue, setUrlValue] = useState('https://gear95.vercel.app');
  const [waPhone, setWaPhone] = useState('919826012345');
  const [waMessage, setWaMessage] = useState('Hello! I want to inquire about your services.');
  const [wifiSsid, setWifiSsid] = useState('Gear95-Shop-WiFi');
  const [wifiPass, setWifiPass] = useState('Welcome@2026');
  const [wifiSecurity, setWifiSecurity] = useState<'WPA' | 'WEP' | 'nopass'>('WPA');
  const [vcName, setVcName] = useState('Saif Khan');
  const [vcOrg, setVcOrg] = useState('Gear95 Solutions');
  const [vcPhone, setVcPhone] = useState('+919826012345');
  const [vcEmail, setVcEmail] = useState('computersaif932@gmail.com');
  const [upiId, setUpiId] = useState('shopowner@upi');
  const [upiName, setUpiName] = useState('Sharma General Store');
  const [upiAmount, setUpiAmount] = useState<string>('');

  // Barcode Sheet fields
  const [productName, setProductName] = useState('Premium Cotton Kurta');
  const [skuCode, setSkuCode] = useState('G95-SKU-1042');
  const [priceText, setPriceText] = useState('MRP ₹499');
  const [perPage, setPerPage] = useState<24 | 40>(24);

  // Previews & exports
  const [liveQrPngUrl, setLiveQrPngUrl] = useState<string>('');
  const barcodeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [docOut, setDocOut] = useState<GeneratedDocOutput | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const seqRef = useRef(0);

  const qrPayload = useMemo(() => {
    if (qrKind === 'url') {
      return urlValue.trim() || 'https://gear95.vercel.app';
    }
    if (qrKind === 'whatsapp') {
      const digits = waPhone.replace(/\D/g, '') || '919826012345';
      return `https://wa.me/${digits}?text=${encodeURIComponent(waMessage.trim())}`;
    }
    if (qrKind === 'wifi') {
      const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');
      return `WIFI:T:${wifiSecurity};S:${esc(wifiSsid)};P:${esc(wifiSecurity === 'nopass' ? '' : wifiPass)};;`;
    }
    if (qrKind === 'vcard') {
      return [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${vcName.trim()}`,
        `ORG:${vcOrg.trim()}`,
        `TEL:${vcPhone.trim()}`,
        `EMAIL:${vcEmail.trim()}`,
        'END:VCARD',
      ].join('\n');
    }
    const amt = Number(upiAmount);
    return buildUpiUri(
      upiId || 'shop@upi',
      upiName || 'Merchant',
      Number.isFinite(amt) && amt > 0 ? amt : undefined,
      cardSubtitle
    );
  }, [
    cardSubtitle,
    qrKind,
    upiAmount,
    upiId,
    upiName,
    urlValue,
    vcEmail,
    vcName,
    vcOrg,
    vcPhone,
    waMessage,
    waPhone,
    wifiPass,
    wifiSecurity,
    wifiSsid,
  ]);

  // Live crisp small QR / Barcode preview
  useEffect(() => {
    let cancelled = false;
    if (studioTab === 'qr') {
      generateQrDataUrl(qrPayload, accentColor, 420)
        .then((u) => {
          if (!cancelled) setLiveQrPngUrl(u);
        })
        .catch(() => {});
    } else if (barcodeCanvasRef.current) {
      const canvas = barcodeCanvasRef.current;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#0F172A';
        ctx.textAlign = 'center';
        ctx.font = `800 18px ${UI_FONT_STACK}`;
        ctx.fillText(productName.slice(0, 26), canvas.width / 2, 28);
        drawBarcodeToCanvas(ctx, skuCode || 'GEAR95-001', 26, 42, canvas.width - 52, 92);
        ctx.fillStyle = '#334155';
        ctx.font = `700 16px ${UI_FONT_STACK}`;
        ctx.fillText(`${skuCode} • ${priceText}`, canvas.width / 2, 158);
        ctx.textAlign = 'left';
      }
    }
    return () => {
      cancelled = true;
    };
  }, [accentColor, productName, priceText, qrPayload, skuCode, studioTab]);

  const rebuildPdf = useCallback(async () => {
    const seq = ++seqRef.current;
    setBusy(true);
    setErrorMsg(null);
    try {
      const out =
        studioTab === 'qr'
          ? await generateQrCardPdf({
              title: cardTitle.trim() || 'SCAN QR CODE',
              subtitle: cardSubtitle.trim(),
              payload: qrPayload,
              accentColor,
            })
          : await generateBarcodeStickerSheetPdf({
              productName: productName.trim() || 'Product Item',
              skuCode: skuCode.trim() || 'GEAR95-001',
              priceText: priceText.trim() || 'MRP ₹0',
              perPage,
            });
      if (seq === seqRef.current) {
        setDocOut(out);
      }
    } catch (err) {
      if (seq === seqRef.current) {
        const msg = err instanceof Error ? err.message : 'Failed to build QR/Barcode PDF.';
        setErrorMsg(msg);
        void reportSystemError('QR & Barcode Studio', msg, err instanceof Error ? err.stack : undefined);
      }
    } finally {
      if (seq === seqRef.current) {
        setBusy(false);
      }
    }
  }, [
    accentColor,
    cardSubtitle,
    cardTitle,
    perPage,
    priceText,
    productName,
    qrPayload,
    skuCode,
    studioTab,
  ]);

  useEffect(() => {
    const t = window.setTimeout(() => void rebuildPdf(), 300);
    return () => window.clearTimeout(t);
  }, [rebuildPdf]);

  const handleDownloadQuickPng = async () => {
    try {
      if (studioTab === 'qr') {
        const qrHighRes = await generateQrDataUrl(qrPayload, accentColor, 1024);
        const res = await fetch(qrHighRes);
        const blob = await res.blob();
        await exportToolBlobSafely({
          toolName: 'QR & Barcode Studio',
          data: blob,
          fileName: `Gear95-QR-${qrKind}.png`,
          mimeType: 'image/png',
          source: 'converted',
          requireAuthForAction,
          consumeTrialOrRequirePro,
          onError: setErrorMsg,
        });
      } else {
        const { canvas, ctx } = createCanvas(900, 380, '#FFFFFF');
        try {
          ctx.fillStyle = '#0F172A';
          ctx.textAlign = 'center';
          ctx.font = `800 32px ${UI_FONT_STACK}`;
          ctx.fillText(productName.slice(0, 28), 450, 56);
          drawBarcodeToCanvas(ctx, skuCode || 'GEAR95-001', 64, 82, 772, 200);
          ctx.fillStyle = '#334155';
          ctx.font = `700 28px ${UI_FONT_STACK}`;
          ctx.fillText(`${skuCode} • ${priceText}`, 450, 330);
          ctx.textAlign = 'left';
          const blob = await canvasToBlob(canvas, 'image/png', 1);
          await exportToolBlobSafely({
            toolName: 'QR & Barcode Studio',
            data: blob,
            fileName: `Gear95-Barcode-${skuCode || 'SKU'}.png`,
            mimeType: 'image/png',
            source: 'converted',
            requireAuthForAction,
            consumeTrialOrRequirePro,
            onError: setErrorMsg,
          });
        } finally {
          releaseCanvasMemory(canvas);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to export sticker PNG.';
      setErrorMsg(msg);
      void reportSystemError('QR & Barcode Studio', msg, err instanceof Error ? err.stack : undefined);
    }
  };

  const handleDownloadPdf = async () => {
    if (!docOut) return;
    await exportToolPdfSafely({
      toolName: 'QR & Barcode Studio',
      pdfBytes: docOut.pdfBytes,
      fileName:
        studioTab === 'qr'
          ? `Gear95-QR-Standee-${qrKind}.pdf`
          : `Gear95-Barcode-${perPage}up-Sheet.pdf`,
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
      toolName: 'QR & Barcode Studio',
      data: docOut.jpgBlob,
      fileName:
        studioTab === 'qr'
          ? `Gear95-QR-Standee-${qrKind}.jpg`
          : `Gear95-Barcode-Sheet.jpg`,
      mimeType: 'image/jpeg',
      source: 'converted',
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleShare = async () => {
    const text =
      studioTab === 'qr'
        ? `${cardTitle}: Generated offline with Gear95 QR Studio (${qrKind.toUpperCase()})`
        : `${productName} (${skuCode} • ${priceText}) — ${perPage}-up A4 Barcode Sheet ready via Gear95`;
    await shareDocumentWhatsAppOrNative(
      'Gear95 QR & Barcode Studio',
      text,
      docOut?.jpgBlob,
      'Gear95-QR-Barcode.jpg'
    );
  };

  return (
    <ToolPageShell
      title="QR Code Studio & Product Barcode Generator"
      subtitle="Create branded UPI, WhatsApp, Wi-Fi, Contact vCard, and URL QR standees OR printable 24-up / 40-up Code-128B product barcode sheets."
      icon={QrCode}
      accentClass="bg-purple-50 text-purple-600"
      badgeText="100% Offline • Scannable Code-128B & High-Contrast QR"
      onBack={onBack}
    >
      {/* Switcher Tabs */}
      <div className="mx-auto mb-6 flex max-w-md rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs">
        <button
          type="button"
          onClick={() => setStudioTab('qr')}
          className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold transition-all ${
            studioTab === 'qr' ? 'bg-purple-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <QrCode className="h-4 w-4" />
          <span>QR Code Studio</span>
        </button>
        <button
          type="button"
          onClick={() => setStudioTab('barcode')}
          className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold transition-all ${
            studioTab === 'barcode'
              ? 'bg-purple-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Barcode className="h-4 w-4" />
          <span>Barcode Sticker Sheet</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-6">
          {studioTab === 'qr' ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div>
                <span className="mb-1.5 block text-xs font-extrabold text-slate-800">QR Type</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'upi', label: 'Shop UPI Pay' },
                    { id: 'whatsapp', label: 'WhatsApp Chat' },
                    { id: 'wifi', label: 'Wi-Fi Login' },
                    { id: 'vcard', label: 'Contact vCard' },
                    { id: 'url', label: 'Website / URL' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setQrKind(t.id as QrKind);
                        if (t.id === 'wifi') {
                          setCardTitle('FREE SHOP WI-FI');
                          setCardSubtitle(`Network: ${wifiSsid}`);
                        } else if (t.id === 'whatsapp') {
                          setCardTitle('CHAT ON WHATSAPP');
                          setCardSubtitle('Scan to message us directly');
                        } else if (t.id === 'upi') {
                          setCardTitle('SCAN & PAY VIA UPI');
                          setCardSubtitle(`${upiName} • Accept All UPI Apps`);
                        } else if (t.id === 'vcard') {
                          setCardTitle('SAVE MY CONTACT');
                          setCardSubtitle(`${vcName} • ${vcOrg}`);
                        } else {
                          setCardTitle('VISIT OUR WEBSITE');
                          setCardSubtitle(urlValue);
                        }
                      }}
                      className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                        qrKind === t.id
                          ? 'bg-purple-600 text-white shadow-xs'
                          : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-purple-300'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {qrKind === 'url' && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Website Link or Custom Text
                  </label>
                  <input
                    type="text"
                    value={urlValue}
                    onChange={(e) => setUrlValue(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                  />
                </div>
              )}

              {qrKind === 'whatsapp' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      WhatsApp Number (with 91)
                    </label>
                    <input
                      type="text"
                      value={waPhone}
                      onChange={(e) => setWaPhone(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Pre-filled Message
                    </label>
                    <input
                      type="text"
                      value={waMessage}
                      onChange={(e) => setWaMessage(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900"
                    />
                  </div>
                </div>
              )}

              {qrKind === 'wifi' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">Wi-Fi Name (SSID)</label>
                    <input
                      type="text"
                      value={wifiSsid}
                      onChange={(e) => setWifiSsid(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">Password</label>
                    <input
                      type="text"
                      value={wifiPass}
                      onChange={(e) => setWifiPass(e.target.value)}
                      disabled={wifiSecurity === 'nopass'}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900 disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">Security</label>
                    <select
                      value={wifiSecurity}
                      onChange={(e) => setWifiSecurity(e.target.value as 'WPA' | 'WEP' | 'nopass')}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-900"
                    >
                      <option value="WPA">WPA / WPA2</option>
                      <option value="WEP">WEP</option>
                      <option value="nopass">Open (No Password)</option>
                    </select>
                  </div>
                </div>
              )}

              {qrKind === 'vcard' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">Full Name</label>
                    <input
                      type="text"
                      value={vcName}
                      onChange={(e) => setVcName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">Shop / Company</label>
                    <input
                      type="text"
                      value={vcOrg}
                      onChange={(e) => setVcOrg(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">Mobile Number</label>
                    <input
                      type="text"
                      value={vcPhone}
                      onChange={(e) => setVcPhone(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">Email</label>
                    <input
                      type="email"
                      value={vcEmail}
                      onChange={(e) => setVcEmail(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                    />
                  </div>
                </div>
              )}

              {qrKind === 'upi' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">Merchant UPI ID</label>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="name@oksbi"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">Payee Name</label>
                    <input
                      type="text"
                      value={upiName}
                      onChange={(e) => setUpiName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">Fixed ₹ (Optional)</label>
                    <input
                      type="number"
                      min={0}
                      value={upiAmount}
                      onChange={(e) => setUpiAmount(e.target.value)}
                      placeholder="Any"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-slate-100 pt-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Standee Heading</label>
                  <input
                    type="text"
                    value={cardTitle}
                    onChange={(e) => setCardTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Sub-Heading</label>
                  <input
                    type="text"
                    value={cardSubtitle}
                    onChange={(e) => setCardSubtitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700">Brand Color:</span>
                  {ACCENT_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAccentColor(c)}
                      style={{ backgroundColor: c }}
                      aria-label={`Color ${c}`}
                      className={`h-6 w-6 rounded-full border-2 transition-transform ${
                        accentColor === c ? 'scale-110 border-slate-900' : 'border-white shadow-xs'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void handleDownloadQuickPng()}
                  className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
                >
                  Save Raw QR PNG
                </button>
              </div>

              {liveQrPngUrl && (
                <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                  <img
                    src={liveQrPngUrl}
                    alt="Live QR code preview"
                    className="h-24 w-24 rounded-xl border border-slate-200 bg-white p-1"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-extrabold text-slate-900">Instant Live QR Preview</div>
                    <p className="mt-1 truncate text-[11px] font-mono text-slate-500">{qrPayload}</p>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Product Name (Shown on top of every sticker)
                  </label>
                  <input
                    type="text"
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    SKU / Barcode Value (Code-128B)
                  </label>
                  <input
                    type="text"
                    value={skuCode}
                    onChange={(e) => setSkuCode(e.target.value)}
                    placeholder="G95-SKU-1042"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs font-extrabold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">MRP / Price Label</label>
                  <input
                    type="text"
                    value={priceText}
                    onChange={(e) => setPriceText(e.target.value)}
                    placeholder="MRP ₹499"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                  />
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-bold text-slate-700">
                  Stickers per A4 Sheet
                </span>
                <div className="flex gap-2">
                  {([24, 40] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setPerPage(cnt)}
                      className={`flex-1 rounded-xl py-2 text-xs font-extrabold ${
                        perPage === cnt
                          ? 'bg-purple-600 text-white shadow-xs'
                          : 'border border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      {cnt} Labels / A4 ({cnt === 24 ? '3×8 Medium' : '4×10 Compact'})
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-center">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-800">
                    Live Single-Label Code-128B Preview
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleDownloadQuickPng()}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Save Label PNG</span>
                  </button>
                </div>
                <canvas
                  ref={barcodeCanvasRef}
                  width={420}
                  height={176}
                  className="mx-auto max-w-full rounded-xl border border-slate-200 bg-white"
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="lg:col-span-6">
          <DocPreviewCard
            title={
              studioTab === 'qr'
                ? 'Live A4 Printable QR Standee Poster'
                : `Live A4 ${perPage}-Label Barcode Sticker Sheet`
            }
            previewUrls={docOut?.previewDataUrls ?? []}
            busy={busy}
            onRefreshPreview={() => void rebuildPdf()}
            onDownloadPdf={() => void handleDownloadPdf()}
            onDownloadJpg={() => void handleDownloadJpg()}
            onShareWhatsApp={() => void handleShare()}
            pdfLabel={studioTab === 'qr' ? 'Download QR Standee PDF' : 'Download Barcode Sheet PDF'}
            jpgLabel="Save Sheet JPG"
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
export default QrBarcodeStudioView;
