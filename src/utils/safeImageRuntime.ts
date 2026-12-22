import { releaseCanvasMemory } from './pdfCanvasCore';

/**
 * Maximum working dimension for all photo/scan processing across Gear95.
 * Bounding 12MP–50MP mobile camera captures to 1600px prevents RAM spikes and freezes.
 */
export const MAX_SAFE_IMAGE_DIM = 1600;

/**
 * Cooperatively yields control to the browser UI/render thread between heavy pages or loops
 * so animations, taps, and scroll remain 60fps responsive on mobile WebViews and browsers.
 */
export function yieldToUiThread(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => window.setTimeout(resolve, 0));
    } else {
      setTimeout(resolve, 0);
    }
  });
}

function decodeHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode selected image file.'));
    img.src = src;
  });
}

/**
 * Loads an image File, Blob, or URL onto an offscreen HTMLCanvasElement strictly bounded
 * to <= maxDim pixels on its longest edge, and disposes temporary object URLs immediately.
 */
export async function loadBoundedCanvasFromSource(
  source: File | Blob | string,
  maxDim = MAX_SAFE_IMAGE_DIM
): Promise<{
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
}> {
  const isBlobSource = typeof source !== 'string';
  const objectUrl = isBlobSource ? URL.createObjectURL(source) : source;

  try {
    const img = await decodeHtmlImage(objectUrl);
    const originalWidth = img.naturalWidth || img.width || 1;
    const originalHeight = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, maxDim / Math.max(1, originalWidth, originalHeight));
    const width = Math.max(16, Math.round(originalWidth * scale));
    const height = Math.max(16, Math.round(originalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      releaseCanvasMemory(canvas);
      throw new Error('Unable to initialize 2D image canvas.');
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);

    return { canvas, ctx, width, height, originalWidth, originalHeight };
  } finally {
    if (isBlobSource) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

/**
 * Decodes an uploaded image File safely on a bounded <= 1600px canvas, yielding to UI
 * and automatically stripping hidden camera EXIF/GPS orientation tags via clean re-encode.
 */
export async function fileToBoundedDataUrl(
  file: File,
  maxDim = MAX_SAFE_IMAGE_DIM,
  mimeType: 'image/jpeg' | 'image/png' = 'image/jpeg',
  quality = 0.92
): Promise<string> {
  const { canvas } = await loadBoundedCanvasFromSource(file, maxDim);
  try {
    await yieldToUiThread();
    return canvas.toDataURL(mimeType, mimeType === 'image/jpeg' ? quality : undefined);
  } finally {
    releaseCanvasMemory(canvas);
  }
}
