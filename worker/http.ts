import { RoomError, requireThat } from "../web/room-model.ts";
import { isRecord } from "../web/draft-model.ts";
import type { ErrorResponse, Snapshot } from "../web/room-protocol.ts";
import type { RoomsEnv } from "./env.ts";
export const MAX_BYTES = 32768;
const BODY_TIMEOUT_MS = 5000;
export function json(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}
export function errorResponse(e: unknown, snapshot?: Snapshot): Response {
  const safe =
    e instanceof RoomError
      ? e
      : new RoomError(
          500,
          "internal_error",
          "Room service could not complete this request.",
        );
  return json(
    {
      error: { code: safe.code, message: safe.message },
      ...(snapshot ? { snapshot } : {}),
    } satisfies ErrorResponse,
    safe.status,
    safe.status === 429 ? { "Retry-After": "60" } : {},
  );
}
export function checkOrigin(request: Request, env: RoomsEnv): void {
  const url = new URL(request.url),
    allowed = (env.ALLOWED_ORIGINS || "")
      .split(",")
      .map((s: string) => s.trim())
      .filter(Boolean);
  requireThat(
    allowed.includes(url.origin),
    403,
    "origin_denied",
    "This origin is not configured for rooms.",
  );
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  requireThat(
    url.protocol === "https:" ||
      (env.ALLOW_INSECURE_LOCAL === "true" && loopback),
    403,
    "https_required",
    "Room access requires HTTPS.",
  );
  if (
    request.method !== "GET" ||
    request.headers.get("Upgrade")?.toLowerCase() === "websocket"
  ) {
    requireThat(
      request.headers.get("Origin") === url.origin,
      403,
      "origin_denied",
      "Room changes require the configured same origin.",
    );
    requireThat(
      !["cross-site", "same-site"].includes(
        request.headers.get("Sec-Fetch-Site") ?? "",
      ),
      403,
      "origin_denied",
      "Room changes require the same origin.",
    );
  }
}
/** Reads a bounded JSON object body. Fields are unvalidated. */
export async function readBody(
  request: Request,
): Promise<Record<string, unknown>> {
  requireThat(
    request.headers.get("Content-Type")?.split(";")[0].trim() ===
      "application/json",
    400,
    "invalid_json",
    "Use a JSON request body.",
  );
  requireThat(
    !request.headers.has("Content-Length") ||
      Number(request.headers.get("Content-Length")) <= MAX_BYTES,
    413,
    "payload_too_large",
    "Room request is too large.",
  );
  const reader = request.body?.getReader();
  let size = 0;
  const parts: Uint8Array[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  // One deadline for the entire read, rather than a fresh allowance per chunk.
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new RoomError(
        408,
        "request_timeout",
        "Room request body took too long.",
      )),
      BODY_TIMEOUT_MS,
    );
  });
  try {
    if (reader)
      while (true) {
        const { done, value } = await Promise.race([reader.read(), deadline]);
        if (done) break;
        size += value.byteLength;
        requireThat(
          size <= MAX_BYTES,
          413,
          "payload_too_large",
          "Room request is too large.",
        );
        parts.push(value);
      }
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    // A source's cancel promise can itself stall. Initiate cleanup without
    // keeping the response or room event alive waiting for that promise.
    if (reader) void reader.cancel().catch(() => {});
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    bytes.set(p, at);
    at += p.byteLength;
  }
  try {
    const value = JSON.parse(
      new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes),
    );
    requireThat(
      isRecord(value),
      400,
      "invalid_json",
      "Use a JSON object.",
    );
    return value;
  } catch (e) {
    if (e instanceof RoomError) throw e;
    throw new RoomError(400, "invalid_json", "Use a valid JSON object.");
  }
}
// Cloudflare Rate Limiting bindings (worker/wrangler.jsonc). They count per
// Cloudflare location across every isolate, so a flood cannot reach room
// Durable Objects. Bindings are optional: local dev and tests skip them and
// rely on the isolate-local limiter below.
type LimitKind = "create" | "write" | "read";
type LimitBinding = {
  [K in keyof RoomsEnv]-?: RoomsEnv[K] extends RateLimit | undefined ? K : never;
}[keyof RoomsEnv];
const PLATFORM_LIMITS: Record<LimitKind, [LimitBinding, "ip" | "all"][]> = {
  create: [["ROOM_CREATE_LIMIT", "ip"], ["ROOM_CREATE_GLOBAL_LIMIT", "all"]],
  write: [["ROOM_WRITE_LIMIT", "ip"]],
  read: [["ROOM_READ_LIMIT", "ip"]],
};
export async function platformAllows(
  env: RoomsEnv,
  kind: LimitKind,
  ip: string,
): Promise<boolean> {
  for (const [name, scope] of PLATFORM_LIMITS[kind] || []) {
    const limiter = env[name];
    if (typeof limiter?.limit !== "function") continue;
    try {
      const { success } = await limiter.limit({ key: scope === "all" ? "all" : `${kind}:${ip}` });
      if (!success) return false;
    } catch {
      // Fail open: a limiter outage must not take rooms down.
    }
  }
  return true;
}
// Bounded isolate-local limiter: a second, cheap layer and the only one locally.
export class RateLimiter {
  buckets = new Map<string, { window: number; count: number }>();
  maxKeys: number;
  constructor(maxKeys = 4096) {
    this.maxKeys = maxKeys;
  }
  allow(key: string, limit: number, now = Date.now()): boolean {
    const window = Math.floor(now / 60000),
      old = this.buckets.get(key);
    if (old?.window === window) {
      if (old.count >= limit) return false;
      old.count++;
      return true;
    }
    if (this.buckets.size >= this.maxKeys) {
      for (const [k, v] of this.buckets)
        if (v.window !== window) this.buckets.delete(k);
      if (this.buckets.size >= this.maxKeys) return false;
    }
    this.buckets.set(key, { window, count: 1 });
    return true;
  }
}
const edgeRates = new RateLimiter();
export async function routeRoomRequest(
  request: Request,
  env: RoomsEnv,
): Promise<Response> {
  try {
    checkOrigin(request, env);
    const url = new URL(request.url);
    const match =
      /^\/api\/rooms(?:\/([A-Z0-9]{4,12})(?:\/(info|join|live|commands|recover|access))?)?\/?$/.exec(
        url.pathname,
      );
    requireThat(match, 404, "not_found", "Room endpoint not found.");
    requireThat(
      ["GET", "POST"].includes(request.method),
      405,
      "method_not_allowed",
      "Method not allowed.",
    );
    const isCreate = !match[1] && request.method === "POST";
    requireThat(
      isCreate || match[1],
      404,
      "not_found",
      "Room endpoint not found.",
    );
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    const kind = isCreate ? "create" : request.method === "GET" ? "read" : "write";
    requireThat(
      edgeRates.allow(ip + ":" + kind, isCreate ? 10 : kind === "read" ? 180 : 120) &&
        (await platformAllows(env, kind, ip)),
      429,
      "rate_limited",
      "Too many room requests. Try again shortly.",
    );
    let code = match[1],
      forward = request;
    if (isCreate) {
      const input = await readBody(request);
      requireThat(
        typeof input.code === "string" && /^[A-Z0-9]{4,12}$/.test(input.code),
        400,
        "invalid_code",
        "Use 4–12 uppercase ASCII letters or digits.",
      );
      code = input.code;
      forward = new Request(request.url, {
        method: "POST",
        headers: request.headers,
        body: JSON.stringify(input),
      });
    }
    return await env.ROOMS.getByName(code).fetch(forward);
  } catch (e) {
    return errorResponse(e);
  }
}
