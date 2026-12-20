import { applyTargetKbToPdf } from './pdfTools';
import { downloadBytes } from './pdfWorker';
import { hapticNotify, hapticTap } from './haptics';
import { reportSystemError } from './systemErrorTracker';

interface BaseGuardOptions {
  toolName: string;
  requireAuthForAction?: () => boolean;
  consumeTrialOrRequirePro: () => Promise<boolean>;
  onError?: (message: string) => void;
}

export interface ExportToolPdfOptions extends BaseGuardOptions {
  pdfBytes: Uint8Array;
  fileName: string;
  targetKb?: number | null;
  source?: 'edited' | 'scanned' | 'converted';
}

export interface ExportToolBlobOptions extends BaseGuardOptions {
  data: Uint8Array | Blob;
  fileName: string;
  mimeType: string;
  source?: 'edited' | 'scanned' | 'converted';
}

/**
 * Safely applies optional Target KB compression, enforces Auth & Trial/Pro gate,
 * saves via unified native-root-Downloads / web download pipeline, and reports any error
 * to Admin Live System Alerts.
 */
export async function exportToolPdfSafely(opts: ExportToolPdfOptions): Promise<boolean> {
  hapticTap('medium');
  if (opts.requireAuthForAction && !opts.requireAuthForAction()) {
    return false;
  }
  if (!(await opts.consumeTrialOrRequirePro())) {
    return false;
  }
  try {
    const finalBytes = await applyTargetKbToPdf(opts.pdfBytes, opts.targetKb ?? null);
    const ok = await downloadBytes(
      finalBytes,
      opts.fileName,
      'application/pdf',
      opts.source ?? 'converted'
    );
    if (ok) {
      hapticNotify('success');
    }
    return ok;
  } catch (err) {
    const msg = err instanceof Error ? err.message : `Failed to export ${opts.fileName}.`;
    opts.onError?.(msg);
    void reportSystemError(opts.toolName, msg, err instanceof Error ? err.stack : undefined);
    return false;
  }
}

/**
 * Safely exports a JPG/PNG/DOCX/XLSX/PPTX/CSV/ZIP/TXT output through Auth & Trial gate
 * and reports any failure to Admin Live System Alerts.
 */
export async function exportToolBlobSafely(opts: ExportToolBlobOptions): Promise<boolean> {
  hapticTap('medium');
  if (opts.requireAuthForAction && !opts.requireAuthForAction()) {
    return false;
  }
  if (!(await opts.consumeTrialOrRequirePro())) {
    return false;
  }
  try {
    const ok = await downloadBytes(
      opts.data,
      opts.fileName,
      opts.mimeType,
      opts.source ?? 'converted'
    );
    if (ok) {
      hapticNotify('success');
    }
    return ok;
  } catch (err) {
    const msg = err instanceof Error ? err.message : `Failed to export ${opts.fileName}.`;
    opts.onError?.(msg);
    void reportSystemError(opts.toolName, msg, err instanceof Error ? err.stack : undefined);
    return false;
  }
}
