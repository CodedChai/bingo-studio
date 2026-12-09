import test from "node:test";
import assert from "node:assert/strict";
import {
  countFilled,
  hasContent,
  changeGrid,
  exportFilename,
  importStats,
  limitText,
} from "./editor.js";
import { emptyDraft } from "./core.js";

test("typed and imported character limits count Unicode code points consistently", () => {
  assert.equal(Array.from(limitText("😀".repeat(201), 200)).length, 200);
  assert.equal(limitText("AB😀", 2), "AB");
  assert.equal(limitText("夏のビンゴ", 3), "夏のビ");
  assert.equal(limitText(null, 200), "");
});

test("counts only visible filled squares and includes a free center", () => {
  const d = emptyDraft();
  d.cells[0] = " Hello ";
  d.cells[1] = " ";
  assert.equal(countFilled(d), 1);
  d.free = true;
  d.cells[12] = "hidden";
  assert.equal(countFilled(d), 2);
  assert.equal(hasContent(d), true);
});
test("blank title and blank cells do not count as content", () => {
  const d = emptyDraft();
  d.cells[3] = " ";
  assert.equal(hasContent(d), false);
  d.title = "My card";
  assert.equal(hasContent(d), true);
});
test("resizing never silently drops entries and can preserve hidden center", () => {
  const d = emptyDraft();
  d.cells = Array.from({ length: 25 }, (_, i) => "Entry " + i);
  assert.throws(() => changeGrid(d, 3), /room/i);
  d.cells = Array(25).fill("");
  d.cells[12] = "Reserved thought";
  d.cells[24] = "Last";
  d.free = true;
  const r = changeGrid(d, 3);
  assert.equal(r.size, 3);
  assert.equal(r.free, true);
  assert.equal(r.cells[4], "");
  assert.deepEqual(r.cells.filter(Boolean), ["Reserved thought", "Last"]);
  assert.equal(d.size, 5);
});
test("4x4 turns off the free center without dropping its hidden text", () => {
  const d = emptyDraft();
  d.free = true;
  d.cells[12] = "Saved";
  const r = changeGrid(d, 4);
  assert.equal(r.free, false);
  assert.ok(r.cells.includes("Saved"));
});
test("filenames are safe and meaningful for international titles", () => {
  assert.equal(exportFilename("  My / Bingo?! "), "My-Bingo.png");
  assert.equal(exportFilename("夏のビンゴ"), "夏のビンゴ.png");
  assert.equal(exportFilename(""), "bingo-card.png");
  assert.equal(exportFilename("../../"), "bingo-card.png");
});
test("paste stats distinguish duplicates, overflow and long entries", () => {
  const a = importStats("One\nTwo\n one \n\n", 5, false);
  assert.equal(a.unique, 2);
  assert.equal(a.duplicates, 1);
  assert.equal(a.capacity, 25);
  assert.equal(a.error, "");
  assert.match(
    importStats(
      Array.from({ length: 26 }, (_, i) => "Line " + i).join("\n"),
      5,
      false,
    ).error,
    /26/,
  );
  assert.match(importStats("x".repeat(201), 5, false).error, /200/);
  assert.equal(importStats("One", 3, true).capacity, 8);
});
