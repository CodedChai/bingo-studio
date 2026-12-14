import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { env } from "cloudflare:workers";
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import worker from "./index.ts";
import { readBody, MAX_BYTES } from "./http.ts";
import type { RoomState, Snapshot } from "../web/room-protocol.ts";
import type { BingoRoom } from "./index.ts";
/** Stored state of a live (not deleted) room, for white-box assertions. */
const loaded = (room: BingoRoom) => room.load() as RoomState;
const origin = "https://bingo.test";
const draft = {
  title: "Party",
  size: 3,
  free: true,
  theme: "manga",
  cells: Array(9).fill("Win"),
};
let testIp: string;
beforeEach(() => {
  testIp = crypto.randomUUID();
});
const touched = new Set<string>();
const code = () => {
  const c = crypto.randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase();
  touched.add(c);
  return c;
};
// Response bodies in these tests are asserted on structurally, so they stay `any`.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
interface Member {
  code: string;
  cookie: string;
  snapshot: Snapshot;
  recoveryToken?: string;
}
async function request(
  path: string,
  method = "GET",
  body?: unknown,
  cookie?: string,
  extra: Record<string, string> = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    origin,
    "CF-Connecting-IP": testIp,
    ...extra,
  };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  const response = await worker.fetch(
    new Request(origin + "/api/rooms" + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
  );
  // Consume DO response streams before eviction, including status-only assertions.
  return response.status === 101
    ? response
    : new Response(await response.arrayBuffer(), response);
}
async function create(c = code()): Promise<Member> {
  const r = await request("", "POST", {
    code: c,
    name: "Party",
    playerName: "Alice",
    size: 3,
    free: true,
    draft,
  });
  expect(r.status).toBe(201);
  return {
    code: c,
    cookie: r.headers.get("set-cookie")!.split(";")[0],
    ...(await r.json<any>()),
  };
}
function command(s: Snapshot, type: string, payload: Json) {
  return {
    opId: crypto.randomUUID(),
    roomId: s.room.id,
    roundId: s.room.roundId,
    type,
    payload,
  };
}
async function act(a: Member, type: string, payload: Json): Promise<Snapshot> {
  const r = await request(
    "/" + a.code + "/commands",
    "POST",
    command(a.snapshot, type, payload),
    a.cookie,
  );
  expect(r.status, JSON.stringify(await r.clone().json<any>())).toBe(200);
  a.snapshot = (await r.json<any>()).snapshot;
  return a.snapshot;
}
async function socket(a: Pick<Member, "code" | "cookie">): Promise<WebSocket> {
  const r = await request("/" + a.code + "/live", "GET", undefined, a.cookie, {
    Upgrade: "websocket",
  });
  expect(r.status).toBe(101);
  const ws = r.webSocket!;
  ws.accept();
  return ws;
}
function next(
  ws: WebSocket,
  predicate: (message: Json) => boolean = () => true,
): Promise<Json> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.removeEventListener("message", on);
      reject(new Error("socket timeout"));
    }, 2500);
    function on(e: MessageEvent) {
      const v = JSON.parse(e.data as string);
      if (predicate(v)) {
        clearTimeout(timer);
        ws.removeEventListener("message", on);
        resolve(v);
      }
    }
    ws.addEventListener("message", on);
  });
}
// Send one bounded JSON body, withholding only its closing byte. The pull
// barrier ensures the runtime has consumed the prefix before another event.
async function delayedPost(
  a: Member,
  endpoint: string,
  input: unknown,
  cookie = a.cookie,
) {
  let release = () => {},
    reading = () => {},
    cancelled = false;
  const held = new Promise<void>((resolve) => { release = resolve; });
  const started = new Promise<void>((resolve) => { reading = resolve; });
  const body = JSON.stringify(input);
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(body.slice(0, -1)));
    },
    async pull(controller) {
      reading();
      await held;
      if (cancelled) return;
      controller.enqueue(new TextEncoder().encode(body.slice(-1)));
      controller.close();
    },
    cancel() {
      cancelled = true;
      release();
    },
  }, { highWaterMark: 0 });
  const response = worker.fetch(new Request(
    `${origin}/api/rooms/${a.code}/${endpoint}`,
    {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        "CF-Connecting-IP": testIp,
        Cookie: cookie,
      },
      body: stream,
    },
  ), env).then(async (r) => new Response(await r.arrayBuffer(), r));
  try {
    expect(await within(started, 1000), "runtime must consume the body prefix").not.toBe("timed out");
    // Allow the forwarded prefix to reach the Durable Object body reader.
    await new Promise((resolve) => setTimeout(resolve, 50));
  } catch (e) {
    release();
    await response;
    throw e;
  }
  return { response, release };
}
async function within(promise: Promise<unknown>, ms = 500): Promise<Json> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<"timed out">((resolve) => { timer = setTimeout(() => resolve("timed out"), ms); }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
afterEach(async () => {
  for (const c of touched)
    try {
      await evictDurableObject(env.ROOMS.getByName(c), { webSockets: "close" });
    } catch (e) {
      if (!(e as Error).message.includes("not currently running")) throw e;
    }
  touched.clear();
});

describe("room responsiveness during incomplete local uploads", () => {
  it.each(["join", "commands"])("serves info and snapshots while a %s body is unfinished", async (endpoint) => {
    const a = await create();
    const input = endpoint === "join"
      ? { playerName: "Alice" }
      : command(a.snapshot, "set_joining", { open: false });
    const pending = await delayedPost(a, endpoint, input);
    let reads;
    try {
      reads = Promise.all([
        request(`/${a.code}/info`),
        request(`/${a.code}`, "GET", undefined, a.cookie),
      ]);
      const result = await within(reads);
      expect(result, "same-room reads must finish before the upload is released").not.toBe("timed out");
      expect(result.map((r) => r.status)).toEqual([200, 200]);
    } finally {
      pending.release();
      await Promise.allSettled([pending.response, reads]);
    }
  });

  it("keeps socket changes when a delayed HTTP command resumes with a stale card", async () => {
    const a = await create();
    const ws = await socket(a);
    await next(ws);
    const pending = await delayedPost(a, "commands", command(a.snapshot, "set_ready", {
      ready: true, expectedCardRevision: 0,
    }));
    try {
      const changed = next(ws, (v) => v.type === "ack");
      ws.send(JSON.stringify(command(a.snapshot, "change_theme", {
        theme: "neon", expectedCardRevision: 0,
      })));
      const result = await within(changed);
      expect(result).not.toBe("timed out");
      expect(result.snapshot.players[0].card.revision).toBe(1);
      pending.release();
      const stale = await pending.response;
      expect(stale.status).toBe(409);
      expect((await stale.json<any>()).snapshot.players[0].card.draft.theme).toBe("neon");
    } finally {
      pending.release();
      await pending.response;
      ws.close();
    }
    await evictDurableObject(env.ROOMS.getByName(a.code), { webSockets: "close" });
    const final = (await (await request(`/${a.code}`, "GET", undefined, a.cookie)).json<any>()).snapshot;
    expect(final.players[0].ready).toBe(false);
    expect(final.players[0].card.revision).toBe(1);
    expect(final.players[0].card.draft.theme).toBe("neon");
  });

  it.each(["recover", "access", "commands"])("rechecks revocation after a delayed %s body", async (endpoint) => {
    const a = await create();
    const rec = await request(`/${a.code}/recover`, "POST", { token: a.recoveryToken });
    const secondCookie = rec.headers.get("set-cookie")!.split(";")[0];
    const input = endpoint === "recover" ? { token: a.recoveryToken }
      : endpoint === "access" ? { action: "rotate_recovery" }
      : command(a.snapshot, "set_joining", { open: false });
    const pending = await delayedPost(a, endpoint, input,
      secondCookie,
    );
    let rotation;
    try {
      rotation = request(`/${a.code}/access`, "POST", { action: "rotate_recovery" }, a.cookie);
      const rotated = await within(rotation);
      expect(rotated).not.toBe("timed out");
      expect(rotated.status).toBe(200);
      pending.release();
      const denied = await pending.response;
      expect(denied.status).toBe(401);
      expect(denied.headers.has("set-cookie")).toBe(false);
      await runInDurableObject(env.ROOMS.getByName(a.code), (instance) => {
        expect(Object.keys(loaded(instance).sessions)).toHaveLength(1);
        expect(Object.keys(loaded(instance).recoveries)).toHaveLength(1);
      });
    } finally {
      pending.release();
      await Promise.allSettled([pending.response, rotation]);
    }
  });

  it("rechecks joining policy after an unfinished join", async () => {
    const a = await create();
    const pending = await delayedPost(a, "join", { playerName: "Bob", draft }, "");
    let closing;
    try {
      closing = act(a, "set_joining", { open: false });
      expect(await within(closing)).not.toBe("timed out");
      pending.release();
      expect((await pending.response).status).toBe(403);
      const final = (await (await request(`/${a.code}`, "GET", undefined, a.cookie)).json<any>()).snapshot;
      expect(final.room.joiningOpen).toBe(false);
      expect(final.players).toHaveLength(1);
    } finally {
      pending.release();
      await Promise.allSettled([pending.response, closing]);
    }
  });

  it("returns a safe HTTP timeout for an abandoned body and keeps the room readable", async () => {
    const a = await create();
    const pending = await delayedPost(a, "join", { playerName: "Bob" }, "");
    try {
      const result = await within(pending.response, 6500);
      expect(result).not.toBe("timed out");
      expect(result.status).toBe(408);
      expect((await result.json()).error.code).toBe("request_timeout");
      expect(result.headers.get("cache-control")).toBe("no-store");
      const snapshot = (await (await request(`/${a.code}`, "GET", undefined, a.cookie)).json<any>()).snapshot;
      expect(snapshot.players).toHaveLength(1);
    } finally {
      pending.release();
      await pending.response;
    }
  }, 10000);
});

it("preserves independent HTTP/socket mutations and guards competing socket commands", async () => {
  const a = await create();
  const joined = await request(`/${a.code}/join`, "POST", { playerName: "Bob", draft });
  const b = {
    code: a.code,
    cookie: joined.headers.get("set-cookie")!.split(";")[0],
    ...(await joined.json<any>()),
  };
  await act(a, "set_phase", { phase: "live" });
  const ws = await socket(b);
  await next(ws);
  const pending = await delayedPost(a, "commands", command(a.snapshot, "set_mark", {
    index: 0, value: true, expectedCardRevision: 0,
  }));
  try {
    const changed = next(ws, (v) => v.type === "ack");
    ws.send(JSON.stringify(command(a.snapshot, "set_mark", {
      index: 0, value: true, expectedCardRevision: 0,
    })));
    const bob = await within(changed);
    expect(bob).not.toBe("timed out");
    pending.release();
    const accepted = await pending.response;
    expect(accepted.status).toBe(200);
    const both = (await accepted.json<any>()).snapshot;
    expect(both.players.every((p) => p.card.marks[0] && p.card.revision === 1)).toBe(true);
    expect(both.room.revision).toBe(bob.snapshot.room.revision + 1);

    const commands = [1, 2].map((index) => command(both, "set_mark", {
      index, value: true, expectedCardRevision: 1,
    }));
    const replies = commands.map((c) => next(ws, (v) => v.opId === c.opId));
    commands.forEach((c) => ws.send(JSON.stringify(c)));
    expect((await Promise.all(replies)).map((v) => v.type).sort()).toEqual(["ack", "error"]);
  } finally {
    pending.release();
    await pending.response;
    ws.close();
  }
  await evictDurableObject(env.ROOMS.getByName(a.code), { webSockets: "close" });
  const final = (await (await request(`/${a.code}`, "GET", undefined, a.cookie)).json<any>()).snapshot;
  expect(final.players[0].card.revision).toBe(1);
  expect(final.players[0].card.marks[0]).toBe(true);
  expect(final.players[1].card.revision).toBe(2);
  expect(final.players[1].card.marks[0]).toBe(true);
  expect(final.players[1].card.marks.slice(1, 3).filter(Boolean)).toHaveLength(1);
});

it("allows only one concurrent create for a room code after async preparation", async () => {
  const c = code();
  const competing = await Promise.all(["Alice", "Bob"].map((playerName) => request("", "POST", {
    code: c, name: playerName, playerName, size: 3, free: true, draft,
  })));
  expect(competing.map((r) => r.status).sort()).toEqual([201, 409]);
  const winner = await competing.find((r) => r.status === 201)!.json<any>();
  await evictDurableObject(env.ROOMS.getByName(c));
  const info = await request(`/${c}/info`);
  expect((await info.json<any>()).room.name).toBe(winner.snapshot.room.name);
});

describe("bounded request reader in the real runtime", () => {
  it("rejects streamed overflow without awaiting a stalled source cancellation", async () => {
    let releaseCancel = () => {}, cancelled = false;
    const cancelledSource = new Promise<void>((resolve) => { releaseCancel = resolve; });
    const stream = new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array(MAX_BYTES + 1)); },
      cancel() { cancelled = true; return cancelledSource; },
    });
    const pending = readBody(new Request(origin, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: stream,
    })).catch((e) => e);
    try {
      const result = await within(pending);
      expect(result).not.toBe("timed out");
      expect(result.status).toBe(413);
      expect(result.code).toBe("payload_too_large");
      expect(cancelled).toBe(true);
    } finally {
      releaseCancel();
      await pending;
    }
  });

  it("expires one whole body deadline even while bounded chunks keep arriving", async () => {
    let controller: ReadableStreamDefaultController | undefined,
      releaseCancel = () => {},
      cancelled = false;
    const cancelledSource = new Promise<void>((resolve) => { releaseCancel = resolve; });
    const stream = new ReadableStream({
      start(c) { controller = c; c.enqueue(new TextEncoder().encode('{"value":"')); },
      cancel() { cancelled = true; return cancelledSource; },
    });
    const chunks = setInterval(() => controller!.enqueue(new TextEncoder().encode("x")), 1000);
    const pending = readBody(new Request(origin, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: stream,
    })).catch((e) => e);
    try {
      const result = await within(pending, 6500);
      expect(result).not.toBe("timed out");
      expect(result.status).toBe(408);
      expect(result.code).toBe("request_timeout");
      expect(cancelled).toBe(true);
    } finally {
      clearInterval(chunks);
      if (!cancelled) controller!.close();
      releaseCancel();
      await pending;
    }
  }, 10000);
});
describe("real SQLite room runtime", () => {
  it("persists authorized state, guards and hashes through eviction; unknown reads allocate no schema", async () => {
    const missing = code();
    expect((await request("/" + missing + "/info")).status).toBe(404);
    await runInDurableObject(env.ROOMS.getByName(missing), (instance, state) =>
      expect(
        state.storage.sql
          .exec("SELECT name FROM sqlite_master WHERE name = 'room_state'")
          .toArray(),
      ).toHaveLength(0),
    );
    const a = await create();
    expect(a.cookie).toMatch(new RegExp("^bingo_" + a.code + "="));
    await act(a, "set_ready", { ready: true, expectedCardRevision: 0 });
    await evictDurableObject(env.ROOMS.getByName(a.code));
    const r = await request("/" + a.code, "GET", undefined, a.cookie);
    expect(r.status).toBe(200);
    expect((await r.json<any>()).snapshot.players[0].ready).toBe(true);
    await runInDurableObject(env.ROOMS.getByName(a.code), (instance, state) => {
      const stored = state.storage.sql
        .exec("SELECT data FROM room_state WHERE singleton = 1")
        .one().data;
      expect(stored).not.toContain(a.recoveryToken);
      expect(stored).not.toContain(a.cookie.split("=")[1]);
    });
    expect((await request("/" + a.code, "GET")).status).toBe(401);
  });
  it("uses two authenticated hibernatable sockets, personalized broadcasts and isolated rooms", async () => {
    const a = await create(),
      other = await create();
    const j = await request("/" + a.code + "/join", "POST", {
      playerName: "Bob",
      draft,
    });
    expect(j.status).toBe(200);
    const b = {
      code: a.code,
      cookie: j.headers.get("set-cookie")!.split(";")[0],
      ...(await j.json<any>()),
    };
    const w1 = await socket(a);
    expect((await next(w1)).snapshot.you.playerId).toBe(
      a.snapshot.you.playerId,
    );
    const w2 = await socket(b);
    expect((await next(w2)).snapshot.you.playerId).toBe(
      b.snapshot.you.playerId,
    );
    await evictDurableObject(env.ROOMS.getByName(a.code));
    const c = command(a.snapshot, "change_theme", {
      theme: "neon",
      expectedCardRevision: 0,
    });
    const ack = next(w1, (v) => v.type === "ack"),
      update = next(w2, (v) => v.type === "snapshot");
    w1.send(JSON.stringify(c));
    expect((await ack).opId).toBe(c.opId);
    expect((await update).snapshot.players[0].card.draft.theme).toBe("neon");
    expect(
      (
        await (
          await request("/" + other.code, "GET", undefined, other.cookie)
        ).json<any>()
      ).snapshot.players,
    ).toHaveLength(1);
    const ack2 = next(w1, (v) => v.type === "ack");
    w1.send(JSON.stringify(c));
    expect((await ack2).snapshot.players[0].card.revision).toBe(1);
    w1.close();
    w2.close();
  });
  it("recovery adds devices, rotation revokes other sessions and old proofs; host transfer does not transfer ownership", async () => {
    const a = await create();
    const recovered = await request("/" + a.code + "/recover", "POST", {
      token: a.recoveryToken,
    });
    expect(recovered.status).toBe(200);
    const second = recovered.headers.get("set-cookie")!.split(";")[0];
    expect(
      (await request("/" + a.code, "GET", undefined, a.cookie)).status,
    ).toBe(200);
    const rotate = await request(
      "/" + a.code + "/access",
      "POST",
      { action: "rotate_recovery" },
      a.cookie,
    );
    expect(rotate.status).toBe(200);
    expect((await request("/" + a.code, "GET", undefined, second)).status).toBe(
      401,
    );
    expect(
      (
        await request("/" + a.code + "/recover", "POST", {
          token: a.recoveryToken,
        })
      ).status,
    ).toBe(401);
    const j = await request("/" + a.code + "/join", "POST", {
      playerName: "Bob",
      draft,
    });
    const bob = {
      code: a.code,
      cookie: j.headers.get("set-cookie")!.split(";")[0],
      ...(await j.json<any>()),
    };
    await act(a, "transfer_host", { playerId: bob.snapshot.you.playerId });
    expect(
      (
        await request(
          "/" + a.code + "/commands",
          "POST",
          command(a.snapshot, "set_phase", { phase: "live" }),
          a.cookie,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await request(
          "/" + a.code + "/commands",
          "POST",
          command(a.snapshot, "save_card", {
            playerId: a.snapshot.you.playerId,
            draft,
            expectedCardRevision: 0,
          }),
          bob.cookie,
        )
      ).status,
    ).toBe(400);
  });
  it("validates origins, input limits, closed joins, deletion tombstone and no-store envelopes", async () => {
    const a = await create();
    expect(
      (
        await request(
          "/" + a.code + "/join",
          "POST",
          { playerName: "Eve" },
          undefined,
          { origin: "https://evil.test" },
        )
      ).status,
    ).toBe(403);
    const bad = await request(
      "/" + a.code + "/commands",
      "POST",
      command(a.snapshot, "save_card", {
        draft: { ...draft, cells: [...draft.cells, "overflow"] },
        expectedCardRevision: 0,
      }),
      a.cookie,
    );
    expect(bad.status).toBe(400);
    expect(bad.headers.get("cache-control")).toBe("no-store");
    await act(a, "set_joining", { open: false });
    expect(
      (await request("/" + a.code + "/join", "POST", { playerName: "New" }))
        .status,
    ).toBe(403);
    expect(
      (
        await request(
          "/" + a.code + "/join",
          "POST",
          { playerName: "Alice" },
          a.cookie,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await request(
          "/" + a.code + "/commands",
          "POST",
          command(a.snapshot, "delete_room", { confirm: true }),
          a.cookie,
        )
      ).status,
    ).toBe(200);
    expect((await request("/" + a.code)).status).toBe(404);
    expect(
      (
        await request("", "POST", {
          code: a.code,
          name: "Again",
          playerName: "Other",
          size: 3,
          free: true,
        })
      ).status,
    ).toBe(409);
  });
});
describe("lifecycle and transport security", () => {
  it("persists first bingo once through duplicates, unmark/re-mark, eviction and reconnect", async () => {
    const a = await create();
    await act(a, "set_phase", { phase: "live" });
    const ws = await socket(a);
    await next(ws);
    const events: Json[] = [];
    ws.addEventListener("message", (e) => {
      events.push(JSON.parse(e.data));
    });
    await act(a, "set_mark", {
      index: 0,
      value: true,
      expectedCardRevision: 0,
    });
    await act(a, "set_mark", {
      index: 1,
      value: true,
      expectedCardRevision: 1,
    });
    const bingo = command(a.snapshot, "set_mark", {
      index: 2,
      value: true,
      expectedCardRevision: 2,
    });
    const award = next(ws, (v) => v.type === "achievement");
    expect(
      (await request("/" + a.code + "/commands", "POST", bingo, a.cookie))
        .status,
    ).toBe(200);
    expect((await award).kind).toBe("first_bingo");
    await evictDurableObject(env.ROOMS.getByName(a.code));
    expect(
      (await request("/" + a.code + "/commands", "POST", bingo, a.cookie))
        .status,
    ).toBe(200);
    const fresh = await request("/" + a.code, "GET", undefined, a.cookie);
    a.snapshot = (await fresh.json<any>()).snapshot;
    expect(a.snapshot.players[0].card!.bingoAwarded).toBe(true);
    await act(a, "set_mark", {
      index: 2,
      value: false,
      expectedCardRevision: 3,
    });
    const updated = next(
      ws,
      (v) => v.type === "snapshot" && v.snapshot.players[0].card.revision === 5,
    );
    await act(a, "set_mark", {
      index: 2,
      value: true,
      expectedCardRevision: 4,
    });
    await updated;
    const reconnect = await socket(a);
    expect((await next(reconnect)).type).toBe("snapshot");
    expect(events.filter((e) => e.type === "achievement")).toHaveLength(1);
    await act(a, "set_phase", { phase: "finished" });
    expect(
      (
        await request(
          "/" + a.code + "/commands",
          "POST",
          command(a.snapshot, "change_theme", {
            theme: "sea",
            expectedCardRevision: 5,
          }),
          a.cookie,
        )
      ).status,
    ).toBe(409);
    const reset = command(a.snapshot, "set_phase", {
      phase: "lobby",
      confirmReset: true,
    });
    const first = await request(
      "/" + a.code + "/commands",
      "POST",
      reset,
      a.cookie,
    );
    expect(first.status).toBe(200);
    const resetSnapshot = (await first.json<any>()).snapshot;
    expect(resetSnapshot.room.roundId).toBe(2);
    expect(resetSnapshot.players[0].card.bingoAwarded).toBe(false);
    expect(resetSnapshot.players[0].card.marks).toEqual([
      false,
      false,
      false,
      false,
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(
      (await request("/" + a.code + "/commands", "POST", reset, a.cookie))
        .status,
    ).toBe(200);
    ws.close();
    reconnect.close();
  });
  it("revokes removed members and sessions on sockets and HTTP, preserving host/card ownership", async () => {
    const a = await create();
    const j = await request("/" + a.code + "/join", "POST", {
      playerName: "Bob",
      draft,
    });
    const b = {
      code: a.code,
      cookie: j.headers.get("set-cookie")!.split(";")[0],
      ...(await j.json<any>()),
    };
    const ws = await socket(b);
    await next(ws);
    const closed = new Promise<CloseEvent>((resolve) =>
      ws.addEventListener("close", resolve),
    );
    await act(a, "remove_player", {
      playerId: b.snapshot.you.playerId,
      confirm: true,
    });
    expect((await closed).code).toBe(4001);
    expect(
      (await request("/" + a.code, "GET", undefined, b.cookie)).status,
    ).toBe(401);
    expect(
      (
        await request("/" + a.code + "/recover", "POST", {
          token: b.recoveryToken,
        })
      ).status,
    ).toBe(401);
    const repeat = await request("/" + a.code + "/join", "POST", {
      playerName: "Bob",
      draft,
    });
    expect(repeat.status).toBe(200);
    expect((await repeat.json<any>()).snapshot.you.playerId).not.toBe(
      b.snapshot.you.playerId,
    );
    expect(
      (
        await request(
          "/" + a.code + "/commands",
          "POST",
          command(a.snapshot, "remove_player", {
            playerId: a.snapshot.you.playerId,
            confirm: true,
          }),
          a.cookie,
        )
      ).status,
    ).toBe(400);
  });
  it("rejects spoofed actors, stale card/room guards, malformed/large requests and cross-origin sockets", async () => {
    const a = await create();
    const spoof = {
      ...command(a.snapshot, "set_ready", {
        ready: true,
        expectedCardRevision: 0,
      }),
      actorId: "other",
    };
    expect(
      (await request("/" + a.code + "/commands", "POST", spoof, a.cookie))
        .status,
    ).toBe(400);
    const wrong = command(a.snapshot, "set_ready", {
      ready: true,
      expectedCardRevision: 0,
    });
    wrong.roomId = "old-instance";
    expect(
      (await request("/" + a.code + "/commands", "POST", wrong, a.cookie))
        .status,
    ).toBe(409);
    await act(a, "change_theme", {
      theme: "blueprint",
      expectedCardRevision: 0,
    });
    const stale = await request(
      "/" + a.code + "/commands",
      "POST",
      command(a.snapshot, "set_ready", {
        ready: true,
        expectedCardRevision: 0,
      }),
      a.cookie,
    );
    expect(stale.status).toBe(409);
    expect((await stale.json<any>()).snapshot.you.playerId).toBe(
      a.snapshot.you.playerId,
    );
    expect(
      (
        await request("/" + a.code + "/live", "GET", undefined, a.cookie, {
          Upgrade: "websocket",
          origin: "https://evil.test",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(
          "/" + a.code + "/commands",
          "POST",
          { value: "x".repeat(32769) },
          a.cookie,
        )
      ).status,
    ).toBe(413);
    const r = await request("/" + a.code + "/info");
    expect(Object.keys((await r.json<any>()).room).sort()).toEqual([
      "code",
      "free",
      "joiningOpen",
      "name",
      "phase",
      "size",
    ]);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
  });
  it("passes HTTP and authenticated WebSocket upgrades through the Pages bridge", async () => {
    const { onRequest: createBridge } = await import(
      "../functions/api/rooms.ts"
    );
    const { onRequest: roomBridge } = await import(
      "../functions/api/rooms/[[path]].ts"
    );
    const c = code();
    // The bridges read only env and request from the Pages context (hence `as never`).
    const res = await createBridge({
      env,
      request: new Request(origin + "/api/rooms", {
        method: "POST",
        headers: {
          Origin: origin,
          "Content-Type": "application/json",
          "CF-Connecting-IP": testIp,
        },
        body: JSON.stringify({
          code: c,
          name: "Bridge",
          playerName: "Alice",
          size: 3,
          free: true,
        }),
      }),
    } as never);
    expect(res.status).toBe(201);
    const credentials = res.headers.get("set-cookie");
    expect(credentials).toContain("Secure");
    expect(credentials).toContain("HttpOnly");
    expect(credentials).toContain(`Path=/api/rooms/${c};`);
    await res.json<any>();
    const response = await roomBridge({
      env,
      request: new Request(origin + "/api/rooms/" + c + "/live", {
        headers: {
          Origin: origin,
          Upgrade: "websocket",
          Cookie: credentials!.split(";")[0],
          "CF-Connecting-IP": testIp,
        },
      }),
    } as never);
    expect(response.status).toBe(101);
    const bridged = response.webSocket!;
    bridged.accept();
    expect((await next(bridged)).snapshot.room.name).toBe("Bridge");
    bridged.close();
  });
  it("pushes presence changes to an observer as a member's sessions close", async () => {
    const observer = await create();
    const joined = await request("/" + observer.code + "/join", "POST", {
      playerName: "Bob", draft,
    });
    expect(joined.status).toBe(200);
    const member = { code: observer.code, cookie: joined.headers.get("set-cookie")!.split(";")[0], ...(await joined.json<any>()) };
    const playerId = member.snapshot.you.playerId;
    const online = (message) => message.snapshot.players.find((p) => p.id === playerId).online;
    const watch = await socket(observer);
    await next(watch);
    const joinedPush = next(watch, (v) => v.type === "snapshot");
    const first = await socket(member);
    await next(first);
    expect(online(await joinedPush)).toBe(true);

    const recovered = await request("/" + observer.code + "/recover", "POST", { token: member.recoveryToken });
    expect(recovered.status).toBe(200);
    const secondMember = { ...member, cookie: recovered.headers.get("set-cookie")!.split(";")[0] };
    const secondPush = next(watch, (v) => v.type === "snapshot");
    const second = await socket(secondMember);
    await next(second);
    expect(online(await secondPush)).toBe(true);

    const firstClosePush = next(watch, (v) => v.type === "snapshot");
    first.close();
    expect(online(await firstClosePush)).toBe(true);
    const lastClosePush = next(watch, (v) => v.type === "snapshot");
    second.close();
    expect(online(await lastClosePush)).toBe(false);
    watch.close();
  });
  it("reports presence from connections and preserves current-device sockets on recovery rotation", async () => {
    const a = await create();
    const w1 = await socket(a);
    await next(w1);
    const rec = await request("/" + a.code + "/recover", "POST", {
      token: a.recoveryToken,
    });
    const b = { ...a, cookie: rec.headers.get("set-cookie")!.split(";")[0] };
    const w2 = await socket(b);
    await next(w2);
    const closed = new Promise<CloseEvent>((resolve) =>
      w2.addEventListener("close", resolve),
    );
    await request(
      "/" + a.code + "/access",
      "POST",
      { action: "rotate_recovery" },
      a.cookie,
    );
    expect((await closed).code).toBe(4001);
    const c = command(a.snapshot, "change_theme", {
      theme: "rose",
      expectedCardRevision: 0,
    });
    const ack = next(w1, (v) => v.type === "ack");
    w1.send(JSON.stringify(c));
    expect((await ack).snapshot.players[0].online).toBe(true);
    const disconnected = new Promise((resolve) =>
      w1.addEventListener("close", resolve),
    );
    w1.close();
    await disconnected;
    expect(
      (await (await request("/" + a.code, "GET", undefined, a.cookie)).json<any>())
        .snapshot.players[0].online,
    ).toBe(false);
  });
  it("enforces bounded auth attempts and per-member connection caps", async () => {
    const a = await create();
    for (let i = 0; i < 20; i++)
      expect(
        (
          await request("/" + a.code + "/recover", "POST", {
            token: "x".repeat(43),
          })
        ).status,
      ).toBe(401);
    expect(
      (
        await request("/" + a.code + "/recover", "POST", {
          token: "x".repeat(43),
        })
      ).status,
    ).toBe(429);
    const sockets: WebSocket[] = [];
    for (let i = 0; i < 3; i++) {
      const ws = await socket(a);
      await next(ws);
      sockets.push(ws);
    }
    expect(
      (
        await request("/" + a.code + "/live", "GET", undefined, a.cookie, {
          Upgrade: "websocket",
        })
      ).status,
    ).toBe(429);
    sockets.forEach((ws) => ws.close());
  });
});
describe("additional runtime limits", () => {
  it("allows eight devices, leaves existing devices intact and requires rotation for more", async () => {
    const a = await create();
    for (let i = 0; i < 7; i++)
      expect(
        (
          await request("/" + a.code + "/recover", "POST", {
            token: a.recoveryToken,
          })
        ).status,
      ).toBe(200);
    expect(
      (
        await request("/" + a.code + "/recover", "POST", {
          token: a.recoveryToken,
        })
      ).status,
    ).toBe(429);
    expect(
      (await request("/" + a.code, "GET", undefined, a.cookie)).status,
    ).toBe(200);
    const rotated = await request(
      "/" + a.code + "/access",
      "POST",
      { action: "rotate_recovery" },
      a.cookie,
    );
    expect(rotated.status).toBe(200);
    expect(
      (
        await request("/" + a.code + "/recover", "POST", {
          token: (await rotated.json<any>()).recoveryToken,
        })
      ).status,
    ).toBe(200);
  });
  it("rejects malformed JSON, unsafe content type and insecure public origins", async () => {
    const a = await create();
    for (const [body, contentType] of [
      ["{", "application/json"],
      ["null", "application/json"],
      ["{}", "text/plain"],
    ]) {
      const r = await worker.fetch(
        new Request(origin + "/api/rooms/" + a.code + "/commands", {
          method: "POST",
          headers: {
            Origin: origin,
            "Content-Type": contentType,
            Cookie: a.cookie,
          },
          body,
        }),
        env,
      );
      expect(r.status).toBe(400);
      expect((await r.json<any>()).error.message).not.toContain("SyntaxError");
    }
    const denied = await worker.fetch(
      new Request("http://bingo.test/api/rooms/" + a.code + "/info"),
      { ...env, ALLOWED_ORIGINS: "http://bingo.test" },
    );
    expect(denied.status).toBe(403);
    await denied.text();
    const c = code();
    const local = await worker.fetch(
      new Request("http://localhost:8788/api/rooms", {
        method: "POST",
        headers: {
          Origin: "http://localhost:8788",
          "Content-Type": "application/json",
          "CF-Connecting-IP": testIp,
        },
        body: JSON.stringify({
          code: c,
          name: "Local",
          playerName: "Alice",
          size: 3,
          free: false,
        }),
      }),
      env,
    );
    expect(local.status).toBe(201);
    expect(local.headers.get("set-cookie")).not.toContain("; Secure");
    await local.json<any>();
  });
  it("never persists rejected mutations", async () => {
    const a = await create();
    const before = await runInDurableObject(
      env.ROOMS.getByName(a.code),
      (instance, state) =>
        state.storage.sql
          .exec<{ data: string }>("SELECT data FROM room_state WHERE singleton=1")
          .one().data,
    );
    expect(
      (
        await request(
          "/" + a.code + "/commands",
          "POST",
          command(a.snapshot, "save_card", {
            draft: { ...draft, title: "x".repeat(101) },
            expectedCardRevision: 0,
          }),
          a.cookie,
        )
      ).status,
    ).toBe(400);
    const after = await runInDurableObject(
      env.ROOMS.getByName(a.code),
      (instance, state) =>
        state.storage.sql
          .exec<{ data: string }>("SELECT data FROM room_state WHERE singleton=1")
          .one().data,
    );
    expect(after).toBe(before);
  });
});

it("stores fixed-size command receipt digests so maximum-size drafts cannot inflate a SQL row", async () => {
  const a = await create();
  await act(a, "save_card", { draft, expectedCardRevision: 0 });
  await runInDurableObject(env.ROOMS.getByName(a.code), (instance, state) => {
    const persisted = JSON.parse(
      state.storage.sql
        .exec<{ data: string }>("SELECT data FROM room_state WHERE singleton=1")
        .one().data,
    );
    expect(persisted.receipts[0].fingerprint).toMatch(/^[a-f0-9]{64}$/);
  });
});

it("serializes competing devices while allowing unrelated card revisions to progress independently", async () => {
  const a = await create();
  const joined = await request("/" + a.code + "/join", "POST", {
    playerName: "Bob",
    draft,
  });
  const b = {
    code: a.code,
    cookie: joined.headers.get("set-cookie")!.split(";")[0],
    ...(await joined.json<any>()),
  };
  await act(a, "set_phase", { phase: "live" });
  b.snapshot = (
    await (await request("/" + a.code, "GET", undefined, b.cookie)).json<any>()
  ).snapshot;
  const both = await Promise.all(
    [a, b].map((member) =>
      request(
        "/" + a.code + "/commands",
        "POST",
        command(member.snapshot, "set_mark", {
          index: 0,
          value: true,
          expectedCardRevision: 0,
        }),
        member.cookie,
      ),
    ),
  );
  expect(both.map((r) => r.status)).toEqual([200, 200]);
  a.snapshot = (
    await (await request("/" + a.code, "GET", undefined, a.cookie)).json<any>()
  ).snapshot;
  expect(a.snapshot.players.every((p) => p.card?.marks[0])).toBe(true);
  const competing = await Promise.all(
    [1, 2].map((index) =>
      request(
        "/" + a.code + "/commands",
        "POST",
        command(a.snapshot, "set_mark", {
          index,
          value: true,
          expectedCardRevision: 1,
        }),
        a.cookie,
      ),
    ),
  );
  expect(competing.map((r) => r.status).sort()).toEqual([200, 409]);
  const final = (
    await (await request("/" + a.code, "GET", undefined, a.cookie)).json<any>()
  ).snapshot;
  expect(final.players[0].card.revision).toBe(2);
  expect(final.players[0].card.marks.slice(1, 3).filter(Boolean)).toHaveLength(
    1,
  );
});

it("rechecks stored session revocation for a hibernated socket on every message", async () => {
  const a = await create();
  const ws = await socket(a);
  await next(ws);
  await runInDurableObject(env.ROOMS.getByName(a.code), (instance) => {
    const state = loaded(instance);
    state.sessions = {};
    instance.persist(state);
  });
  await evictDurableObject(env.ROOMS.getByName(a.code));
  const denied = next(ws, (v) => v.type === "error");
  const closed = new Promise<CloseEvent>((resolve) =>
    ws.addEventListener("close", resolve),
  );
  ws.send(
    JSON.stringify(
      command(a.snapshot, "change_theme", {
        theme: "rose",
        expectedCardRevision: 0,
      }),
    ),
  );
  expect((await denied).error.code).toBe("unauthorized");
  expect((await closed).code).toBe(4001);
  await runInDurableObject(env.ROOMS.getByName(a.code), (instance) => {
    expect(loaded(instance).players[0].card!.revision).toBe(0);
  });
});

it("rate-limits malformed authenticated socket messages before parsing them", async () => {
  const a = await create();
  const ws = await socket(a);
  await next(ws);
  const limited = next(
    ws,
    (value) => value.type === "error" && value.error.code === "rate_limited",
  );
  for (let i = 0; i < 120; i++) ws.send("{");
  expect((await limited).error.code).toBe("rate_limited");
  ws.close();
});

it("closes oversized socket frames with message-too-large after a safe error", async () => {
  const a = await create();
  const ws = await socket(a);
  await next(ws);
  const denied = next(ws, (value) => value.type === "error");
  const closed = new Promise<CloseEvent>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("oversized socket was not closed")),
      2500,
    );
    ws.addEventListener("close", (event) => {
      clearTimeout(timer);
      resolve(event);
    });
  });
  ws.send("x".repeat(32769));
  expect((await denied).error.code).toBe("payload_too_large");
  expect((await closed).code).toBe(1009);
});

it('commits concurrent first bingos to distinct persistent standings', async () => {
  const a = await create();
  const j = await request('/' + a.code + '/join', 'POST', {playerName:'Bob', draft});
  const b = {code:a.code, cookie:j.headers.get('set-cookie')!.split(';')[0], ...(await j.json<any>())};
  await act(a, 'set_phase', {phase:'live'});
  for (const player of [a,b]) for (const [revision,index] of [0,1].entries())
    await act(player, 'set_mark', {index,value:true,expectedCardRevision:revision});
  const commands = [a,b].map(player => command(player.snapshot,'set_mark',{index:2,value:true,expectedCardRevision:2}));
  const results = await Promise.all([a,b].map((player,i) => request('/'+a.code+'/commands','POST',commands[i],player.cookie)));
  expect(results.map(r=>r.status)).toEqual([200,200]);
  await evictDurableObject(env.ROOMS.getByName(a.code), {webSockets:'close'});
  const snap = (await (await request('/'+a.code,'GET',undefined,a.cookie)).json<any>()).snapshot;
  expect(snap.standings.places.map(p=>p.place)).toEqual([1,2]);
  expect(new Set(snap.standings.places.map(p=>p.name))).toEqual(new Set(['Alice','Bob']));
  await request('/'+a.code+'/commands','POST',commands[0],a.cookie);
  const after = (await (await request('/'+a.code,'GET',undefined,a.cookie)).json<any>()).snapshot;
  expect(after.standings).toEqual(snap.standings);
});

it('redacts lobby HTTP, socket updates, acknowledgements and conflict snapshots per viewer', async () => {
  const a = await create();
  const secret = {...draft, title:'unique private title', cells:['unique private prediction', '', ...Array(7).fill('Win')]};
  const joined = await request('/' + a.code + '/join', 'POST', {playerName:'Bob', draft:secret});
  const b = {code:a.code, cookie:joined.headers.get('set-cookie')!.split(';')[0], ...(await joined.json<any>())};
  const hidden = s => {
    const card=s.players.find(p=>p.id===b.snapshot.you.playerId).card;
    expect(card.redacted).toBe(true);
    expect(card.occupied.slice(0,2)).toEqual([true,false]);
    expect(JSON.stringify(s)).not.toContain('unique private');
  };
  hidden((await (await request('/'+a.code,'GET',undefined,a.cookie)).json<any>()).snapshot);
  expect(JSON.stringify(b.snapshot)).toContain('unique private prediction');
  const ws=await socket(a); hidden((await next(ws)).snapshot);
  const change=command(a.snapshot,'change_theme',{theme:'neon',expectedCardRevision:0});
  const ack=next(ws,v=>v.type==='ack'); ws.send(JSON.stringify(change)); hidden((await ack).snapshot);
  const conflict=await request('/'+a.code+'/commands','POST',command(a.snapshot,'change_theme',{theme:'ink',expectedCardRevision:0}),a.cookie);
  expect(conflict.status).toBe(409); hidden((await conflict.json<any>()).snapshot);
  const socketError=next(ws,v=>v.type==='error');
  ws.send(JSON.stringify(command(a.snapshot,'change_theme',{theme:'ink',expectedCardRevision:0})));
  hidden((await socketError).snapshot);
  const pushed=next(ws,v=>v.type==='snapshot');
  await act(b,'change_theme',{theme:'sea',expectedCardRevision:0}); hidden((await pushed).snapshot);
  const reveal=next(ws,v=>v.type==='snapshot' && v.snapshot.room.phase==='live');
  await act(a,'set_phase',{phase:'live'}); expect(JSON.stringify((await reveal).snapshot)).toContain('unique private prediction');
  ws.close();
});

it('expires rooms after 30 days of inactivity, keeps active rooms, and retires the code', async () => {
  const a = await create();
  expect(a.snapshot.room.expiresAt).toBeGreaterThan(Date.now() + 29 * 86400000);
  const stub = env.ROOMS.get(env.ROOMS.idFromName(a.code));
  const age = ms => runInDurableObject(stub, async (inst, state) => {
    const s = loaded(inst), at = Date.now() + ms; s.room.expiresAt = at; inst.persist(s);
    await state.storage.setAlarm(at);
  });
  // Activity before the deadline pushes it out again.
  await age(60000);
  await act(a, 'change_theme', { theme: 'neon', expectedCardRevision: 0 });
  const refreshed = (await (await request('/' + a.code, 'GET', undefined, a.cookie)).json<any>()).snapshot;
  expect(refreshed.room.expiresAt).toBeGreaterThan(Date.now() + 29 * 86400000);
  // An alarm that fires early reschedules instead of deleting.
  await runInDurableObject(stub, inst => inst.alarm());
  expect((await request('/' + a.code, 'GET', undefined, a.cookie)).status).toBe(200);
  // Past the deadline: cards and access are gone and the code stays retired.
  await age(-1000);
  await runInDurableObject(stub, inst => inst.alarm());
  expect((await request('/' + a.code, 'GET', undefined, a.cookie)).status).toBe(404);
  const again = await request('', 'POST', { code: a.code, name: 'Party', playerName: 'Eve', size: 3, free: true, draft });
  expect(again.status).toBe(409);
});

it('retires an expired room on first access even if the alarm is late', async () => {
  const a = await create();
  const stub = env.ROOMS.get(env.ROOMS.idFromName(a.code));
  await runInDurableObject(stub, inst => { const s = loaded(inst); s.room.expiresAt = Date.now() - 1; inst.persist(s); });
  expect((await request('/' + a.code + '/info')).status).toBe(404);
});

describe("platform rate limiting and join flood caps", () => {
  // Consume each body so afterEach eviction never waits on an open DO stream.
  const post = async (path, body, bindings, ip = testIp) => {
    const r = await worker.fetch(
      new Request(origin + "/api/rooms" + path, {
        method: "POST",
        headers: { origin, "CF-Connecting-IP": ip, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      { ...env, ...bindings },
    );
    return new Response(await r.arrayBuffer(), r);
  };
  const roomBody = (c) => ({ code: c, name: "Party", playerName: "Alice", size: 3, free: true, draft });

  it("rejects creates when a Rate Limiting binding says no, before any room exists", async () => {
    const keys: string[] = [];
    const deny = { limit: async ({ key }) => (keys.push(key), { success: false }) };
    const c = code();
    const r = await post("", roomBody(c), { ROOM_CREATE_LIMIT: deny });
    expect(r.status).toBe(429);
    expect((await r.json<any>()).error.code).toBe("rate_limited");
    expect(keys).toEqual([`create:${testIp}`]);
    expect((await request("/" + c + "/info")).status).toBe(404);
  });

  it("uses a shared key for the global create cap and per-IP keys for writes", async () => {
    const keys: string[] = [];
    const allow = { limit: async ({ key }) => (keys.push(key), { success: true }) };
    const c = code();
    expect((await post("", roomBody(c), { ROOM_CREATE_LIMIT: allow, ROOM_CREATE_GLOBAL_LIMIT: allow })).status).toBe(201);
    expect(keys).toEqual([`create:${testIp}`, "all"]);
    const denyWrites = { limit: async () => ({ success: false }) };
    expect((await post("/" + c + "/join", { playerName: "Bob" }, { ROOM_WRITE_LIMIT: denyWrites })).status).toBe(429);
  });

  it("fails open if the limiter itself errors", async () => {
    const broken = { limit: async () => { throw new Error("limiter down"); } };
    expect((await post("", roomBody(code()), { ROOM_CREATE_LIMIT: broken })).status).toBe(201);
  });

  it("caps joins from one network per room without blocking other networks", async () => {
    const a = await create();
    const shared = crypto.randomUUID();
    for (let i = 0; i < 20; i++)
      expect((await post("/" + a.code + "/join", { playerName: "Guest " + i }, {}, shared)).status).toBe(200);
    const blocked = await post("/" + a.code + "/join", { playerName: "Guest 20" }, {}, shared);
    expect(blocked.status).toBe(429);
    expect((await post("/" + a.code + "/join", { playerName: "Elsewhere" }, {}, crypto.randomUUID())).status).toBe(200);
  });
});
