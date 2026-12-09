import type { ToolId } from '../types/pdf';

const FAVORITES_KEY = 'gear95-favorite-tools-v1';
const DEFAULT_FAVORITES: ToolId[] = ['edit-pdf', 'sign-pdf', 'merge-pdf'];

export function getFavoriteToolIds(): ToolId[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return DEFAULT_FAVORITES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ToolId[]) : DEFAULT_FAVORITES;
  } catch {
    return DEFAULT_FAVORITES;
  }
}

export function toggleFavoriteToolId(id: ToolId): ToolId[] {
  const current = getFavoriteToolIds();
  const next = current.includes(id)
    ? current.filter((t) => t !== id)
    : [id, ...current];
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}
