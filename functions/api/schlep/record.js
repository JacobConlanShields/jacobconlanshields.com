import { error, json, requireDb } from "../../_lib/schlep.js";
import { assertRecordBodySize, ingestClientReport } from "../../_lib/schlep-archive.js";

function allowedOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const host = new URL(origin).hostname;
    return (
      host === "jacobconlanshields.com" ||
      host === "www.jacobconlanshields.com" ||
      host.endsWith(".jacobconlanshields-com.pages.dev") ||
      host === "localhost" ||
      host === "127.0.0.1"
    );
  } catch {
    return false;
  }
}

export async function onRequest({ request, env }) {
  if (request.method !== "POST") return error("Method not allowed", 405);
  if (!allowedOrigin(request)) return error("Origin is not allowed.", 403);
  try {
    const text = await request.text();
    assertRecordBodySize(text);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return error("Expected JSON.");
    }
    const db = await requireDb(env);
    return json(await ingestClientReport(db, body));
  } catch (err) {
    return error(err.message || "Could not record the game.", err.status || 500);
  }
}
