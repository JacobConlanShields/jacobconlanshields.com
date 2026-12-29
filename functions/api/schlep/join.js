import {
  error,
  joinGame,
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
    if (!validCode(code)) return error("Enter a game code with 3 to 12 letters or numbers.");
    const snapshot = await joinGame(db, {
      code,
      token: body.token,
      rules: body.rules,
      firstPlayer: body.firstPlayer,
    });
    return json(snapshot);
  } catch (err) {
    return error(err.message || "Could not join.", err.status || 500);
  }
}
