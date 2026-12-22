import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { isNativeApp } from './nativeFile';

export interface RecentFileEntry {
  id: string;
  fileName: string;
  sizeBytes: number;
  updatedAt: number;
  mimeType: string;
  locationLabel: string;
  uri?: string;
  fileUri?: string;
  storageDir?: 'downloads' | 'external' | 'documents' | 'cache';
  storagePath?: string;
  source?: 'edited' | 'scanned' | 'converted';
  isFavorite?: boolean;
  isTrashed?: boolean;
  trashedAt?: number;
  thumbnailDataUrl?: string;
}

const STORAGE_KEY = 'gear95-recent-files-v1';
const MAX_RECENT = 24;

type RecentListener = (items: RecentFileEntry[]) => void;
const recentListeners = new Set<RecentListener>();

export function getRecentFiles(): RecentFileEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRecentList(items: RecentFileEntry[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_RECENT)));
  } catch {
    // ignore storage quota errors
  }
  recentListeners.forEach((fn) => fn(items.slice(0, MAX_RECENT)));
}

export function subscribeRecentFiles(fn: RecentListener): () => void {
  recentListeners.add(fn);
  return () => {
    recentListeners.delete(fn);
  };
}

export function addOrUpdateRecentFile(entry: Omit<RecentFileEntry, 'id' | 'updatedAt'>): RecentFileEntry {
  const existing = getRecentFiles();
  const prevMatch = existing.find(
    (item) => item.fileName === entry.fileName && item.locationLabel === entry.locationLabel
  );
  const filtered = existing.filter(
    (item) => !(item.fileName === entry.fileName && item.locationLabel === entry.locationLabel)
  );
  const created: RecentFileEntry = {
    ...entry,
    isFavorite: entry.isFavorite ?? prevMatch?.isFavorite ?? false,
    isTrashed: false,
    trashedAt: undefined,
    thumbnailDataUrl: entry.thumbnailDataUrl || prevMatch?.thumbnailDataUrl,
    id: prevMatch?.id || `rf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    updatedAt: Date.now(),
  };
  saveRecentList([created, ...filtered]);
  return created;
}

export function updateRecentFileThumbnail(id: string, thumbnailDataUrl: string): void {
  const list = getRecentFiles();
  const next = list.map((item) =>
    item.id === id ? { ...item, thumbnailDataUrl } : item
  );
  saveRecentList(next);
}

export function toggleFavoriteRecentFile(id: string): RecentFileEntry[] {
  const next = getRecentFiles().map((item) =>
    item.id === id ? { ...item, isFavorite: !item.isFavorite } : item
  );
  saveRecentList(next);
  return next;
}

export function moveRecentFileToTrash(id: string): RecentFileEntry[] {
  const next = getRecentFiles().map((item) =>
    item.id === id ? { ...item, isTrashed: true, trashedAt: Date.now() } : item
  );
  saveRecentList(next);
  return next;
}

export function restoreRecentFileFromTrash(id: string): RecentFileEntry[] {
  const next = getRecentFiles().map((item) =>
    item.id === id ? { ...item, isTrashed: false, trashedAt: undefined } : item
  );
  saveRecentList(next);
  return next;
}

export async function emptyTrashedRecentFiles(): Promise<void> {
  const all = getRecentFiles();
  const trashed = all.filter((item) => item.isTrashed);
  for (const item of trashed) {
    await deleteRecentFile(item);
  }
}

export async function generateTinyBlobThumbnail(
  blob: Blob,
  mimeType: string
): Promise<string | undefined> {
  if (!mimeType.startsWith('image/') || typeof document === 'undefined') return undefined;
  const objUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image thumbnail failed'));
      el.src = objUrl;
    });
    const maxW = 180;
    const scale = Math.min(1, maxW / Math.max(1, img.naturalWidth, img.naturalHeight));
    const w = Math.max(32, Math.round(img.naturalWidth * scale));
    const h = Math.max(32, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.68);
    canvas.width = 0;
    canvas.height = 0;
    return dataUrl;
  } catch {
    return undefined;
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function resolveCapacitorDir(storageDir?: RecentFileEntry['storageDir']): Directory {
  if (storageDir === 'cache') return Directory.Cache;
  if (storageDir === 'downloads' || storageDir === 'external') return Directory.ExternalStorage;
  return Directory.Documents;
}

export async function readRecentFileBytes(entry: RecentFileEntry): Promise<Uint8Array> {
  if (!isNativeApp()) {
    throw new Error('Opening saved device files is available in the Android app.');
  }
  const dir = resolveCapacitorDir(entry.storageDir);
  const path =
    entry.storagePath ||
    (entry.storageDir === 'downloads' || entry.storageDir === 'external'
      ? `Download/${entry.fileName}`
      : entry.fileName);

  if (entry.uri && entry.uri.startsWith('content://')) {
    try {
      const res = await Filesystem.readFile({ path: entry.uri });
      if (typeof res.data === 'string') {
        return base64ToUint8Array(res.data);
      }
      return new Uint8Array(await res.data.arrayBuffer());
    } catch {
      // Fallback below to directory/path lookup
    }
  }

  try {
    const res = await Filesystem.readFile({ directory: dir, path });
    if (typeof res.data === 'string') {
      return base64ToUint8Array(res.data);
    }
    return new Uint8Array(await res.data.arrayBuffer());
  } catch {
    const fallbackUri = entry.fileUri || entry.uri;
    if (fallbackUri) {
      const res = await Filesystem.readFile({ path: fallbackUri });
      if (typeof res.data === 'string') {
        return base64ToUint8Array(res.data);
      }
      return new Uint8Array(await res.data.arrayBuffer());
    }
    throw new Error(`Could not find "${entry.fileName}" on device storage.`);
  }
}

export async function shareRecentFile(entry: RecentFileEntry): Promise<void> {
  let shareUrl =
    (entry.fileUri && entry.fileUri.startsWith('file:') ? entry.fileUri : '') ||
    (entry.uri && entry.uri.startsWith('file:') ? entry.uri : '');

  if (!shareUrl && isNativeApp()) {
    const dir = resolveCapacitorDir(entry.storageDir);
    const path =
      entry.storagePath ||
      (entry.storageDir === 'downloads' || entry.storageDir === 'external'
        ? `Download/${entry.fileName}`
        : entry.fileName);
    try {
      const uriRes = await Filesystem.getUri({ directory: dir, path });
      if (uriRes.uri.startsWith('file:')) shareUrl = uriRes.uri;
    } catch {
      // Try copying into cache below
    }
  }

  if (shareUrl) {
    try {
      await Share.share({
        title: entry.fileName,
        text: `Share ${entry.fileName} from Gear95`,
        url: shareUrl,
        dialogTitle: `Share ${entry.fileName}`,
      });
      return;
    } catch {
      // Fallback via app Cache
    }
  }

  if (entry.uri && isNativeApp()) {
    const readRes = await Filesystem.readFile({ path: entry.uri });
    if (typeof readRes.data === 'string') {
      const cacheRes = await Filesystem.writeFile({
        path: `share-${entry.fileName}`,
        data: readRes.data,
        directory: Directory.Cache,
        recursive: true,
      });
      shareUrl = cacheRes.uri;
    }
  }

  await Share.share({
    title: entry.fileName,
    text: `Share ${entry.fileName} from Gear95`,
    url: shareUrl || entry.uri,
    dialogTitle: `Share ${entry.fileName}`,
  });
}

export async function renameRecentFile(
  entry: RecentFileEntry,
  rawNewName: string
): Promise<RecentFileEntry> {
  const cleaned = rawNewName.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim();
  const extMatch = entry.fileName.match(/(\.[a-z0-9]+)$/i);
  const ext = extMatch ? extMatch[1] : '.pdf';
  const finalName = /\.[a-z0-9]+$/i.test(cleaned) ? cleaned : `${cleaned}${ext}`;

  let newUri = entry.uri;
  let newFileUri = entry.fileUri;
  let newStoragePath = entry.storagePath;

  if (isNativeApp() && entry.storagePath && entry.storageDir !== 'downloads') {
    const dir = resolveCapacitorDir(entry.storageDir);
    const toPath =
      entry.storageDir === 'external' ? `Download/${finalName}` : finalName;
    try {
      await Filesystem.rename({
        from: entry.storagePath,
        to: toPath,
        directory: dir,
        toDirectory: dir,
      });
      const uriRes = await Filesystem.getUri({ directory: dir, path: toPath });
      newUri = uriRes.uri;
      newFileUri = uriRes.uri.startsWith('file:') ? uriRes.uri : entry.fileUri;
      newStoragePath = toPath;
    } catch {
      // If rename fails on scoped storage, fallback to metadata rename
    }
  }

  const updated: RecentFileEntry = {
    ...entry,
    fileName: finalName,
    uri: newUri,
    fileUri: newFileUri,
    storagePath: newStoragePath,
    locationLabel:
      entry.storageDir === 'cache'
        ? `App Storage/${finalName}`
        : entry.storageDir === 'downloads' || entry.storageDir === 'external'
          ? `Downloads/${finalName}`
          : `Documents/${finalName}`,
    updatedAt: Date.now(),
  };

  const list = getRecentFiles().map((it) => (it.id === entry.id ? updated : it));
  saveRecentList(list);
  return updated;
}

export async function deleteRecentFile(entry: RecentFileEntry): Promise<void> {
  if (isNativeApp() && entry.storagePath && entry.storageDir !== 'downloads') {
    const dir = resolveCapacitorDir(entry.storageDir);
    try {
      await Filesystem.deleteFile({ directory: dir, path: entry.storagePath });
    } catch {
      // File may already have been deleted externally; still remove from list
    }
  } else if (isNativeApp() && entry.uri) {
    try {
      await Filesystem.deleteFile({ path: entry.uri });
    } catch {
      // ignore scoped-storage delete failures
    }
  }
  const next = getRecentFiles().filter((it) => it.id !== entry.id);
  saveRecentList(next);
}

export function formatRelativeDate(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'Just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatDateTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return formatRelativeDate(ts);
  }
}
