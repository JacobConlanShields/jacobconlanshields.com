import {
  applySetupPlace,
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
    if (!validCode(code) || !body.token || !Number.isInteger(body.pieceId) || !Number.isInteger(body.x)) {
      return error("Missing setup placement.");
    }
    return json(await applySetupPlace(db, {
      code,
      token: body.token,
      pieceId: body.pieceId,
      x: body.x,
    }));
  } catch (err) {
    return error(err.message || "Could not place that piece.", err.status || 500);
  }
}
