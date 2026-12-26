const LEGACY_MANIFEST_KEY = 'manifest/photos.json';
export const PHOTO_ROOT_PREFIX = 'photography';
export const PHOTO_META_PREFIX = `${PHOTO_ROOT_PREFIX}/meta`;
export const PHOTO_INDEX_KEY = `${PHOTO_META_PREFIX}/index.json`;
export const PHOTO_LAYOUT_KEY = `${PHOTO_META_PREFIX}/layout.json`;

const VALID_SIZES = new Set(['S', 'M', 'L']);

async function readJson(bucket, key, fallback) {
  if (!bucket) return fallback;
  const obj = await bucket.get(key);
  if (!obj) return fallback;
  try {
    return JSON.parse(await obj.text());
  } catch {
    return fallback;
  }
}

async function writeJson(bucket, key, payload) {
  await bucket.put(key, JSON.stringify(payload, null, 2), {
    httpMetadata: { contentType: 'application/json; charset=utf-8' },
  });
}

export function normalizeLayoutPayload(input = {}) {
  const rawOrder = Array.isArray(input) ? input : Array.isArray(input?.order) ? input.order : [];
  const order = [...new Set(rawOrder.map((id) => String(id || '').trim()).filter(Boolean))];

  let pinned = null;
  if (input && typeof input === 'object' && input.pinned && typeof input.pinned === 'object') {
    const id = String(input.pinned.id || '').trim();
    const xRatio = Number(input.pinned.xRatio);
    const y = Number(input.pinned.y);
    if (id && Number.isFinite(xRatio) && Number.isFinite(y)) {
      pinned = {
        id,
        xRatio: Math.min(1, Math.max(0, Number(xRatio.toFixed(5)))),
        y: Math.max(0, Math.round(y)),
      };
    }
  }

  const sizes = {};
  if (input && typeof input === 'object' && input.sizes && typeof input.sizes === 'object') {
    for (const [id, rawSize] of Object.entries(input.sizes)) {
      const cleanId = String(id || '').trim();
      const sizeKey = String(rawSize || '').toUpperCase();
      if (cleanId && VALID_SIZES.has(sizeKey) && sizeKey !== 'M') {
        sizes[cleanId] = sizeKey;
      }
    }
  }

  return {
    order,
    pinned,
    sizes,
    updatedAt: new Date().toISOString(),
  };
}

export async function readPhotosManifest(env) {
  const parsed = await readJson(env.PHOTO_BUCKET, LEGACY_MANIFEST_KEY, []);
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed?.items)) return parsed.items;
  return [];
}

export async function writePhotosManifest(env, items) {
  const sorted = items
    .slice()
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  await writeJson(env.PHOTO_BUCKET, LEGACY_MANIFEST_KEY, sorted);
}

export async function readPhotoIndex(env) {
  const parsed = await readJson(env.PHOTO_BUCKET, PHOTO_INDEX_KEY, []);
  return Array.isArray(parsed) ? parsed : [];
}

export async function writePhotoIndex(env, items) {
  await writeJson(env.PHOTO_BUCKET, PHOTO_INDEX_KEY, items);
}

export async function writePhotoMeta(env, entry) {
  const destination = entry.destination || PHOTO_ROOT_PREFIX;
  const metaKey = `${destination}/meta/${entry.id}.json`;
  await writeJson(env.PHOTO_BUCKET, metaKey, entry);
  return metaKey;
}

export async function readPhotoLayout(env) {
  const parsed = await readJson(env.PHOTO_BUCKET, PHOTO_LAYOUT_KEY, null);
  if (!parsed || typeof parsed !== 'object') return null;
  if (!Array.isArray(parsed.order)) return null;
  const normalized = normalizeLayoutPayload(parsed);
  return {
    order: normalized.order,
    pinned: normalized.pinned,
    sizes: normalized.sizes,
    updatedAt: parsed.updatedAt || null,
  };
}

export async function ensurePhotoLayout(env, indexItems = [], prependIds = []) {
  const existing = await readPhotoLayout(env);
  if (existing) {
    if (!prependIds.length) return existing;
    const nextOrder = [...new Set([...prependIds, ...existing.order])];
    const updated = {
      ...existing,
      order: nextOrder,
      updatedAt: new Date().toISOString(),
    };
    await writeJson(env.PHOTO_BUCKET, PHOTO_LAYOUT_KEY, updated);
    return updated;
  }
  const created = normalizeLayoutPayload({
    order: indexItems.map((item) => item.id).filter(Boolean),
    pinned: null,
    sizes: {},
  });
  await writeJson(env.PHOTO_BUCKET, PHOTO_LAYOUT_KEY, created);
  return created;
}

export async function writePhotoLayout(env, payload = {}) {
  const normalized = normalizeLayoutPayload(payload);
  await writeJson(env.PHOTO_BUCKET, PHOTO_LAYOUT_KEY, normalized);
  return normalized;
}

export async function deletePhotoObjects(env, item) {
  if (!env?.PHOTO_BUCKET || !item) return;
  const destination = item.destination || PHOTO_ROOT_PREFIX;
  const keys = [
    item.originalKey,
    item.displayKey,
    item.thumbKey,
    item.id ? `${destination}/meta/${item.id}.json` : null,
  ].filter(Boolean);

  await Promise.all(
    keys.map(async (key) => {
      try {
        await env.PHOTO_BUCKET.delete(key);
      } catch (err) {
        console.warn(`[photos] failed to delete R2 key ${key}`, err);
      }
    }),
  );
}

export function photoPublicUrl(key) {
  return `/photos/${String(key).split('/').map(encodeURIComponent).join('/')}`;
}
