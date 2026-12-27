import type * as MupdfType from 'mupdf';

export type MupdfModule = typeof MupdfType;

const WASM_CACHE_NAME = 'gear95-wasm-v1';
const MUPDF_WASM_FILENAME = 'mupdf-wasm.wasm';
const MUPDF_CDN_URLS = [
  'https://cdn.jsdelivr.net/npm/mupdf@1.28.6/dist/mupdf-wasm.wasm',
  'https://unpkg.com/mupdf@1.28.6/dist/mupdf-wasm.wasm',
];

let mupdfPromise: Promise<MupdfModule> | null = null;
let cachedMupdfWasmBytes: ArrayBuffer | null = null;

function isValidWasmBinary(buf: ArrayBuffer | null | undefined): buf is ArrayBuffer {
  if (!buf || buf.byteLength < 1024) return false;
  const view = new Uint8Array(buf, 0, 4);
  // Check \0asm magic header
  return view[0] === 0x00 && view[1] === 0x61 && view[2] === 0x73 && view[3] === 0x6d;
}

export async function fetchAndCacheWasmBinary(
  filename: string,
  cdnUrls: string[]
): Promise<ArrayBuffer> {
  const localCandidates = [`./wasm/${filename}`, `/wasm/${filename}`];
  const allUrls = [...localCandidates, ...cdnUrls];

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(WASM_CACHE_NAME);
      for (const candidate of allUrls) {
        const hit = await cache.match(candidate);
        if (hit && hit.ok) {
          const buf = await hit.arrayBuffer();
          if (isValidWasmBinary(buf)) return buf;
        }
      }
    } catch {
      // CacheStorage unavailable; fall through to network/local fetch
    }
  }

  for (const url of allUrls) {
    try {
      const res = await fetch(url, { cache: 'force-cache' });
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      if (!isValidWasmBinary(buf)) continue;

      if (typeof caches !== 'undefined') {
        try {
          const cache = await caches.open(WASM_CACHE_NAME);
          await cache.put(
            url,
            new Response(buf.slice(0), {
              headers: { 'Content-Type': 'application/wasm' },
            })
          );
        } catch {
          // Ignore quota / opaque cache write failure
        }
      }
      return buf;
    } catch {
      // Try next static or CDN mirror
    }
  }

  throw new Error(`Unable to fetch WebAssembly binary (${filename}) from static assets or CDN.`);
}

/**
 * Asynchronously loads Artifex MuPDF C++ WebAssembly on demand so initial page load stays zero-cost.
 * Fetches ./wasm/mupdf-wasm.wasm first (offline PWA & Capacitor Android/iOS) with CDN + CacheStorage fallback.
 */
export async function loadMupdf(): Promise<MupdfModule> {
  if (mupdfPromise) return mupdfPromise;

  mupdfPromise = (async () => {
    if (!cachedMupdfWasmBytes) {
      cachedMupdfWasmBytes = await fetchAndCacheWasmBinary(
        MUPDF_WASM_FILENAME,
        MUPDF_CDN_URLS
      );
    }

    const wasmCopy = cachedMupdfWasmBytes.slice(0);
    const g = globalThis as Record<string, unknown>;
    g.$libmupdf_wasm_Module = {
      wasmBinary: wasmCopy,
      locateFile: (file: string) => {
        if (file.endsWith('.wasm')) return `./wasm/${MUPDF_WASM_FILENAME}`;
        return `./wasm/${file}`;
      },
    };

    const mod = await import('mupdf');
    return (mod.default ?? mod) as MupdfModule;
  })().catch((err) => {
    mupdfPromise = null;
    throw err;
  });

  return mupdfPromise;
}

export function isMupdfLoaded(): boolean {
  return mupdfPromise !== null && cachedMupdfWasmBytes !== null;
}
