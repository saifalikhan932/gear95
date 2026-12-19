import { Share } from '@capacitor/share';
import { isNativeApp } from './nativeFile';

const PENDING_REFERRER_KEY = 'gear95-pending-referrer-uid-v1';
export const REFERRAL_TARGET_COUNT = 3;
export const REFERRAL_REWARD_DAYS = 30;
export const REFERRAL_BASE_URL = 'https://gear95.vercel.app/';

export function captureReferralFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref')?.trim() || '';
    if (ref && /^[a-zA-Z0-9_-]{3,80}$/.test(ref)) {
      localStorage.setItem(PENDING_REFERRER_KEY, ref);
      return ref;
    }
  } catch {
    // ignore storage or URL errors
  }
  return getPendingReferralUid();
}

export function getPendingReferralUid(): string | null {
  try {
    const val = localStorage.getItem(PENDING_REFERRER_KEY)?.trim() || '';
    return val || null;
  } catch {
    return null;
  }
}

export function clearPendingReferralUid(): void {
  try {
    localStorage.removeItem(PENDING_REFERRER_KEY);
  } catch {
    // ignore
  }
}

export function buildReferralLink(uid: string): string {
  const cleanUid = uid.trim();
  if (!cleanUid) return REFERRAL_BASE_URL;
  return `${REFERRAL_BASE_URL}?ref=${encodeURIComponent(cleanUid)}`;
}

export function buildReferralWhatsAppUrl(uid: string, senderName?: string): string {
  const link = buildReferralLink(uid);
  const by = senderName?.trim() ? `${senderName.trim()} invited you to ` : 'Try ';
  const message =
    `${by}Gear95 — All-in-One PDF Editor, Exam Photo/DOP Resizer, ID Card A4 Print, Shop GST Bill & 100% Offline Indian Document Toolkit!\n\nJoin free with my link:\n${link}`;
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export async function shareReferralOnWhatsApp(uid: string, senderName?: string): Promise<void> {
  const waUrl = buildReferralWhatsAppUrl(uid, senderName);
  const link = buildReferralLink(uid);
  const text = `Join Gear95 (Offline PDF Editor, Exam Photo Resizer, Shop GST Bill, ID Card A4 Print & 40+ Indian Tools): ${link}`;

  if (isNativeApp()) {
    try {
      await Share.share({
        title: 'Get Gear95 Free PDF & Utility Tools',
        text,
        url: link,
        dialogTitle: 'Share Gear95 Referral Link on WhatsApp',
      });
      return;
    } catch {
      // fallback to wa.me intent URL
    }
  }

  window.open(waUrl, '_blank', 'noopener,noreferrer');
}
