export interface SavedSignature {
  id: string;
  label: string;
  dataUrl: string;
  createdAt: number;
}

const VAULT_KEY = 'gear95-signature-vault-v1';
const MAX_SIGNATURES = 12;

export function getSavedSignatures(): SavedSignature[] {
  try {
    const raw = localStorage.getItem(VAULT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedSignature[]) : [];
  } catch {
    return [];
  }
}

export function saveSignatureToVault(dataUrl: string, label?: string): SavedSignature[] {
  const existing = getSavedSignatures();
  // Avoid exact duplicate dataUrl
  const filtered = existing.filter((s) => s.dataUrl !== dataUrl);
  const entry: SavedSignature = {
    id: `sig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    label: label?.trim() || `Signature ${existing.length + 1}`,
    dataUrl,
    createdAt: Date.now(),
  };
  const next = [entry, ...filtered].slice(0, MAX_SIGNATURES);
  try {
    localStorage.setItem(VAULT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function deleteSignatureFromVault(id: string): SavedSignature[] {
  const next = getSavedSignatures().filter((s) => s.id !== id);
  try {
    localStorage.setItem(VAULT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}
