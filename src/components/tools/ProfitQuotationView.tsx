import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgePercent,
  FileText,
  Plus,
  PlusCircle,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  formatInr,
  shareDocumentWhatsAppOrNative,
  type GeneratedDocOutput,
} from '../../utils/pdfCanvasCore';
import {
  generateQuotationPdf,
  type QuotationLine,
} from '../../utils/superAppToolsPdf';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface ProfitQuotationViewProps {
  onBack: () => void;
}

const DEFAULT_LINES: QuotationLine[] = [
  { description: 'Office Printer Toner Cartridge (HP 88A)', qty: 4, unitPrice: 650, gstPct: 18 },
  { description: 'A4 JK Copier Paper Bundle (500 Sheets)', qty: 10, unitPrice: 285, gstPct: 12 },
  { description: 'Spiral Binding & Lamination Service Pack', qty: 1, unitPrice: 1200, gstPct: 18 },
];

export const ProfitQuotationView: React.FC<ProfitQuotationViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();

  // Live Profit / Margin Calculator state
  const [calcItemName, setCalcItemName] = useState('Wireless Thermal Label Printer');
  const [costPrice, setCostPrice] = useState<number>(2100);
  const [extraExpense, setExtraExpense] = useState<number>(120);
  const [sellingPrice, setSellingPrice] = useState<number>(2950);
  const [calcQty, setCalcQty] = useState<number>(2);
  const [calcGstPct, setCalcGstPct] = useState<number>(18);

  // Quotation state
  const [businessName, setBusinessName] = useState('Sharma Enterprises & Digital Solutions');
  const [businessPhone, setBusinessPhone] = useState('+91 98260-12345');
  const [businessAddress, setBusinessAddress] = useState('MP Nagar Zone-II, Bhopal, MP');
  const [quotationNo, setQuotationNo] = useState('QT-2026-104');
  const [quoteDate, setQuoteDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [validTill, setValidTill] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 15);
    return d.toISOString().slice(0, 10);
  });
  const [customerName, setCustomerName] = useState('Rohan Electronics Pvt Ltd');
  const [customerPhone, setCustomerPhone] = useState('+91 99811-45678');
  const [lines, setLines] = useState<QuotationLine[]>(DEFAULT_LINES);
  const [notes, setNotes] = useState(
    '50% advance with confirmed order. Delivery within 3 working days.'
  );

  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [docOut, setDocOut] = useState<GeneratedDocOutput | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const seqRef = useRef(0);

  const marginStats = useMemo(() => {
    const totalCost = Math.max(0, Number(costPrice) || 0) + Math.max(0, Number(extraExpense) || 0);
    const sell = Math.max(0, Number(sellingPrice) || 0);
    const qty = Math.max(1, Math.round(calcQty || 1));
    const profitUnit = sell - totalCost;
    const profitLot = profitUnit * qty;
    const marginPct = sell > 0 ? (profitUnit / sell) * 100 : 0;
    const markupPct = totalCost > 0 ? (profitUnit / totalCost) * 100 : 0;
    const gstPerUnit = (sell * (Number(calcGstPct) || 0)) / 100;
    const customerPriceInclGst = sell + gstPerUnit;

    return {
      totalCost,
      profitUnit,
      profitLot,
      marginPct,
      markupPct,
      gstPerUnit,
      customerPriceInclGst,
      qty,
    };
  }, [calcGstPct, calcQty, costPrice, extraExpense, sellingPrice]);

  const quoteTotals = useMemo(() => {
    let subTotal = 0;
    let totalTax = 0;
    lines.forEach((ln) => {
      const base = (Number(ln.qty) || 0) * (Number(ln.unitPrice) || 0);
      const gst = (base * (Number(ln.gstPct) || 0)) / 100;
      subTotal += base;
      totalTax += gst;
    });
    return { subTotal, totalTax, grandTotal: subTotal + totalTax };
  }, [lines]);

  const applyTargetMargin = (pct: number) => {
    const base = Math.max(0, Number(costPrice) || 0) + Math.max(0, Number(extraExpense) || 0);
    const nextSell = Math.round(base / Math.max(0.05, 1 - pct / 100));
    setSellingPrice(nextSell);
  };

  const handleAddCalculatedToQuote = () => {
    const desc = calcItemName.trim() || 'Business Item';
    setLines((prev) => [
      ...prev,
      {
        description: desc,
        qty: marginStats.qty,
        unitPrice: Math.max(0, Number(sellingPrice) || 0),
        gstPct: Number(calcGstPct) || 0,
      },
    ]);
  };

  const rebuildPreview = useCallback(async () => {
    const seq = ++seqRef.current;
    setBusy(true);
    setErrorMsg(null);
    try {
      const out = await generateQuotationPdf({
        businessName: businessName.trim() || 'Your Business',
        businessPhone: businessPhone.trim(),
        businessAddress: businessAddress.trim(),
        quotationNo: quotationNo.trim() || 'QT-001',
        quoteDate,
        validTill,
        customerName: customerName.trim() || 'Valued Client',
        customerPhone: customerPhone.trim(),
        lines,
        notes,
      });
      if (seq === seqRef.current) {
        setDocOut(out);
      }
    } catch (err) {
      if (seq === seqRef.current) {
        const msg = err instanceof Error ? err.message : 'Failed to generate quotation preview.';
        setErrorMsg(msg);
        void reportSystemError('Profit Calculator & Quotation Maker', msg, err instanceof Error ? err.stack : undefined);
      }
    } finally {
      if (seq === seqRef.current) {
        setBusy(false);
      }
    }
  }, [
    businessAddress,
    businessName,
    businessPhone,
    customerName,
    customerPhone,
    lines,
    notes,
    quotationNo,
    quoteDate,
    validTill,
  ]);

  useEffect(() => {
    const timer = window.setTimeout(() => void rebuildPreview(), 300);
    return () => window.clearTimeout(timer);
  }, [rebuildPreview]);

  const handleDownloadPdf = async () => {
    if (!docOut) return;
    await exportToolPdfSafely({
      toolName: 'Profit Calculator & Quotation Maker',
      pdfBytes: docOut.pdfBytes,
      fileName: `Gear95-Quotation-${quotationNo || '001'}.pdf`,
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
      toolName: 'Profit Calculator & Quotation Maker',
      data: docOut.jpgBlob,
      fileName: `Gear95-Quotation-${quotationNo || '001'}.jpg`,
      mimeType: 'image/jpeg',
      source: 'converted',
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleShare = async () => {
    const msg = `Quotation ${quotationNo} from ${businessName} for ${customerName}: ${lines.length} item(s), Grand Total ${formatInr(quoteTotals.grandTotal)} (Incl. GST). Valid till ${validTill}. — Gear95`;
    await shareDocumentWhatsAppOrNative(
      'Business Quotation PDF',
      msg,
      docOut?.jpgBlob,
      `Quotation-${quotationNo}.jpg`
    );
  };

  return (
    <ToolPageShell
      title="Business Profit Calculator & Quotation Maker"
      subtitle="Calculate exact profit, margin %, markup, and GST in real time — then push items straight into a crisp 300-DPI customer quotation PDF."
      icon={TrendingUp}
      accentClass="bg-teal-50 text-teal-600"
      badgeText="100% Offline • Margin + GST + A4 Estimate PDF"
      onBack={onBack}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-6">
          {/* Section 1: Profit & Margin Calculator */}
          <div className="rounded-3xl border border-teal-200 bg-gradient-to-br from-teal-50/80 via-white to-emerald-50/60 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BadgePercent className="h-5 w-5 text-teal-600" />
                <h2 className="text-sm font-extrabold text-slate-900">
                  Instant Margin & GST Calculator
                </h2>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                  marginStats.profitUnit >= 0
                    ? 'bg-emerald-600 text-white'
                    : 'bg-rose-600 text-white'
                }`}
              >
                {marginStats.profitUnit >= 0 ? 'PROFITABLE' : 'LOSS'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-teal-100 bg-white p-3">
                <div className="text-[11px] font-bold text-slate-500">Profit / Unit</div>
                <div
                  className={`mt-0.5 text-base font-black ${
                    marginStats.profitUnit >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {formatInr(marginStats.profitUnit)}
                </div>
              </div>
              <div className="rounded-2xl border border-teal-100 bg-white p-3">
                <div className="text-[11px] font-bold text-slate-500">Net Margin %</div>
                <div className="mt-0.5 text-base font-black text-slate-900">
                  {marginStats.marginPct.toFixed(1)}%
                </div>
              </div>
              <div className="rounded-2xl border border-teal-100 bg-white p-3">
                <div className="text-[11px] font-bold text-slate-500">Markup %</div>
                <div className="mt-0.5 text-base font-black text-indigo-600">
                  {marginStats.markupPct.toFixed(1)}%
                </div>
              </div>
              <div className="rounded-2xl border border-teal-100 bg-white p-3">
                <div className="text-[11px] font-bold text-slate-500">Lot Profit (×{marginStats.qty})</div>
                <div className="mt-0.5 text-base font-black text-teal-700">
                  {formatInr(marginStats.profitLot)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">Product / Service</label>
                <input
                  type="text"
                  value={calcItemName}
                  onChange={(e) => setCalcItemName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-teal-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Buy / Cost Price (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={costPrice}
                  onChange={(e) => setCostPrice(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-extrabold text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Packing / Shipping Cost (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={extraExpense}
                  onChange={(e) => setExtraExpense(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-extrabold text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Selling Rate Pre-GST (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-extrabold text-slate-900"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Qty</label>
                  <input
                    type="number"
                    min={1}
                    value={calcQty}
                    onChange={(e) => setCalcQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-sm font-extrabold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">GST %</label>
                  <select
                    value={calcGstPct}
                    onChange={(e) => setCalcGstPct(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs font-extrabold text-slate-900"
                  >
                    {[0, 5, 12, 18, 28].map((g) => (
                      <option key={g} value={g}>
                        {g}% GST
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap gap-1.5">
                {[15, 25, 35, 50].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => applyTargetMargin(m)}
                    className="rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-[11px] font-bold text-teal-700 hover:bg-teal-50"
                  >
                    Set {m}% Margin
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleAddCalculatedToQuote}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-teal-700"
              >
                <PlusCircle className="h-4 w-4" />
                <span>Add to Customer Quotation</span>
              </button>
            </div>
            <p className="text-[11px] font-semibold text-slate-600">
              Customer Price Incl. {calcGstPct}% GST:{' '}
              <strong className="text-slate-900">{formatInr(marginStats.customerPriceInclGst)}</strong>{' '}
              (GST Tax: {formatInr(marginStats.gstPerUnit)} / unit)
            </p>
          </div>

          {/* Section 2: Customer Quotation Builder */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-teal-600" />
              <h2 className="text-sm font-extrabold text-slate-900">Quotation / Estimate Details</h2>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">Your Shop / Company Name</label>
                <input
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Shop Phone</label>
                <input
                  type="text"
                  value={businessPhone}
                  onChange={(e) => setBusinessPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Shop Address</label>
                <input
                  type="text"
                  value={businessAddress}
                  onChange={(e) => setBusinessAddress(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Quotation No</label>
                <input
                  type="text"
                  value={quotationNo}
                  onChange={(e) => setQuotationNo(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Date</label>
                  <input
                    type="date"
                    value={quoteDate}
                    onChange={(e) => setQuoteDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Valid Till</label>
                  <input
                    type="date"
                    value={validTill}
                    onChange={(e) => setValidTill(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-semibold text-slate-900"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Customer Name</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Customer Phone</label>
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900"
                />
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-800">
                  Quoted Items ({lines.length}/15) • Total: {formatInr(quoteTotals.grandTotal)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setLines((prev) =>
                      prev.length >= 15
                        ? prev
                        : [
                            ...prev,
                            { description: 'New Service / Product', qty: 1, unitPrice: 500, gstPct: 18 },
                          ]
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Row</span>
                </button>
              </div>
              <div className="space-y-2">
                {lines.map((ln, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 items-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-2"
                  >
                    <input
                      type="text"
                      value={ln.description}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, description: e.target.value } : r))
                        )
                      }
                      placeholder="Item name"
                      className="col-span-5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold text-slate-900"
                    />
                    <input
                      type="number"
                      min={1}
                      value={ln.qty}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, qty: Math.max(1, Number(e.target.value) || 1) } : r
                          )
                        )
                      }
                      aria-label="Qty"
                      className="col-span-2 rounded-lg border border-slate-200 bg-white px-1.5 py-1.5 text-center text-xs font-extrabold text-slate-900"
                    />
                    <input
                      type="number"
                      min={0}
                      value={ln.unitPrice}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, unitPrice: Math.max(0, Number(e.target.value) || 0) } : r
                          )
                        )
                      }
                      aria-label="Rate"
                      className="col-span-2 rounded-lg border border-slate-200 bg-white px-1.5 py-1.5 text-center text-xs font-extrabold text-slate-900"
                    />
                    <select
                      value={ln.gstPct}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, gstPct: Number(e.target.value) } : r))
                        )
                      }
                      aria-label="GST %"
                      className="col-span-2 rounded-lg border border-slate-200 bg-white px-1 py-1.5 text-[11px] font-bold text-slate-900"
                    >
                      {[0, 5, 12, 18, 28].map((g) => (
                        <option key={g} value={g}>
                          {g}%
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setLines((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))
                      }
                      className="col-span-1 flex justify-center text-slate-400 hover:text-rose-600"
                      aria-label="Delete item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Terms / Payment Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-teal-500"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="lg:col-span-6">
          <DocPreviewCard
            title="Live 300-DPI Customer Quotation PDF"
            previewUrls={docOut?.previewDataUrls ?? []}
            busy={busy}
            onRefreshPreview={() => void rebuildPreview()}
            onDownloadPdf={() => void handleDownloadPdf()}
            onDownloadJpg={() => void handleDownloadJpg()}
            onShareWhatsApp={() => void handleShare()}
            pdfLabel="Download Quotation PDF"
            jpgLabel="Save Estimate JPG"
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
export default ProfitQuotationView;
