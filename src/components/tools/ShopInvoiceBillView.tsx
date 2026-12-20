import React, { useEffect, useState } from 'react';
import { Plus, ReceiptText, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { formatInr, shareDocumentWhatsAppOrNative } from '../../utils/pdfCanvasCore';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import { generateShopInvoicePdf, type InvoiceLineItem } from '../../utils/businessToolsPdf';
import { STAMP_COLORS, STAMP_PRESETS, type StampShape } from '../../utils/stampRenderer';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface ShopInvoiceBillViewProps {
  onBack: () => void;
}

export const ShopInvoiceBillView: React.FC<ShopInvoiceBillViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [shopName, setShopName] = useState('PATEL MOBILE & CSC CENTER');
  const [shopTagline, setShopTagline] = useState('Sales, Repair & Online Form Services');
  const [shopAddress, setShopAddress] = useState('Station Road, Near Main Chowk');
  const [shopPhone, setShopPhone] = useState('+91 98765 43210');
  const [isGstBill, setIsGstBill] = useState(true);
  const [shopGstin, setShopGstin] = useState('23AABCU9603R1ZM');
  const [invoiceNumber, setInvoiceNumber] = useState('INV-2026-101');
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toLocaleDateString('en-IN'));
  const [customerName, setCustomerName] = useState('Amit Kumar Sahu');
  const [customerPhone, setCustomerPhone] = useState('+91 98260 11223');
  const [customerAddress, setCustomerAddress] = useState('Civil Lines');
  const [upiId, setUpiId] = useState('patelshop@okaxis');
  const [discountAmount, setDiscountAmount] = useState(0);
  const [notes, setNotes] = useState('Goods once sold will be repaired under brand warranty only.');

  const [includeStamp, setIncludeStamp] = useState(true);
  const [stampShape, setStampShape] = useState<StampShape>('circle');
  const [stampText, setStampText] = useState('PAID');
  const [stampSubText, setStampSubText] = useState('PATEL CENTER');
  const [stampColor, setStampColor] = useState('#16A34A');

  const [items, setItems] = useState<InvoiceLineItem[]>([
    { id: '1', description: 'Wireless Keyboard & Mouse Combo', qty: 1, rate: 1200, gstPercent: 18 },
    { id: '2', description: 'A4 Printing & Lamination Service', qty: 10, rate: 25, gstPercent: 0 },
  ]);

  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<Awaited<ReturnType<typeof generateShopInvoicePdf>> | null>(
    null
  );

  const grandTotal = Math.max(
    0,
    items.reduce((s, it) => {
      const base = (Number(it.qty) || 0) * (Number(it.rate) || 0);
      const gst = isGstBill ? (base * (Number(it.gstPercent) || 0)) / 100 : 0;
      return s + base + gst;
    }, 0) - (Number(discountAmount) || 0)
  );

  const rebuild = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await generateShopInvoicePdf({
        shopName,
        shopTagline,
        shopAddress,
        shopPhone,
        shopGstin,
        isGstBill,
        invoiceNumber,
        invoiceDate,
        customerName,
        customerPhone,
        customerAddress,
        items,
        discountAmount,
        upiId,
        notes,
        includeStamp,
        stampText,
        stampSubText,
        stampShape,
        stampColor,
      });
      setOutput(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate shop invoice PDF.';
      setErrorMsg(msg);
      void reportSystemError('Shop Invoice & Bill', msg, err instanceof Error ? err.stack : undefined);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      void rebuild();
    }, 200);
    return () => clearTimeout(t);
  }, [
    shopName,
    shopTagline,
    shopAddress,
    shopPhone,
    shopGstin,
    isGstBill,
    invoiceNumber,
    invoiceDate,
    customerName,
    customerPhone,
    customerAddress,
    items,
    discountAmount,
    upiId,
    notes,
    includeStamp,
    stampText,
    stampSubText,
    stampShape,
    stampColor,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'Shop Invoice & Bill',
      pdfBytes: output.pdfBytes,
      fileName: `${invoiceNumber || 'Invoice'}-${customerName.slice(0, 15)}.pdf`,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadJpg = async () => {
    if (!output) return;
    await exportToolBlobSafely({
      toolName: 'Shop Invoice & Bill',
      data: output.jpgBlob,
      fileName: `${invoiceNumber || 'Invoice'}.jpg`,
      mimeType: 'image/jpeg',
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleWhatsAppShare = async () => {
    if (!output) return;
    if (!(await consumeTrialOrRequirePro())) return;
    try {
      const msg = `Bill from ${shopName}\nInvoice No: ${invoiceNumber}\nCustomer: ${customerName}\nTotal Amount: ${formatInr(
        grandTotal
      )}${upiId ? `\nPay via UPI: ${upiId}` : ''}\nGenerated cleanly with Gear95.`;
      await shareDocumentWhatsAppOrNative(
        `Invoice ${invoiceNumber}`,
        msg,
        output.pdfBytes.length ? output.blob : undefined,
        `${invoiceNumber}.pdf`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to share invoice.';
      setErrorMsg(msg);
      void reportSystemError('Shop Invoice & Bill', msg, err instanceof Error ? err.stack : undefined);
    }
  };

  return (
    <ToolPageShell
      title="1-Click Shop Invoice / Bill & Digital Stamp"
      subtitle="Generate GST or Non-GST bills with scannable UPI QR code, digital circular/rectangular stamp, and instant WhatsApp sharing."
      icon={ReceiptText}
      accentClass="bg-emerald-50 text-emerald-600"
      onBack={onBack}
    >
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <span className="text-xs font-extrabold uppercase tracking-wide text-slate-600">
              Bill Mode &amp; Shop Details
            </span>
            <div className="inline-flex rounded-xl border border-slate-200 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setIsGstBill(true)}
                className={`rounded-lg px-3 py-1 ${isGstBill ? 'bg-[#2563EB] text-white' : 'text-slate-600'}`}
              >
                GST Invoice
              </button>
              <button
                type="button"
                onClick={() => setIsGstBill(false)}
                className={`rounded-lg px-3 py-1 ${!isGstBill ? 'bg-[#2563EB] text-white' : 'text-slate-600'}`}
              >
                Non-GST Bill
              </button>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="Shop / Business Name"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none focus:border-[#2563EB]"
            />
            <input
              type="text"
              value={shopPhone}
              onChange={(e) => setShopPhone(e.target.value)}
              placeholder="Shop Phone"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
            />
            <input
              type="text"
              value={shopAddress}
              onChange={(e) => setShopAddress(e.target.value)}
              placeholder="Shop Address"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
            />
            {isGstBill ? (
              <input
                type="text"
                value={shopGstin}
                onChange={(e) => setShopGstin(e.target.value)}
                placeholder="Shop GSTIN Number"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold uppercase outline-none"
              />
            ) : (
              <input
                type="text"
                value={shopTagline}
                onChange={(e) => setShopTagline(e.target.value)}
                placeholder="Shop Tagline"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
              />
            )}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            <input
              type="text"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder="Invoice No"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
            />
            <input
              type="text"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              placeholder="Date"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
            />
            <input
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="Shop UPI ID (for QR)"
              className="rounded-xl border border-blue-200 bg-blue-50/40 px-3 py-2 text-xs font-bold text-[#2563EB] outline-none"
            />
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Customer Name"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
            />
            <input
              type="text"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="Customer Mobile"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
            />
            <input
              type="text"
              value={customerAddress}
              onChange={(e) => setCustomerAddress(e.target.value)}
              placeholder="Customer City/Address"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
            />
          </div>

          {/* Items Table */}
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-700">
                Bill Items (Total: {formatInr(grandTotal)})
              </span>
              <button
                type="button"
                onClick={() =>
                  setItems((arr) => [
                    ...arr,
                    { id: String(Date.now()), description: '', qty: 1, rate: 100, gstPercent: isGstBill ? 18 : 0 },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#2563EB]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Item</span>
              </button>
            </div>

            {items.map((it) => (
              <div key={it.id} className="grid grid-cols-12 items-center gap-1.5 rounded-xl bg-slate-50 p-2">
                <input
                  type="text"
                  value={it.description}
                  onChange={(e) =>
                    setItems((arr) =>
                      arr.map((x) => (x.id === it.id ? { ...x, description: e.target.value } : x))
                    )
                  }
                  placeholder="Item Name"
                  className="col-span-5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold outline-none"
                />
                <input
                  type="number"
                  min={1}
                  value={it.qty}
                  onChange={(e) =>
                    setItems((arr) =>
                      arr.map((x) => (x.id === it.id ? { ...x, qty: Number(e.target.value) } : x))
                    )
                  }
                  placeholder="Qty"
                  className="col-span-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold outline-none"
                />
                <input
                  type="number"
                  min={0}
                  value={it.rate}
                  onChange={(e) =>
                    setItems((arr) =>
                      arr.map((x) => (x.id === it.id ? { ...x, rate: Number(e.target.value) } : x))
                    )
                  }
                  placeholder="Rate"
                  className="col-span-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold outline-none"
                />
                {isGstBill ? (
                  <select
                    value={it.gstPercent}
                    onChange={(e) =>
                      setItems((arr) =>
                        arr.map((x) =>
                          x.id === it.id ? { ...x, gstPercent: Number(e.target.value) } : x
                        )
                      )
                    }
                    className="col-span-2 rounded-lg border border-slate-200 bg-white px-1 py-1.5 text-[11px] font-bold outline-none"
                  >
                    {[0, 5, 12, 18, 28].map((g) => (
                      <option key={g} value={g}>
                        {g}% GST
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="col-span-2 text-right text-xs font-bold text-slate-700">
                    {formatInr(it.qty * it.rate)}
                  </span>
                )}
                <button
                  type="button"
                  disabled={items.length <= 1}
                  onClick={() => setItems((arr) => arr.filter((x) => x.id !== it.id))}
                  className="col-span-1 flex justify-center text-slate-400 hover:text-red-600 disabled:opacity-30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-600">Discount ₹:</span>
                <input
                  type="number"
                  min={0}
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(Number(e.target.value))}
                  className="w-24 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold outline-none"
                />
              </div>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Footer Terms"
                className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-medium outline-none"
              />
            </div>
          </div>

          {/* Digital Shop Stamp Section */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-extrabold text-slate-800">
                <input
                  type="checkbox"
                  checked={includeStamp}
                  onChange={(e) => setIncludeStamp(e.target.checked)}
                  className="rounded accent-[#2563EB]"
                />
                <span>Include Digital Business Seal / Stamp on Bill</span>
              </label>
              {includeStamp && (
                <div className="flex gap-1">
                  {STAMP_PRESETS.slice(0, 3).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setStampText(p.label);
                        setStampColor(p.color);
                        setStampShape(p.shape);
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {includeStamp && (
              <div className="grid gap-2 sm:grid-cols-4">
                <input
                  type="text"
                  value={stampText}
                  onChange={(e) => setStampText(e.target.value)}
                  placeholder="Stamp Text (PAID)"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold uppercase outline-none"
                />
                <input
                  type="text"
                  value={stampSubText}
                  onChange={(e) => setStampSubText(e.target.value)}
                  placeholder="Shop Subtext"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold uppercase outline-none"
                />
                <select
                  value={stampShape}
                  onChange={(e) => setStampShape(e.target.value as StampShape)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold outline-none"
                >
                  <option value="circle">Circular Seal</option>
                  <option value="rect">Rectangular Stamp</option>
                </select>
                <div className="flex items-center gap-1.5 px-1">
                  {STAMP_COLORS.slice(0, 4).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setStampColor(c)}
                      style={{ backgroundColor: c }}
                      className={`h-5 w-5 rounded-full ${
                        stampColor === c ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-6 space-y-3">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}
          <DocPreviewCard
            title="Live Invoice Preview (With Scannable UPI QR & Stamp)"
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
            onRefreshPreview={() => {
              if (!requireAuthForAction()) return;
              void rebuild();
            }}
            onDownloadPdf={handleDownloadPdf}
            onDownloadJpg={handleDownloadJpg}
            onShareWhatsApp={handleWhatsAppShare}
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
