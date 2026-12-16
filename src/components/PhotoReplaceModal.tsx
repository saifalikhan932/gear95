import React, { useEffect, useRef, useState } from 'react';
import { Check, ImagePlus, Move, SlidersHorizontal, Sparkles, Upload, X } from 'lucide-react';

interface PhotoReplaceModalProps {
  frameAspectRatio: number; // width / height of target PDF frame
  onClose: () => void;
  onApplyPhoto: (pngDataUrl: string) => void;
}

export const PhotoReplaceModal: React.FC<PhotoReplaceModalProps> = ({
  frameAspectRatio,
  onClose,
  onApplyPhoto,
}) => {
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);

  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0); // -1 .. 1
  const [panY, setPanY] = useState(0); // -1 .. 1
  const [cornerRadius, setCornerRadius] = useState(0); // 0 .. 50 (%)
  const [brightness, setBrightness] = useState(100); // 50 .. 150
  const [contrast, setContrast] = useState(100); // 50 .. 150

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const safeRatio = Math.max(0.25, Math.min(4, frameAspectRatio || 1));

  const handleFileChange = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = reader.result as string;
      setImageSrc(url);
      const img = new Image();
      img.onload = () => {
        setLoadedImg(img);
        setZoom(1);
        setPanX(0);
        setPanY(0);
      };
      img.src = url;
    };
    reader.readAsDataURL(file);
  };

  const renderToCanvas = (canvas: HTMLCanvasElement, targetWidth: number) => {
    const targetHeight = Math.max(40, Math.round(targetWidth / safeRatio));
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx || !loadedImg) return;

    ctx.clearRect(0, 0, targetWidth, targetHeight);

    // Clip rounded corners
    const minSide = Math.min(targetWidth, targetHeight);
    const radiusPx = (cornerRadius / 100) * minSide;
    ctx.save();
    if (radiusPx > 0) {
      ctx.beginPath();
      ctx.roundRect(0, 0, targetWidth, targetHeight, radiusPx);
      ctx.clip();
    }

    // Cover-fit auto-crop & scale + user Zoom/Pan
    const baseScale = Math.max(
      targetWidth / loadedImg.naturalWidth,
      targetHeight / loadedImg.naturalHeight
    );
    const totalScale = baseScale * zoom;
    const drawW = loadedImg.naturalWidth * totalScale;
    const drawH = loadedImg.naturalHeight * totalScale;

    const maxOffsetX = Math.max(0, (drawW - targetWidth) / 2);
    const maxOffsetY = Math.max(0, (drawH - targetHeight) / 2);

    const dx = (targetWidth - drawW) / 2 + panX * maxOffsetX;
    const dy = (targetHeight - drawH) / 2 + panY * maxOffsetY;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
    ctx.drawImage(loadedImg, dx, dy, drawW, drawH);
    ctx.restore();
  };

  useEffect(() => {
    if (!previewCanvasRef.current || !loadedImg) return;
    renderToCanvas(previewCanvasRef.current, 420);
  });

  const handleApply = () => {
    if (!loadedImg) return;
    const outCanvas = document.createElement('canvas');
    // Ultra-sharp print-grade resolution export width
    const hiResW = safeRatio >= 1 ? 1800 : Math.round(1800 * safeRatio);
    renderToCanvas(outCanvas, Math.max(900, hiResW));
    onApplyPhoto(outCanvas.toDataURL('image/png'));
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] dark:bg-blue-950/70 dark:text-blue-400">
              <ImagePlus className="h-5 w-5" />
            </span>
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Replace Photo In-Place
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Auto-cropped &amp; scaled to match the exact PDF frame
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFileChange(f);
            e.target.value = '';
          }}
        />

        <div className="max-h-[75vh] overflow-y-auto p-6">
          {!imageSrc ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-blue-300 bg-blue-50/40 p-10 text-center transition-colors hover:border-[#2563EB] hover:bg-blue-50 dark:border-blue-800 dark:bg-blue-950/20"
            >
              <Upload className="mb-3 h-9 w-9 text-[#2563EB] dark:text-blue-400" />
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                Choose Replacement Photo
              </span>
              <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                PNG, JPG, or WebP • Automatically fitted to original frame dimensions
              </span>
            </button>
          ) : (
            <div className="space-y-5">
              {/* Interactive Preview Frame */}
              <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-100/80 p-4 dark:border-slate-800 dark:bg-slate-950/70">
                <div className="mb-2 flex w-full items-center justify-between text-[11px] font-semibold text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Move className="h-3.5 w-3.5 text-[#2563EB]" />
                    Drag image to pan inside frame
                  </span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="font-bold text-[#2563EB] hover:underline dark:text-blue-400"
                  >
                    Change Photo
                  </button>
                </div>

                <canvas
                  ref={previewCanvasRef}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    dragRef.current = { x: e.clientX, y: e.clientY, px: panX, py: panY };
                  }}
                  onPointerMove={(e) => {
                    if (!dragRef.current) return;
                    const dx = (e.clientX - dragRef.current.x) / 110;
                    const dy = (e.clientY - dragRef.current.y) / 110;
                    setPanX(Math.max(-1, Math.min(1, dragRef.current.px + dx)));
                    setPanY(Math.max(-1, Math.min(1, dragRef.current.py + dy)));
                  }}
                  onPointerUp={() => {
                    dragRef.current = null;
                  }}
                  className="max-h-56 max-w-full cursor-grab rounded-lg shadow-md ring-2 ring-[#2563EB] active:cursor-grabbing touch-none"
                />
              </div>

              {/* Adjustments */}
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span>Fit &amp; Tone Adjustments</span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <div className="mb-1 flex justify-between">
                      <span>Zoom</span>
                      <span>{zoom.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={3}
                      step={0.05}
                      value={zoom}
                      onChange={(e) => setZoom(Number(e.target.value))}
                      className="w-full accent-[#2563EB]"
                    />
                  </label>

                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <div className="mb-1 flex justify-between">
                      <span>Corner Radius</span>
                      <span>{cornerRadius}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={50}
                      step={1}
                      value={cornerRadius}
                      onChange={(e) => setCornerRadius(Number(e.target.value))}
                      className="w-full accent-[#2563EB]"
                    />
                  </label>

                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <div className="mb-1 flex justify-between">
                      <span>Pan X</span>
                      <span>{Math.round(panX * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={panX}
                      onChange={(e) => setPanX(Number(e.target.value))}
                      className="w-full accent-[#2563EB]"
                    />
                  </label>

                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <div className="mb-1 flex justify-between">
                      <span>Pan Y</span>
                      <span>{Math.round(panY * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={panY}
                      onChange={(e) => setPanY(Number(e.target.value))}
                      className="w-full accent-[#2563EB]"
                    />
                  </label>

                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <div className="mb-1 flex justify-between">
                      <span>Brightness</span>
                      <span>{brightness}%</span>
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={150}
                      step={2}
                      value={brightness}
                      onChange={(e) => setBrightness(Number(e.target.value))}
                      className="w-full accent-[#2563EB]"
                    />
                  </label>

                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <div className="mb-1 flex justify-between">
                      <span>Contrast</span>
                      <span>{contrast}%</span>
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={150}
                      step={2}
                      value={contrast}
                      onChange={(e) => setContrast(Number(e.target.value))}
                      className="w-full accent-[#2563EB]"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3.5 dark:border-slate-800 dark:bg-slate-950/50">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
            <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
            High-res PNG embed
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!loadedImg}
              onClick={handleApply}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#1D4ED8] disabled:opacity-45"
            >
              <Check className="h-4 w-4" />
              <span>Apply Photo</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
