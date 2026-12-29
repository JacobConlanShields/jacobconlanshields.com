import {
  error,
  json,
  normalizeCode,
  publicState,
  readGame,
  requireDb,
  validCode,
} from "../../_lib/schlep.js";

export async function onRequest({ request, env }) {
  if (request.method !== "GET") return error("Method not allowed", 405);
  try {
    const db = await requireDb(env);
    const url = new URL(request.url);
    const code = normalizeCode(url.searchParams.get("code"));
    const token = url.searchParams.get("token") || "";
    if (!validCode(code) || !token) return error("Missing game code or seat token.");
    const row = await readGame(db, code);
    if (!row) return error("Game not found.", 404);
    if (row.near_token !== token && row.far_token !== token) {
      return error("Seat token is not valid for this game.", 403);
    }
    return json(publicState(row, token));
  } catch (err) {
    return error(err.message || "Could not load the game.", err.status || 500);
  }
}
