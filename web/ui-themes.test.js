import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { uiThemes, getUiTheme, readUiTheme, applyUiTheme, UI_THEME_KEY } from "./ui-themes.js";

const css = readFileSync(new URL("./ui-themes.css", import.meta.url), "utf8");

test("every app color scheme has a CSS block except the default", () => {
  assert.equal(uiThemes[0].id, "default");
  assert.equal(new Set(uiThemes.map((t) => t.id)).size, uiThemes.length);
  for (const theme of uiThemes.slice(1)) {
    assert.match(css, new RegExp(`:root\\[data-ui="${theme.id}"\\]`), theme.id);
    assert.match(theme.id, /^[a-z-]+$/);
  }
});

test("unknown or broken saved values fall back to the default", () => {
  assert.equal(getUiTheme("nope").id, "default");
  assert.equal(getUiTheme("__proto__").id, "default");
  assert.equal(readUiTheme({ getItem: () => "nord" }), "nord");
  assert.equal(readUiTheme({ getItem: () => { throw new Error("blocked"); } }), "default");
});

test("applying a scheme sets the root attribute, meta color, and storage", () => {
  const attrs = {}, meta = {}, store = {};
  const doc = {
    documentElement: { setAttribute: (k, v) => (attrs[k] = v), removeAttribute: (k) => delete attrs[k] },
    querySelector: () => ({ setAttribute: (k, v) => (meta[k] = v) }),
  };
  const storage = { setItem: (k, v) => (store[k] = v), removeItem: (k) => delete store[k] };
  applyUiTheme("dracula", doc, storage);
  assert.equal(attrs["data-ui"], "dracula");
  assert.equal(meta.content, "#282a36");
  assert.equal(store[UI_THEME_KEY], "dracula");
  applyUiTheme("default", doc, storage);
  assert.equal(attrs["data-ui"], undefined);
  assert.equal(store[UI_THEME_KEY], undefined);
});
