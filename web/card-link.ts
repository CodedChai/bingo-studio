// Prefilled card links: a whole card in a readable URL, so a person or an AI
// assistant can hand someone a ready-made card without any backend.
//
//   https://<site>/#title=Oscars%202027&items=Speech%20gets%20played%20off|Someone%20cries
//
// Parameters (hash or query string; the hash is preferred because it never
// reaches the server):
//   title  card title (up to 100 characters)
//   items  squares separated by "|" or newlines (up to 200 characters each)
//   size   3, 4 or 5 (optional; otherwise the smallest card that fits, up to 5)
//   free   1 or 0 for a free center square (optional; on when a 3×3 or 5×5
//          card has a spare square)
//   theme  a theme id such as neon or manga (optional)
import { parseDraft, centerIndex } from "./draft-model.ts";

const KEYS = ["title", "items", "size", "free", "theme"];
const TRUE = new Set(["1", "true", "yes", "on"]);
const FALSE = new Set(["0", "false", "no", "off"]);

function paramsFrom(href: string): {params: URLSearchParams; from: "hash" | "query"} | null {
  const url = new URL(href);
  const hash = url.hash.replace(/^#/, "");
  // Room routes (#/room/…, #/recover/…) belong to rooms, never to card links.
  if (hash && !hash.startsWith("/")) {
    const params = new URLSearchParams(hash);
    if (params.has("title") || params.has("items")) return { params, from: "hash" };
  }
  if (url.searchParams.has("title") || url.searchParams.has("items"))
    return { params: url.searchParams, from: "query" };
  return null;
}

// Returns null when the URL carries no card. Otherwise returns the draft to
// load, how many listed items did not fit, and the URL with the card removed.
export function readCardLink(
  href: string,
  { themes = [], fallbackTheme = "ink" }: { themes?: readonly string[]; fallbackTheme?: string } = {},
) {
  const found = paramsFrom(href);
  if (!found) return null;
  const { params, from } = found;
  const seen = new Set<string>();
  const items = (params.get("items") || "")
    .split(/\||\r\n|[\n\r]/u)
    .map((item) => item.replace(/\s+/gu, " ").trim())
    .filter((item) => {
      const key = item.toLowerCase();
      if (!item || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  const requested = Number(params.get("size"));
  const freeParam = (params.get("free") || "").toLowerCase();
  let size = [3, 4, 5].includes(requested)
    ? requested
    : items.length <= 9 ? 3 : items.length <= 16 ? 4 : 5;
  let free = TRUE.has(freeParam)
    ? true
    : FALSE.has(freeParam)
      ? false
      : size % 2 === 1 && items.length < size * size;
  if (size === 4) free = false;
  const length = size * size,
    center = centerIndex(length, free),
    capacity = length - (center >= 0 ? 1 : 0);
  let next = 0;
  const cells = Array.from({ length }, (_, i) =>
    i === center ? "" : (items[next++] ?? ""),
  );
  const requestedTheme = params.get("theme");
  const theme = requestedTheme !== null && themes.includes(requestedTheme) ? requestedTheme : fallbackTheme;
  const draft = parseDraft({ title: params.get("title") || "", size, free, theme, cells });
  const clean = new URL(href);
  if (from === "hash") clean.hash = "";
  else for (const key of KEYS) clean.searchParams.delete(key);
  return {
    draft,
    dropped: Math.max(0, items.length - capacity),
    cleanURL: clean.href.replace(/#$/, ""),
  };
}

// Builds a link that readCardLink turns back into the same card.
export function cardLink(base: string, value: unknown): string {
  const draft = parseDraft(value);
  const center = centerIndex(draft.cells.length, draft.free);
  const items = draft.cells
    .filter((cell, i) => i !== center && cell.trim())
    .map((cell) => cell.replace(/\|/g, "/"));
  const params = new URLSearchParams();
  if (draft.title) params.set("title", draft.title);
  params.set("items", items.join("|"));
  params.set("size", String(draft.size));
  params.set("free", draft.free ? "1" : "0");
  params.set("theme", draft.theme);
  const url = new URL(base);
  url.search = "";
  // Spaces as %20 rather than "+", which reads oddly in chat apps.
  url.hash = params.toString().replace(/\+/g, "%20");
  return url.href;
}
