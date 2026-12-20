import React, { useEffect, useRef, useState } from 'react';
import { Eye, FileSpreadsheet, PenTool, Plus, Sigma } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { downloadBytes } from '../../utils/pdfWorker';
import { applyTargetKbToPdf } from '../../utils/pdfTools';
import { hapticNotify, hapticTap } from '../../utils/haptics';
import { reportSystemError } from '../../utils/systemErrorTracker';
import {
  colIndexToLetter,
  evaluateCellDisplay,
  exportSheetToCsvBlob,
  exportSheetsToXlsxBlob,
  normalizeGridShape,
  parseSpreadsheetFile,
  renderSpreadsheetToPdf,
  type SpreadsheetSheet,
} from '../../utils/ooxmlOffice';
import { DocPreviewCard } from './ToolPageShell';
import { OfficeEditorShell } from './OfficeEditorShell';

interface ExcelSheetEditorViewProps {
  onBack: () => void;
}

const STARTER_SHEETS: SpreadsheetSheet[] = [
  {
    name: 'GST Billing Ledger',
    cells: normalizeGridShape(
      [
        ['Item Name', 'Qty', 'Unit Rate', 'Amount (=B*C)', 'GST 18%', 'Grand Total'],
        ['Printer Cartridge', '2', '650', '=B2*C2', '=D2*0.18', '=D2+E2'],
        ['A4 75GSM Paper Rim', '5', '280', '=B3*C3', '=D3*0.18', '=D3+E3'],
        ['Lamination Pouch Box', '3', '320', '=B4*C4', '=D4*0.18', '=D4+E4'],
        ['TOTAL', '=SUM(B2:B4)', '', '=SUM(D2:D4)', '=SUM(E2:E4)', '=SUM(F2:F4)'],
      ],
      12,
      6
    ),
  },
];

export const ExcelSheetEditorView: React.FC<ExcelSheetEditorViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [history, setHistory] = useState<SpreadsheetSheet[][]>([STARTER_SHEETS]);
  const [histIdx, setHistIdx] = useState(0);
  const sheets = history[histIdx] || STARTER_SHEETS;

  const [activeIdx, setActiveIdx] = useState(0);
  const [focusedCell, setFocusedCell] = useState<{ r: number; c: number } | null>({ r: 1, c: 3 });
  const [zoom, setZoom] = useState(100);
  const [viewMode, setViewMode] = useState<'canvas' | 'pdf-preview'>('canvas');
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pdfOutput, setPdfOutput] = useState<
    Awaited<ReturnType<typeof renderSpreadsheetToPdf>> | null
  >(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const activeSheet = sheets[activeIdx] || sheets[0];

  const commitSheets = (updater: (prev: SpreadsheetSheet[]) => SpreadsheetSheet[]) => {
    const next = updater(sheets);
    setHistory((prev) => [...prev.slice(0, histIdx + 1), next].slice(-30));
    setHistIdx((i) => Math.min(29, i + 1));
  };

  const handleUploadFile = async (file?: File) => {
    if (!file) return;
    if (!requireAuthForAction()) return;
    setErr('');
    setBusy(true);
    try {
      const parsed = await parseSpreadsheetFile(file);
      setHistory([parsed]);
      setHistIdx(0);
      setActiveIdx(0);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unable to parse .xlsx / .csv file.';
      setErr(msg);
      void reportSystemError('Excel (.xlsx) Editor', msg, e instanceof Error ? e.stack : undefined);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!activeSheet) return;
    const t = setTimeout(() => {
      setBusy(true);
      renderSpreadsheetToPdf(activeSheet)
        .then((res) => setPdfOutput(res))
        .catch((e) => {
          const msg = e instanceof Error ? e.message : 'Failed to render sheet PDF preview.';
          setErr(msg);
          void reportSystemError('Excel (.xlsx) Editor', msg, e instanceof Error ? e.stack : undefined);
        })
        .finally(() => setBusy(false));
    }, 240);
    return () => clearTimeout(t);
  }, [activeSheet]);

  const updateCell = (r: number, c: number, value: string) => {
    commitSheets((prev) =>
      prev.map((s, idx) =>
        idx === activeIdx
          ? {
              ...s,
              cells: s.cells.map((row, rIdx) =>
                rIdx === r ? row.map((cell, cIdx) => (cIdx === c ? value : cell)) : row
              ),
            }
          : s
      )
    );
  };

  const addRow = () => {
    commitSheets((prev) =>
      prev.map((s, idx) => {
        if (idx !== activeIdx) return s;
        const colCount = s.cells[0]?.length || 6;
        return { ...s, cells: [...s.cells, Array(colCount).fill('')] };
      })
    );
  };

  const addCol = () => {
    commitSheets((prev) =>
      prev.map((s, idx) =>
        idx === activeIdx ? { ...s, cells: s.cells.map((r) => [...r, '']) } : s
      )
    );
  };

  const addSheet = () => {
    const newSheet: SpreadsheetSheet = {
      name: `Sheet${sheets.length + 1}`,
      cells: normalizeGridShape([['Column A', 'Column B', 'Column C']], 12, 6),
    };
    commitSheets((prev) => [...prev, newSheet]);
    setActiveIdx(sheets.length);
  };

  const insertAutoSum = () => {
    if (!focusedCell) return;
    const colLetter = colIndexToLetter(focusedCell.c);
    const endRow = Math.max(2, focusedCell.r);
    updateCell(focusedCell.r, focusedCell.c, `=SUM(${colLetter}2:${colLetter}${endRow})`);
  };

  const handleDownloadXlsx = async () => {
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    try {
      const blob = await exportSheetsToXlsxBlob(sheets);
      await downloadBytes(
        blob,
        'Gear95-Spreadsheet.xlsx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      hapticNotify('success');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to export .xlsx file.';
      setErr(msg);
      void reportSystemError('Excel (.xlsx) Editor', msg, e instanceof Error ? e.stack : undefined);
    }
  };

  const handleDownloadCsv = async () => {
    if (!activeSheet) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    try {
      const blob = exportSheetToCsvBlob(activeSheet);
      await downloadBytes(blob, `${activeSheet.name || 'sheet'}.csv`, 'text/csv;charset=utf-8');
      hapticNotify('success');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to export CSV.';
      setErr(msg);
      void reportSystemError('Excel (.xlsx) Editor', msg, e instanceof Error ? e.stack : undefined);
    }
  };

  const handleDownloadPdf = async () => {
    if (!pdfOutput) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    try {
      const finalPdf = await applyTargetKbToPdf(pdfOutput.pdfBytes, targetKb);
      await downloadBytes(finalPdf, `${activeSheet.name || 'sheet'}.pdf`, 'application/pdf');
      hapticNotify('success');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to export spreadsheet PDF.';
      setErr(msg);
      void reportSystemError('Excel (.xlsx) Editor', msg, e instanceof Error ? e.stack : undefined);
    }
  };

  const colCount = activeSheet.cells[0]?.length || 6;
  const focusedRaw =
    focusedCell && activeSheet.cells[focusedCell.r]?.[focusedCell.c] !== undefined
      ? activeSheet.cells[focusedCell.r][focusedCell.c]
      : '';

  return (
    <>
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
        className="hidden"
        onChange={(e) => {
          void handleUploadFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <OfficeEditorShell
        title={activeSheet.name || 'Gear95 Spreadsheet'}
        subtitleBadge="100% Offline Excel Studio • Formula Engine + Vector PDF"
        icon={FileSpreadsheet}
        iconAccentClass="bg-emerald-50 text-emerald-700"
        onBack={onBack}
        onOpenFile={() => {
          if (!requireAuthForAction()) return;
          fileRef.current?.click();
        }}
        openFileLabel="Open .XLSX/.CSV"
        primaryExportLabel="Export .XLSX"
        primaryExportClass="bg-emerald-600 hover:bg-emerald-700 text-white"
        onPrimaryExport={() => void handleDownloadXlsx()}
        secondaryExportLabel=".CSV"
        onSecondaryExport={() => void handleDownloadCsv()}
        onExportPdf={() => void handleDownloadPdf()}
        exportPdfLabel="Landscape PDF"
        busy={busy || !pdfOutput}
        error={err}
        zoom={zoom}
        onZoomChange={setZoom}
        canUndo={histIdx > 0}
        canRedo={histIdx < history.length - 1}
        onUndo={() => setHistIdx((i) => Math.max(0, i - 1))}
        onRedo={() => setHistIdx((i) => Math.min(history.length - 1, i + 1))}
        targetKb={targetKb}
        onTargetKbChange={setTargetKb}
        ribbon={
          <>
            <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
              {(['canvas', 'pdf-preview'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    viewMode === m
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300'
                  }`}
                >
                  {m === 'canvas' ? (
                    <>
                      <PenTool className="h-3 w-3" />
                      <span>Edit Grid</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3 w-3" />
                      <span>PDF Preview</span>
                    </>
                  )}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={addRow}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Row</span>
            </button>
            <button
              type="button"
              onClick={addCol}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Col</span>
            </button>
            <button
              type="button"
              onClick={addSheet}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Sheet</span>
            </button>
            <button
              type="button"
              onClick={insertAutoSum}
              disabled={!focusedCell}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40"
            >
              <Sigma className="h-3.5 w-3.5" />
              <span>Auto SUM</span>
            </button>
          </>
        }
      >
        {viewMode === 'pdf-preview' ? (
          <div className="mx-auto max-w-4xl">
            <DocPreviewCard
              title="Landscape Print PDF Preview"
              previewUrls={pdfOutput?.previewDataUrls || []}
              busy={busy}
              onDownloadPdf={() => void handleDownloadPdf()}
            />
          </div>
        ) : (
          <div className="mx-auto max-w-6xl space-y-3">
            {/* Formula Bar */}
            <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <span className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-extrabold text-white">
                {focusedCell
                  ? `${colIndexToLetter(focusedCell.c)}${focusedCell.r + 1}`
                  : 'A1'}
              </span>
              <span className="text-xs font-extrabold italic text-slate-400">fx</span>
              <input
                type="text"
                value={focusedRaw}
                onChange={(e) => {
                  if (!focusedCell) return;
                  updateCell(focusedCell.r, focusedCell.c, e.target.value);
                }}
                placeholder="Enter value or formula (=SUM(B2:B4), =B2*C2, =AVERAGE(C2:C4))..."
                className="flex-1 bg-transparent px-2 py-1 font-mono text-xs font-semibold text-slate-900 outline-none dark:text-white"
              />
            </div>

            {/* Crisp Spreadsheet Canvas */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
              <div className="overflow-x-auto">
                <table
                  className="w-full border-collapse"
                  style={{ fontSize: `${Math.max(10, Math.round((12 * zoom) / 100))}px` }}
                >
                  <thead>
                    <tr className="bg-slate-100 text-[11px] font-extrabold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <th className="w-10 border-b border-r border-slate-200 py-2 text-center">#</th>
                      {Array.from({ length: colCount }).map((_, cIdx) => (
                        <th
                          key={cIdx}
                          className="min-w-[125px] border-b border-r border-slate-200 py-2 text-center"
                        >
                          {colIndexToLetter(cIdx)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {activeSheet.cells.map((row, rIdx) => (
                      <tr key={rIdx} className={rIdx === 0 ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''}>
                        <td className="border-b border-r border-slate-200 bg-slate-50 text-center text-[11px] font-bold text-slate-500 dark:bg-slate-800/60">
                          {rIdx + 1}
                        </td>
                        {row.map((raw, cIdx) => {
                          const isFocused = focusedCell?.r === rIdx && focusedCell?.c === cIdx;
                          const display = isFocused
                            ? raw
                            : evaluateCellDisplay(raw, activeSheet.cells);
                          return (
                            <td
                              key={cIdx}
                              className={`border-b border-r border-slate-200 p-0 ${
                                isFocused ? 'ring-2 ring-inset ring-emerald-600' : ''
                              }`}
                            >
                              <input
                                type="text"
                                value={display}
                                onFocus={() => setFocusedCell({ r: rIdx, c: cIdx })}
                                onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                                className={`w-full bg-transparent px-2.5 py-2 outline-none ${
                                  rIdx === 0
                                    ? 'font-extrabold text-slate-900 dark:text-white'
                                    : 'font-medium text-slate-800 dark:text-slate-100'
                                }`}
                              />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Sheet Tabs Strip */}
              <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
                {sheets.map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveIdx(idx)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                      idx === activeIdx
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={addSheet}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Sheet</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </OfficeEditorShell>
    </>
  );
};
