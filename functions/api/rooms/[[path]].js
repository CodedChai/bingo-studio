import { routeRoomRequest } from "../../../worker/http.js";
export const onRequest = ({ request, env }) => routeRoomRequest(request, env);
