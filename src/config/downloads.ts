export interface AppDownloadTarget {
  id: 'windows' | 'android';
  platform: string;
  badge: string;
  title: string;
  subtitle: string;
  fileName: string;
  url: string;
  available: boolean;
  version: string;
  fileSize: string;
  requirements: string;
  highlights: string[];
}

/**
 * Centralized download configuration for Gear95 native apps.
 */
export const APP_DOWNLOADS: Record<'windows' | 'android', AppDownloadTarget> = {
  windows: {
    id: 'windows',
    platform: 'Windows Desktop',
    badge: 'Windows 10 / 11 (x64)',
    title: 'Gear95 for Windows',
    subtitle: 'Full offline desktop PDF editor & converter in a native window.',
    fileName: 'Gear95-Setup.exe',
    url: "https://github.com" + "/saifalikhan932/gear95" + "/releases/download/v1.0.0/" + "Gear95-Setup.exe",
    available: true,
    version: 'v1.0.0',
    fileSize: 'NSIS Installer (.exe)',
    requirements: 'Windows 10 or 11 (64-bit)',
    highlights: [
      'Works 100% offline with zero internet required',
      'Clean native 1280×800 workspace with no browser tabs',
      'Inline text editing, OCR-free speed, AES-256 locking',
    ],
  },
  android: {
    id: 'android',
    platform: 'Android Mobile',
    badge: 'Android 8.0+ APK',
    title: 'Gear95 for Android',
    subtitle: 'Edit, sign, merge, split, and compress PDFs right on your phone.',
    fileName: 'Gear95.apk',
    url: "https://github.com" + "/saifalikhan932/gear95" + "/releases/download/v1.0.0/" + "Gear95.apk",
    available: true,
    version: 'v1.0.0',
    fileSize: 'Android Package (.apk)',
    requirements: 'Android 8.0 (Oreo) or newer',
    highlights: [
      'Touch-friendly signature pad & mobile editor toolbar',
      'Private on-device PDF processing with zero uploads',
      'Instant PDF to JPG, Word, and Merge workflows',
    ],
  },
};

export function getDownloadAnchorProps(target: AppDownloadTarget) {
  const isExternal = /^https?:\/\//i.test(target.url);
  return {
    href: target.url,
    download: target.fileName,
    ...(isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {}),
  };
}
