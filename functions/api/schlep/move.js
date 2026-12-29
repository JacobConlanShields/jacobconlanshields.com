import {
  applyPlayerMove,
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
    if (!validCode(code) || !body.token || !body.move) return error("Missing move.");
    return json(await applyPlayerMove(db, { code, token: body.token, move: body.move }));
  } catch (err) {
    return error(err.message || "Could not play that move.", err.status || 500);
  }
}
