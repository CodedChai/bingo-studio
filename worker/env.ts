// Bindings the room code reads. wrangler.jsonc declares the deployed set
// (see worker-configuration.d.ts from `npm run types:worker`); this interface
// marks what local dev, tests and the Pages bridge may leave out.
import type { BingoRoom } from "./index.ts";

export interface RoomsEnv {
  /** Comma-separated origins allowed to use the room API. */
  ALLOWED_ORIGINS?: string;
  /** "true" only in local dev/tests: permits http:// on loopback hosts. */
  ALLOW_INSECURE_LOCAL?: string;
  ROOMS: DurableObjectNamespace<BingoRoom>;
  ROOM_CREATE_LIMIT?: RateLimit;
  ROOM_CREATE_GLOBAL_LIMIT?: RateLimit;
  ROOM_WRITE_LIMIT?: RateLimit;
  ROOM_READ_LIMIT?: RateLimit;
}

/** Pages Functions env: production forwards to the rooms Worker. */
export interface PagesEnv extends RoomsEnv {
  ROOMS_API?: Fetcher;
}
