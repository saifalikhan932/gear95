import { fetchAndCacheWasmBinary } from './mupdfLoader';

const HARFBUZZ_WASM_FILENAME = 'harfbuzz.wasm';
const HARFBUZZ_CDN_URLS = [
  'https://cdn.jsdelivr.net/npm/harfbuzzjs@1.6.4/dist/harfbuzz.wasm',
  'https://unpkg.com/harfbuzzjs@1.6.4/dist/harfbuzz.wasm',
];

type HbModule = typeof import('harfbuzzjs');

interface CachedHbFont {
  blob: InstanceType<HbModule['Blob']>;
  face: InstanceType<HbModule['Face']>;
  font: InstanceType<HbModule['Font']>;
  upem: number;
}

export interface ShapedGlyph {
  gid: number;
  xOffsetPts: number;
  yOffsetPts: number;
  xAdvancePts: number;
}

let hbPromise: Promise<HbModule> | null = null;
const cachedHbFonts = new Map<string, CachedHbFont>();

/**
 * Loads HarfBuzz C++ WebAssembly lazily for OpenType GSUB/GPOS Devanagari & Indic shaping.
 * Ensures offline/Electron file:// loads never fail by patching transient fetch for harfbuzz.wasm.
 */
async function loadHarfBuzz(): Promise<HbModule> {
  if (hbPromise) return hbPromise;

  hbPromise = (async () => {
    let wasmBytes: ArrayBuffer | null = null;
    try {
      wasmBytes = await fetchAndCacheWasmBinary(
        HARFBUZZ_WASM_FILENAME,
        HARFBUZZ_CDN_URLS
      );
    } catch {
      wasmBytes = null;
    }

    const origFetch = typeof window !== 'undefined' && window.fetch ? window.fetch.bind(window) : null;
    if (wasmBytes && typeof window !== 'undefined' && origFetch) {
      const capturedBytes = wasmBytes;
      window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (/harfbuzz(?:-[a-z0-9_-]+)?\.wasm(?:$|\?)/i.test(url)) {
          return new Response(capturedBytes.slice(0), {
            status: 200,
            headers: { 'Content-Type': 'application/wasm' },
          });
        }
        return origFetch(input, init);
      }) as typeof window.fetch;
    }

    try {
      return await import('harfbuzzjs');
    } finally {
      if (origFetch && typeof window !== 'undefined') {
        window.fetch = origFetch;
      }
    }
  })().catch((err) => {
    hbPromise = null;
    throw err;
  });

  return hbPromise;
}

/**
 * Shapes complex Devanagari/Indic text runs into GSUB/GPOS-positioned glyph IDs
 * so conjuncts (e.g. न्म) and pre-base matras (e.g. ति) draw as true native vector glyphs.
 */
export async function shapeTextWithHarfBuzz(
  text: string,
  ttfBytes: Uint8Array,
  fontCacheKey: string,
  fontSizePts: number
): Promise<{ glyphs: ShapedGlyph[]; totalAdvancePts: number }> {
  const hb = await loadHarfBuzz();
  let entry = cachedHbFonts.get(fontCacheKey);
  if (!entry) {
    const blob = new hb.Blob(ttfBytes);
    const face = new hb.Face(blob, 0);
    const font = new hb.Font(face);
    const upem = face.upem || 1000;
    entry = { blob, face, font, upem };
    cachedHbFonts.set(fontCacheKey, entry);
  }

  const buf = new hb.Buffer();
  buf.addText(text);
  buf.guessSegmentProperties();
  hb.shape(entry.font, buf);
  const infos = buf.getGlyphInfosAndPositions();

  const scale = fontSizePts / Math.max(1, entry.upem);
  let totalAdvancePts = 0;
  const glyphs: ShapedGlyph[] = infos.map((g) => {
    const adv = (g.xAdvance || 0) * scale;
    const item: ShapedGlyph = {
      gid: g.codepoint,
      xOffsetPts: (g.xOffset || 0) * scale,
      yOffsetPts: (g.yOffset || 0) * scale,
      xAdvancePts: adv,
    };
    totalAdvancePts += adv;
    return item;
  });

  return { glyphs, totalAdvancePts };
}

/**
 * Encodes UTF-16BE hex string (with BOM FEFF) for PDF /Span <</ActualText <...>>> BDC ... EMC
 * so shaped Devanagari glyph streams remain 100% copy-pasteable and searchable.
 */
export function toPdfUtf16BeHex(text: string): string {
  let hex = 'FEFF';
  for (let i = 0; i < text.length; i++) {
    hex += text.charCodeAt(i).toString(16).padStart(4, '0');
  }
  return hex;
}
