import {
  validateDraft,
  centerIndex,
  isBoardSize,
  isRecord,
  isThemeId,
  type BoardSize,
  type Draft,
  type Untrusted,
} from "./draft-model.ts";
import type {
  Achievement,
  Card,
  CardCommandType,
  CommandEnvelope,
  CommandResult,
  CreateRoomRequest,
  HostCommandType,
  JoinRoomRequest,
  Phase,
  RoomState,
  Snapshot,
  Standings,
} from "./room-protocol.ts";

export class RoomError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export function requireThat(
  ok: unknown,
  status: number,
  code: string,
  message: string,
): asserts ok {
  if (!ok) throw new RoomError(status, code, message);
}
function bad(ok: unknown, message: string): asserts ok {
  requireThat(ok, 400, "invalid_command", message);
}
// Characters that are invisible or reorder text: bidi embeddings, overrides and
// isolates, directional marks, zero-width space, word joiner and other invisible
// operators, soft hyphen, BOM, Hangul and Mongolian fillers, interlinear
// annotation marks and tag characters. They let a name look like another
// player's or flip the text around it, so names and room titles reject them.
const HIDDEN_CHARS =
  /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\u3164\ufeff\uffa0\ufff9-\ufffb\u{e0000}-\u{e007f}]/u;
// ZWNJ and ZWJ shape Persian and Indic words and join emoji sequences, so they
// are allowed only between two visible characters, never at an edge, beside a
// space or doubled up.
const LOOSE_JOINER = /(?:^|[\s\u200c\u200d])[\u200c\u200d]|[\u200c\u200d](?:$|[\s\u200c\u200d])/u;
export function label(value: unknown, max: number, field: string): string {
  bad(typeof value === "string", `Invalid ${field}.`);
  const raw = value.normalize("NFC").trim();
  bad(!/[\u0000-\u001f\u007f-\u009f]/u.test(raw), `Invalid ${field}.`);
  // Checked before spaces are collapsed: \s also matches U+FEFF and U+2028.
  bad(
    !HIDDEN_CHARS.test(raw) && !LOOSE_JOINER.test(raw),
    `The ${field} can't include hidden or text-direction characters.`,
  );
  const text = raw.replace(/\s+/gu, " ");
  bad(text.length > 0 && Array.from(text).length <= max, `Invalid ${field}.`);
  return text;
}
// Two names that render the same must not both join: compare after
// compatibility folding, case folding and dropping joiners.
export function nameKey(name: string): string {
  return name
    .normalize("NFKC")
    .replace(/[\u200c\u200d]/gu, "")
    .toLocaleLowerCase("und")
    .replace(/\s+/gu, " ");
}
export function checkedDraft(
  draft: unknown,
  size: BoardSize,
  free: boolean,
): Draft {
  try {
    return validateDraft(draft, size, free);
  } catch {
    throw new RoomError(
      400,
      "invalid_draft",
      "Invalid draft: match room size/free rules and title/cell limits.",
    );
  }
}
function card(draft: Draft): Card {
  return {
    draft,
    marks: draft.cells.map(
      (_, i) => i === centerIndex(draft.cells.length, draft.free),
    ),
    revision: 0,
    winningLines: [],
    bingoAwarded: false,
  };
}
export function createRoom(
  body: unknown,
  playerId: string,
  roomId: string,
): RoomState {
  const input: Untrusted<CreateRoomRequest> = isRecord(body) ? body : {};
  bad(
    typeof input.code === "string" && /^[A-Z0-9]{4,12}$/.test(input.code),
    "Invalid room code.",
  );
  bad(
    isBoardSize(input.size) && typeof input.free === "boolean",
    "Invalid room rules.",
  );
  const s: RoomState = {
    room: {
      id: roomId,
      code: input.code,
      name: label(input.name, 100, "room name"),
      size: input.size,
      free: input.free,
      phase: "lobby",
      revision: 0,
      roundId: 1,
      hostId: playerId,
      joiningOpen: true,
    },
    players: [],
    standings: { available: true, places: [] },
    receipts: [],
    sessions: {},
    recoveries: {},
  };
  joinRoom(s, input, playerId);
  return s;
}
export function joinRoom(s: RoomState, body: unknown, id: string): string {
  const input: Untrusted<JoinRoomRequest> = isRecord(body) ? body : {};
  requireThat(
    s.room.joiningOpen,
    403,
    "joining_closed",
    "New joining is closed.",
  );
  const name = label(input.playerName, 40, "player name");
  requireThat(
    !s.players.some((p) => nameKey(p.name) === nameKey(name)),
    409,
    "name_taken",
    "That name is already in use. Use another name or your private recovery link.",
  );
  const role = s.room.phase === "lobby" ? "player" : "spectator";
  requireThat(
    s.players.filter((p) => p.role === role).length < 30,
    409,
    "room_full",
    "This room has reached its member limit.",
  );
  // Even spectators must not submit an invalid or silently discarded imported draft.
  const draft: Draft =
    input.draft === undefined
      ? {
          title: "",
          size: s.room.size,
          free: s.room.free,
          theme: "ink",
          cells: Array(s.room.size ** 2).fill(""),
        }
      : checkedDraft(input.draft, s.room.size, s.room.free);
  bad(
    role === "player" || input.draft === undefined,
    "New arrivals are spectators; a card cannot be imported during this phase.",
  );
  s.players.push({
    id,
    name,
    role,
    ready: false,
    card: role === "player" ? card(draft) : null,
  });
  s.room.revision++;
  return id;
}
export function winningLines(c: Pick<Card, "draft" | "marks">): number[][] {
  const n = c.draft.size,
    lines: number[][] = [];
  for (let r = 0; r < n; r++)
    lines.push(Array.from({ length: n }, (_, i) => r * n + i));
  for (let col = 0; col < n; col++)
    lines.push(Array.from({ length: n }, (_, i) => i * n + col));
  lines.push(
    Array.from({ length: n }, (_, i) => i * n + i),
    Array.from({ length: n }, (_, i) => i * n + n - 1 - i),
  );
  return lines.filter((line) => line.every((i) => c.marks[i]));
}
function standings(s: RoomState): Standings {
  return s.standings ?? { available: !s.players.some(p => p.card?.bingoAwarded), places: [] };
}
export function snapshot(
  s: RoomState,
  actor: string,
  online: ReadonlySet<string> = new Set(),
): Snapshot {
  const p = s.players.find((p) => p.id === actor);
  requireThat(p, 401, "unauthorized", "Your room access is unavailable.");
  return {
    protocolVersion: 1,
    room: { ...s.room },
    standings: structuredClone(standings(s)),
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      online: online.has(p.id),
      ready: p.ready,
      card: p.card ? (s.room.phase === "lobby" && p.id !== actor
        ? {
            redacted: true,
            occupied: p.card.draft.cells.map(text => !!text.trim()),
            draft: { title: "", size: p.card.draft.size, free: p.card.draft.free, theme: p.card.draft.theme, cells: p.card.draft.cells.map(() => "") },
            marks: [...p.card.marks], revision: p.card.revision,
            winningLines: [], bingoAwarded: false,
          }
        : structuredClone(p.card)) : null,
    })),
    you: { playerId: p.id, role: p.role, host: s.room.hostId === p.id },
  };
}
export function commandFingerprint(c: unknown): string {
  const e = (isRecord(c) ? c : {}) as Untrusted<CommandEnvelope>;
  return JSON.stringify([e.roomId, e.roundId, e.type, e.payload]);
}
// The runtime supplies a trusted SHA-256 digest to keep durable receipts small.
// Pure callers can use the exact serialization without asynchronous crypto.
export function applyCommand(
  s: RoomState,
  actor: string,
  input: unknown,
  receiptFingerprint?: string,
): CommandResult {
  bad(isRecord(input), "Invalid command envelope.");
  const c: Untrusted<CommandEnvelope> = input;
  bad(
    typeof c.opId === "string" && /^[A-Za-z0-9_-]{16,128}$/.test(c.opId),
    "Invalid opId.",
  );
  bad(
    typeof c.type === "string" && isRecord(c.payload),
    "Invalid command payload.",
  );
  bad(
    !Object.hasOwn(c, "actorId") &&
      !Object.hasOwn(c, "playerId") &&
      !Object.hasOwn(c.payload, "actorId"),
    "Actor identity must come from your session.",
  );
  // Fields are validated per command below before they are trusted.
  const p = s.players.find((p) => p.id === actor),
    v = c.payload as Record<string, unknown>;
  requireThat(p, 401, "unauthorized", "Your room access is unavailable.");
  const fingerprint = receiptFingerprint ?? commandFingerprint(c);
  const receipt = s.receipts.find(
    (r) => r.actor === actor && r.opId === c.opId,
  );
  if (receipt) {
    requireThat(
      receipt.fingerprint === fingerprint,
      409,
      "op_id_reused",
      "opId was already used for another command.",
    );
    return { duplicate: true };
  }
  requireThat(
    c.roomId === s.room.id && c.roundId === s.room.roundId,
    409,
    "stale_round",
    "Room or round has changed. Reload the current snapshot.",
  );
  const cardTypes: readonly string[] = [
    "save_card",
    "set_ready",
    "set_mark",
    "change_theme",
  ] satisfies CardCommandType[];
  const hostTypes: readonly string[] = [
    "set_phase",
    "set_joining",
    "transfer_host",
    "remove_player",
    "delete_room",
  ] satisfies HostCommandType[];
  bad(
    cardTypes.includes(c.type) || hostTypes.includes(c.type),
    "Unknown command type.",
  );
  if (hostTypes.includes(c.type))
    requireThat(
      s.room.hostId === actor,
      403,
      "host_required",
      "Only the current host can do that.",
    );
  // Set only for card commands, after the actor is confirmed to own a card.
  let own: Card | null = null;
  if (cardTypes.includes(c.type)) {
    bad(
      !Object.hasOwn(v, "playerId"),
      "playerId cannot select an actor or another card.",
    );
    requireThat(
      p.role === "player" && p.card,
      403,
      "player_required",
      "Spectators cannot change cards.",
    );
    own = p.card;
    requireThat(
      Number.isInteger(v.expectedCardRevision) &&
        v.expectedCardRevision === p.card.revision,
      409,
      "stale_card",
      "This card changed on another device. Review your pending changes.",
    );
  }
  // Capture legacy availability before any mutation can remove an old winner.
  s.standings ??= standings(s);
  let achievement: Achievement | undefined,
    removedId: string | undefined,
    deleted = false;
  // Card cases run only when own is set (checked above).
  const mine = (): Card => own as Card;
  switch (c.type) {
    case "save_card":
      requireThat(
        s.room.phase === "lobby" && !p.ready,
        409,
        "card_locked",
        "Card text is locked while ready or outside the lobby.",
      );
      mine().draft = checkedDraft(v.draft, s.room.size, s.room.free);
      break;
    case "set_ready":
      requireThat(
        s.room.phase === "lobby",
        409,
        "wrong_phase",
        "Ready is available in the lobby.",
      );
      bad(typeof v.ready === "boolean", "Ready must be boolean.");
      requireThat(
        !v.ready ||
          mine().draft.cells.every(
            (x, i) =>
              i === centerIndex(s.room.size ** 2, s.room.free) || x.trim(),
          ),
        409,
        "card_incomplete",
        "Populate every visible prediction before Ready.",
      );
      p.ready = v.ready;
      break;
    case "change_theme":
      requireThat(
        ["lobby", "live"].includes(s.room.phase),
        409,
        "wrong_phase",
        "Finished cards are read-only.",
      );
      bad(isThemeId(v.theme), "Invalid theme.");
      mine().draft.theme = v.theme;
      break;
    case "set_mark": {
      requireThat(
        s.room.phase === "live",
        409,
        "wrong_phase",
        "Marks are available during live play.",
      );
      const index = v.index,
        value = v.value;
      bad(
        typeof index === "number" &&
          Number.isInteger(index) &&
          index >= 0 &&
          index < s.room.size ** 2 &&
          typeof value === "boolean",
        "Invalid mark.",
      );
      bad(
        index !== centerIndex(s.room.size ** 2, s.room.free),
        "The free center is automatic and cannot be changed.",
      );
      bad(
        mine().draft.cells[index].trim().length > 0,
        "Blank predictions cannot be marked.",
      );
      mine().marks[index] = value;
      mine().winningLines = winningLines(mine());
      if (mine().winningLines.length && !mine().bingoAwarded) {
        mine().bingoAwarded = true;
        if (s.standings.available) s.standings.places.push({ playerId: p.id, name: p.name, place: s.standings.places.length + 1 });
        achievement = {
          type: "achievement",
          id: `${s.room.id}:${s.room.roundId}:${p.id}`,
          roundId: s.room.roundId,
          playerId: p.id,
          kind: "first_bingo",
        };
      }
      break;
    }
    case "set_phase": {
      const from = s.room.phase,
        to = v.phase;
      requireThat(
        (from === "lobby" && to === "live") ||
          (from === "live" && to === "finished") ||
          (["live", "finished"].includes(from) && to === "lobby"),
        409,
        "invalid_phase",
        "Invalid phase transition.",
      );
      if (to === "lobby") {
        bad(v.confirmReset === true, "Confirm reset to clear marks and Ready.");
        s.room.roundId++;
        s.standings = { available: true, places: [] };
        for (const player of s.players)
          if (player.card) {
            const rev = player.card.revision + 1;
            player.card = card(player.card.draft);
            player.card.revision = rev;
            player.ready = false;
          }
      }
      s.room.phase = to;
      break;
    }
    case "set_joining":
      bad(typeof v.open === "boolean", "Open must be boolean.");
      s.room.joiningOpen = v.open;
      break;
    case "transfer_host":
      bad(
        typeof v.playerId === "string" &&
          s.players.some((p) => p.id === v.playerId),
        "Choose an existing member.",
      );
      s.room.hostId = v.playerId;
      break;
    case "remove_player": {
      bad(v.confirm === true, "Confirm removal.");
      bad(v.playerId !== s.room.hostId, "Cannot remove the current host.");
      const target = v.playerId;
      bad(
        typeof target === "string" &&
          s.players.some((p) => p.id === target),
        "Member is unavailable.",
      );
      removedId = target;
      s.players = s.players.filter((p) => p.id !== removedId);
      for (const [key, val] of Object.entries(s.sessions))
        if (val.playerId === removedId) delete s.sessions[key];
      for (const [key, val] of Object.entries(s.recoveries))
        if (val === removedId) delete s.recoveries[key];
      s.receipts = s.receipts.filter((r) => r.actor !== removedId);
      break;
    }
    case "delete_room":
      bad(v.confirm === true, "Confirm room deletion.");
      deleted = true;
      break;
  }
  if (own) own.revision++;
  s.room.revision++;
  s.receipts.push({ actor, opId: c.opId, fingerprint });
  if (s.receipts.length > 256) s.receipts.splice(0, s.receipts.length - 256);
  return { achievement, removedId, deleted };
}
