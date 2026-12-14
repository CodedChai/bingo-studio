import { normalizeList, parseDraft } from "./core.ts";
import { isBoardSize, type Draft } from "./draft-model.ts";
export function limitText(value: unknown, max: number): string {
  return Array.from(typeof value === "string" ? value : "")
    .slice(0, max)
    .join("");
}
export function countFilled(state: Pick<Draft, "free" | "size" | "cells">): number {
  const center =
    state.free && state.size % 2 ? Math.floor(state.cells.length / 2) : -1;
  return state.cells.reduce(
    (n: number, text: string, i: number) => n + (i === center || !!text.trim() ? 1 : 0),
    0,
  );
}
export function hasContent(state: Pick<Draft, "title" | "cells">): boolean {
  return !!state.title.trim() || state.cells.some((s) => s.trim());
}
export function changeGrid(state: Draft, size: number, {trim=false}: {trim?: boolean} = {}): Draft {
  if (!isBoardSize(size))
    throw new RangeError("Choose a 3 × 3, 4 × 4, or 5 × 5 grid.");
  if (size === state.size) return parseDraft(state);
  const free = state.free && size % 2 === 1;
  const entries = state.cells.filter((s) => s.trim());
  const capacity = size * size - (free ? 1 : 0);
  if (entries.length > capacity && trim !== true)
    throw Object.assign(new RangeError(
      `A ${size} × ${size} card has room for ${capacity} predictions. Remove ${entries.length - capacity} first, or keep this grid.`,
    ),{code:'grid_overflow'});
  let k = 0;
  const cells = Array.from({ length: size * size }, (_, i) =>
    free && i === Math.floor((size * size) / 2) ? "" : entries[k++] || "",
  );
  return { ...parseDraft(state), size, free, cells };
}
export function exportFilename(title: unknown): string {
  const name = String(title || "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}\-_ ]/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 80);
  return `${name || "bingo-card"}.png`;
}
export function importStats(text: unknown, size: number, free: boolean) {
  const raw = String(text || "")
    .split(/\r\n|[\r\n\u2028\u2029]/u)
    .map((s) => s.trim())
    .filter(Boolean);
  const unique = normalizeList(text).length,
    capacity = size * size - (free && size % 2 ? 1 : 0);
  const error = raw.some((s) => Array.from(s).length > 200)
    ? "Keep each prediction under 200 characters so it stays readable."
    : unique > capacity
      ? `Your list has ${unique} predictions, but this card has ${capacity} squares. Remove ${unique - capacity} or use a larger grid.`
      : "";
  return { unique, capacity, duplicates: raw.length - unique, error };
}
