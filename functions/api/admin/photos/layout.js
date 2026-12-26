import { badRequest, json, requireAdmin } from '../../../_lib/media.js';
import { writePhotoLayout } from '../../../_lib/photos-manifest.js';

export async function onRequestPost({ request, env }) {
  const authError = await requireAdmin(request, env);
  if (authError) return authError;

  let payload;
  try {
    payload = await request.json();
  } catch {
    return badRequest('Expected JSON body');
  }

  if (!payload || !Array.isArray(payload.order)) {
    return badRequest('`order` array is required');
  }

  const layout = await writePhotoLayout(env, payload);
  return json({ success: true, layout });
}
