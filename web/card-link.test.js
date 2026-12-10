import test from "node:test";
import assert from "node:assert/strict";
import { readCardLink, cardLink } from "./card-link.js";

const site = "https://bingo.example/";
const themes = ["ink", "neon", "manga"];

test("plain URLs and room routes carry no card", () => {
  assert.equal(readCardLink(site), null);
  assert.equal(readCardLink(`${site}#/room/ABCD`), null);
  assert.equal(readCardLink(`${site}#/recover/ABCD/secret`), null);
  assert.equal(readCardLink(`${site}#something`), null);
});

test("reads a readable hash link and picks a card that fits", () => {
  const link = readCardLink(
    `${site}#title=Oscars%202027&items=Speech%20gets%20played%20off|Someone%20cries|Host%20roast`,
    { themes },
  );
  assert.equal(link.draft.title, "Oscars 2027");
  assert.equal(link.draft.size, 3);
  assert.equal(link.draft.free, true);
  assert.equal(link.draft.cells[4], "");
  assert.deepEqual(link.draft.cells.slice(0, 3), ["Speech gets played off", "Someone cries", "Host roast"]);
  assert.equal(link.dropped, 0);
  assert.equal(link.cleanURL, site);
});

test("accepts query strings, + as space, newlines, and drops blanks and duplicates", () => {
  const items = Array.from({ length: 20 }, (_, i) => `Item ${i + 1}`).join("|");
  const link = readCardLink(`${site}?title=Game+night&items=${encodeURIComponent(items)}|item+1||%0AExtra&keep=1`, { themes });
  assert.equal(link.draft.title, "Game night");
  assert.equal(link.draft.size, 5);
  assert.equal(link.draft.free, true);
  assert.equal(link.draft.cells[12], "");
  assert.equal(link.draft.cells.filter(Boolean).length, 21);
  assert.equal(link.cleanURL, `${site}?keep=1`);
});

test("honors size, free and theme, and reports items that did not fit", () => {
  const items = Array.from({ length: 12 }, (_, i) => `Thing ${i}`).join("|");
  const link = readCardLink(`${site}#items=${items}&size=3&free=0&theme=neon`, { themes });
  assert.equal(link.draft.size, 3);
  assert.equal(link.draft.free, false);
  assert.equal(link.draft.theme, "neon");
  assert.equal(link.dropped, 3);
  const unknown = readCardLink(`${site}#items=a&theme=nope`, { themes, fallbackTheme: "manga" });
  assert.equal(unknown.draft.theme, "manga");
  const four = readCardLink(`${site}#items=a&size=4&free=1`, { themes });
  assert.equal(four.draft.free, false);
});

test("long squares and titles are trimmed to the editor limits", () => {
  const link = readCardLink(`${site}#title=${"t".repeat(150)}&items=${"x".repeat(300)}`, { themes });
  assert.equal(link.draft.title.length, 100);
  assert.equal(link.draft.cells[0].length, 200);
});

test("cardLink round-trips a card", () => {
  const draft = {
    title: "Super Bowl & friends",
    size: 5,
    free: true,
    theme: "manga",
    cells: Array.from({ length: 25 }, (_, i) => (i === 12 ? "" : `Call ${i} | maybe`)),
  };
  const href = cardLink(`${site}?old=1#/room/X`, draft);
  assert.ok(!href.includes("+"));
  const back = readCardLink(href, { themes });
  assert.equal(back.draft.title, draft.title);
  assert.equal(back.draft.size, 5);
  assert.equal(back.draft.free, true);
  assert.equal(back.draft.theme, "manga");
  assert.equal(back.draft.cells[0], "Call 0 / maybe");
  assert.equal(back.draft.cells.filter(Boolean).length, 24);
});
