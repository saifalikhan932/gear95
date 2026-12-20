import React, { useEffect, useState } from 'react';
import { BadgeIndianRupee, Calculator, FileSpreadsheet } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { formatInr } from '../../utils/pdfCanvasCore';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolPdfSafely } from '../../utils/toolExportHelper';
import {
  calculateBankEmi,
  calculateVillageByaj,
  generateEmiSchedulePdf,
  generateSalarySlipPdf,
  generateVillageByajPdf,
} from '../../utils/businessToolsPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface EmiByajSalaryViewProps {
  onBack: () => void;
}

export const EmiByajSalaryView: React.FC<EmiByajSalaryViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [tab, setTab] = useState<'byaj' | 'emi' | 'salary'>('byaj');

  // Village Byaj state
  const [borrowerName, setBorrowerName] = useState('Ramesh Patel');
  const [lenderName, setLenderName] = useState('Kisan / Account Book');
  const [byajPrincipal, setByajPrincipal] = useState(50000);
  const [monthlyRatePer100, setMonthlyRatePer100] = useState(2);
  const [byajMonths, setByajMonths] = useState(8);
  const [byajDays, setByajDays] = useState(10);
  const [interestType, setInterestType] = useState<'simple' | 'compound-yearly'>('simple');
  const [startDate, setStartDate] = useState('01-01-2026');
  const [byajNotes, setByajNotes] = useState('हैंडनोट / आपसी लेनदेन हिसाब');

  // Bank EMI state
  const [applicantName, setApplicantName] = useState('Suresh Verma');
  const [loanTitle, setLoanTitle] = useState('Home / Personal Loan');
  const [emiPrincipal, setEmiPrincipal] = useState(500000);
  const [annualRate, setAnnualRate] = useState(9.5);
  const [tenureMonths, setTenureMonths] = useState(36);

  // Salary Slip state
  const [companyName, setCompanyName] = useState('APEX INDIA SERVICES PVT. LTD.');
  const [companyAddress, setCompanyAddress] = useState('MG Road, Indore (M.P.)');
  const [payMonth, setPayMonth] = useState('December 2026');
  const [employeeName, setEmployeeName] = useState('Ankit Tiwari');
  const [employeeId, setEmployeeId] = useState('EMP-104');
  const [designation, setDesignation] = useState('Senior Accountant');
  const [department, setDepartment] = useState('Finance');
  const [panOrUan, setPanOrUan] = useState('ABCDE1234F');
  const [bankAccount, setBankAccount] = useState('SBIN-XXXX-4589');
  const [paidDays, setPaidDays] = useState(30);
  const [basicPay, setBasicPay] = useState(22000);
  const [hra, setHra] = useState(8000);
  const [conveyance, setConveyance] = useState(2500);
  const [otherAllowances, setOtherAllowances] = useState(2500);
  const [pfDeduction, setPfDeduction] = useState(1800);
  const [professionalTax, setProfessionalTax] = useState(200);
  const [tdsOrAdvance, setTdsOrAdvance] = useState(0);

  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<Awaited<ReturnType<typeof generateVillageByajPdf>> | null>(
    null
  );

  const byajSummary = calculateVillageByaj({
    borrowerName,
    lenderName,
    principal: byajPrincipal,
    monthlyRatePer100,
    months: byajMonths,
    extraDays: byajDays,
    interestType,
    startDate,
    notes: byajNotes,
  });

  const emiSummary = calculateBankEmi(emiPrincipal, annualRate, tenureMonths);

  const rebuild = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res =
        tab === 'byaj'
          ? await generateVillageByajPdf({
              borrowerName,
              lenderName,
              principal: byajPrincipal,
              monthlyRatePer100,
              months: byajMonths,
              extraDays: byajDays,
              interestType,
              startDate,
              notes: byajNotes,
            })
          : tab === 'emi'
            ? await generateEmiSchedulePdf({
                applicantName,
                loanTitle,
                principal: emiPrincipal,
                annualRatePct: annualRate,
                tenureMonths,
              })
            : await generateSalarySlipPdf({
                companyName,
                companyAddress,
                payMonth,
                employeeName,
                employeeId,
                designation,
                department,
                panOrUan,
                bankAccount,
                paidDays,
                basicPay,
                hra,
                conveyance,
                otherAllowances,
                pfDeduction,
                professionalTax,
                tdsOrAdvance,
              });
      setOutput(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to build receipt/schedule PDF.';
      setErrorMsg(msg);
      void reportSystemError(
        'EMI, Village Byaj & Salary Slip',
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
    tab,
    borrowerName,
    lenderName,
    byajPrincipal,
    monthlyRatePer100,
    byajMonths,
    byajDays,
    interestType,
    startDate,
    byajNotes,
    applicantName,
    loanTitle,
    emiPrincipal,
    annualRate,
    tenureMonths,
    companyName,
    companyAddress,
    payMonth,
    employeeName,
    employeeId,
    designation,
    department,
    panOrUan,
    bankAccount,
    paidDays,
    basicPay,
    hra,
    conveyance,
    otherAllowances,
    pfDeduction,
    professionalTax,
    tdsOrAdvance,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownloadPdf = async () => {
    if (!output) return;
    const name =
      tab === 'byaj'
        ? `Village-Byaj-Receipt-${borrowerName.slice(0, 15)}.pdf`
        : tab === 'emi'
          ? `Loan-EMI-Schedule-${applicantName.slice(0, 15)}.pdf`
          : `Salary-Slip-${employeeName.slice(0, 15)}-${payMonth.replace(/\s+/g, '-')}.pdf`;
    await exportToolPdfSafely({
      toolName: 'EMI, Village Byaj & Salary Slip',
      pdfBytes: output.pdfBytes,
      fileName: name,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="Village Byaj (ब्याज), Bank EMI & Salary Slip Generator"
      subtitle="Calculate village interest (सैकड़ा ब्याज), Bank Loan EMI schedules, or monthly employee salary slips with printable A4 PDFs."
      icon={BadgeIndianRupee}
      accentClass="bg-emerald-50 text-emerald-600"
      onBack={onBack}
    >
      <div className="mb-5 flex flex-wrap justify-center gap-2">
        {[
          { id: 'byaj' as const, label: 'Village Interest (सैकड़ा ब्याज)', icon: BadgeIndianRupee },
          { id: 'emi' as const, label: 'Bank Loan EMI Schedule', icon: Calculator },
          { id: 'salary' as const, label: 'Employee Salary Slip', icon: FileSpreadsheet },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              setTab(item.id);
            }}
            className={`inline-flex items-center gap-1.5 rounded-2xl border px-4 py-2 text-xs font-extrabold transition-all ${
              tab === item.id
                ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-sm'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <item.icon className="h-4 w-4" />
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          {tab === 'byaj' && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={borrowerName}
                  onChange={(e) => setBorrowerName(e.target.value)}
                  placeholder="Borrower (लेनदार)"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
                />
                <input
                  type="text"
                  value={lenderName}
                  onChange={(e) => setLenderName(e.target.value)}
                  placeholder="Lender (साहूकार)"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    मूलधन / Principal ₹
                  </label>
                  <input
                    type="number"
                    value={byajPrincipal}
                    onChange={(e) => setByajPrincipal(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-extrabold outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    दर ₹ प्रति सैकड़ा / माह
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    value={monthlyRatePer100}
                    onChange={(e) => setMonthlyRatePer100(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-extrabold outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">Months</label>
                  <input
                    type="number"
                    min={0}
                    value={byajMonths}
                    onChange={(e) => setByajMonths(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">Extra Days</label>
                  <input
                    type="number"
                    min={0}
                    max={29}
                    value={byajDays}
                    onChange={(e) => setByajDays(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">Start Date</label>
                  <input
                    type="text"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'simple' as const, label: 'साधारण ब्याज (Simple)' },
                  { id: 'compound-yearly' as const, label: 'चक्रवृद्धि (Compound Yearly)' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setInterestType(opt.id)}
                    className={`rounded-xl border py-2 text-xs font-bold ${
                      interestType === opt.id
                        ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-2xl bg-blue-50 p-3 text-xs">
                <div>
                  <div className="text-slate-600">कुल ब्याज (Interest)</div>
                  <div className="text-base font-extrabold text-[#2563EB]">
                    {formatInr(byajSummary.totalInterest)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-600">कुल देय (Total Payable)</div>
                  <div className="text-base font-extrabold text-emerald-700">
                    {formatInr(byajSummary.totalPayable)}
                  </div>
                </div>
              </div>
              <input
                type="text"
                value={byajNotes}
                onChange={(e) => setByajNotes(e.target.value)}
                placeholder="Note"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none"
              />
            </>
          )}

          {tab === 'emi' && (
            <>
              <input
                type="text"
                value={applicantName}
                onChange={(e) => setApplicantName(e.target.value)}
                placeholder="Applicant Name"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
              />
              <input
                type="text"
                value={loanTitle}
                onChange={(e) => setLoanTitle(e.target.value)}
                placeholder="Loan Purpose (Car / Home / Personal)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
              />
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">Loan Amount ₹</label>
                  <input
                    type="number"
                    value={emiPrincipal}
                    onChange={(e) => setEmiPrincipal(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">Rate (% p.a.)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={annualRate}
                    onChange={(e) => setAnnualRate(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">Months</label>
                  <input
                    type="number"
                    min={1}
                    max={360}
                    value={tenureMonths}
                    onChange={(e) => setTenureMonths(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-bold outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-2xl bg-blue-50 p-3 text-xs">
                <div>
                  <div className="text-slate-600">Monthly EMI</div>
                  <div className="text-base font-extrabold text-[#2563EB]">
                    {formatInr(emiSummary.emi)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-600">Total Interest</div>
                  <div className="text-base font-extrabold text-amber-700">
                    {formatInr(emiSummary.totalInterest)}
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'salary' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Company Name"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
                />
                <input
                  type="text"
                  value={payMonth}
                  onChange={(e) => setPayMonth(e.target.value)}
                  placeholder="Pay Month & Year"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
                />
                <input
                  type="text"
                  value={employeeName}
                  onChange={(e) => setEmployeeName(e.target.value)}
                  placeholder="Employee Name"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
                />
                <input
                  type="text"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="Designation"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
                <input
                  type="text"
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  placeholder="Employee ID"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
                <input
                  type="text"
                  value={panOrUan}
                  onChange={(e) => setPanOrUan(e.target.value)}
                  placeholder="PAN / UAN"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold uppercase outline-none"
                />
              </div>
              <input
                type="text"
                value={companyAddress}
                onChange={(e) => setCompanyAddress(e.target.value)}
                placeholder="Company City / Address"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="Department"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
                <input
                  type="text"
                  value={bankAccount}
                  onChange={(e) => setBankAccount(e.target.value)}
                  placeholder="Bank A/c No"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] font-bold text-slate-600">
                <label>
                  Basic Pay ₹
                  <input
                    type="number"
                    value={basicPay}
                    onChange={(e) => setBasicPay(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none"
                  />
                </label>
                <label>
                  HRA ₹
                  <input
                    type="number"
                    value={hra}
                    onChange={(e) => setHra(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none"
                  />
                </label>
                <label>
                  Conveyance ₹
                  <input
                    type="number"
                    value={conveyance}
                    onChange={(e) => setConveyance(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none"
                  />
                </label>
                <label>
                  Other Allow. ₹
                  <input
                    type="number"
                    value={otherAllowances}
                    onChange={(e) => setOtherAllowances(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none"
                  />
                </label>
                <label>
                  EPF Deduction ₹
                  <input
                    type="number"
                    value={pfDeduction}
                    onChange={(e) => setPfDeduction(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-900 outline-none"
                  />
                </label>
                <label>
                  Prof. Tax / TDS ₹
                  <div className="mt-1 flex gap-1">
                    <input
                      type="number"
                      value={professionalTax}
                      onChange={(e) => setProfessionalTax(Number(e.target.value))}
                      className="w-1/2 rounded-xl border border-slate-200 px-2 py-1.5 text-xs font-bold text-slate-900 outline-none"
                    />
                    <input
                      type="number"
                      value={tdsOrAdvance}
                      onChange={(e) => setTdsOrAdvance(Number(e.target.value))}
                      className="w-1/2 rounded-xl border border-slate-200 px-2 py-1.5 text-xs font-bold text-slate-900 outline-none"
                    />
                  </div>
                </label>
              </div>
              <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                <span>Paid Days:</span>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={paidDays}
                  onChange={(e) => setPaidDays(Number(e.target.value))}
                  className="w-20 rounded-xl border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-900 outline-none"
                />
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
              tab === 'byaj'
                ? 'Printable Interest (ब्याज) Receipt'
                : tab === 'emi'
                  ? 'Printable Loan Repayment Schedule'
                  : 'Printable Employee Salary Slip'
            }
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
            onRefreshPreview={() => {
              if (!requireAuthForAction()) return;
              void rebuild();
            }}
            onDownloadPdf={handleDownloadPdf}
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
