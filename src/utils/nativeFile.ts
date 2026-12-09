import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export interface NativeSavedFileInfo {
  fileName: string;
  uri: string;
  locationLabel: string;
  mimeType: string;
}

type SaveListener = (info: NativeSavedFileInfo) => void;
const listeners = new Set<SaveListener>();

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
  mimeType = 'application/pdf'
): Promise<NativeSavedFileInfo> {
  const safeName = sanitizeFileName(filename);
  const base64Data = await blobToBase64(blob);

  try {
    const perm = await Filesystem.checkPermissions();
    if (perm.publicStorage !== 'granted') {
      await Filesystem.requestPermissions().catch(() => undefined);
    }
  } catch {
    // Scoped storage on Android 10+ does not require legacy publicStorage permission for Documents
  }

  let savedUri = '';
  let locationLabel = `Documents/Gear95/${safeName}`;

  try {
    const res = await Filesystem.writeFile({
      path: `Gear95/${safeName}`,
      data: base64Data,
      directory: Directory.Documents,
      recursive: true,
    });
    savedUri = res.uri;
  } catch {
    // Fallback to app external/documents/cache directory if public Documents fails
    const fallbackRes = await Filesystem.writeFile({
      path: safeName,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });
    savedUri = fallbackRes.uri;
    locationLabel = `App Storage/${safeName}`;
  }

  const info: NativeSavedFileInfo = {
    fileName: safeName,
    uri: savedUri,
    locationLabel,
    mimeType,
  };

  notifyNativeFileSaved(info);
  return info;
}

export async function openOrShareNativeFile(info: NativeSavedFileInfo): Promise<void> {
  await Share.share({
    title: info.fileName,
    text: `Open or share ${info.fileName} from Gear95`,
    url: info.uri,
    dialogTitle: `Open / Share ${info.fileName}`,
  });
}
