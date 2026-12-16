import { Device } from '@capacitor/device';
import { isNativeApp } from './nativeFile';

let cachedFingerprintPromise: Promise<string> | null = null;

function getCanvasFingerprint(): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 60;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'no-canvas';

    ctx.textBaseline = 'top';
    ctx.font = '14px "Arial", sans-serif';
    ctx.fillStyle = '#f60';
    ctx.fillRect(10, 8, 80, 24);
    ctx.fillStyle = '#069';
    ctx.fillText('Gear95-FP-2026!@#\u0905', 4, 10);
    ctx.fillStyle = 'rgba(102, 204, 0, 0.7)';
    ctx.beginPath();
    ctx.arc(140, 30, 18, 0, Math.PI * 2, true);
    ctx.fill();

    return canvas.toDataURL();
  } catch {
    return 'canvas-err';
  }
}

function getWebGLFingerprint(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl') as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) return 'no-webgl';

    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const vendor = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) || '')
      : '';
    const renderer = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '')
      : '';

    return [
      String(gl.getParameter(gl.VENDOR) || ''),
      String(gl.getParameter(gl.RENDERER) || ''),
      String(gl.getParameter(gl.VERSION) || ''),
      String(gl.getParameter(gl.MAX_TEXTURE_SIZE) || ''),
      String(gl.getParameter(gl.MAX_VERTEX_ATTRIBS) || ''),
      vendor,
      renderer,
    ].join('|');
  } catch {
    return 'webgl-err';
  }
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    try {
      const data = new TextEncoder().encode(input);
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      // Fallback below
    }
  }

  // Deterministic multi-pass FNV-1a 256-bit fallback
  const seeds = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35, 0x27d4eb2f, 0x165667b1, 0x9e3779b1, 0x85ebca77];
  return seeds
    .map((seed, pass) => {
      let h = seed >>> 0;
      for (let i = 0; i < input.length; i++) {
        h ^= input.charCodeAt(i) ^ (pass * 31);
        h = Math.imul(h, 0x01000193) >>> 0;
      }
      return h.toString(16).padStart(8, '0');
    })
    .join('');
}

async function computeDeviceFingerprintHash(): Promise<string> {
  const parts: string[] = [];

  if (typeof screen !== 'undefined') {
    parts.push(
      `scr:${screen.width}x${screen.height}x${screen.colorDepth}x${screen.pixelDepth || ''}`
    );
  }

  if (typeof window !== 'undefined') {
    parts.push(`dpr:${window.devicePixelRatio || 1}`);
  }

  if (typeof navigator !== 'undefined') {
    const nav = navigator as Navigator & { deviceMemory?: number };
    parts.push(`hc:${nav.hardwareConcurrency || ''}`);
    parts.push(`dm:${nav.deviceMemory || ''}`);
    parts.push(`plat:${nav.platform || ''}`);
    parts.push(`mtp:${nav.maxTouchPoints || 0}`);
    parts.push(`lang:${nav.language || ''}`);
  }

  try {
    parts.push(`tz:${Intl.DateTimeFormat().resolvedOptions().timeZone || ''}`);
  } catch {
    // ignore
  }

  parts.push(`cv:${getCanvasFingerprint()}`);
  parts.push(`gl:${getWebGLFingerprint()}`);

  if (isNativeApp()) {
    try {
      const [idInfo, devInfo] = await Promise.all([
        Device.getId().catch(() => null),
        Device.getInfo().catch(() => null),
      ]);
      if (idInfo?.identifier) {
        parts.push(`capid:${idInfo.identifier}`);
      }
      if (devInfo) {
        parts.push(
          `capdev:${devInfo.platform}|${devInfo.manufacturer}|${devInfo.model}|${devInfo.osVersion}`
        );
      }
    } catch {
      // ignore native device info failure
    }
  }

  return await sha256Hex(parts.join('||'));
}

/**
 * Generates a persistent, tamper-resistant device fingerprint hash combining
 * Canvas/WebGL signals, screen/hardware metrics, and native Capacitor Device ID.
 */
export function getDeviceFingerprintHash(): Promise<string> {
  if (!cachedFingerprintPromise) {
    cachedFingerprintPromise = computeDeviceFingerprintHash();
  }
  return cachedFingerprintPromise;
}
