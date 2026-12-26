const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
const MUTABLE_CACHE = 'no-store';

const EXTENSION_TO_TYPE = {
  avif: 'image/avif',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  json: 'application/json; charset=utf-8',
  jxl: 'image/jxl',
  png: 'image/png',
  svg: 'image/svg+xml',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  webp: 'image/webp',
};

export function isMutablePhotoKey(key = '') {
  const normalized = String(key).replace(/^\/+/, '').toLowerCase();
  return (
    normalized.endsWith('.json') ||
    normalized.startsWith('photography/meta/') ||
    normalized.startsWith('manifest/') ||
    normalized.startsWith('manifests/')
  );
}

export function cacheControlForPhotoKey(key = '') {
  return isMutablePhotoKey(key) ? MUTABLE_CACHE : IMMUTABLE_CACHE;
}

function inferContentType(key = '') {
  const ext = String(key).split('.').pop()?.toLowerCase();
  return ext ? EXTENSION_TO_TYPE[ext] || null : null;
}

function decodeKey(rawParam = '') {
  const joined = Array.isArray(rawParam) ? rawParam.join('/') : String(rawParam);
  return joined
    .split('/')
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    })
    .join('/')
    .replace(/^\/+/, '');
}

async function handleRequest({ request, params, env }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: { Allow: 'GET, HEAD' },
    });
  }

  const key = decodeKey(params.key);
  if (!key || !env?.PHOTO_BUCKET) return new Response('Not found', { status: 404 });

  const object =
    request.method === 'HEAD' && typeof env.PHOTO_BUCKET.head === 'function'
      ? await env.PHOTO_BUCKET.head(key)
      : await env.PHOTO_BUCKET.get(key);

  if (!object) return new Response('Not found', { status: 404 });

  const headers = new Headers();
  if (typeof object.writeHttpMetadata === 'function') {
    object.writeHttpMetadata(headers);
  }
  if (!headers.has('content-type')) {
    const inferred = inferContentType(key);
    if (inferred) headers.set('content-type', inferred);
  }
  if (object.httpEtag) headers.set('etag', object.httpEtag);
  headers.set('cache-control', cacheControlForPhotoKey(key));

  if (request.method === 'HEAD') {
    return new Response(null, { headers });
  }

  return new Response(object.body, { headers });
}

export const onRequestGet = handleRequest;
export const onRequestHead = handleRequest;
