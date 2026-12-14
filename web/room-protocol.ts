// The room wire protocol shared by the browser client (room-client.ts), the
// pure room model (room-model.ts) and the rooms Worker / Durable Object.
// Types only: this module emits nothing at runtime and is never shipped.
// Every value crossing the network is still validated at runtime by
// room-model.ts; these types describe what validation guarantees.
import type { Draft, ThemeId } from "./draft-model.ts";

export type ProtocolVersion = 1;

export type Phase = "lobby" | "live" | "finished";
export type Role = "player" | "spectator";

// ---------- Durable state (server only, stored as one JSON row) ----------

export interface Room {
  id: string;
  code: string;
  name: string;
  size: Draft["size"];
  free: boolean;
  phase: Phase;
  /** Bumped by every applied change; clients ignore older snapshots. */
  revision: number;
  /** Bumped when the host resets to the lobby; commands carry it as a guard. */
  roundId: number;
  hostId: string;
  joiningOpen: boolean;
  /** Epoch ms; absent on rooms created before inactivity expiry. */
  expiresAt?: number;
}

export interface Card {
  draft: Draft;
  marks: boolean[];
  /** Bumped by every card command; guards against cross-device overwrites. */
  revision: number;
  winningLines: number[][];
  bingoAwarded: boolean;
}

export interface Player {
  id: string;
  name: string;
  role: Role;
  ready: boolean;
  card: Card | null;
}

export interface Place {
  playerId: string;
  name: string;
  place: number;
}

export interface Standings {
  /** False for legacy rounds that already had a winner before standings existed. */
  available: boolean;
  places: Place[];
}

export interface Receipt {
  actor: string;
  opId: string;
  fingerprint: string;
}

export interface Session {
  playerId: string;
  expires: number;
}

export interface RoomState {
  room: Room;
  players: Player[];
  /** Missing on rooms stored before standings existed. */
  standings?: Standings;
  receipts: Receipt[];
  /** SHA-256(session token) -> session. */
  sessions: Record<string, Session>;
  /** SHA-256(recovery token) -> player id. */
  recoveries: Record<string, string>;
  deleted?: undefined;
}

/** Kept after deletion or expiry so a code is never reused. */
export interface RoomTombstone {
  deleted: true;
  code: string;
}

export type StoredRoom = RoomState | RoomTombstone;

// ---------- Snapshots (server -> client) ----------

/** Another player's card while still in the lobby: shape only, no text. */
export interface RedactedCard extends Card {
  redacted: true;
  occupied: boolean[];
}

export interface PlayerView {
  id: string;
  name: string;
  role: Role;
  online: boolean;
  ready: boolean;
  card: Card | RedactedCard | null;
}

export interface Snapshot {
  protocolVersion: ProtocolVersion;
  room: Room;
  standings: Standings;
  players: PlayerView[];
  you: { playerId: string; role: Role; host: boolean };
}

// ---------- Commands (client -> server) ----------

interface CardGuard {
  /** Must equal the actor's current card revision. */
  expectedCardRevision: number;
}

export interface CommandPayloads {
  save_card: CardGuard & { draft: Draft };
  set_ready: CardGuard & { ready: boolean };
  set_mark: CardGuard & { index: number; value: boolean };
  change_theme: CardGuard & { theme: ThemeId };
  set_phase: { phase: Phase; confirmReset?: true };
  set_joining: { open: boolean };
  transfer_host: { playerId: string };
  remove_player: { playerId: string; confirm: true };
  delete_room: { confirm: true };
}

export type CommandType = keyof CommandPayloads;
export type CardCommandType =
  | "save_card"
  | "set_ready"
  | "set_mark"
  | "change_theme";
export type HostCommandType = Exclude<CommandType, CardCommandType>;

/** Client-side payload: card guards are filled in by RoomClient when omitted. */
export type CommandInput<T extends CommandType> = T extends CardCommandType
  ? Omit<CommandPayloads[T], "expectedCardRevision"> &
      Partial<Pick<CommandPayloads[T], "expectedCardRevision">>
  : CommandPayloads[T];

export type CommandEnvelope = {
  [T in CommandType]: {
    /** Idempotency key: retries with the same opId return the first result. */
    opId: string;
    roomId: string;
    roundId: number;
    type: T;
    payload: CommandPayloads[T];
  };
}[CommandType];

export interface Achievement {
  type: "achievement";
  id: string;
  roundId: number;
  playerId: string;
  kind: "first_bingo";
}

export interface CommandResult {
  duplicate?: boolean;
  achievement?: Achievement;
  removedId?: string;
  deleted?: boolean;
}

// ---------- WebSocket messages (server -> client) ----------

export interface WireError {
  code: string;
  message: string;
}

export type ServerMessage =
  | { type: "snapshot"; snapshot: Snapshot }
  | { type: "ack"; opId: string; snapshot: Snapshot }
  | { type: "error"; opId?: string; error: WireError; snapshot?: Snapshot }
  | Achievement
  | { type: "room_deleted" };

// ---------- HTTP (/api/rooms...) ----------

export interface CreateRoomRequest {
  code: string;
  name: string;
  size: Draft["size"];
  free: boolean;
  playerName: string;
  draft?: Draft;
}

export interface JoinRoomRequest {
  playerName: string;
  draft?: Draft;
}

export interface RecoverRequest {
  token: string;
}

export interface AccessRequest {
  action: "rotate_recovery";
}

export interface SnapshotResponse {
  snapshot: Snapshot;
  /** Returned once, on create, join and rotation. */
  recoveryToken?: string;
}

export interface RoomInfoResponse {
  room: Pick<Room, "code" | "name" | "size" | "free" | "phase" | "joiningOpen">;
}

export interface ErrorResponse {
  error: WireError;
  snapshot?: Snapshot;
}
