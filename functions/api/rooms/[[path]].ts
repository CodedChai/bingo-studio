import { routeRoomRequest } from "../../../worker/http.ts";
import type { PagesEnv } from "../../../worker/env.ts";
// Production routes through the rooms Worker (service binding) so its Rate
// Limiting bindings, which Pages cannot hold, run before any Durable Object.
// Local Pages dev without that Worker falls back to the direct DO binding.
export const onRequest: PagesFunction<PagesEnv> = ({ request, env }) =>
  env.ROOMS_API ? env.ROOMS_API.fetch(request) : routeRoomRequest(request, env);
