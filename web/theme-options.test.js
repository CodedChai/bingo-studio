import test from "node:test";
import assert from "node:assert/strict";
import {
  themeOptions,
  artThemeOptions,
  getThemeOption,
  placeCardOverlays,
} from "./theme-options.js";

test("offers four approved themes without removing the original colors", () => {
  assert.deepEqual(
    artThemeOptions.map((x) => x.id),
    ["neon", "manga", "afterhours", "blueprint", "bubblegum", "space", "diner", "pixel", "beach", "spooky", "western", "sweater", "torii", "deepsea", "crayon", "casino"],
  );
  assert.deepEqual(
    artThemeOptions.map((x) => x.name),
    ["Neon Arcade", "Manga Club", "After Hours", "Blueprint", "Bubblegum Pop", "Space Cadet", "Jukebox Diner", "Pixel Quest", "Beach Day", "Spooky Season", "Wild West", "Cozy Sweater", "Torii Twilight", "Deep Sea Dive", "Crayon Doodle", "High Roller"],
  );
  assert.equal(themeOptions.length, 19);
  assert.equal(new Set(themeOptions.map((x) => x.id)).size, 19);
  for (const id of ["ink", "sea", "rose"])
    assert.ok(themeOptions.some((x) => x.id === id));
  for (const theme of artThemeOptions)
    assert.match(theme.thumbnail, /^\.\/theme-thumbnails\/[a-z]+\.webp$/);
});

test("unknown UI themes fall back without prototype lookup surprises", () => {
  assert.equal(getThemeOption("nope").id, "ink");
  assert.equal(getThemeOption("__proto__").id, "ink");
  assert.equal(getThemeOption(null).id, "ink");
});

test("the editable overlays use the export renderer coordinate system", () => {
  const layout = {
    title: { x: 90, y: 100, width: 1100, height: 280 },
    grid: { x: 90, y: 430, width: 1420, height: 1420 },
  };
  const boxes = placeCardOverlays(layout);
  assert.deepEqual(boxes.title, {
    left: "5.625%",
    top: `${(100 / 1900) * 100}%`,
    width: "68.75%",
    height: `${(280 / 1900) * 100}%`,
  });
  assert.equal(boxes.grid.left, "5.625%");
  assert.equal(boxes.grid.width, "88.75%");
  assert.throws(() => placeCardOverlays({}), /layout/i);
});
