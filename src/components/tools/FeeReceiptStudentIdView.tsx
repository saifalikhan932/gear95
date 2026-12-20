import React, { useEffect, useRef, useState } from 'react';
import { IdCard, ImagePlus, Receipt } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolBlobSafely, exportToolPdfSafely } from '../../utils/toolExportHelper';
import {
  generateFeeReceiptPdf,
  generateStudentIdCardPdf,
} from '../../utils/businessToolsPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface FeeReceiptStudentIdViewProps {
  onBack: () => void;
}

export const FeeReceiptStudentIdView: React.FC<FeeReceiptStudentIdViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [tab, setTab] = useState<'fee' | 'idcard'>('fee');

  // Fee Receipt state
  const [instituteName, setInstituteName] = useState('VIDYA MANDIR COACHING & ACADEMY');
  const [instituteSub, setInstituteSub] = useState('Main Campus • Authorized Fee Receipt');
  const [receiptNo, setReceiptNo] = useState('FEE-2026-089');
  const [receiptDate, setReceiptDate] = useState(() => new Date().toLocaleDateString('en-IN'));
  const [studentName, setStudentName] = useState('Aarav Singh');
  const [fatherName, setFatherName] = useState('Mahendra Singh');
  const [classOrBatch, setClassOrBatch] = useState('Class 12th Maths / JEE Batch');
  const [rollNo, setRollNo] = useState('VM-204');
  const [tuitionFee, setTuitionFee] = useState(2500);
  const [examOrLabFee, setExamOrLabFee] = useState(300);
  const [transportOrOtherFee, setTransportOrOtherFee] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [paymentMode, setPaymentMode] = useState<'UPI' | 'Cash' | 'Card' | 'Bank Transfer'>('UPI');
  const [feePeriod, setFeePeriod] = useState('Quarter 3 / Monthly Tuition');

  // Student / Gym ID Card state
  const [orgName, setOrgName] = useState('IRON FITNESS GYM / SCHOLARS ACADEMY');
  const [cardRoleLabel, setCardRoleLabel] = useState('STUDENT / MEMBER ID CARD');
  const [fullName, setFullName] = useState('Rohan Verma');
  const [idNumber, setIdNumber] = useState('ID-2026-118');
  const [classOrPlan, setClassOrPlan] = useState('Annual Gold Plan / Batch A');
  const [phone, setPhone] = useState('+91 98765 00112');
  const [dobOrJoined, setDobOrJoined] = useState('15-08-2004');
  const [bloodGroup, setBloodGroup] = useState('B+');
  const [address, setAddress] = useState('Sector 4, City Center');
  const [validTill, setValidTill] = useState('Mar 2027');
  const [themeColor, setThemeColor] = useState('#2563EB');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);

  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<Awaited<ReturnType<typeof generateFeeReceiptPdf>> | null>(
    null
  );
  const photoRef = useRef<HTMLInputElement>(null);

  const rebuild = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res =
        tab === 'fee'
          ? await generateFeeReceiptPdf({
              instituteName,
              instituteSub,
              receiptNo,
              receiptDate,
              studentName,
              fatherName,
              classOrBatch,
              rollNo,
              tuitionFee,
              examOrLabFee,
              transportOrOtherFee,
              discount,
              paymentMode,
              feePeriod,
            })
          : await generateStudentIdCardPdf({
              organizationName: orgName,
              cardRoleLabel,
              fullName,
              idNumber,
              classOrPlan,
              phone,
              dobOrJoined,
              bloodGroup,
              address,
              validTill,
              themeColor,
              photoDataUrl,
            });
      setOutput(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to build receipt or ID card PDF.';
      setErrorMsg(msg);
      void reportSystemError(
        'Fee Receipt & Student ID',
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
    instituteName,
    instituteSub,
    receiptNo,
    receiptDate,
    studentName,
    fatherName,
    classOrBatch,
    rollNo,
    tuitionFee,
    examOrLabFee,
    transportOrOtherFee,
    discount,
    paymentMode,
    feePeriod,
    orgName,
    cardRoleLabel,
    fullName,
    idNumber,
    classOrPlan,
    phone,
    dobOrJoined,
    bloodGroup,
    address,
    validTill,
    themeColor,
    photoDataUrl,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'Fee Receipt & Student ID',
      pdfBytes: output.pdfBytes,
      fileName:
        tab === 'fee'
          ? `Fee-Receipt-${studentName.slice(0, 15)}.pdf`
          : `ID-Card-${fullName.slice(0, 15)}.pdf`,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  const handleDownloadJpg = async () => {
    if (!output) return;
    await exportToolBlobSafely({
      toolName: 'Fee Receipt & Student ID',
      data: output.jpgBlob,
      fileName: tab === 'fee' ? 'Fee-Receipt.jpg' : `ID-Card-${fullName.slice(0, 15)}.jpg`,
      mimeType: 'image/jpeg',
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="School / Tuition Fee Receipt & Student ID Card"
      subtitle="Generate dual Student+Office copy Fee Receipts on one A4 sheet or printable Student & Gym ID cards with verification QR."
      icon={tab === 'fee' ? Receipt : IdCard}
      accentClass="bg-sky-50 text-sky-600"
      onBack={onBack}
    >
      <input
        ref={photoRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && requireAuthForAction()) {
            const fr = new FileReader();
            fr.onload = () => setPhotoDataUrl(String(fr.result || ''));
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
              setTab('fee');
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
              tab === 'fee' ? 'bg-[#2563EB] text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Receipt className="h-4 w-4" />
            <span>Fee Receipt (2-Copy A4)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!requireAuthForAction()) return;
              setTab('idcard');
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
              tab === 'idcard' ? 'bg-[#2563EB] text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <IdCard className="h-4 w-4" />
            <span>Student / Gym ID Card</span>
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          {tab === 'fee' ? (
            <>
              <input
                type="text"
                value={instituteName}
                onChange={(e) => setInstituteName(e.target.value)}
                placeholder="School / Coaching Name"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={instituteSub}
                  onChange={(e) => setInstituteSub(e.target.value)}
                  placeholder="Subheader"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
                <input
                  type="text"
                  value={receiptNo}
                  onChange={(e) => setReceiptNo(e.target.value)}
                  placeholder="Receipt No"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
                />
                <input
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Student Name"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
                />
                <input
                  type="text"
                  value={fatherName}
                  onChange={(e) => setFatherName(e.target.value)}
                  placeholder="Father Name"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
                <input
                  type="text"
                  value={classOrBatch}
                  onChange={(e) => setClassOrBatch(e.target.value)}
                  placeholder="Class / Batch"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
                <input
                  type="text"
                  value={rollNo}
                  onChange={(e) => setRollNo(e.target.value)}
                  placeholder="Roll No"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
                <input
                  type="text"
                  value={feePeriod}
                  onChange={(e) => setFeePeriod(e.target.value)}
                  placeholder="Fee Period / Month"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
                <input
                  type="text"
                  value={receiptDate}
                  onChange={(e) => setReceiptDate(e.target.value)}
                  placeholder="Date"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px] font-bold text-slate-600">
                <label>
                  Tuition Fee ₹
                  <input
                    type="number"
                    value={tuitionFee}
                    onChange={(e) => setTuitionFee(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-900"
                  />
                </label>
                <label>
                  Exam / Lab Fee ₹
                  <input
                    type="number"
                    value={examOrLabFee}
                    onChange={(e) => setExamOrLabFee(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-900"
                  />
                </label>
                <label>
                  Transport / Other ₹
                  <input
                    type="number"
                    value={transportOrOtherFee}
                    onChange={(e) => setTransportOrOtherFee(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-900"
                  />
                </label>
                <label>
                  Discount ₹
                  <input
                    type="number"
                    value={discount}
                    onChange={(e) => setDiscount(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-900"
                  />
                </label>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-bold text-slate-600">Payment Mode:</span>
                <select
                  value={paymentMode}
                  onChange={(e) =>
                    setPaymentMode(e.target.value as 'UPI' | 'Cash' | 'Card' | 'Bank Transfer')
                  }
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold"
                >
                  {['UPI', 'Cash', 'Card', 'Bank Transfer'].map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => photoRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-[#1D4ED8]"
              >
                <ImagePlus className="h-4 w-4" />
                <span>{photoDataUrl ? 'Change Student/Member Photo' : 'Upload Passport Photo'}</span>
              </button>
              <input
                type="text"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="School / Coaching / Gym Name"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={cardRoleLabel}
                  onChange={(e) => setCardRoleLabel(e.target.value)}
                  placeholder="Card Title (ID CARD)"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
                />
                <input
                  type="text"
                  value={idNumber}
                  onChange={(e) => setIdNumber(e.target.value)}
                  placeholder="Roll / Member ID"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold outline-none"
                />
                <input
                  type="text"
                  value={classOrPlan}
                  onChange={(e) => setClassOrPlan(e.target.value)}
                  placeholder="Class / Membership Plan"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Emergency Mobile"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
                <input
                  type="text"
                  value={dobOrJoined}
                  onChange={(e) => setDobOrJoined(e.target.value)}
                  placeholder="DOB / Joined Date"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
                <input
                  type="text"
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  placeholder="Blood Group"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
                <input
                  type="text"
                  value={validTill}
                  onChange={(e) => setValidTill(e.target.value)}
                  placeholder="Valid Till"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold outline-none"
                />
              </div>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="City / Address"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium outline-none"
              />
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-600">Header Color:</span>
                {['#2563EB', '#0F172A', '#16A34A', '#DC2626', '#7C3AED'].map((c) => (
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
            title={tab === 'fee' ? 'Dual-Copy A4 Fee Receipt Preview' : 'ID Card + 4-Up A4 Sheet Preview'}
            previewUrls={output?.previewDataUrls || []}
            busy={busy}
            onRefreshPreview={() => {
              if (!requireAuthForAction()) return;
              void rebuild();
            }}
            onDownloadPdf={handleDownloadPdf}
            onDownloadJpg={handleDownloadJpg}
            targetKb={targetKb}
            onTargetKbChange={setTargetKb}
          />
        </div>
      </div>
    </ToolPageShell>
  );
};
