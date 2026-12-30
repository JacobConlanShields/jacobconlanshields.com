import { allowArchiveExport } from "../../_lib/access.js";
import { ensureArchive, exportArchive } from "../../_lib/schlep-archive.js";

export async function onRequest({ request, env }) {
  if (request.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  }
  if (!(await allowArchiveExport(request))) {
    return new Response(JSON.stringify({ error: "Cloudflare Access login required." }), {
      status: 403,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  }
  if (!env.DB || typeof env.DB.prepare !== "function") {
    return new Response(JSON.stringify({ error: "Game storage is not configured." }), {
      status: 503,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  }
  await ensureArchive(env.DB);
  const url = new URL(request.url);
  const archive = await exportArchive(env.DB, {
    limit: url.searchParams.get("limit"),
    offset: url.searchParams.get("offset"),
  });
  return new Response(JSON.stringify(archive), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "content-disposition": 'attachment; filename="schlep-archive.json"',
    },
  });
}
