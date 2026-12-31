import { error, json, requireDb } from "../../../_lib/schlep.js";
import { agentState } from "../../../_lib/schlep-agent.js";

export async function onRequest({ request, env }) {
  if (request.method !== "GET") return error("Method not allowed", 405);
  try {
    const url = new URL(request.url);
    const db = await requireDb(env);
    return json(await agentState(db, url.searchParams.get("gameId"), url.searchParams.get("token")));
  } catch (err) {
    return error(err.message || "Request failed.", err.status || 500);
  }
}
