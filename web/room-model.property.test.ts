// Property-based tests for room commands (fast-check): random sequences of valid,
// invalid, stale and replayed commands from hosts, players and spectators must keep
// every room invariant. Each run starts from a three-member room.
import test from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import {
  applyCommand,
  createRoom,
  joinRoom,
  RoomError,
  snapshot,
  winningLines,
} from "./room-model.ts";
import { centerIndex, THEME_IDS } from "./draft-model.ts";
import type { RoomState } from "./room-protocol.ts";

const SIZE = 3;
const full = (text: string) => ({ title: "Card", size: SIZE, free: true, theme: "ink", cells: Array(SIZE * SIZE).fill(text) });

function setup(): RoomState {
  const s = createRoom(
    { code: "PROP1", name: "Party", playerName: "Alice", size: SIZE, free: true, draft: full("alice") },
    "alice",
    "room1",
  );
  joinRoom(s, { playerName: "Bob", draft: full("bob") }, "bob");
  joinRoom(s, { playerName: "Cara" }, "cara"); // blank card: cannot Ready until saved
  return s;
}

const actor = fc.constantFrom("alice", "alice", "bob", "bob", "cara", "dev", "ghost");
const anyId = fc.constantFrom("alice", "bob", "cara", "dev", "ghost", 7);
const cellText = fc.constantFrom("pick", "pick", "pick", "pick", "pick", "", " ", "x".repeat(201));
const draftArb = fc.record({
  title: fc.constantFrom("", "Title", "t".repeat(101)),
  size: fc.constantFrom(3, 3, 3, 4),
  free: fc.constantFrom(true, true, false),
  theme: fc.constantFrom("ink", "neon", "nope"),
  cells: fc.array(cellText, { minLength: 9, maxLength: 9 }),
});

const payload = fc.oneof(
  fc.record({ type: fc.constant("save_card"), payload: fc.record({ draft: draftArb }) }),
  fc.record({ type: fc.constant("set_ready"), payload: fc.record({ ready: fc.constantFrom(true, false, "yes") }) }),
  fc.record({ type: fc.constant("change_theme"), payload: fc.record({ theme: fc.constantFrom(...THEME_IDS, "nope") }) }),
  { weight: 8, arbitrary: fc.record({
    type: fc.constant("set_mark"),
    payload: fc.record({ index: fc.integer({ min: -1, max: 9 }), value: fc.constantFrom(true, true, false, 1) }),
  }) },
  { weight: 2, arbitrary: fc.record({
    type: fc.constant("set_phase"),
    payload: fc.record({ phase: fc.constantFrom("lobby", "live", "finished", "over"), confirmReset: fc.boolean() }),
  }) },
  fc.record({ type: fc.constant("set_joining"), payload: fc.record({ open: fc.constantFrom(true, false, 0) }) }),
  fc.record({ type: fc.constant("transfer_host"), payload: fc.record({ playerId: anyId }) }),
  fc.record({ type: fc.constant("remove_player"), payload: fc.record({ playerId: anyId, confirm: fc.boolean() }) }),
  fc.record({ type: fc.constant("delete_room"), payload: fc.record({ confirm: fc.integer({ min: 0, max: 9 }).map((x) => x === 0) }) }),
  fc.record({ type: fc.constant("unknown"), payload: fc.constant({}) }),
);

// A step is either a command or a new member arriving.
const step = fc.oneof(
  { weight: 9, arbitrary: fc.record({
    kind: fc.constant("command" as const),
    actor,
    command: payload,
    revision: fc.constantFrom("current", "current", "current", "current", "current", "current", "current", "current", "stale", "missing"),
    staleRound: fc.integer({ min: 0, max: 9 }).map((x) => x === 0),
    replay: fc.nat({ max: 9 }), // 0 replays an earlier opId (same or different command)
  }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("join" as const), name: fc.constantFrom("Dev", "dev", "Bob") }) },
);

function checkInvariants(s: RoomState) {
  const ids = new Set(s.players.map((p) => p.id));
  assert.ok(ids.has(s.room.hostId), "the host is always a current member");
  assert.ok(["lobby", "live", "finished"].includes(s.room.phase));
  assert.ok(s.receipts.length <= 256);
  const center = centerIndex(SIZE * SIZE, s.room.free);
  for (const p of s.players) {
    if (p.role === "spectator") assert.equal(p.card, null, "spectators never hold a card");
    if (!p.card) continue;
    const c = p.card;
    assert.equal(c.draft.size, s.room.size, "cards always match the room size");
    assert.equal(c.draft.free, s.room.free, "cards always match the free-center rule");
    assert.equal(c.marks.length, c.draft.cells.length);
    if (center >= 0) assert.equal(c.marks[center], true, "the free center stays marked");
    c.marks.forEach((m, i) => {
      if (m && i !== center) assert.ok(c.draft.cells[i].trim(), "only filled squares are marked");
    });
    assert.deepEqual(c.winningLines, winningLines(c), "stored wins match the marks");
    if (c.winningLines.length) assert.ok(c.bingoAwarded, "a card with a line has been awarded");
    if (s.room.phase === "lobby") assert.ok(c.marks.every((m, i) => m === (i === center)), "the lobby has no marks");
    if (p.ready) assert.ok(c.draft.cells.every((x, i) => i === center || x.trim()), "Ready cards are complete");
  }
  const places = s.standings!.places;
  assert.deepEqual(places.map((x) => x.place), places.map((_, i) => i + 1), "places are 1, 2, 3, …");
  assert.equal(new Set(places.map((x) => x.playerId)).size, places.length, "no one places twice");
  for (const place of places) {
    const p = s.players.find((p) => p.id === place.playerId);
    if (p) assert.ok(p.card?.bingoAwarded, "placed players have a bingo");
  }
  // Lobby snapshots never reveal another player's predictions.
  for (const viewer of s.players) {
    const view = snapshot(s, viewer.id);
    for (const p of view.players) {
      if (s.room.phase !== "lobby" || p.id === viewer.id || !p.card) continue;
      assert.ok(p.card.draft.cells.every((x) => x === "") && p.card.draft.title === "", "lobby cards are redacted");
    }
  }
}

test("random command sequences keep every room invariant", () => {
  fc.assert(
    fc.property(fc.boolean(), fc.array(step, { minLength: 20, maxLength: 120 }), (startLive, steps) => {
      const s = setup();
      if (startLive)
        applyCommand(s, "alice", { opId: "start-live-000000001", roomId: s.room.id, roundId: s.room.roundId, type: "set_phase", payload: { phase: "live" } });
      const sent: { actor: string; envelope: Record<string, unknown> }[] = [];
      let n = 0;
      for (const st of steps) {
        if (st.kind === "join") {
          try { joinRoom(s, { playerName: st.name }, st.name.toLowerCase()); } catch (e) { assert.ok(e instanceof RoomError); }
          checkInvariants(s);
          continue;
        }
        const own = s.players.find((p) => p.id === st.actor)?.card;
        const payload: Record<string, unknown> = { ...st.command.payload };
        if (st.revision !== "missing") payload.expectedCardRevision = (own?.revision ?? 0) - (st.revision === "stale" ? 1 : 0);
        const earlier = st.replay === 0 && sent.length ? sent[sent.length - 1] : null;
        const envelope = {
          opId: earlier && earlier.actor === st.actor ? earlier.envelope.opId : `op-${String(++n).padStart(16, "0")}`,
          roomId: s.room.id,
          roundId: s.room.roundId - (st.staleRound ? 1 : 0),
          type: st.command.type,
          payload,
        };
        const before = structuredClone(s);
        try {
          const result = applyCommand(s, st.actor, envelope);
          if (result.duplicate) {
            assert.deepEqual(s, before, "a replayed command changes nothing");
          } else {
            assert.equal(s.room.revision, before.room.revision + 1, "each accepted command bumps the room revision once");
            assert.ok(s.room.roundId === before.room.roundId || s.room.roundId === before.room.roundId + 1);
            const prev = before.players.find((p) => p.id === st.actor)?.card;
            if (["save_card", "set_ready", "set_mark", "change_theme"].includes(envelope.type))
              assert.equal(own!.revision, prev!.revision + 1, "card commands bump only that card's revision");
            sent.push({ actor: st.actor, envelope });
            if (result.deleted) return; // room is gone
          }
        } catch (error) {
          assert.ok(error instanceof RoomError, `unexpected ${error}`);
          assert.deepEqual(s, before, "a rejected command changes nothing");
        }
        checkInvariants(s);
      }
    }),
    { numRuns: 300 },
  );
});

test("an accepted command replayed with the same opId is a no-op, and a different command with it is refused", () => {
  fc.assert(
    fc.property(fc.constantFrom(...THEME_IDS), fc.constantFrom(...THEME_IDS), (first, second) => {
      const s = setup();
      const envelope = (theme: string) => ({
        opId: "replay-0000000000001",
        roomId: s.room.id,
        roundId: s.room.roundId,
        type: "change_theme",
        payload: { theme, expectedCardRevision: 0 },
      });
      applyCommand(s, "bob", envelope(first));
      const after = structuredClone(s);
      assert.deepEqual(applyCommand(s, "bob", envelope(first)), { duplicate: true });
      assert.deepEqual(s, after);
      if (first !== second) assert.throws(() => applyCommand(s, "bob", envelope(second)), /opId/);
      assert.deepEqual(s, after);
    }),
  );
});
