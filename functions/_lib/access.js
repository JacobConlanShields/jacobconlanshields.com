const TEAM_DOMAIN = "https://jcs-endeavors.cloudflareaccess.com";
const ADMIN_AUDS = new Set([
  "1acbaec49e05654745aac32c9e40b84b314a982edc83de4dfb3288245c5d3513",
  "6ecfb3fa408b4a07c7e881c23c3bb047526325166713f581c9f99e9de1b7dfb7",
]);

function localHost(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

function decodePart(part) {
  const padded = part.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((part.length + 3) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return bytes;
}

function decodeJson(part) {
  return JSON.parse(new TextDecoder().decode(decodePart(part)));
}

async function verifyAccessJwt(token) {
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const header = decodeJson(parts[0]);
  const payload = decodeJson(parts[1]);
  if (header.alg !== "RS256" || !header.kid) return false;
  if (payload.iss !== TEAM_DOMAIN) return false;
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.some((audience) => ADMIN_AUDS.has(audience))) return false;
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp <= now) return false;
  if (typeof payload.nbf === "number" && payload.nbf > now + 60) return false;

  const certs = await fetch(`${TEAM_DOMAIN}/cdn-cgi/access/certs`).then((response) => response.json());
  const jwk = (certs.keys || []).find((key) => key.kid === header.kid);
  if (!jwk) return false;
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  return crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, decodePart(parts[2]), signed);
}

export async function allowArchiveExport(request) {
  const host = new URL(request.url).hostname;
  if (localHost(host)) return true;
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return false;
  try {
    return await verifyAccessJwt(token);
  } catch {
    return false;
  }
}
