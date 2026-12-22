import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  LineChart,
  PieChart,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  evaluateCellDisplay,
  parseSpreadsheetFile,
  type SpreadsheetSheet,
} from '../../utils/ooxmlOffice';
import {
  canvasToBlob,
  confirmLargeFileOnMobile,
  createCanvas,
  drawRoundedRectPath,
  releaseCanvasMemory,
  shareDocumentWhatsAppOrNative,
  UI_FONT_STACK,
  type GeneratedDocOutput,
} from '../../utils/pdfCanvasCore';
import { generateChartReportPdf } from '../../utils/superAppToolsPdf';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface ExcelDataChartsViewProps {
  onBack: () => void;
}

const SAMPLE_SHEETS: SpreadsheetSheet[] = [
  {
    name: 'Monthly Sales',
    cells: [
      ['Month', 'Total Sales (INR)', 'Purchase Cost', 'Net Profit'],
      ['January', '128500', '84200', '44300'],
      ['February', '114000', '75400', '38600'],
      ['March', '149200', '96100', '53100'],
      ['April', '136800', '89000', '47800'],
      ['May', '162400', '104500', '57900'],
      ['June', '175900', '112000', '63900'],
    ],
  },
];

const CHART_PALETTE = ['#2563EB', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6', '#06B6D4', '#EF4444'];

function parseNumericCell(val: string): number | null {
  const cleaned = val.replace(/[₹$,\s%]/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export const ExcelDataChartsView: React.FC<ExcelDataChartsViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const liveChartCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [sheets, setSheets] = useState<SpreadsheetSheet[]>(SAMPLE_SHEETS);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [fileNameLabel, setFileNameLabel] = useState('Sample-Dukaan-Sales.xlsx');
  const [reportTitle, setReportTitle] = useState('Monthly Sales & Performance Report');
  const [labelColIdx, setLabelColIdx] = useState(0);
  const [valueColIdx, setValueColIdx] = useState(1);
  const [chartType, setChartType] = useState<'bar' | 'pie' | 'line'>('bar');

  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [docOut, setDocOut] = useState<GeneratedDocOutput | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const seqRef = useRef(0);

  const currentSheet = sheets[sheetIdx] || sheets[0];

  const { headers, items, stats } = useMemo(() => {
    const rawCells = currentSheet?.cells || [];
    const headerRow = (rawCells[0] || []).map((cell, idx) => {
      const evaluated = evaluateCellDisplay(cell, rawCells).trim();
      return evaluated || `Column ${idx + 1}`;
    });
    const maxCols = Math.max(1, headerRow.length);
    const safeLabelIdx = Math.max(0, Math.min(maxCols - 1, labelColIdx));
    const safeValueIdx = Math.max(0, Math.min(maxCols - 1, valueColIdx));

    const extracted: Array<{ label: string; value: number }> = [];
    for (let r = 1; r < rawCells.length; r++) {
      const row = rawCells[r];
      if (!row || row.every((c) => !String(c || '').trim())) continue;
      const lblRaw = evaluateCellDisplay(row[safeLabelIdx] ?? '', rawCells).trim();
      const valRaw = evaluateCellDisplay(row[safeValueIdx] ?? '', rawCells);
      const parsedVal = parseNumericCell(valRaw);
      if (parsedVal !== null) {
        extracted.push({
          label: lblRaw || `Row ${r}`,
          value: parsedVal,
        });
      }
    }

    const values = extracted.map((x) => x.value);
    const sum = values.reduce((a, b) => a + b, 0);
    const avg = values.length > 0 ? sum / values.length : 0;
    const min = values.length > 0 ? Math.min(...values) : 0;
    const max = values.length > 0 ? Math.max(...values) : 0;

    return {
      headers: headerRow,
      items: extracted,
      stats: { sum, avg, min, max, count: extracted.length },
    };
  }, [currentSheet, labelColIdx, valueColIdx]);

  // Draw live chart widget canvas
  useEffect(() => {
    const canvas = liveChartCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);

    if (items.length === 0) {
      ctx.fillStyle = '#64748B';
      ctx.textAlign = 'center';
      ctx.font = `700 16px ${UI_FONT_STACK}`;
      ctx.fillText('Select a numeric column to render auto-charts', w / 2, h / 2);
      ctx.textAlign = 'left';
      return;
    }

    const sliced = items.slice(0, 12);
    if (chartType === 'pie') {
      const pos = sliced.filter((x) => x.value > 0);
      const tot = pos.reduce((s, x) => s + x.value, 0) || 1;
      const cx = 140;
      const cy = h / 2;
      const rad = Math.min(100, h / 2 - 24);
      let angle = -Math.PI / 2;
      pos.forEach((item, idx) => {
        const sweep = (item.value / tot) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, rad, angle, angle + sweep);
        ctx.closePath();
        ctx.fillStyle = CHART_PALETTE[idx % CHART_PALETTE.length];
        ctx.fill();
        angle += sweep;
      });
      let ly = 36;
      pos.slice(0, 8).forEach((item, idx) => {
        ctx.fillStyle = CHART_PALETTE[idx % CHART_PALETTE.length];
        ctx.fillRect(280, ly - 11, 14, 14);
        ctx.fillStyle = '#0F172A';
        ctx.font = `700 13px ${UI_FONT_STACK}`;
        ctx.fillText(
          `${item.label.slice(0, 16)} (${((item.value / tot) * 100).toFixed(1)}%)`,
          302,
          ly
        );
        ly += 26;
      });
      return;
    }

    const padL = 44;
    const padR = 20;
    const padT = 28;
    const padB = 42;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const maxV = Math.max(1, ...sliced.map((i) => Math.abs(i.value)));

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, h - padB);
    ctx.lineTo(w - padR, h - padB);
    ctx.stroke();

    const slotW = plotW / Math.max(1, sliced.length);
    let prev: { x: number; y: number } | null = null;
    sliced.forEach((item, idx) => {
      const ratio = Math.max(0, item.value) / maxV;
      const barH = ratio * (plotH - 22);
      const bx = padL + idx * slotW + slotW * 0.16;
      const bw = Math.max(14, slotW * 0.68);
      const by = h - padB - barH;

      if (chartType === 'bar') {
        ctx.fillStyle = CHART_PALETTE[idx % CHART_PALETTE.length];
        drawRoundedRectPath(ctx, bx, by, bw, barH, 6);
        ctx.fill();
      } else {
        const px = bx + bw / 2;
        const py = by;
        if (prev) {
          ctx.strokeStyle = '#2563EB';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(px, py);
          ctx.stroke();
        }
        ctx.fillStyle = '#1D4ED8';
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fill();
        prev = { x: px, y: py };
      }

      ctx.fillStyle = '#475569';
      ctx.font = `700 11px ${UI_FONT_STACK}`;
      ctx.fillText(item.label.slice(0, 7), bx, h - 18);
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 10px ${UI_FONT_STACK}`;
      ctx.fillText(String(Math.round(item.value)), bx, Math.max(16, by - 6));
    });
  }, [chartType, items]);

  const rebuildPdf = useCallback(async () => {
    const seq = ++seqRef.current;
    setBusy(true);
    setErrorMsg(null);
    try {
      const out = await generateChartReportPdf({
        reportTitle: reportTitle.trim() || 'EXCEL / CSV DATA ANALYSIS REPORT',
        chartType,
        labelColName: headers[labelColIdx] || 'Category',
        valueColName: headers[valueColIdx] || 'Value',
        items,
        sum: stats.sum,
        avg: stats.avg,
        min: stats.min,
        max: stats.max,
      });
      if (seq === seqRef.current) {
        setDocOut(out);
      }
    } catch (err) {
      if (seq === seqRef.current) {
        const msg = err instanceof Error ? err.message : 'Failed to build chart analytics PDF.';
        setErrorMsg(msg);
        void reportSystemError('Excel & CSV Data Analyzer', msg, err instanceof Error ? err.stack : undefined);
      }
    } finally {
      if (seq === seqRef.current) {
        setBusy(false);
      }
    }
  }, [chartType, headers, items, labelColIdx, reportTitle, stats, valueColIdx]);

  useEffect(() => {
    const t = window.setTimeout(() => void rebuildPdf(), 300);
    return () => window.clearTimeout(t);
  }, [rebuildPdf]);

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!confirmLargeFileOnMobile(file)) return;
    setErrorMsg(null);
    try {
      const parsed = await parseSpreadsheetFile(file);
      if (!parsed.length) {
        throw new Error('No readable worksheet rows found in this file.');
      }
      setSheets(parsed);
      setSheetIdx(0);
      setFileNameLabel(file.name);
      setReportTitle(`${file.name.replace(/\.(xlsx|csv|xls)$/i, '')} Analysis`);

      // Auto-pick first string col and first numeric col
      const cells = parsed[0].cells;
      const sampleRow = cells[1] || [];
      let detectedNumCol = 1;
      for (let c = 0; c < sampleRow.length; c++) {
        if (parseNumericCell(evaluateCellDisplay(sampleRow[c] || '', cells)) !== null) {
          detectedNumCol = c;
          break;
        }
      }
      setLabelColIdx(0);
      setValueColIdx(Math.min((cells[0]?.length || 1) - 1, detectedNumCol));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to parse spreadsheet file.';
      setErrorMsg(msg);
      void reportSystemError('Excel & CSV Data Analyzer', msg, err instanceof Error ? err.stack : undefined);
    }
  };

  const handleDownloadChartPng = async () => {
    const srcCanvas = liveChartCanvasRef.current;
    if (!srcCanvas) return;
    const { canvas, ctx } = createCanvas(1120, 620, '#FFFFFF');
    try {
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 28px ${UI_FONT_STACK}`;
      ctx.fillText(reportTitle.slice(0, 48), 40, 48);
      ctx.drawImage(srcCanvas, 40, 72, 1040, 520);
      const blob = await canvasToBlob(canvas, 'image/png', 1);
      await exportToolBlobSafely({
        toolName: 'Excel & CSV Data Analyzer',
        data: blob,
        fileName: 'Gear95-Auto-Chart.png',
        mimeType: 'image/png',
        source: 'converted',
        requireAuthForAction,
        consumeTrialOrRequirePro,
        onError: setErrorMsg,
      });
    } finally {
      releaseCanvasMemory(canvas);
    }
  };

  const handleDownloadCsvSummary = async () => {
    const escapeCsv = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
    const rows = [
      [headers[labelColIdx] || 'Label', headers[valueColIdx] || 'Value'].map(escapeCsv).join(','),
      ...items.map((x) => [escapeCsv(x.label), String(x.value)].join(',')),
      `"TOTAL SUM","${stats.sum}"`,
      `"AVERAGE","${stats.avg.toFixed(2)}"`,
      `"MINIMUM","${stats.min}"`,
      `"MAXIMUM","${stats.max}"`,
    ].join('\n');
    const blob = new Blob([rows], { type: 'text/csv;charset=utf-8' });
    await exportToolBlobSafely({
      toolName: 'Excel & CSV Data Analyzer',
      data: blob,
      fileName: 'Gear95-Data-Summary.csv',
      mimeType: 'text/csv',
      source: 'converted',
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadPdf = async () => {
    if (!docOut) return;
    await exportToolPdfSafely({
      toolName: 'Excel & CSV Data Analyzer',
      pdfBytes: docOut.pdfBytes,
      fileName: 'Gear95-Excel-Data-Report.pdf',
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
      toolName: 'Excel & CSV Data Analyzer',
      data: docOut.jpgBlob,
      fileName: 'Gear95-Excel-Data-Report.jpg',
      mimeType: 'image/jpeg',
      source: 'converted',
      requireAuthForAction,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleShare = async () => {
    const msg = `${reportTitle}: ${stats.count} records • Sum: ${stats.sum.toLocaleString('en-IN')} • Avg: ${stats.avg.toFixed(1)} — Analyzed offline with Gear95`;
    await shareDocumentWhatsAppOrNative(
      'Gear95 Excel Data Analysis Report',
      msg,
      docOut?.jpgBlob,
      'Gear95-Chart-Report.jpg'
    );
  };

  return (
    <ToolPageShell
      title="Excel / CSV Data Analyzer & Auto-Charts"
      subtitle="Drop any .xlsx or .csv file to compute instant totals, averages, min/max KPIs, render Bar/Pie/Line charts offline, and export a 1-click PDF report."
      icon={FileSpreadsheet}
      accentClass="bg-emerald-50 text-emerald-600"
      badgeText="100% Offline • XLSX/CSV Parser • Instant Charts & PDF Report"
      onBack={onBack}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-6">
          {/* Upload Card */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => void handleFileUpload(e.target.files?.[0])}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Active Dataset
                </div>
                <div className="mt-0.5 text-sm font-extrabold text-slate-900">{fileNameLabel}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload .XLSX / .CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSheets(SAMPLE_SHEETS);
                    setSheetIdx(0);
                    setFileNameLabel('Sample-Dukaan-Sales.xlsx');
                    setReportTitle('Monthly Sales & Performance Report');
                    setLabelColIdx(0);
                    setValueColIdx(1);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  <span>Load Sample</span>
                </button>
              </div>
            </div>

            {sheets.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {sheets.map((sh, idx) => (
                  <button
                    key={sh.name + idx}
                    type="button"
                    onClick={() => setSheetIdx(idx)}
                    className={`rounded-xl px-3 py-1 text-xs font-bold ${
                      sheetIdx === idx
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    {sh.name}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-bold text-slate-700">Report Title</label>
                <input
                  type="text"
                  value={reportTitle}
                  onChange={(e) => setReportTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Category / Label Col</label>
                <select
                  value={labelColIdx}
                  onChange={(e) => setLabelColIdx(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-900"
                >
                  {headers.map((h, i) => (
                    <option key={i} value={i}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Numeric Value Col</label>
                <select
                  value={valueColIdx}
                  onChange={(e) => setValueColIdx(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-900"
                >
                  {headers.map((h, i) => (
                    <option key={i} value={i}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Chart Style</label>
                <div className="flex gap-1">
                  {[
                    { id: 'bar', icon: BarChart3, label: 'Bar' },
                    { id: 'pie', icon: PieChart, label: 'Pie' },
                    { id: 'line', icon: LineChart, label: 'Line' },
                  ].map((c) => {
                    const CIcon = c.icon;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setChartType(c.id as 'bar' | 'pie' | 'line')}
                        className={`flex flex-1 items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold ${
                          chartType === c.id
                            ? 'bg-emerald-600 text-white'
                            : 'border border-slate-200 bg-slate-50 text-slate-700'
                        }`}
                      >
                        <CIcon className="h-3.5 w-3.5" />
                        <span>{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Total Sum', val: stats.sum.toLocaleString('en-IN', { maximumFractionDigits: 2 }), cls: 'text-emerald-700' },
              { label: 'Average', val: stats.avg.toLocaleString('en-IN', { maximumFractionDigits: 2 }), cls: 'text-blue-700' },
              { label: 'Minimum', val: stats.min.toLocaleString('en-IN', { maximumFractionDigits: 2 }), cls: 'text-slate-800' },
              { label: 'Maximum', val: stats.max.toLocaleString('en-IN', { maximumFractionDigits: 2 }), cls: 'text-purple-700' },
            ].map((k) => (
              <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
                <div className="text-[11px] font-bold text-slate-500">{k.label}</div>
                <div className={`mt-0.5 truncate text-lg font-black ${k.cls}`}>{k.val}</div>
              </div>
            ))}
          </div>

          {/* Live Chart Widget */}
          <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-800">
                Interactive Auto-Chart ({items.length} Numeric Rows)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownloadChartPng()}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white"
                >
                  <Download className="h-3 w-3" />
                  <span>Chart PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadCsvSummary()}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-700"
                >
                  <span>Summary CSV</span>
                </button>
              </div>
            </div>
            <canvas
              ref={liveChartCanvasRef}
              width={560}
              height={280}
              className="w-full rounded-2xl border border-slate-100 bg-white"
            />
          </div>

          {errorMsg && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="lg:col-span-6">
          <DocPreviewCard
            title="Live 300-DPI Analytics Report PDF"
            previewUrls={docOut?.previewDataUrls ?? []}
            busy={busy}
            onRefreshPreview={() => void rebuildPdf()}
            onDownloadPdf={() => void handleDownloadPdf()}
            onDownloadJpg={() => void handleDownloadJpg()}
            onShareWhatsApp={() => void handleShare()}
            pdfLabel="Download Analytics PDF"
            jpgLabel="Save Report JPG"
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
export default ExcelDataChartsView;
