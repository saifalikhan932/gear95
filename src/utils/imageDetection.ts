import * as pdfjsLib from 'pdfjs-dist';
import type { DetectedImageFrame } from '../types/pdf';

type Mat6 = [number, number, number, number, number, number];

function mulMat(m1: Mat6, m2: Mat6): Mat6 {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMat(m: Mat6, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/**
 * Inspects a PDF page's operator list to detect embedded images and their
 * normalized [0..1] top-left bounding boxes in viewport coordinates.
 */
export async function extractEmbeddedImageFrames(
  page: pdfjsLib.PDFPageProxy,
  pageIndex: number,
  viewport: pdfjsLib.PageViewport
): Promise<DetectedImageFrame[]> {
  try {
    const opList = await page.getOperatorList();
    const { OPS } = pdfjsLib;

    const stack: Mat6[] = [];
    let ctm: Mat6 = [1, 0, 0, 1, 0, 0];
    const vpMat = viewport.transform as Mat6;

    const frames: DetectedImageFrame[] = [];
    const vw = Math.max(1, viewport.width);
    const vh = Math.max(1, viewport.height);

    for (let i = 0; i < opList.fnArray.length; i++) {
      const fn = opList.fnArray[i];
      const args = opList.argsArray[i];

      if (fn === OPS.save) {
        stack.push([...ctm] as Mat6);
      } else if (fn === OPS.restore) {
        ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
      } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
        ctm = mulMat(ctm, args.slice(0, 6) as Mat6);
      } else if (
        fn === OPS.paintImageXObject ||
        fn === OPS.paintInlineImageXObject ||
        fn === OPS.paintImageMaskXObject ||
        fn === OPS.paintImageXObjectRepeat
      ) {
        const fullMat = mulMat(vpMat, ctm);
        const corners = [
          applyMat(fullMat, 0, 0),
          applyMat(fullMat, 1, 0),
          applyMat(fullMat, 0, 1),
          applyMat(fullMat, 1, 1),
        ];

        const xs = corners.map((c) => c[0]);
        const ys = corners.map((c) => c[1]);
        const minX = Math.max(0, Math.min(...xs));
        const maxX = Math.min(vw, Math.max(...xs));
        const minY = Math.max(0, Math.min(...ys));
        const maxY = Math.min(vh, Math.max(...ys));

        const w = maxX - minX;
        const h = maxY - minY;

        // Ignore tiny 1-2px spacer masks and full-page background masks > 97%
        if (w >= 18 && h >= 18 && !(w > vw * 0.97 && h > vh * 0.97)) {
          const nx = minX / vw;
          const ny = minY / vh;
          const nw = w / vw;
          const nh = h / vh;

          // Deduplicate near-identical overlapping frames
          const dup = frames.some(
            (f) =>
              Math.abs(f.nx - nx) < 0.015 &&
              Math.abs(f.ny - ny) < 0.015 &&
              Math.abs(f.nw - nw) < 0.02 &&
              Math.abs(f.nh - nh) < 0.02
          );
          if (!dup) {
            frames.push({
              id: `p${pageIndex}-img-${frames.length}`,
              pageIndex,
              nx,
              ny,
              nw,
              nh,
            });
          }
        }
      }
    }

    return frames;
  } catch {
    return [];
  }
}
