// Pure draft utilities shared with the server; no renderer/font dependencies.
/** A parsed JSON object whose fields have not been validated yet. */
export type Untrusted<T> = { [K in keyof T]?: unknown };
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
export const THEME_IDS = Object.freeze([
  "ink",
  "sea",
  "rose",
  "neon",
  "manga",
  "afterhours",
  "blueprint",
  "bubblegum",
  "space",
  "diner",
  "pixel",
  "beach",
  "spooky",
  "western",
  "sweater",
  "torii",
  "deepsea",
  "crayon",
  "casino",
] as const);
export type ThemeId = (typeof THEME_IDS)[number];
export type BoardSize = 3 | 4 | 5;
export interface Draft {
  title: string;
  size: BoardSize;
  theme: ThemeId;
  free: boolean;
  cells: string[];
}
export const isThemeId = (value: unknown): value is ThemeId =>
  (THEME_IDS as readonly unknown[]).includes(value);
export const isBoardSize = (value: unknown): value is BoardSize =>
  SIZES.has(value as BoardSize);
const SIZES: ReadonlySet<unknown> = new Set<BoardSize>([3, 4, 5]);
const cut = (value: unknown, length: number): string =>
  typeof value === "string" ? Array.from(value).slice(0, length).join("") : "";
const validSize = (size: unknown): BoardSize => (isBoardSize(size) ? size : 5);
export const centerIndex = (length: number, free: boolean): number =>
  free && [9, 25].includes(length) ? Math.floor(length / 2) : -1;

export function emptyDraft(): Draft {
  return {
    title: "",
    size: 5,
    theme: "ink",
    free: false,
    cells: Array(25).fill(""),
  };
}

export function normalizeList(text: unknown): string[] {
  if (typeof text !== "string") return [];
  const seen = new Set<string>(),
    result: string[] = [];
  for (const line of text.split(/\r\n|[\n\r\u2028\u2029]/u)) {
    const value = cut(line.trim(), 200),
      key = value.toLowerCase();
    if (!value || seen.has(key)) continue;
    seen.add(key);
    result.push(value);
    if (result.length === 500) break;
  }
  return result;
}

export function parseDraft(input: unknown): Draft {
  let value = input;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return emptyDraft();
    }
  }
  if (!isRecord(value)) return emptyDraft();
  const v: Untrusted<Draft> = value;
  const size = validSize(v.size);
  return {
    title: cut(typeof v.title === "string" ? v.title.trim() : "", 100),
    size,
    theme: isThemeId(v.theme) ? v.theme : "ink",
    free: typeof v.free === "boolean" ? v.free : false,
    cells: Array.from({ length: size * size }, (_, i) =>
      cut(Array.isArray(v.cells) ? v.cells[i] : "", 200),
    ),
  };
}

export function resizeCells(
  cells: unknown,
  oldSize: unknown,
  newSize: unknown,
): string[] {
  const length = validSize(newSize) ** 2;
  const source = Array.isArray(cells)
    ? cells.slice(0, validSize(oldSize) ** 2)
    : [];
  const filled = source
    .filter((value) => typeof value === "string" && value.trim())
    .map((value) => cut(value, 200));
  return Array.from({ length }, (_, i) => filled[i] ?? "");
}

// Rejection sampling avoids modulo bias; never silently use Math.random.
function secureIndex(bound: number): number {
  const crypto = (globalThis as { crypto?: Crypto }).crypto;
  if (!crypto?.getRandomValues)
    throw new Error(
      "Secure shuffle requires a browser with crypto.getRandomValues.",
    );
  const limit = 0x100000000 - (0x100000000 % bound),
    word = new Uint32Array(1);
  do {
    crypto.getRandomValues(word);
  } while (word[0] >= limit);
  return word[0] % bound;
}

export function shuffleCells<T>(cells: T[], free = false): T[] {
  if (!Array.isArray(cells)) return [];
  const result = cells.slice(),
    center = centerIndex(result.length, free);
  const indices = Array.from({ length: result.length }, (_, i) => i).filter(
    (i) => i !== center,
  );
  for (let i = indices.length - 1; i > 0; i--) {
    const j = secureIndex(i + 1),
      a = indices[i],
      b = indices[j];
    [result[a], result[b]] = [result[b], result[a]];
  }
  return result;
}

export function importList(
  text: unknown,
  size: number = 5,
  free = false,
): string[] {
  if (!isBoardSize(size)) throw new RangeError("Choose a 3×3, 4×4, or 5×5 card.");
  const lines = normalizeList(text),
    length = size * size,
    center = centerIndex(length, free);
  const capacity = length - (center >= 0 ? 1 : 0);
  if (lines.length > capacity)
    throw new RangeError(
      `This card has room for ${capacity} phrases, but your list contains ${lines.length}. Remove ${lines.length - capacity} phrases or choose a larger card.`,
    );
  let source = 0;
  return Array.from({ length }, (_, i) =>
    i === center ? "" : (lines[source++] ?? ""),
  );
}

// Network input is strict. Standalone parseDraft intentionally remains forgiving.
export function validateDraft(
  value: unknown,
  size: BoardSize,
  free: boolean,
): Draft {
  const v: Untrusted<Draft> = isRecord(value) ? value : {};
  if (
    !isRecord(value) ||
    !isBoardSize(v.size) ||
    v.size !== size ||
    typeof v.free !== "boolean" ||
    v.free !== free ||
    !isThemeId(v.theme) ||
    typeof v.title !== "string" ||
    Array.from(v.title).length > 100 ||
    !Array.isArray(v.cells) ||
    v.cells.length !== size * size ||
    v.cells.some(
      (cell: unknown) =>
        typeof cell !== "string" || Array.from(cell).length > 200,
    )
  )
    throw new RangeError(
      "Invalid draft: match room rules and title/cell limits; no predictions are discarded.",
    );
  return {
    title: v.title,
    size: v.size,
    theme: v.theme,
    free: v.free,
    cells: [...(v.cells as string[])],
  };
}
