import test from "node:test";
import assert from "node:assert/strict";
import { createRoom, joinRoom, applyCommand, snapshot } from "./room-model.ts";
const draft: any = {
  title: "Round",
  size: 3,
  free: true,
  theme: "ink",
  cells: Array(9).fill("prediction"),
};
function setup() {
  return createRoom(
    {
      code: "TEST1",
      name: "Party",
      playerName: "Alice",
      size: 3,
      free: true,
      draft,
    },
    "alice",
    "room1",
  );
}
const cmd = (s, type, payload, opId = crypto.randomUUID()) => ({
  opId,
  roomId: s.room.id,
  roundId: s.room.roundId,
  type,
  payload,
});
test("ownership, per-card concurrency, absolute marks and bingo dedupe", () => {
  const s = setup();
  joinRoom(s, { playerName: "Bob", draft }, "bob");
  assert.throws(
    () => applyCommand(s, "bob", cmd(s, "set_phase", { phase: "live" })),
    /host/i,
  );
  applyCommand(s, "alice", cmd(s, "set_phase", { phase: "live" }));
  applyCommand(
    s,
    "bob",
    cmd(s, "set_mark", { index: 0, value: true, expectedCardRevision: 0 }),
  );
  const c = cmd(s, "set_mark", {
    index: 0,
    value: true,
    expectedCardRevision: 0,
  });
  applyCommand(s, "alice", c);
  const revision = s.room.revision;
  applyCommand(s, "alice", c);
  assert.equal(s.room.revision, revision);
  assert.throws(
    () =>
      applyCommand(s, "alice", {
        ...c,
        payload: { ...c.payload, value: false },
      }),
    /opId/i,
  );
  assert.throws(
    () =>
      applyCommand(
        s,
        "alice",
        cmd(s, "set_mark", { index: 4, value: false, expectedCardRevision: 1 }),
      ),
    /free/i,
  );
  applyCommand(
    s,
    "alice",
    cmd(s, "set_mark", { index: 1, value: true, expectedCardRevision: 1 }),
  );
  assert.equal(
    applyCommand(
      s,
      "alice",
      cmd(s, "set_mark", { index: 2, value: true, expectedCardRevision: 2 }),
    ).achievement.kind,
    "first_bingo",
  );
  applyCommand(
    s,
    "alice",
    cmd(s, "set_mark", { index: 2, value: false, expectedCardRevision: 3 }),
  );
  assert.equal(
    applyCommand(
      s,
      "alice",
      cmd(s, "set_mark", { index: 2, value: true, expectedCardRevision: 4 }),
    ).achievement,
    undefined,
  );
  assert.equal(snapshot(s, "bob").you.playerId, "bob");
  assert.throws(
    () =>
      applyCommand(
        s,
        "alice",
        cmd(s, "set_mark", {
          playerId: "bob",
          index: 3,
          value: true,
          expectedCardRevision: 5,
        }),
      ),
    /actor|playerId/i,
  );
});
test("ready completeness, reset guards, spectator arrivals and host transfer", () => {
  const s = setup();
  applyCommand(
    s,
    "alice",
    cmd(s, "set_ready", { ready: true, expectedCardRevision: 0 }),
  );
  assert.throws(
    () =>
      applyCommand(
        s,
        "alice",
        cmd(s, "save_card", { draft, expectedCardRevision: 1 }),
      ),
    /ready/i,
  );
  applyCommand(s, "alice", cmd(s, "set_phase", { phase: "live" }));
  joinRoom(s, { playerName: "Late" }, "late");
  assert.equal(s.players[1].role, "spectator");
  assert.throws(
    () => applyCommand(s, "alice", cmd(s, "set_phase", { phase: "lobby" })),
    /confirm/i,
  );
  const stale = cmd(s, "change_theme", {
    theme: "sea",
    expectedCardRevision: 1,
  });
  applyCommand(
    s,
    "alice",
    cmd(s, "set_phase", { phase: "lobby", confirmReset: true }),
  );
  assert.throws(() => applyCommand(s, "alice", stale), /round/i);
  applyCommand(s, "alice", cmd(s, "transfer_host", { playerId: "late" }));
  assert.equal(snapshot(s, "alice").you.host, false);
});
test("blanks cannot be ready or marked; public snapshots have no private data", () => {
  const s = setup();
  s.players[0].card.draft.cells[0] = " ";
  assert.throws(
    () =>
      applyCommand(
        s,
        "alice",
        cmd(s, "set_ready", { ready: true, expectedCardRevision: 0 }),
      ),
    /complete|populat/i,
  );
  applyCommand(s, "alice", cmd(s, "set_phase", { phase: "live" }));
  assert.throws(
    () =>
      applyCommand(
        s,
        "alice",
        cmd(s, "set_mark", { index: 0, value: true, expectedCardRevision: 0 }),
      ),
    /blank/i,
  );
  s.sessions = { secret: { playerId: "alice" } };
  s.recoveries = { hash: "alice" };
  assert.doesNotMatch(
    JSON.stringify(snapshot(s, "alice")),
    /secret|recoveries|sessions/,
  );
});
test("duplicate reset is acknowledged idempotently after round guard advances", () => {
  const s = setup();
  applyCommand(s, "alice", cmd(s, "set_phase", { phase: "live" }));
  const reset = cmd(s, "set_phase", { phase: "lobby", confirmReset: true });
  applyCommand(s, "alice", reset);
  const rev = s.room.revision;
  assert.equal(applyCommand(s, "alice", reset).duplicate, true);
  assert.equal(s.room.revision, rev);
});
test("separate player and spectator limits and complete rows/columns/diagonals", () => {
  const s = setup();
  for (let i = 1; i < 30; i++)
    joinRoom(s, { playerName: `Player ${i}` }, `p${i}`);
  assert.throws(
    () => joinRoom(s, { playerName: "Overflow" }, "over"),
    /limit/i,
  );
  applyCommand(s, "alice", cmd(s, "set_phase", { phase: "live" }));
  for (let i = 0; i < 30; i++)
    joinRoom(s, { playerName: `Viewer ${i}` }, `v${i}`);
  assert.equal(s.players.length, 60);
  assert.throws(
    () => joinRoom(s, { playerName: "Overflow" }, "over"),
    /limit/i,
  );
  assert.throws(
    () =>
      applyCommand(
        s,
        "v0",
        cmd(s, "change_theme", { theme: "sea", expectedCardRevision: 0 }),
      ),
    /spectator/i,
  );
  for (const [rev, index] of [0, 3, 6].entries())
    applyCommand(
      s,
      "alice",
      cmd(s, "set_mark", { index, value: true, expectedCardRevision: rev }),
    );
  assert.deepEqual(s.players[0].card.winningLines, [[0, 3, 6]]);
});
test("receipt storage is bounded and binds opIds to the authenticated member", () => {
  const s = setup();
  joinRoom(s, { playerName: "Bob", draft }, "bob");
  const sameId = crypto.randomUUID();
  applyCommand(
    s,
    "alice",
    cmd(s, "change_theme", { theme: "sea", expectedCardRevision: 0 }, sameId),
  );
  applyCommand(
    s,
    "bob",
    cmd(s, "change_theme", { theme: "rose", expectedCardRevision: 0 }, sameId),
  );
  for (let revision = 1; revision < 300; revision++)
    applyCommand(
      s,
      "alice",
      cmd(s, "change_theme", { theme: "ink", expectedCardRevision: revision }),
    );
  assert.equal(s.receipts.length, 256);
  assert.throws(
    () => applyCommand(s, "alice", cmd(s, "unknown", {})),
    /unknown/i,
  );
  assert.throws(
    () =>
      applyCommand(s, "alice", {
        ...cmd(s, "set_joining", { open: true }),
        opId: "tiny",
      }),
    /opId/i,
  );
});

test("standings preserve first award order, receipts, removal and reset", () => {
  const s = setup();
  joinRoom(s, { playerName: "Bob", draft }, "bob");
  joinRoom(s, { playerName: "Cara", draft }, "cara");
  applyCommand(s, "alice", cmd(s, "set_phase", { phase: "live" }));
  const mark = (id, index, value = true) => {
    const p = s.players.find(p => p.id === id);
    const c = cmd(s, "set_mark", { index, value, expectedCardRevision: p.card.revision });
    applyCommand(s, id, c);
    return c;
  };
  for (const id of ["cara", "bob", "alice"]) for (const index of [0, 1, 2]) {
    const c = mark(id, index);
    if (index === 2) assert.equal(applyCommand(s, id, c).duplicate, true);
  }
  mark("cara", 2, false); mark("cara", 2);
  applyCommand(s, "alice", cmd(s, "remove_player", { playerId: "cara", confirm: true }));
  assert.deepEqual(snapshot(s, "alice").standings, { available: true, places: [
    { playerId: "cara", name: "Cara", place: 1 },
    { playerId: "bob", name: "Bob", place: 2 },
    { playerId: "alice", name: "Alice", place: 3 },
  ] });
  applyCommand(s, "alice", cmd(s, "set_phase", { phase: "lobby", confirmReset: true }));
  assert.deepEqual(snapshot(s, "alice").standings, { available: true, places: [] });
});

test("legacy rooms never invent existing award order, and reset enables it", () => {
  const s = setup(); delete s.standings;
  assert.deepEqual(snapshot(s, "alice").standings, { available: true, places: [] });
  s.players[0].card.bingoAwarded = true;
  assert.deepEqual(snapshot(s, "alice").standings, { available: false, places: [] });
  applyCommand(s, "alice", cmd(s, "set_phase", { phase: "live" }));
  applyCommand(s, "alice", cmd(s, "set_phase", { phase: "lobby", confirmReset: true }));
  assert.deepEqual(snapshot(s, "alice").standings, { available: true, places: [] });
});

test("legacy rooms initialize on a first award and retain unavailable unknown history", () => {
  for (const hadAward of [false, true]) {
    const s = setup();
    joinRoom(s, { playerName: "Bob", draft }, "bob");
    delete s.standings;
    if (hadAward) s.players[0].card.bingoAwarded = true;
    applyCommand(s, "alice", cmd(s, "set_phase", { phase: "live" }));
    for (const [revision, index] of [0, 1, 2].entries())
      applyCommand(s, "bob", cmd(s, "set_mark", { index, value: true, expectedCardRevision: revision }));
    assert.deepEqual(snapshot(s, "bob").standings, hadAward
      ? { available: false, places: [] }
      : { available: true, places: [{ playerId: "bob", name: "Bob", place: 1 }] });
  }
});

test('lobby snapshots conceal other cards while preserving occupancy and reveal by phase', () => {
  const s = setup();
  const secret = { ...draft, title: 'secret title', cells: ['secret prediction', '', ...Array(7).fill('prediction')] };
  joinRoom(s, { playerName: 'Bob', draft: secret }, 'bob');
  const hidden = snapshot(s, 'alice').players[1].card;
  assert.equal(hidden.redacted, true);
  assert.deepEqual(hidden.occupied.slice(0, 2), [true, false]);
  assert.ok(!JSON.stringify(hidden).includes('secret'));
  assert.equal(snapshot(s, 'bob').players[1].card.draft.title, 'secret title');
  applyCommand(s, 'alice', cmd(s, 'set_phase', { phase: 'live' }));
  assert.equal(snapshot(s, 'alice').players[1].card.draft.title, 'secret title');
  joinRoom(s, { playerName: 'Spectator' }, 'watcher');
  applyCommand(s, 'alice', cmd(s, 'set_phase', { phase: 'finished' }));
  applyCommand(s, 'alice', cmd(s, 'set_phase', { phase: 'lobby', confirmReset: true }));
  assert.ok(!JSON.stringify(snapshot(s, 'watcher')).includes('secret'));
});
test("names reject hidden and text-direction characters", () => {
  for (const bad of [
    "Bob\u202Eevil", // right-to-left override
    "\u2067Bob\u2069", // isolates
    "Bo\u200Bb", // zero-width space
    "Bob\u200F", // right-to-left mark
    "Bo\uFEFFb", // byte order mark
    "Bo\u00ADb", // soft hyphen
    "\u3164", // Hangul filler, renders blank
    "Bob\u200D", // trailing joiner
    "Bo\u200C\u200Cb", // doubled joiner
    "Bob\u0085", // C1 control
  ]) {
    const s = setup();
    assert.throws(() => joinRoom(s, { playerName: bad }, "x"), /invalid_command|Invalid|hidden/, JSON.stringify(bad));
  }
  assert.throws(
    () => createRoom({ code: "TEST2", name: "Party\u202E", playerName: "Alice", size: 3, free: true, draft }, "alice"),
    /text-direction/,
  );
});
test("names keep real emoji sequences and joiners inside words", () => {
  const s = setup();
  joinRoom(s, { playerName: "👩‍👩‍👧 Fam" }, "fam");
  joinRoom(s, { playerName: "می\u200Cخواهم" }, "fa");
  joinRoom(s, { playerName: "  Café   Crew  " }, "cafe");
  const names = s.players.map((p) => p.name);
  assert.ok(names.includes("👩‍👩‍👧 Fam"));
  assert.ok(names.includes("می\u200Cخواهم"));
  assert.ok(names.includes("Café Crew"));
});
test("lookalike names count as taken", () => {
  for (const twin of ["ALICE", "Ａｌｉｃｅ", "Alice".normalize("NFD"), "A\u200Dlice"]) {
    const s = setup();
    assert.throws(() => joinRoom(s, { playerName: twin }, "twin"), /already in use/, JSON.stringify(twin));
  }
  const s = setup();
  joinRoom(s, { playerName: "Cafe\u0301" }, "a");
  assert.throws(() => joinRoom(s, { playerName: "Café" }, "b"), /already in use/);
});
