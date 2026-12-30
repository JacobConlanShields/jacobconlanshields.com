import {
  abandonWaitingGame,
  error,
  json,
  normalizeCode,
  readBody,
  requireDb,
  validCode,
} from "../../_lib/schlep.js";

export async function onRequest({ request, env }) {
  if (request.method !== "POST") return error("Method not allowed", 405);
  try {
    const db = await requireDb(env);
    const body = await readBody(request);
    const code = normalizeCode(body.code);
    if (!validCode(code) || !body.token) return error("Missing game code or seat token.");
    return json(await abandonWaitingGame(db, { code, token: body.token }));
  } catch (err) {
    return error(err.message || "Could not abandon the game.", err.status || 500);
  }
}
