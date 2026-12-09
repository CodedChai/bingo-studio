// Pure draft utilities shared with the server; no renderer/font dependencies.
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
]);
const SIZES = new Set([3, 4, 5]);
const cut = (value, length) =>
  typeof value === "string" ? Array.from(value).slice(0, length).join("") : "";
const validSize = (size) => (SIZES.has(size) ? size : 5);
export const centerIndex = (length, free) =>
  free && [9, 25].includes(length) ? Math.floor(length / 2) : -1;

export function emptyDraft() {
  return {
    title: "",
    size: 5,
    theme: "ink",
    free: false,
    cells: Array(25).fill(""),
  };
}

export function normalizeList(text) {
  if (typeof text !== "string") return [];
  const seen = new Set(),
    result = [];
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

export function parseDraft(value) {
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return emptyDraft();
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    return emptyDraft();
  const size = validSize(value.size);
  return {
    title: cut(typeof value.title === "string" ? value.title.trim() : "", 100),
    size,
    theme:
      typeof value.theme === "string" && THEME_IDS.includes(value.theme)
        ? value.theme
        : "ink",
    free: typeof value.free === "boolean" ? value.free : false,
    cells: Array.from({ length: size * size }, (_, i) =>
      cut(Array.isArray(value.cells) ? value.cells[i] : "", 200),
    ),
  };
}

export function resizeCells(cells, oldSize, newSize) {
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
function secureIndex(bound) {
  const crypto = globalThis.crypto;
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

export function shuffleCells(cells, free = false) {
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

export function importList(text, size = 5, free = false) {
  if (!SIZES.has(size)) throw new RangeError("Choose a 3×3, 4×4, or 5×5 card.");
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
export function validateDraft(value, size, free) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !SIZES.has(value.size) ||
    value.size !== size ||
    typeof value.free !== "boolean" ||
    value.free !== free ||
    !THEME_IDS.includes(value.theme) ||
    typeof value.title !== "string" ||
    Array.from(value.title).length > 100 ||
    !Array.isArray(value.cells) ||
    value.cells.length !== size * size ||
    value.cells.some(
      (cell) => typeof cell !== "string" || Array.from(cell).length > 200,
    )
  )
    throw new RangeError(
      "Invalid draft: match room rules and title/cell limits; no predictions are discarded.",
    );
  return {
    title: value.title,
    size: value.size,
    theme: value.theme,
    free: value.free,
    cells: [...value.cells],
  };
}
