import { DurableObject } from "cloudflare:workers";
import {
  createRoom,
  joinRoom,
  applyCommand,
  commandFingerprint,
  snapshot,
  requireThat,
  RoomError,
} from "../web/room-model.ts";
import { isRecord } from "../web/draft-model.ts";
import {
  routeRoomRequest,
  json,
  errorResponse,
  checkOrigin,
  readBody,
  RateLimiter,
  MAX_BYTES,
} from "./http.ts";
import type { RoomsEnv } from "./env.ts";
import type {
  Achievement,
  RoomState,
  ServerMessage,
  Session,
  Snapshot,
  SnapshotResponse,
  RoomInfoResponse,
  StoredRoom,
} from "../web/room-protocol.ts";

/** Serialized onto each hibernatable WebSocket. */
interface SocketAttachment {
  hash: string;
  playerId: string;
}
const attachment = (ws: WebSocket) =>
  ws.deserializeAttachment() as SocketAttachment | null;
const send = (ws: WebSocket, message: ServerMessage) =>
  ws.send(JSON.stringify(message));
const SESSION_AGE = 90 * 24 * 60 * 60;
// Rooms expire after 30 days without a create, join, recovery, live connection or applied command.
const INACTIVITY_MS = 30 * 24 * 60 * 60 * 1000;
// Live connections: a member may have a phone plus a couple of tabs open.
const MAX_ROOM_SOCKETS = 90;
const MAX_MEMBER_SOCKETS = 3;
function token(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}
async function hash(value: string): Promise<string> {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}
function cookieToken(request: Request, code: string): string {
  const cookies = (request.headers.get("Cookie") || "")
    .split(";")
    .map((x) => x.trim());
  return (
    cookies
      .find((x) => x.startsWith(`bingo_${code}=`))
      ?.slice(code.length + 7) || ""
  );
}
function cookie(
  request: Request,
  env: RoomsEnv,
  code: string,
  value: string,
): string {
  const url = new URL(request.url),
    insecure =
      env.ALLOW_INSECURE_LOCAL === "true" &&
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  return `bingo_${code}=${value}; Path=/api/rooms/${code}; HttpOnly; SameSite=Lax; Max-Age=${SESSION_AGE}${insecure ? "" : "; Secure"}`;
}

export class BingoRoom extends DurableObject<RoomsEnv> {
  rates = new RateLimiter(1024);
  load(): StoredRoom | null {
    const exists = this.ctx.storage.sql
      .exec(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'room_state'",
      )
      .toArray().length;
    if (!exists) return null;
    const row = this.ctx.storage.sql
      .exec<{ data: string }>("SELECT data FROM room_state WHERE singleton = 1")
      .toArray()[0];
    const s: StoredRoom | null = row ? JSON.parse(row.data) : null;
    // Lazy check covers a delayed alarm: an expired room is retired before use.
    if (s && !s.deleted && (s.room.expiresAt ?? Infinity) <= Date.now())
      return this.expire(s);
    return s;
  }
  // Same tombstone as a host deletion so the retired code cannot be reused.
  expire(s: RoomState): StoredRoom {
    const tomb: StoredRoom = { deleted: true, code: s.room.code };
    this.persist(tomb);
    this.deleted();
    return tomb;
  }
  touch(s: RoomState): void {
    const expiresAt = Date.now() + INACTIVITY_MS;
    s.room.expiresAt = expiresAt;
    this.ctx.storage.setAlarm(expiresAt);
  }
  override async alarm(): Promise<void> {
    const s = this.load();
    const at = s && !s.deleted ? s.room.expiresAt : undefined;
    if (at !== undefined && at > Date.now()) this.ctx.storage.setAlarm(at);
  }
  // Keep room data, hashed access proofs, and bounded receipts in one atomic row.
  // No schema is created until a validated, explicit create operation succeeds.
  persist(s: StoredRoom): void {
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec(
        "CREATE TABLE IF NOT EXISTS room_state (singleton INTEGER PRIMARY KEY CHECK (singleton = 1), data TEXT NOT NULL)",
      );
      this.ctx.storage.sql.exec(
        "INSERT INTO room_state (singleton, data) VALUES (1, ?) ON CONFLICT(singleton) DO UPDATE SET data = excluded.data",
        JSON.stringify(s),
      );
    });
  }
  session(s: RoomState, h: string | undefined): Session | null {
    const a = h === undefined ? undefined : s.sessions[h];
    return a &&
      a.expires > Date.now() &&
      s.players.some((p) => p.id === a.playerId)
      ? a
      : null;
  }
  online(s: RoomState, closing?: WebSocket): Set<string> {
    return new Set(
      this.ctx
        .getWebSockets()
        .filter((ws) => ws !== closing)
        .map(attachment)
        .filter((a): a is SocketAttachment => !!a && !!this.session(s, a.hash))
        .map((a) => a.playerId),
    );
  }
  view(
    s: RoomState,
    id: string,
    closing?: WebSocket,
    online = this.online(s, closing),
  ): Snapshot {
    return snapshot(s, id, online);
  }
  // One presence scan and one serialized view per member per broadcast, shared
  // by all of that member's sockets, so cost grows with members, not sockets².
  broadcast(s: RoomState, achievement?: Achievement, closing?: WebSocket): void {
    const online = this.online(s, closing),
      views = new Map<string, string>(),
      extra = achievement ? JSON.stringify(achievement) : null;
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === closing) continue;
      const a = attachment(ws);
      if (!a || !this.session(s, a.hash)) {
        try {
          ws.close(4001, "Room access revoked");
        } catch {}
        continue;
      }
      try {
        if (!views.has(a.playerId))
          views.set(
            a.playerId,
            JSON.stringify({
              type: "snapshot",
              snapshot: this.view(s, a.playerId, closing, online),
            } satisfies ServerMessage),
          );
        ws.send(views.get(a.playerId)!);
        if (extra) ws.send(extra);
      } catch {
        try {
          ws.close(1011, "Reconnect");
        } catch {}
      }
    }
  }
  deleted(): void {
    for (const ws of this.ctx.getWebSockets()) {
      try {
        send(ws, { type: "room_deleted" });
        ws.close(4004, "Room deleted");
      } catch {}
    }
  }
  authorize(s: RoomState, h: string | undefined): Session {
    const a = this.session(s, h);
    requireThat(
      a,
      401,
      "unauthorized",
      "Use your room session or private recovery link.",
    );
    return a;
  }
  limit(key: string, max: number): void {
    requireThat(
      this.rates.allow(key, max),
      429,
      "rate_limited",
      "Too many room requests. Try again shortly.",
    );
  }
  // Await only input/crypto preparation. Reload and recheck access afterward;
  // state-dependent changes through persistence/broadcast stay in one turn.
  override async fetch(request: Request): Promise<Response> {
    let s: StoredRoom | null = null,
      actor: Session | null = null;
    const reload = (): RoomState => {
      const loaded = this.load();
      requireThat(
        loaded && !loaded.deleted,
        404,
        "room_not_found",
        "Room not found.",
      );
      s = loaded;
      return loaded;
    };
    try {
      checkOrigin(request, this.env);
      const path = new URL(request.url).pathname;
      const create =
        request.method === "POST" && /^\/api\/rooms\/?$/.test(path);
      const endpoint = path.replace(/\/$/, "").split("/")[4] || "";
      s = this.load();
      if (create) {
        this.limit("create", 10);
        requireThat(
          !s,
          409,
          "code_taken",
          "This room code is already in use or retired.",
        );
        const input = await readBody(request),
          id = crypto.randomUUID(),
          sessionToken = token(),
          recoveryToken = token();
        const [sh, rh] = await Promise.all([
          hash(sessionToken),
          hash(recoveryToken),
        ]);
        s = this.load();
        requireThat(
          !s,
          409,
          "code_taken",
          "This room code is already in use or retired.",
        );
        s = createRoom(input, id, crypto.randomUUID());
        s.sessions[sh] = {
          playerId: id,
          expires: Date.now() + SESSION_AGE * 1000,
        };
        s.recoveries[rh] = id;
        this.touch(s);
        this.persist(s);
        return json({ snapshot: this.view(s, id), recoveryToken } satisfies SnapshotResponse, 201, {
          "Set-Cookie": cookie(request, this.env, s.room.code, sessionToken),
        });
      }
      requireThat(s && !s.deleted, 404, "room_not_found", "Room not found.");
      const code = s.room.code;
      requireThat(
        path === `/api/rooms/${code}` ||
          path === `/api/rooms/${code}/` ||
          path.startsWith(`/api/rooms/${code}/`),
        404,
        "room_not_found",
        "Room not found.",
      );
      if (request.method === "GET" && endpoint === "info") {
        this.limit("info", 180);
        const { code, name, size, free, phase, joiningOpen } = s.room;
        return json({
          room: { code, name, size, free, phase, joiningOpen },
        } satisfies RoomInfoResponse);
      }
      const sh = await hash(cookieToken(request, code));
      reload();
      actor = this.session(s, sh);
      if (request.method === "POST" && endpoint === "recover") {
        this.limit("recover", 20);
        const input = await readBody(request);
        requireThat(
          typeof input.token === "string" &&
            /^[A-Za-z0-9_-]{43}$/.test(input.token),
          401,
          "unauthorized",
          "Recovery link is invalid or revoked.",
        );
        const sessionToken = token();
        const [rh, h] = await Promise.all([hash(input.token), hash(sessionToken)]);
        reload();
        const id = s.recoveries[rh];
        requireThat(
          id && s.players.some((p) => p.id === id),
          401,
          "unauthorized",
          "Recovery link is invalid or revoked.",
        );
        this.addSession(s, h, id);
        this.touch(s);
        this.persist(s);
        return json({ snapshot: this.view(s, id) } satisfies SnapshotResponse, 200, {
          "Set-Cookie": cookie(request, this.env, code, sessionToken),
        });
      }
      if (request.method === "POST" && endpoint === "join") {
        this.limit("join", 40);
        // One network cannot fill a room with throwaway members. Generous
        // enough for a whole party joining from the same venue Wi-Fi.
        this.limit(
          "join-ip:" + (request.headers.get("CF-Connecting-IP") || "local"),
          20,
        );
        const input = await readBody(request);
        const id = crypto.randomUUID(),
          sessionToken = token(),
          recoveryToken = token();
        const [h, rh] = await Promise.all([
          hash(sessionToken),
          hash(recoveryToken),
        ]);
        reload();
        actor = this.session(s, sh);
        if (actor) return json({ snapshot: this.view(s, actor.playerId) } satisfies SnapshotResponse);
        joinRoom(s, input, id);
        this.addSession(s, h, id);
        s.recoveries[rh] = id;
        this.touch(s);
        this.persist(s);
        this.broadcast(s);
        return json({ snapshot: this.view(s, id), recoveryToken } satisfies SnapshotResponse, 200, {
          "Set-Cookie": cookie(request, this.env, code, sessionToken),
        });
      }
      actor = this.authorize(s, sh);
      this.limit("member:" + actor.playerId, 120);
      if (request.method === "GET" && endpoint === "")
        return json({ snapshot: this.view(s, actor.playerId) } satisfies SnapshotResponse);
      if (request.method === "GET" && endpoint === "live") {
        requireThat(
          request.headers.get("Upgrade")?.toLowerCase() === "websocket",
          400,
          "upgrade_required",
          "Use a WebSocket upgrade.",
        );
        const sockets = this.ctx.getWebSockets(),
          member = actor;
        requireThat(
          sockets.length < MAX_ROOM_SOCKETS &&
            sockets.filter(
              (w) => attachment(w)?.playerId === member.playerId,
            ).length < MAX_MEMBER_SOCKETS,
          429,
          "connection_limit",
          "Too many room connections.",
        );
        const pair = new WebSocketPair(),
          client = pair[0],
          server = pair[1];
        this.ctx.acceptWebSocket(server);
        server.serializeAttachment({
          hash: sh,
          playerId: actor.playerId,
        } satisfies SocketAttachment);
        this.touch(s);
        this.persist(s);
        this.broadcast(s);
        return new Response(null, {
          status: 101,
          webSocket: client,
          headers: {
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
      if (request.method === "POST" && endpoint === "commands") {
        const c = await readBody(request);
        const fingerprint = await hash(commandFingerprint(c));
        reload();
        actor = this.authorize(s, sh);
        const result = applyCommand(s, actor.playerId, c, fingerprint);
        if (result.deleted) {
          const last = this.view(s, actor.playerId);
          this.persist({ deleted: true, code });
          this.deleted();
          return json({ snapshot: last } satisfies SnapshotResponse);
        }
        if (!result.duplicate) {
          this.touch(s);
          this.persist(s);
          this.broadcast(s, result.achievement);
        }
        return json({ snapshot: this.view(s, actor.playerId) } satisfies SnapshotResponse);
      }
      if (request.method === "POST" && endpoint === "access") {
        const input = await readBody(request);
        requireThat(
          input.action === "rotate_recovery",
          400,
          "invalid_action",
          "Unknown access action.",
        );
        const recoveryToken = token(),
          rh = await hash(recoveryToken);
        reload();
        actor = this.authorize(s, sh);
        for (const [k, v] of Object.entries(s.recoveries))
          if (v === actor.playerId) delete s.recoveries[k];
        for (const [k, v] of Object.entries(s.sessions))
          if (v.playerId === actor.playerId && k !== sh) delete s.sessions[k];
        s.recoveries[rh] = actor.playerId;
        this.persist(s);
        this.broadcast(s);
        return json({
          snapshot: this.view(s, actor.playerId),
          recoveryToken,
        } satisfies SnapshotResponse);
      }
      throw new RoomError(404, "not_found", "Room endpoint not found.");
    } catch (e) {
      return errorResponse(
        e,
        s && !s.deleted && actor && (e as RoomError | null)?.status === 409
          ? this.view(s, actor.playerId)
          : undefined,
      );
    }
  }
  addSession(s: RoomState, h: string, id: string): void {
    for (const [k, v] of Object.entries(s.sessions))
      if (v.expires <= Date.now()) delete s.sessions[k];
    requireThat(
      Object.values(s.sessions).filter((v) => v.playerId === id).length < 8,
      429,
      "session_limit",
      "Too many devices. Rotate your private recovery link from an authorized device.",
    );
    s.sessions[h] = { playerId: id, expires: Date.now() + SESSION_AGE * 1000 };
  }
  override async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    let s: StoredRoom | null = null,
      actor: Session | null = null,
      c: unknown;
    try {
      s = this.load();
      requireThat(s && !s.deleted, 404, "room_not_found", "Room not found.");
      actor = this.authorize(s, ws.deserializeAttachment()?.hash);
      this.limit("member:" + actor.playerId, 120);
      requireThat(
        typeof message === "string" &&
          message.length <= MAX_BYTES &&
          new TextEncoder().encode(message).length <= MAX_BYTES,
        413,
        "payload_too_large",
        "Use a bounded JSON command.",
      );
      try {
        c = JSON.parse(message);
      } catch {
        throw new RoomError(400, "invalid_json", "Use a valid JSON command.");
      }
      const fingerprint = await hash(commandFingerprint(c));
      s = this.load();
      requireThat(s && !s.deleted, 404, "room_not_found", "Room not found.");
      actor = this.authorize(s, ws.deserializeAttachment()?.hash);
      const result = applyCommand(s, actor.playerId, c, fingerprint);
      // applyCommand validated the envelope, including its opId.
      const opId = (c as { opId: string }).opId;
      if (result.deleted) {
        const last = this.view(s, actor.playerId);
        this.persist({ deleted: true, code: s.room.code });
        send(ws, { type: "ack", opId, snapshot: last });
        this.deleted();
        return;
      }
      // The storage output gate holds the ack until the SQL write is durable.
      if (!result.duplicate) {
        this.touch(s);
        this.persist(s);
      }
      send(ws, { type: "ack", opId, snapshot: this.view(s, actor.playerId) });
      if (!result.duplicate) this.broadcast(s, result.achievement);
    } catch (e) {
      const safe =
        e instanceof RoomError
          ? e
          : new RoomError(
              500,
              "internal_error",
              "Room command could not be completed.",
            );
      try {
        const opId = isRecord(c) ? c.opId : undefined;
        send(ws, {
          type: "error",
          ...(typeof opId === "string" && opId.length <= 128 ? { opId } : {}),
          error: { code: safe.code, message: safe.message },
          ...(s && !s.deleted && actor && safe.status === 409
            ? { snapshot: this.view(s, actor.playerId) }
            : {}),
        });
        if ([401, 404].includes(safe.status))
          ws.close(4001, "Room access unavailable");
        else if (safe.status === 413) ws.close(1009, "Message too large");
        else if (safe.status === 429) ws.close(4008, "Rate limit exceeded");
      } catch {}
    }
  }
  override async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      ws.close(1000, "Closed");
    } catch {}
    const s = this.load();
    if (s && !s.deleted) this.broadcast(s, undefined, ws);
  }
  override async webSocketError(ws: WebSocket): Promise<void> {
    try {
      ws.close(1011, "Reconnect");
    } catch {}
    const s = this.load();
    if (s && !s.deleted) this.broadcast(s, undefined, ws);
  }
}
export default {
  fetch: routeRoomRequest,
} satisfies ExportedHandler<RoomsEnv>;
