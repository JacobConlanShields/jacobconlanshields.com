import { badRequest, json, requireAdmin } from '../../../_lib/media.js';
import {
  deletePhotoObjects,
  readPhotoIndex,
  readPhotoLayout,
  readPhotosManifest,
  writePhotoIndex,
  writePhotoLayout,
  writePhotoMeta,
  writePhotosManifest,
} from '../../../_lib/photos-manifest.js';

export async function onRequestPatch({ request, env }) {
  const authError = await requireAdmin(request, env);
  if (authError) return authError;

  let payload;
  try {
    payload = await request.json();
  } catch {
    return badRequest('Expected JSON body');
  }

  const id = String(payload?.id || '').trim();
  if (!id) return badRequest('`id` is required');

  const index = await readPhotoIndex(env);
  const idx = index.findIndex((item) => String(item.id) === id);
  if (idx < 0) return badRequest('Photo not found', 404);

  const current = index[idx];
  const nextTitle = payload.title !== undefined ? String(payload.title).trim() : current.title;
  const nextLocation =
    payload.location !== undefined
      ? String(payload.location).trim()
      : payload.description !== undefined
        ? String(payload.description).trim()
        : current.location || current.description || '';

  const updated = {
    ...current,
    title: nextTitle || 'Untitled',
    location: nextLocation,
    description: nextLocation,
    updatedAt: new Date().toISOString(),
  };

  index[idx] = updated;
  await writePhotoMeta(env, updated);
  await writePhotoIndex(env, index);

  const legacy = await readPhotosManifest(env);
  if (legacy.length) {
    const nextLegacy = legacy.map((item) => (String(item.id) === id ? updated : item));
    await writePhotosManifest(env, nextLegacy);
  }

  let layout = null;
  if (payload.size !== undefined) {
    const existingLayout = (await readPhotoLayout(env)) || {
      order: index.map((item) => item.id),
      pinned: null,
      sizes: {},
    };
    const nextSizes = { ...(existingLayout.sizes || {}) };
    const sizeKey = String(payload.size || 'M').toUpperCase();
    if (sizeKey === 'S' || sizeKey === 'L') {
      nextSizes[id] = sizeKey;
    } else {
      delete nextSizes[id];
    }
    layout = await writePhotoLayout(env, {
      order: existingLayout.order,
      pinned: existingLayout.pinned,
      sizes: nextSizes,
    });
  }

  return json({ success: true, item: updated, layout });
}

export async function onRequestDelete({ request, env }) {
  const authError = await requireAdmin(request, env);
  if (authError) return authError;

  const url = new URL(request.url);
  let id = String(url.searchParams.get('id') || '').trim();
  if (!id) {
    try {
      const body = await request.json();
      id = String(body?.id || '').trim();
    } catch {}
  }
  if (!id) return badRequest('`id` is required');

  const index = await readPhotoIndex(env);
  const target = index.find((item) => String(item.id) === id);
  if (!target) return badRequest('Photo not found', 404);

  await deletePhotoObjects(env, target);

  const nextIndex = index.filter((item) => String(item.id) !== id);
  await writePhotoIndex(env, nextIndex);

  const existingLayout = await readPhotoLayout(env);
  if (existingLayout) {
    const nextOrder = existingLayout.order.filter((entryId) => String(entryId) !== id);
    const nextSizes = { ...(existingLayout.sizes || {}) };
    delete nextSizes[id];
    const nextPinned =
      existingLayout.pinned && String(existingLayout.pinned.id) === id
        ? null
        : existingLayout.pinned;
    await writePhotoLayout(env, {
      order: nextOrder,
      pinned: nextPinned,
      sizes: nextSizes,
    });
  }

  const legacy = await readPhotosManifest(env);
  if (legacy.length) {
    await writePhotosManifest(
      env,
      legacy.filter((item) => String(item.id) !== id),
    );
  }

  return json({ success: true, deleted: id });
}
