export type DownloadPlatformId = 'windows' | 'macos' | 'android' | 'ios';

export interface AppDownloadTarget {
  id: DownloadPlatformId;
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
 * Centralized download configuration for Gear95 native & standalone apps.
 */
export const APP_DOWNLOADS: Record<DownloadPlatformId, AppDownloadTarget> = {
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
  macos: {
    id: 'macos',
    platform: 'macOS Desktop',
    badge: 'macOS 11+ (Universal)',
    title: 'Gear95 for macOS',
    subtitle: 'Native universal desktop PDF suite for Apple Silicon & Intel Macs.',
    fileName: 'Gear95.dmg',
    url: "https://github.com" + "/saifalikhan932/gear95" + "/releases/download/v1.0.0/" + "Gear95.dmg",
    available: true,
    version: 'v1.0.0',
    fileSize: 'macOS Disk Image (.dmg)',
    requirements: 'macOS Big Sur 11+ (M1–M4 & Intel)',
    highlights: [
      'Universal binary for Apple Silicon & Intel Macs',
      '100% offline private editing with zero cloud lag',
      'Inline text edits, signing, merge, split & AES-256',
    ],
  },
  android: {
    id: 'android',
    platform: 'Android Mobile',
    badge: 'Android 8.0+ APK',
    title: 'Gear95 for Android',
    subtitle: 'Edit, scan, sign, merge, split, and compress PDFs right on your phone.',
    fileName: 'Gear95.apk',
    url: "https://github.com" + "/saifalikhan932/gear95" + "/releases/download/v1.0.0/" + "Gear95.apk",
    available: true,
    version: 'v1.0.0',
    fileSize: 'Android Package (.apk)',
    requirements: 'Android 8.0 (Oreo) or newer',
    highlights: [
      'Camera Document Scanner + Recent Files dashboard',
      'Private on-device PDF processing with zero uploads',
      'Saves directly to public Downloads with 1-tap Open & Share',
    ],
  },
  ios: {
    id: 'ios',
    platform: 'iPhone & iPad',
    badge: 'iOS / iPadOS App',
    title: 'Gear95 for iOS',
    subtitle: 'Install Gear95 directly onto your iPhone or iPad Home Screen via Safari.',
    fileName: 'Add to Home Screen',
    url: '#ios-install',
    available: true,
    version: 'v1.0.0',
    fileSize: 'Standalone iOS App',
    requirements: 'iPhone & iPad (iOS / iPadOS Safari)',
    highlights: [
      'Launches full-screen with our Royal Blue app icon',
      'Works privately offline with zero App Store wait',
      'Scan documents, sign contracts, and edit PDFs on iOS',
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
