import { error, json, requireDb } from "../../../_lib/schlep.js";
import { agentLeaderboard } from "../../../_lib/schlep-agent.js";

export async function onRequest({ request, env }) {
  if (request.method !== "GET") return error("Method not allowed", 405);
  try {
    const db = await requireDb(env);
    return json(await agentLeaderboard(db));
  } catch (err) {
    return error(err.message || "Request failed.", err.status || 500);
  }
}
