import {
  error,
  json,
  normalizeCode,
  readBody,
  requestRespawn,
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
    return json(await requestRespawn(db, { code, token: body.token, rules: body.rules, firstPlayer: body.firstPlayer }));
  } catch (err) {
    return error(err.message || "Could not respawn the game.", err.status || 500);
  }
}
