// Property-based tests for bingo win detection (fast-check).
import test from "node:test";
import fc from "fast-check";
import { winningLines } from "./room-model.ts";
import { soloLines } from "./solo-play.ts";
import type { BoardSize, Draft } from "./draft-model.ts";

const board = fc
  .constantFrom<BoardSize>(3, 4, 5)
  .chain((size) =>
    fc.record({
      size: fc.constant(size),
      marks: fc.array(fc.boolean(), { minLength: size * size, maxLength: size * size }),
    }),
  );

const draftOf = (size: BoardSize, cells = Array(size * size).fill("x")): Draft => ({
  title: "",
  size,
  free: false,
  theme: "ink",
  cells,
});

// Independent oracle: walk every row, column and diagonal by (row, column) coordinates.
function oracle(size: number, marks: boolean[]): string[] {
  const at = (r: number, c: number) => marks[r * size + c];
  const lines: string[] = [];
  const all = (f: (i: number) => boolean) => Array.from({ length: size }, (_, i) => i).every(f);
  for (let r = 0; r < size; r++) if (all((c) => at(r, c))) lines.push(`row${r}`);
  for (let c = 0; c < size; c++) if (all((r) => at(r, c))) lines.push(`col${c}`);
  if (all((i) => at(i, i))) lines.push("diag");
  if (all((i) => at(i, size - 1 - i))) lines.push("anti");
  return lines;
}

function key(size: number, line: number[]): string {
  const rows = new Set(line.map((i) => Math.floor(i / size))),
    cols = new Set(line.map((i) => i % size));
  if (rows.size === 1) return `row${[...rows][0]}`;
  if (cols.size === 1) return `col${[...cols][0]}`;
  return line[0] === 0 ? "diag" : "anti";
}

const transpose = (size: number, marks: boolean[]) =>
  marks.map((_, i) => marks[(i % size) * size + Math.floor(i / size)]);

test("winningLines finds exactly the complete rows, columns and diagonals", () => {
  fc.assert(
    fc.property(board, ({ size, marks }) => {
      const found = winningLines({ draft: draftOf(size), marks });
      for (const line of found) {
        if (line.length !== size || !line.every((i) => marks[i])) return false;
      }
      const keys = found.map((line) => key(size, line)).sort();
      return JSON.stringify(keys) === JSON.stringify(oracle(size, marks).sort());
    }),
  );
});

test("marking another square never removes a win", () => {
  fc.assert(
    fc.property(board, fc.nat(), ({ size, marks }, pick) => {
      const before = winningLines({ draft: draftOf(size), marks }).length;
      const more = [...marks];
      more[pick % more.length] = true;
      return winningLines({ draft: draftOf(size), marks: more }).length >= before;
    }),
  );
});

test("transposing the board keeps the number of wins", () => {
  fc.assert(
    fc.property(board, ({ size, marks }) =>
      winningLines({ draft: draftOf(size), marks }).length ===
      winningLines({ draft: draftOf(size), marks: transpose(size, marks) }).length,
    ),
  );
});

test("a full board wins every line and an empty board wins none", () => {
  fc.assert(
    fc.property(fc.constantFrom<BoardSize>(3, 4, 5), (size) => {
      const n = size * size;
      return (
        winningLines({ draft: draftOf(size), marks: Array(n).fill(true) }).length === 2 * size + 2 &&
        winningLines({ draft: draftOf(size), marks: Array(n).fill(false) }).length === 0
      );
    }),
  );
});

test("solo play and rooms agree on wins when every square has a prediction", () => {
  fc.assert(
    fc.property(board, fc.boolean(), ({ size, marks }, free) => {
      const draft = { ...draftOf(size), free };
      const center = free && size % 2 ? Math.floor((size * size) / 2) : -1;
      // Both modes keep the free center marked.
      const card = { draft, marks: marks.map((m, i) => m || i === center), winningLines: [] };
      const sorted = (lines: number[][]) => lines.map((l) => l.join(",")).sort();
      return JSON.stringify(sorted(soloLines(card))) === JSON.stringify(sorted(winningLines(card)));
    }),
  );
});

test("solo play never counts a blank square towards a win", () => {
  fc.assert(
    fc.property(
      board,
      fc.array(fc.constantFrom("", " ", "x"), { minLength: 25, maxLength: 25 }),
      ({ size, marks }, text) => {
        const draft = draftOf(size, text.slice(0, size * size));
        const card = { draft, marks, winningLines: [] };
        return soloLines(card).every((line) => line.every((i) => draft.cells[i].trim()));
      },
    ),
  );
});
