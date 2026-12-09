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
  storageDir?: 'documents' | 'cache';
  storagePath?: string;
  source?: 'edited' | 'scanned' | 'converted';
}

const STORAGE_KEY = 'gear95-recent-files-v1';
const MAX_RECENT = 20;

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
  const filtered = existing.filter(
    (item) => !(item.fileName === entry.fileName && item.locationLabel === entry.locationLabel)
  );
  const created: RecentFileEntry = {
    ...entry,
    id: `rf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    updatedAt: Date.now(),
  };
  saveRecentList([created, ...filtered]);
  return created;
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

export async function readRecentFileBytes(entry: RecentFileEntry): Promise<Uint8Array> {
  if (!isNativeApp()) {
    throw new Error('Opening saved device files is available in the Android app.');
  }
  const dir = entry.storageDir === 'cache' ? Directory.Cache : Directory.Documents;
  const path = entry.storagePath || `Gear95/${entry.fileName}`;

  try {
    const res = await Filesystem.readFile({ directory: dir, path });
    if (typeof res.data === 'string') {
      return base64ToUint8Array(res.data);
    }
    return new Uint8Array(await res.data.arrayBuffer());
  } catch {
    if (entry.uri) {
      const res = await Filesystem.readFile({ path: entry.uri });
      if (typeof res.data === 'string') {
        return base64ToUint8Array(res.data);
      }
      return new Uint8Array(await res.data.arrayBuffer());
    }
    throw new Error(`Could not find "${entry.fileName}" on device storage.`);
  }
}

export async function shareRecentFile(entry: RecentFileEntry): Promise<void> {
  let shareUrl = entry.uri;
  if (!shareUrl && isNativeApp()) {
    const dir = entry.storageDir === 'cache' ? Directory.Cache : Directory.Documents;
    const path = entry.storagePath || `Gear95/${entry.fileName}`;
    const uriRes = await Filesystem.getUri({ directory: dir, path });
    shareUrl = uriRes.uri;
  }
  await Share.share({
    title: entry.fileName,
    text: `Share ${entry.fileName} from Gear95`,
    url: shareUrl,
    dialogTitle: `Open / Share ${entry.fileName}`,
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
  let newStoragePath = entry.storagePath;

  if (isNativeApp() && entry.storagePath) {
    const dir = entry.storageDir === 'cache' ? Directory.Cache : Directory.Documents;
    const toPath = entry.storageDir === 'cache' ? finalName : `Gear95/${finalName}`;
    try {
      await Filesystem.rename({
        from: entry.storagePath,
        to: toPath,
        directory: dir,
        toDirectory: dir,
      });
      const uriRes = await Filesystem.getUri({ directory: dir, path: toPath });
      newUri = uriRes.uri;
      newStoragePath = toPath;
    } catch {
      // If rename fails on scoped storage, fallback to metadata rename
    }
  }

  const updated: RecentFileEntry = {
    ...entry,
    fileName: finalName,
    uri: newUri,
    storagePath: newStoragePath,
    locationLabel:
      entry.storageDir === 'cache' ? `App Storage/${finalName}` : `Documents/Gear95/${finalName}`,
    updatedAt: Date.now(),
  };

  const list = getRecentFiles().map((it) => (it.id === entry.id ? updated : it));
  saveRecentList(list);
  return updated;
}

export async function deleteRecentFile(entry: RecentFileEntry): Promise<void> {
  if (isNativeApp() && entry.storagePath) {
    const dir = entry.storageDir === 'cache' ? Directory.Cache : Directory.Documents;
    try {
      await Filesystem.deleteFile({ directory: dir, path: entry.storagePath });
    } catch {
      // File may already have been deleted externally; still remove from list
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
