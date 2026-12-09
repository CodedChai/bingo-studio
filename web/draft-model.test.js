import test from "node:test";
import assert from "node:assert/strict";
import {
  validateDraft,
  THEME_IDS,
  emptyDraft,
  parseDraft,
} from "./draft-model.js";
test("network drafts reject overflow, mismatches, and invalid types without truncation", () => {
  const d = { ...emptyDraft(), size: 3, cells: Array(9).fill("hi") };
  assert.deepEqual(validateDraft(d, 3, false), d);
  for (const bad of [
    { ...d, cells: [...d.cells, "lost"] },
    { ...d, title: "x".repeat(101) },
    { ...d, cells: [42, ...d.cells.slice(1)] },
    { ...d, free: "false" },
    { ...d, theme: "unknown" },
  ])
    assert.throws(() => validateDraft(bad, 3, false));
  assert.throws(() => validateDraft(d, 5, false));
  assert.equal(THEME_IDS.length, 11);
  for (const theme of THEME_IDS)
    assert.equal(validateDraft({ ...d, theme }, 3, false).theme, theme);
  assert.equal(
    validateDraft({ ...d, title: "🎉".repeat(100) }, 3, false).title.length,
    200,
  );
});
test("standalone parsing keeps forgiving legacy behavior", () => {
  assert.equal(parseDraft({ title: " a ", size: 8, theme: "bad" }).title, "a");
  assert.equal(parseDraft("bad").cells.length, 25);
});
