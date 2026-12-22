import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { FileOpener } from '@capawesome-team/capacitor-file-opener';
import { Share } from '@capacitor/share';
import {
  addOrUpdateRecentFile,
  generateTinyBlobThumbnail,
  updateRecentFileThumbnail,
} from './recentFiles';
import { hapticNotify } from './haptics';

interface Gear95DownloadsPlugin {
  saveToDownloads(options: {
    fileName: string;
    base64Data: string;
    mimeType: string;
  }): Promise<{
    uri: string;
    contentUri?: string;
    fileUri?: string;
    fileName?: string;
    locationLabel?: string;
  }>;
}

const Gear95Downloads = registerPlugin<Gear95DownloadsPlugin>('Gear95Downloads');

export interface NativeSavedFileInfo {
  fileName: string;
  uri: string;
  contentUri?: string;
  fileUri?: string;
  locationLabel: string;
  mimeType: string;
}

type SaveListener = (info: NativeSavedFileInfo) => void;
type SaveAsPromptHandler = (suggestedName: string) => Promise<string | null>;

const listeners = new Set<SaveListener>();
let saveAsHandler: SaveAsPromptHandler | null = null;

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function registerSaveAsHandler(handler: SaveAsPromptHandler | null) {
  saveAsHandler = handler;
}

export function subscribeNativeFileSaved(listener: SaveListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyNativeFileSaved(info: NativeSavedFileInfo) {
  listeners.forEach((fn) => fn(info));
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Failed to encode file data'));
        return;
      }
      resolve(res.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(reader.error || new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim();
  return cleaned || `gear95-${Date.now()}.pdf`;
}

export async function saveFileNatively(
  blob: Blob,
  filename: string,
  mimeType = 'application/pdf',
  source: 'edited' | 'scanned' | 'converted' = 'edited'
): Promise<NativeSavedFileInfo | null> {
  let chosenName = filename;
  if (saveAsHandler) {
    const promptResult = await saveAsHandler(filename);
    if (!promptResult) {
      return null; // User cancelled Save As dialog
    }
    chosenName = promptResult;
  }

  let safeName = sanitizeFileName(chosenName);
  const base64Data = await blobToBase64(blob);

  let savedUri = '';
  let contentUri: string | undefined;
  let fileUri: string | undefined;
  let locationLabel = `Downloads/${safeName}`;
  let storageDir: 'downloads' | 'external' | 'documents' | 'cache' = 'downloads';
  let storagePath = `Download/${safeName}`;

  if (isNativeAndroid()) {
    try {
      const dlRes = await Gear95Downloads.saveToDownloads({
        fileName: safeName,
        base64Data,
        mimeType,
      });
      if (dlRes?.uri) {
        savedUri = dlRes.uri;
        contentUri = dlRes.contentUri || (dlRes.uri.startsWith('content://') ? dlRes.uri : undefined);
        fileUri = dlRes.fileUri || (dlRes.uri.startsWith('file://') ? dlRes.uri : undefined);
        if (dlRes.fileName) {
          safeName = dlRes.fileName;
          storagePath = `Download/${safeName}`;
        }
        locationLabel = dlRes.locationLabel || `Downloads/${safeName}`;
        storageDir = 'downloads';
      }
    } catch {
      // Fallback below to Capacitor Filesystem ExternalStorage / Documents
    }
  }

  if (!savedUri) {
    try {
      const perm = await Filesystem.checkPermissions();
      if (perm.publicStorage !== 'granted') {
        await Filesystem.requestPermissions().catch(() => undefined);
      }
    } catch {
      // Scoped storage on Android 10+ handles public MediaStore without legacy permissions
    }

    if (isNativeAndroid()) {
      try {
        storageDir = 'external';
        storagePath = `Download/${safeName}`;
        const extRes = await Filesystem.writeFile({
          path: storagePath,
          data: base64Data,
          directory: Directory.ExternalStorage,
          recursive: true,
        });
        savedUri = extRes.uri;
        fileUri = extRes.uri.startsWith('file://') ? extRes.uri : undefined;
        locationLabel = `Downloads/${safeName}`;
      } catch {
        // Fallback to root Documents below
      }
    }
  }

  if (!savedUri) {
    try {
      storageDir = 'documents';
      storagePath = safeName;
      const res = await Filesystem.writeFile({
        path: storagePath,
        data: base64Data,
        directory: Directory.Documents,
        recursive: true,
      });
      savedUri = res.uri;
      fileUri = res.uri.startsWith('file://') ? res.uri : undefined;
      locationLabel = `Documents/${safeName}`;
    } catch {
      storageDir = 'cache';
      storagePath = safeName;
      const fallbackRes = await Filesystem.writeFile({
        path: storagePath,
        data: base64Data,
        directory: Directory.Cache,
        recursive: true,
      });
      savedUri = fallbackRes.uri;
      fileUri = fallbackRes.uri.startsWith('file://') ? fallbackRes.uri : undefined;
      locationLabel = `App Storage/${safeName}`;
    }
  }

  const thumbnailDataUrl = await generateTinyBlobThumbnail(blob, mimeType).catch(() => undefined);

  const entry = addOrUpdateRecentFile({
    fileName: safeName,
    sizeBytes: blob.size,
    mimeType,
    locationLabel,
    uri: savedUri,
    fileUri,
    storageDir,
    storagePath,
    source,
    thumbnailDataUrl,
  });

  // Non-blocking background page-1 thumbnail capture for PDF files so Recents cards show crisp previews
  if (!thumbnailDataUrl && (mimeType === 'application/pdf' || safeName.toLowerCase().endsWith('.pdf'))) {
    void (async () => {
      try {
        const [{ loadPdfJsDocument }] = await Promise.all([import('./pdfWorker')]);
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const pdfDoc = await loadPdfJsDocument(bytes);
        const page = await pdfDoc.getPage(1);
        const vp0 = page.getViewport({ scale: 1 });
        const scale = Math.min(0.45, 220 / Math.max(1, vp0.width));
        const vp = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(40, Math.floor(vp.width));
        canvas.height = Math.max(40, Math.floor(vp.height));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
          const thumb = canvas.toDataURL('image/jpeg', 0.72);
          updateRecentFileThumbnail(entry.id, thumb);
        }
        canvas.width = 0;
        canvas.height = 0;
        await pdfDoc.destroy();
      } catch {
        // Optional preview capture failure is non-fatal
      }
    })();
  }

  await hapticNotify('success');

  const info: NativeSavedFileInfo = {
    fileName: safeName,
    uri: savedUri,
    contentUri,
    fileUri,
    locationLabel,
    mimeType,
  };

  notifyNativeFileSaved(info);
  return info;
}

export async function openNativeFile(info: NativeSavedFileInfo): Promise<void> {
  const candidates = Array.from(
    new Set([info.uri, info.contentUri, info.fileUri].filter((u): u is string => Boolean(u)))
  );
  if (candidates.length === 0) {
    throw new Error('Missing saved file path.');
  }

  const mimeType = info.mimeType || 'application/pdf';
  let lastError: unknown = null;

  for (const path of candidates) {
    try {
      await FileOpener.openFile({
        path,
        mimeType,
      });
      return;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('Unable to open file on this device.');
}

export async function openOrShareNativeFile(info: NativeSavedFileInfo): Promise<void> {
  let shareUrl =
    (info.fileUri && info.fileUri.startsWith('file:') ? info.fileUri : '') ||
    (info.uri.startsWith('file:') ? info.uri : '');

  if (shareUrl) {
    try {
      await Share.share({
        title: info.fileName,
        text: `Share ${info.fileName} from Gear95`,
        url: shareUrl,
        dialogTitle: `Share ${info.fileName}`,
      });
      return;
    } catch {
      // Fallback below: copy into app Cache directory so FileProvider shares cleanly on strict Scoped Storage OEMs
    }
  }

  const sourceUri = info.contentUri || info.uri || info.fileUri;
  if (sourceUri) {
    const readRes = await Filesystem.readFile({ path: sourceUri });
    if (typeof readRes.data === 'string') {
      const cacheRes = await Filesystem.writeFile({
        path: `share-${info.fileName}`,
        data: readRes.data,
        directory: Directory.Cache,
        recursive: true,
      });
      shareUrl = cacheRes.uri;
    }
  }

  await Share.share({
    title: info.fileName,
    text: `Share ${info.fileName} from Gear95`,
    url: shareUrl || info.uri,
    dialogTitle: `Share ${info.fileName}`,
  });
}
