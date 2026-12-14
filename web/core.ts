// Static ES module: works in Node and modern browsers without runtime installs.
import { ART_PALETTES, artLayout, themedCardSVG } from './theme-art.ts';
export interface Palette { paper: string; text: string; accent: string; muted: string }
// ART_PALETTES supplies a palette for every other ThemeId.
const THEMES = {
  ink: {
    paper: "#f8f5ee",
    text: "#243b36",
    accent: "#c3dbc8",
    muted: "#62726a",
  },
  sea: {
    paper: "#f1f7fa",
    text: "#173c58",
    accent: "#c3e1ed",
    muted: "#567485",
  },
  rose: {
    paper: "#fcf3f1",
    text: "#672c40",
    accent: "#edc9cc",
    muted: "#926371",
  },
  ...ART_PALETTES,
} as Record<ThemeId, Palette>;
import { parseDraft, centerIndex, type ThemeId } from './draft-model.ts';
export { emptyDraft, normalizeList, parseDraft, resizeCells, shuffleCells, importList } from './draft-model.ts';

export function escapeXML(value: unknown): string {
  return String(value ?? "")
    .replace(
      /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,
      "",
    )
    .replace(
      /[&<>"']/g,
      (ch) =>
        (({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&apos;",
        }) as Record<string, string>)[ch],
    );
}

export function wrapText(text: unknown, maxChars: number, maxLines = Infinity): string[] {
  if (typeof text !== "string" || !text.trim()) return [];
  const width = Number.isFinite(maxChars)
    ? Math.max(1, Math.floor(maxChars))
    : 200;
  const limit = Number.isFinite(maxLines)
    ? Math.max(0, Math.floor(maxLines))
    : Infinity;
  const lines: string[] = [];
  for (const paragraph of text.split(/\r\n|[\r\n\u2028\u2029]/u)) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/u).filter(Boolean)) {
      let chars = Array.from(word);
      if (line && Array.from(line).length + 1 + chars.length <= width) {
        line += ` ${word}`;
        continue;
      }
      if (line) {
        lines.push(line);
        line = "";
      }
      while (chars.length > width) {
        lines.push(chars.slice(0, width).join(""));
        chars = chars.slice(width);
      }
      line = chars.join("");
    }
    if (line) lines.push(line);
  }
  return lines.slice(0, limit);
}

// Conservative width estimate; SVG textLength only compresses unusually wide lines.
function estimatedWidth(text: string, fontSize: number): number {
  return (
    Array.from(text).reduce(
      (sum: number, ch: string) =>
        sum +
        (/\s/u.test(ch)
          ? 0.3
          : /[MW@#%]/u.test(ch)
            ? 0.95
            : /[^\u0000-\u024f]/u.test(ch)
              ? 1
              : 0.6),
      0,
    ) * fontSize
  );
}
function textBlock(text: string, x: number, y: number, width: number, height: number, startSize: number, color: string, extra = "", wholeWords = false): string {
  // Stored newlines remain intact; export reflows whitespace to keep all text legible.
  text = text.replace(/\s+/gu, " ").trim();
  const words = text.split(" ").filter(Boolean);
  let fontSize = wholeWords
      ? Math.min(startSize, width / Math.max(...words.map(word => estimatedWidth(word, 1))))
      : startSize,
    lines: string[];
  do {
    if (wholeWords) {
      lines = [];
      let line = "";
      for (const word of words) {
        const trial = line ? `${line} ${word}` : word;
        if (line && estimatedWidth(trial, fontSize) > width) {
          lines.push(line);
          line = word;
        } else line = trial;
      }
      if (line) lines.push(line);
      if (lines.length * fontSize * 1.2 <= height &&
          lines.every(line => estimatedWidth(line, fontSize) <= width)) break;
      // No minimum size and no compressed leading for intact cell tokens.
      fontSize -= Math.min(1, fontSize * .1);
    } else {
      const columns = Math.max(1, Math.floor(width / (fontSize * 0.59)));
      lines = wrapText(text, columns);
      if (lines.length * fontSize * 1.2 <= height || fontSize <= 18) break;
      fontSize -= 1;
    }
  } while (true);
  const leading = wholeWords ? fontSize * 1.2 : Math.min(fontSize * 1.2, height / Math.max(1, lines.length));
  const top = y - ((lines.length - 1) * leading) / 2;
  // Classic faces use system fonts. Give each cell line the fitted width so a
  // substituted font (including Unicode fallback) cannot undo the width check.
  // Titles retain their existing spacing and headline wrapping.
  return `<text x="${x}" y="${top}" fill="${color}" font-size="${fontSize}" text-anchor="middle" dominant-baseline="central" ${extra}>${lines.map((line, i) => {
    const measured = estimatedWidth(line, fontSize);
    const length = wholeWords ? Math.min(width, measured) : measured > width ? width : null;
    return `<tspan x="${x}" y="${top + i * leading}"${length !== null ? ` textLength="${length}" lengthAdjust="spacingAndGlyphs"` : ""}>${escapeXML(line)}</tspan>`;
  }).join("")}</text>`;
}

// Accept a draft or theme id. Coordinates match synchronous exported artwork.
export function getCardLayout(value: unknown) {
  const theme = typeof value === 'string' && Object.hasOwn(THEMES, value)
    ? value : parseDraft(value).theme;
  if (Object.hasOwn(ART_PALETTES, theme)) return artLayout();
  return { title:{x:135,y:176,width:1330,height:154}, grid:{x:105,y:390,width:1390,height:1390} };
}

// Public address printed small on downloaded and printed cards, so a shared
// image leads back to the app. Update this when the site moves to a custom domain.
export const SITE_HOST = "bingo-studio-adb.pages.dev";

// Baselines that sit level with each poster's own footer line.
const CREDIT_BASELINE: Partial<Record<ThemeId, number>> = { pixel: 1871, western: 1875, casino: 1869 };

// Adds the site credit to an exported card. The in-app preview stays clean.
export function withSiteCredit(svg: string, value: unknown): string {
  const theme = parseDraft(value).theme,
    art = Object.hasOwn(ART_PALETTES, theme),
    color = THEMES[theme].muted,
    y = art ? CREDIT_BASELINE[theme] ?? 1882 : 1844;
  const credit = `<text data-site-credit="" x="800" y="${y}" text-anchor="middle" fill="${color}" fill-opacity="0.85" font-family="Arial, Helvetica, sans-serif" font-size="17" letter-spacing="2">${escapeXML(SITE_HOST)}</text>`;
  const end = svg.lastIndexOf("</svg>");
  return end < 0 ? svg : svg.slice(0, end) + credit + svg.slice(end);
}

export function cardSVG(value: unknown, { marked = false }: { marked?: boolean } = {}): string {
  const state = parseDraft(value),
    palette = THEMES[state.theme];
  if (Object.hasOwn(ART_PALETTES, state.theme)) return themedCardSVG(state, { marked });
  const x = 105,
    y = 390,
    edge = 1390,
    cell = edge / state.size;
  const center = centerIndex(state.cells.length, state.free);
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1900" viewBox="0 0 1600 1900" role="img">',
    `<title>${escapeXML(state.title || "Bingo")}</title>`,
    `<rect width="1600" height="1900" fill="${palette.paper}"/>`,
    `<g font-family="Arial, Helvetica, sans-serif">`,
    `<path d="M105 91H1495" stroke="${palette.text}" stroke-width="3"/>`,
    `<text x="800" y="145" text-anchor="middle" fill="${palette.muted}" font-size="23" letter-spacing="12">BINGO</text>`,
    textBlock(
      state.title || "Bingo",
      800,
      253,
      1330,
      154,
      76,
      palette.text,
      'font-weight="700"',
    ),
    `<rect x="${x}" y="${y}" width="${edge}" height="${edge}" rx="20" fill="none" stroke="${palette.text}" stroke-width="3"/>`,
  ];
  for (let i = 0; i < state.cells.length; i++) {
    const left = x + (i % state.size) * cell,
      top = y + Math.floor(i / state.size) * cell;
    const free = i === center;
    svg.push(`<g data-cell="${i}">`);
    if (free)
      svg.push(
        `<rect x="${left + 9}" y="${top + 9}" width="${cell - 18}" height="${cell - 18}" rx="12" fill="${palette.accent}"/>`,
      );
    // Optional marked exports visually mark the reserved free square only; no play state is stored.
    if (free && marked)
      svg.push(
        `<circle cx="${left + cell / 2}" cy="${top + cell / 2}" r="${cell * 0.36}" fill="none" stroke="${palette.text}" stroke-width="3" opacity="0.2"/>`,
      );
    const label = free ? "FREE" : state.cells[i];
    if (label.trim())
      svg.push(
        '<g data-cell-label="">',
        textBlock(
          label,
          left + cell / 2,
          top + cell / 2,
          cell - 40,
          cell - 46,
          free ? 38 : state.size === 3 ? 40 : state.size === 4 ? 33 : 29,
          palette.text,
          free ? 'font-weight="700" letter-spacing="4"' : 'font-weight="600"',
          true,
        ),
        "</g>",
      );
    svg.push("</g>");
  }
  for (let i = 1; i < state.size; i++) {
    const offset = i * cell;
    svg.push(
      `<path d="M${x + offset} ${y}V${y + edge} M${x} ${y + offset}H${x + edge}" fill="none" stroke="${palette.text}" stroke-width="2"/>`,
    );
  }
  svg.push(
    `<text x="105" y="1844" font-size="18" fill="${palette.muted}" letter-spacing="3">BINGO STUDIO</text>`,
    `<path d="M1345 1836H1495" stroke="${palette.muted}" stroke-width="2"/>`,
    "</g></svg>",
  );
  return svg.join("");
}
