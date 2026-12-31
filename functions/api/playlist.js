// YouTube Data API v3 playlist endpoint for the podcast carousels.
//
// Primary source for /pages/podcast/: returns the FULL playlist
// (playlistItems, 50 per page, paginated), in playlist order —
// most popular on themed rows, manual on Full/Highlights/Movement,
// because that order lives in the playlist itself.
//
// The API key never reaches the browser: it is read from the
// YOUTUBE_API_KEY (or legacy YT_API_KEY) Pages secret.
// If the key is missing or YouTube errors, this returns 503 and the
// page falls back to the RSS feed (15 entries) merged with
// assets/podcast-fallback.json, exactly as it displayed before.
//
// Only the site's own playlists are allowed, so the endpoint cannot
// be used as a general quota-burning proxy.

const ALLOWED_PLAYLISTS = new Set([
  "PLcDYjJATsN-Nn0Fs5HLuIq5EIzDcA9tgg", // Full Quality Values
  "PLcDYjJATsN-OGocXwl1Hkqb3HWdSf6GA0", // Highlights
  "PLcDYjJATsN-Mbc7QGlLSuLgeQZzDzS9KY", // Movement
  "PLcDYjJATsN-PtE4LDtPYqaJ7d3lx3Ov4r", // Science & Sustainability
  "PLcDYjJATsN-Msn3AQKaegXhSZdkiLVsgC", // Entrepreneurship
  "PLOISAKdl85Ts", // Portrait Clips (website sidebar "Clips")
  "PLWOwwfTHpjMQ", // Long Clips
  "PLIIV3iKhSNow", // Pain, Rehab & Return to Play
  "PLTxTExGLMpk0", // Square One & Nervous System Training
  "PLX-rTLG8JJ94", // Soil, Food & Living Systems
  "PLFDZjboCjsro", // Artists, Makers & Creative Life
  "PLfWAYAt68XW8", // Meaning, Flow & the Inner Life
  "PLZ1R25g2ejo4", // Barefoot, Feet & Ground
  "PLae0jgc6KGw0", // Money, Wealth & Ownership
  "PLOy52ZBneZRM", // Second Conversations
  "PLUqD8Eb1FZkU", // Light, Water & Biophysics
]);

const MAX_PAGES = 20; // 20 x 50 = 1,000 items ceiling (Portrait Clips 567, Long Clips 278)
const CACHE_SECONDS = 3600;

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "x-content-type-options": "nosniff",
      ...extraHeaders,
    },
  });
}

export async function onRequestGet({ request, env, waitUntil }) {
  const url = new URL(request.url);
  const playlistId = url.searchParams.get("playlistId") || "";

  if (!ALLOWED_PLAYLISTS.has(playlistId)) {
    return json({ error: "unknown playlist" }, 400);
  }
  const apiKey = env?.YOUTUBE_API_KEY || env?.YT_API_KEY;
  if (!apiKey) {
    // No key configured yet: tell the page to use its RSS fallback.
    return json({ error: "youtube api not configured" }, 503);
  }

  // Edge cache: one upstream fetch per playlist per hour, however
  // many visitors. Quota cost is ~1 unit per page of 50.
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const cacheKey = new Request(
    // v=2: busts the pre-thumbnail-fix cached responses.
    `${url.origin}/api/playlist?playlistId=${encodeURIComponent(playlistId)}&v=2`,
    { method: "GET" },
  );
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }

  const items = [];
  let pageToken = "";
  try {
    for (let page = 0; page < MAX_PAGES; page++) {
      const api = new URL("https://www.googleapis.com/youtube/v3/playlistItems");
      api.searchParams.set("part", "snippet");
      api.searchParams.set("playlistId", playlistId);
      api.searchParams.set("maxResults", "50");
      api.searchParams.set("key", apiKey);
      if (pageToken) api.searchParams.set("pageToken", pageToken);

      const resp = await fetch(api.toString(), {
        headers: { accept: "application/json" },
      });
      if (!resp.ok) {
        return json({ error: `youtube api ${resp.status}` }, 503);
      }
      const data = await resp.json();
      for (const entry of data.items || []) {
        const snippet = entry.snippet || {};
        const videoId = snippet.resourceId?.videoId || "";
        const title = (snippet.title || "").trim();
        if (!videoId || title === "Deleted video" || title === "Private video") {
          continue;
        }
        const thumbs = snippet.thumbnails || {};
        // Thumbnail sizes: maxres 1280x720 and medium 320x180 are
        // true 16:9; standard 640x480 and high 480x360 are 4:3 with
        // letterbox bars baked in, which showed as uneven bars in
        // the 16:9 cards. Prefer the 16:9 sizes. The API only
        // returns sizes that exist for a video, so older videos
        // without maxres simply omit it — no placeholder risk,
        // unlike constructing a maxresdefault URL by hand.
        const thumb =
          thumbs.maxres?.url || thumbs.medium?.url ||
          thumbs.standard?.url || thumbs.high?.url ||
          thumbs.default?.url ||
          `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
        items.push({ title, videoId, thumb });
      }
      pageToken = data.nextPageToken || "";
      if (!pageToken) break;
    }
  } catch {
    return json({ error: "youtube api unreachable" }, 503);
  }

  if (!items.length) {
    return json({ error: "empty playlist" }, 503);
  }

  const response = json(
    { playlistId, count: items.length, items },
    200,
    {
      "cache-control":
        `public, max-age=${CACHE_SECONDS}, stale-while-revalidate=86400`,
    },
  );
  if (cache) {
    const put = cache.put(cacheKey, response.clone());
    if (waitUntil) waitUntil(put);
    else await put;
  }
  return response;
}
