import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import {
  normalizeList,
  parseDraft,
  emptyDraft,
  resizeCells,
  shuffleCells,
  importList,
  escapeXML,
  wrapText,
  cardSVG,
} from "./core.js";
if (!globalThis.crypto) globalThis.crypto = webcrypto;

test("emptyDraft returns independent complete defaults", () => {
  const a = emptyDraft();
  assert.deepEqual(a, {
    title: "",
    size: 5,
    theme: "ink",
    free: false,
    cells: Array(25).fill(""),
  });
  a.cells[0] = "changed";
  assert.equal(emptyDraft().cells[0], "");
});
test("normalizeList trims, deduplicates case insensitively, handles unicode and caps input", () => {
  assert.deepEqual(normalizeList("  First \r\n\nFIRST\n🌟 café\n  next  "), [
    "First",
    "🌟 café",
    "next",
  ]);
  assert.deepEqual(normalizeList(null), []);
  assert.equal(
    normalizeList(
      Array.from({ length: 550 }, (_, i) => "Entry " + i).join("\n"),
    ).length,
    500,
  );
  assert.equal(Array.from(normalizeList("😀".repeat(210))[0]).length, 200);
});
test("parseDraft safely handles JSON and malformed drafts; never shares cells", () => {
  for (const value of [null, undefined, 42, [], "bad json", "null", "[]"])
    assert.deepEqual(parseDraft(value), emptyDraft());
  const input = {
    title: "  My card  ",
    size: 3,
    theme: "rose",
    free: true,
    cells: [" A ", "😀".repeat(205), 12, null],
  };
  const d = parseDraft(JSON.stringify(input));
  assert.equal(d.title, "My card");
  assert.equal(d.size, 3);
  assert.equal(d.theme, "rose");
  assert.equal(d.free, true);
  assert.equal(d.cells.length, 9);
  assert.equal(d.cells[0], " A ");
  assert.equal(Array.from(d.cells[1]).length, 200);
  assert.equal(d.cells[2], "");
  const bad = parseDraft({
    size: 9,
    theme: "evil",
    free: "true",
    title: 45,
    cells: "bad",
  });
  assert.deepEqual(bad, emptyDraft());
  assert.equal(
    Array.from(parseDraft({ title: "😀".repeat(110) }).title).length,
    100,
  );
  const cells = Array.from({ length: 30 }, (_, i) => String(i));
  assert.deepEqual(parseDraft({ size: 4, cells }).cells, cells.slice(0, 16));
  assert.equal(
    parseDraft({ cells: ["<script>alert(1)</script>"] }).cells[0],
    "<script>alert(1)</script>",
  );
});
test("resize compacts nonblank cells in original row-major order without mutation", () => {
  const cells = [" A ", "", "B", "   ", "C"];
  const saved = [...cells];
  assert.deepEqual(resizeCells(cells, 3, 4), [
    " A ",
    "B",
    "C",
    ...Array(13).fill(""),
  ]);
  assert.deepEqual(cells, saved);
  assert.deepEqual(
    resizeCells(
      Array.from({ length: 25 }, (_, i) => "" + i),
      5,
      3,
    ),
    Array.from({ length: 9 }, (_, i) => "" + i),
  );
  assert.equal(resizeCells(null, 5, 3).length, 9);
});
test("shuffle preserves all values, does not mutate, excludes odd free center", () => {
  for (const n of [9, 16, 25]) {
    const cells = Array.from({ length: n }, (_, i) => "cell-" + i);
    const original = [...cells];
    for (const free of [true, false]) {
      const result = shuffleCells(cells, free);
      assert.deepEqual([...result].sort(), [...cells].sort());
      assert.deepEqual(cells, original);
      if (free && n !== 16)
        assert.equal(result[Math.floor(n / 2)], cells[Math.floor(n / 2)]);
    }
  }
  assert.deepEqual(shuffleCells(null, false), []);
});
test("import preserves order, reserves odd center, fills blanks, rejects overflow", () => {
  assert.deepEqual(importList("A\nB\nC\nD\nE", 3, true), [
    "A",
    "B",
    "C",
    "D",
    "",
    "E",
    "",
    "",
    "",
  ]);
  assert.deepEqual(importList("a\na\n B", 3, false), [
    "a",
    "B",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
  ]);
  assert.throws(
    () =>
      importList(
        Array.from({ length: 9 }, (_, i) => "" + i).join("\n"),
        3,
        true,
      ),
    { name: "RangeError", message: /8|capacity/i },
  );
  assert.equal(
    importList(Array.from({ length: 16 }, (_, i) => "" + i).join("\n"), 4, true)
      .length,
    16,
  );
  assert.throws(() => importList("a", 2, false), RangeError);
});
test("XML escaping covers user content, invalid XML controls and astral unicode", () => {
  assert.equal(
    escapeXML(`<a x="'">&🌟</a>`),
    "&lt;a x=&quot;&apos;&quot;&gt;&amp;🌟&lt;/a&gt;",
  );
  assert.equal(escapeXML("\u0000a\u0001b\ud800"), "ab");
  assert.equal(escapeXML(null), "");
});
test("text wrapping handles lines, long words and unicode without losing characters", () => {
  assert.deepEqual(wrapText("one two three", 7), ["one two", "three"]);
  assert.deepEqual(wrapText("abcdefgh", 3), ["abc", "def", "gh"]);
  assert.deepEqual(wrapText("😀😀😀😀", 2), ["😀😀", "😀😀"]);
  assert.deepEqual(wrapText("a\nb", 8), ["a", "b"]);
  assert.deepEqual(wrapText("", 10), []);
  assert.equal(wrapText("one two three four", 3, 2).length, 2);
  assert.deepEqual(wrapText("abc", 0), ["a", "b", "c"]);
});
test("SVG is self-contained vector, escapes text, renders themes and blank cells", () => {
  const blank = cardSVG(emptyDraft());
  assert.match(blank, /<svg[^>]*width="1600"[^>]*height="1900"/);
  assert.match(blank, />Bingo<\/tspan>/);
  assert.match(blank, /#f8f5ee/);
  assert.match(blank, /#243b36/);
  assert.doesNotMatch(
    blank,
    /foreignObject|<script|https?:\/\/[^w]|@import|font-face/,
  );
  assert.doesNotMatch(blank, /prediction|your phrase|add text/i);
  for (const size of [3, 4, 5])
    for (const theme of ["ink", "sea", "rose"]) {
      const svg = cardSVG({
        title: '<script> & "🌟',
        size,
        theme,
        free: true,
        cells: Array(size * size).fill("word ".repeat(40)),
      });
      assert.match(svg, /&lt;script&gt; &amp; &quot;🌟/);
      assert.doesNotMatch(svg, /<script>/);
      assert.equal((svg.match(/data-cell="/g) || []).length, size * size);
      assert.equal(svg.includes(">FREE</tspan>"), size !== 4);
      const sizes = [...svg.matchAll(/font-size="([\d.]+)"/g)].map((m) =>
        Number(m[1]),
      );
      assert.ok(Math.min(...sizes) >= 18);
    }
  assert.match(cardSVG({ cells: ['<img onerror="alert(1)">'] }), /&lt;img/);
  assert.equal(typeof cardSVG(null, { marked: true }), "string");
});
test("classic square lines preserve words by shrinking and constrain browser-font widths", () => {
  for (const theme of ["ink", "sea", "rose"]) for (const size of [3, 4, 5]) {
    for (const value of ["An unexpected crossover", "W".repeat(200), "😀".repeat(200), "A".repeat(200),
      "Before " + "W".repeat(150) + " after", "word ".repeat(40)]) {
      const svg = cardSVG({theme, size, cells:[value]});
      const block = svg.match(/<g data-cell="0">([\s\S]*?)<\/g>/)[1];
      const lines = [...block.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map(m => m[1]);
      assert.equal(lines.join(" "), value.trim(), `${theme}/${size}: only whitespace may wrap`);
      const fontSize = Number(block.match(/font-size="([\d.]+)"/)[1]);
      assert.ok(fontSize > 0);
      assert.ok(lines.length * fontSize * 1.2 <= 1390/size - 46 + .001, 'normal leading fits');
      const ys = [...block.matchAll(/<tspan[^>]* y="([\d.]+)"/g)].map(m => Number(m[1]));
      for (let i = 1; i < ys.length; i++) assert.ok(Math.abs(ys[i] - ys[i-1] - fontSize*1.2) < .001);
      const widths = [...block.matchAll(/<tspan[^>]* textLength="([\d.]+)"/g)].map(m => Number(m[1]));
      assert.equal(widths.length, lines.length, 'browser font substitution cannot overflow the fitted line');
      assert.ok(widths.every(width => width > 0 && width <= 1390/size - 40));
      if (!/\s/u.test(value)) {
        assert.equal(lines.length, 1);
        assert.ok(fontSize < 4, '200-code-point tokens may require very small text');
      }
    }
  }
});
test("malformed theme objects default safely rather than coercing objects", () => {
  assert.equal(parseDraft({ theme: { toString: null } }).theme, "ink");
});
test("SVG lays out 200-character multiline cells without overlapping tiny line spacing", () => {
  const svg = cardSVG({ cells: ["a\n".repeat(100)] });
  const block = svg.match(/<g data-cell="0">([\s\S]*?)<\/g>/)[1];
  assert.ok(
    (block.match(/<tspan/g) || []).length <= 12,
    "normalize manual line breaks before fitting the cell",
  );
});
test("shuffle uses crypto, retries biased draws, and fails honestly without crypto", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  let calls = 0;
  try {
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: {
        getRandomValues(word) {
          word[0] = calls++ === 0 ? 0xffffffff : 0;
          return word;
        },
      },
    });
    assert.deepEqual(shuffleCells(["A", "B", "C"]), ["B", "C", "A"]);
    assert.equal(calls, 3);
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: undefined,
    });
    assert.throws(() => shuffleCells(["a", "b"]), /crypto.getRandomValues/);
  } finally {
    Object.defineProperty(globalThis, "crypto", original);
  }
});

test("exported cards carry the site address; the plain card art does not", async () => {
  const { cardSVG, withSiteCredit, SITE_HOST } = await import("./core.js");
  for (const theme of ["ink", "neon", "casino"]) {
    const draft = { title: "T", size: 3, theme, free: false, cells: Array(9).fill("x") };
    const plain = cardSVG(draft), credited = withSiteCredit(plain, draft);
    assert.ok(!plain.includes(SITE_HOST));
    assert.ok(credited.includes(`>${SITE_HOST}</text></svg>`));
  }
});
