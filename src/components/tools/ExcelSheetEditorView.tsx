import React, { useEffect, useRef, useState } from 'react';
import { Download, FileSpreadsheet, FileUp, Plus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { downloadBytes } from '../../utils/pdfWorker';
import { applyTargetKbToPdf } from '../../utils/pdfTools';
import { hapticNotify, hapticTap } from '../../utils/haptics';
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
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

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
      10,
      6
    ),
  },
];

export const ExcelSheetEditorView: React.FC<ExcelSheetEditorViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [sheets, setSheets] = useState<SpreadsheetSheet[]>(STARTER_SHEETS);
  const [activeIdx, setActiveIdx] = useState(0);
  const [focusedCell, setFocusedCell] = useState<{ r: number; c: number } | null>({ r: 1, c: 3 });
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pdfOutput, setPdfOutput] = useState<
    Awaited<ReturnType<typeof renderSpreadsheetToPdf>> | null
  >(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const activeSheet = sheets[activeIdx] || sheets[0];

  const handleUploadFile = async (file?: File) => {
    if (!file) return;
    if (!requireAuthForAction()) return;
    setErr('');
    setBusy(true);
    try {
      const parsed = await parseSpreadsheetFile(file);
      setSheets(parsed);
      setActiveIdx(0);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to parse .xlsx / .csv file.');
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
        .catch(() => {})
        .finally(() => setBusy(false));
    }, 220);
    return () => clearTimeout(t);
  }, [activeSheet]);

  const updateCell = (r: number, c: number, value: string) => {
    setSheets((prev) =>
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
    setSheets((prev) =>
      prev.map((s, idx) => {
        if (idx !== activeIdx) return s;
        const colCount = s.cells[0]?.length || 6;
        return { ...s, cells: [...s.cells, Array(colCount).fill('')] };
      })
    );
  };

  const addCol = () => {
    setSheets((prev) =>
      prev.map((s, idx) =>
        idx === activeIdx ? { ...s, cells: s.cells.map((r) => [...r, '']) } : s
      )
    );
  };

  const addSheet = () => {
    const newSheet: SpreadsheetSheet = {
      name: `Sheet${sheets.length + 1}`,
      cells: normalizeGridShape([['Column A', 'Column B', 'Column C']], 10, 6),
    };
    setSheets((prev) => [...prev, newSheet]);
    setActiveIdx(sheets.length);
  };

  const handleDownloadXlsx = async () => {
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    const blob = await exportSheetsToXlsxBlob(sheets);
    await downloadBytes(
      blob,
      'Gear95-Spreadsheet.xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    hapticNotify('success');
  };

  const handleDownloadCsv = async () => {
    if (!activeSheet) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    const blob = exportSheetToCsvBlob(activeSheet);
    await downloadBytes(blob, `${activeSheet.name || 'sheet'}.csv`, 'text/csv;charset=utf-8');
    hapticNotify('success');
  };

  const handleDownloadPdf = async () => {
    if (!pdfOutput) return;
    if (!requireAuthForAction()) return;
    hapticTap('medium');
    if (!(await consumeTrialOrRequirePro())) return;
    const finalPdf = await applyTargetKbToPdf(pdfOutput.pdfBytes, targetKb);
    await downloadBytes(finalPdf, `${activeSheet.name || 'sheet'}.pdf`, 'application/pdf');
    hapticNotify('success');
  };

  const colCount = activeSheet.cells[0]?.length || 6;
  const focusedRaw =
    focusedCell && activeSheet.cells[focusedCell.r]?.[focusedCell.c] !== undefined
      ? activeSheet.cells[focusedCell.r][focusedCell.c]
      : '';

  return (
    <ToolPageShell
      title="Live Excel (.xlsx / .csv) Spreadsheet Editor"
      subtitle="Open and edit .xlsx or .csv sheets with live SUM / AVERAGE / MIN / MAX formula evaluation offline, then export to Excel, CSV, or Print PDF."
      icon={FileSpreadsheet}
      accentClass="bg-emerald-50 text-emerald-700"
      onBack={onBack}
    >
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

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              fileRef.current?.click();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
          >
            <FileUp className="h-4 w-4" />
            <span>Open .XLSX / .CSV</span>
          </button>
          <button
            type="button"
            onClick={addRow}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Row</span>
          </button>
          <button
            type="button"
            onClick={addCol}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Col</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleDownloadXlsx()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export .XLSX</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadCsv()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <span>.CSV</span>
          </button>
        </div>
      </div>

      {err && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
          {err}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm xl:col-span-7">
          {/* Formula bar */}
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <span className="rounded-md bg-white px-2 py-0.5 font-mono text-xs font-extrabold text-[#2563EB] shadow-2xs">
              {focusedCell ? `${colIndexToLetter(focusedCell.c)}${focusedCell.r + 1}` : 'A1'}
            </span>
            <span className="text-xs font-bold text-slate-400">fx</span>
            <input
              type="text"
              value={focusedRaw}
              onChange={(e) => {
                if (focusedCell) updateCell(focusedCell.r, focusedCell.c, e.target.value);
              }}
              placeholder="Enter value or formula like =SUM(B2:B4)"
              className="w-full bg-transparent font-mono text-xs font-semibold text-slate-800 outline-none"
            />
          </div>

          {/* Sheet tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {sheets.map((s, idx) => (
              <button
                key={`${s.name}-${idx}`}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`rounded-lg px-3 py-1 text-xs font-bold ${
                  idx === activeIdx
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {s.name}
              </button>
            ))}
            <button
              type="button"
              onClick={addSheet}
              className="rounded-lg border border-dashed border-slate-300 px-2.5 py-1 text-xs font-bold text-slate-500 hover:border-blue-400 hover:text-[#2563EB]"
            >
              + Sheet
            </button>
          </div>

          {/* Grid */}
          <div className="max-h-[430px] overflow-auto rounded-2xl border border-slate-200">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-100">
                <tr>
                  <th className="w-9 border border-slate-200 bg-slate-100 px-2 py-1.5 text-center font-bold text-slate-500">
                    #
                  </th>
                  {Array.from({ length: colCount }, (_, c) => (
                    <th
                      key={c}
                      className="min-w-[96px] border border-slate-200 px-2 py-1.5 text-center font-bold text-slate-600"
                    >
                      {colIndexToLetter(c)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {activeSheet.cells.map((row, rIdx) => (
                  <tr key={rIdx}>
                    <td className="border border-slate-200 bg-slate-50 px-2 py-1 text-center font-bold text-slate-400">
                      {rIdx + 1}
                    </td>
                    {row.map((cell, cIdx) => {
                      const isFocused = focusedCell?.r === rIdx && focusedCell?.c === cIdx;
                      const displayed = isFocused
                        ? cell
                        : evaluateCellDisplay(cell, activeSheet.cells);
                      return (
                        <td key={cIdx} className="border border-slate-200 p-0">
                          <input
                            type="text"
                            value={displayed}
                            onFocus={() => setFocusedCell({ r: rIdx, c: cIdx })}
                            onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                            className={`w-full px-2 py-1.5 outline-none ${
                              isFocused ? 'bg-blue-50 ring-2 ring-[#2563EB] ring-inset' : 'bg-white'
                            } ${rIdx === 0 ? 'font-bold text-slate-900' : 'text-slate-700'}`}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5">
          <DocPreviewCard
            title="Print-Ready Landscape Sheet Preview"
            previewUrls={pdfOutput?.previewDataUrls || []}
            busy={busy}
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
            onDownloadPdf={handleDownloadPdf}
            pdfLabel="Export .PDF"
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
