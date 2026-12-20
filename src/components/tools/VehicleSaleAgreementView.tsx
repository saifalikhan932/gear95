import React, { useEffect, useState } from 'react';
import { CarFront } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { reportSystemError } from '../../utils/systemErrorTracker';
import { exportToolPdfSafely } from '../../utils/toolExportHelper';
import { generateVehicleSaleAgreementPdf } from '../../utils/formsLegalPdf';
import { DocPreviewCard, ToolPageShell } from './ToolPageShell';

interface VehicleSaleAgreementViewProps {
  onBack: () => void;
}

export const VehicleSaleAgreementView: React.FC<VehicleSaleAgreementViewProps> = ({ onBack }) => {
  const { requireAuthForAction, consumeTrialOrRequirePro } = useAuth();
  const [language, setLanguage] = useState<'en' | 'hi'>('hi');
  const [vehicleType, setVehicleType] = useState<
    'Two-Wheeler (Bike / Scooter)' | 'Four-Wheeler (Car / SUV)'
  >('Two-Wheeler (Bike / Scooter)');

  const [sellerName, setSellerName] = useState('Manoj Kumar Yadav');
  const [sellerFatherName, setSellerFatherName] = useState('Ramprasad Yadav');
  const [sellerAddress, setSellerAddress] = useState('Ward 12, Shastri Nagar, Bhopal');
  const [sellerAadhaar, setSellerAadhaar] = useState('XXXX-XXXX-4412');
  const [sellerPhone, setSellerPhone] = useState('+91 98260 11002');

  const [buyerName, setBuyerName] = useState('Deepak Chauhan');
  const [buyerFatherName, setBuyerFatherName] = useState('Mahesh Chauhan');
  const [buyerAddress, setBuyerAddress] = useState('Kolar Road, Bhopal');
  const [buyerAadhaar, setBuyerAadhaar] = useState('XXXX-XXXX-8891');
  const [buyerPhone, setBuyerPhone] = useState('+91 98930 77889');

  const [regNumber, setRegNumber] = useState('MP04-ZE-4821');
  const [makeModel, setMakeModel] = useState('Honda Activa 6G / 2022 Black');
  const [chassisNo, setChassisNo] = useState('ME4JF509LM8123456');
  const [engineNo, setEngineNo] = useState('JF50E8123456');
  const [saleAmount, setSaleAmount] = useState(52000);
  const [paymentMode, setPaymentMode] = useState('UPI + Cash Full Settlement');
  const [deliveryDateTime, setDeliveryDateTime] = useState(
    () => `${new Date().toLocaleDateString('en-IN')} at 04:30 PM`
  );
  const [place, setPlace] = useState('Bhopal (M.P.)');
  const [targetKb, setTargetKb] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<
    Awaited<ReturnType<typeof generateVehicleSaleAgreementPdf>> | null
  >(null);

  const rebuild = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await generateVehicleSaleAgreementPdf({
        language,
        vehicleType,
        sellerName,
        sellerFatherName,
        sellerAddress,
        sellerAadhaar,
        sellerPhone,
        buyerName,
        buyerFatherName,
        buyerAddress,
        buyerAadhaar,
        buyerPhone,
        regNumber,
        makeModel,
        chassisNo,
        engineNo,
        saleAmount,
        paymentMode,
        deliveryDateTime,
        place,
      });
      setOutput(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to build vehicle sale agreement PDF.';
      setErrorMsg(msg);
      void reportSystemError(
        'Vehicle Sale Agreement',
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
    language,
    vehicleType,
    sellerName,
    sellerFatherName,
    sellerAddress,
    sellerAadhaar,
    sellerPhone,
    buyerName,
    buyerFatherName,
    buyerAddress,
    buyerAadhaar,
    buyerPhone,
    regNumber,
    makeModel,
    chassisNo,
    engineNo,
    saleAmount,
    paymentMode,
    deliveryDateTime,
    place,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDownloadPdf = async () => {
    if (!output) return;
    await exportToolPdfSafely({
      toolName: 'Vehicle Sale Agreement',
      pdfBytes: output.pdfBytes,
      fileName: `Vehicle-Sale-Agreement-${regNumber.toUpperCase()}.pdf`,
      targetKb,
      consumeTrialOrRequirePro,
      onError: setErrorMsg,
    });
  };

  return (
    <ToolPageShell
      title="Vehicle (Bike/Car) Sale Agreement & Delivery Receipt"
      subtitle="Generate bilingual Hindi & English Bike/Car Sale Deed + Delivery Proof PDF with Aadhaar, Chassis/Engine numbers, Challan liability & 2 Witness boxes."
      icon={CarFront}
      accentClass="bg-amber-50 text-amber-600"
      onBack={onBack}
    >
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              value={vehicleType}
              onChange={(e) =>
                setVehicleType(
                  e.target.value as 'Two-Wheeler (Bike / Scooter)' | 'Four-Wheeler (Car / SUV)'
                )
              }
              className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold outline-none"
            >
              <option value="Two-Wheeler (Bike / Scooter)">Two-Wheeler (Bike/Scooter)</option>
              <option value="Four-Wheeler (Car / SUV)">Four-Wheeler (Car/SUV)</option>
            </select>
            <div className="inline-flex rounded-xl border border-slate-200 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setLanguage('hi')}
                className={`rounded-lg px-2.5 py-1 ${language === 'hi' ? 'bg-[#2563EB] text-white' : 'text-slate-600'}`}
              >
                हिन्दी
              </button>
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`rounded-lg px-2.5 py-1 ${language === 'en' ? 'bg-[#2563EB] text-white' : 'text-slate-600'}`}
              >
                English
              </button>
            </div>
          </div>

          <div className="space-y-1.5 rounded-2xl bg-slate-50 p-3">
            <div className="text-[11px] font-extrabold uppercase text-blue-600">
              Seller Details (विक्रेता)
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={sellerName}
                onChange={(e) => setSellerName(e.target.value)}
                placeholder="Seller Name"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
              />
              <input
                type="text"
                value={sellerFatherName}
                onChange={(e) => setSellerFatherName(e.target.value)}
                placeholder="S/o D/o"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={sellerAadhaar}
                onChange={(e) => setSellerAadhaar(e.target.value)}
                placeholder="Aadhaar No"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={sellerPhone}
                onChange={(e) => setSellerPhone(e.target.value)}
                placeholder="Mobile"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
            <input
              type="text"
              value={sellerAddress}
              onChange={(e) => setSellerAddress(e.target.value)}
              placeholder="Seller Address"
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="space-y-1.5 rounded-2xl bg-slate-50 p-3">
            <div className="text-[11px] font-extrabold uppercase text-emerald-700">
              Buyer Details (क्रेता)
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                placeholder="Buyer Name"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
              />
              <input
                type="text"
                value={buyerFatherName}
                onChange={(e) => setBuyerFatherName(e.target.value)}
                placeholder="S/o D/o"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={buyerAadhaar}
                onChange={(e) => setBuyerAadhaar(e.target.value)}
                placeholder="Aadhaar No"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={buyerPhone}
                onChange={(e) => setBuyerPhone(e.target.value)}
                placeholder="Mobile"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
            <input
              type="text"
              value={buyerAddress}
              onChange={(e) => setBuyerAddress(e.target.value)}
              placeholder="Buyer Address"
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={regNumber}
              onChange={(e) => setRegNumber(e.target.value)}
              placeholder="Vehicle Reg No"
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-extrabold uppercase"
            />
            <input
              type="text"
              value={makeModel}
              onChange={(e) => setMakeModel(e.target.value)}
              placeholder="Make / Model / Year"
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold"
            />
            <input
              type="text"
              value={chassisNo}
              onChange={(e) => setChassisNo(e.target.value)}
              placeholder="Chassis Number"
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold uppercase"
            />
            <input
              type="text"
              value={engineNo}
              onChange={(e) => setEngineNo(e.target.value)}
              placeholder="Engine Number"
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold uppercase"
            />
            <input
              type="number"
              value={saleAmount}
              onChange={(e) => setSaleAmount(Number(e.target.value))}
              placeholder="Sale Price ₹"
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-extrabold"
            />
            <input
              type="text"
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value)}
              placeholder="Payment Mode"
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
            />
            <input
              type="text"
              value={deliveryDateTime}
              onChange={(e) => setDeliveryDateTime(e.target.value)}
              placeholder="Delivery Date & Time"
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
            />
            <input
              type="text"
              value={place}
              onChange={(e) => setPlace(e.target.value)}
              placeholder="City / Place"
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
            />
          </div>
        </div>

        <div className="lg:col-span-7 space-y-3">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}
          <DocPreviewCard
            title="Vehicle Sale Agreement & Delivery Proof PDF"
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
