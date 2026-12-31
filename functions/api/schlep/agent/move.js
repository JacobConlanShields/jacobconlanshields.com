import { error, json, requireDb } from "../../../_lib/schlep.js";
import { agentMove, applyEnvWeights } from "../../../_lib/schlep-agent.js";

export async function onRequest({ request, env }) {
  if (request.method !== "POST") return error("Method not allowed", 405);
  try {
    const text = await request.text();
    if (text.length > 8000) return error("Request too large.", 413);
    let body;
    try { body = JSON.parse(text); } catch { return error("Expected JSON."); }
    applyEnvWeights(env);
    const db = await requireDb(env);
    return json(await agentMove(db, body));
  } catch (err) {
    return error(err.message || "Request failed.", err.status || 500);
  }
}
