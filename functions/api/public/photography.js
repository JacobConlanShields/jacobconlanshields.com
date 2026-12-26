import { json } from '../../_lib/media.js';
import {
  photoPublicUrl,
  readPhotoIndex,
  readPhotoLayout,
  readPhotosManifest,
} from '../../_lib/photos-manifest.js';

function enrich(item) {
  const aspect = item.aspect || (item.width && item.height ? item.width / item.height : 1);
  return {
    ...item,
    aspect,
    thumbUrl: item.thumbKey ? photoPublicUrl(item.thumbKey) : null,
    displayUrl: item.displayKey ? photoPublicUrl(item.displayKey) : null,
    originalUrl: item.originalKey ? photoPublicUrl(item.originalKey) : null,
  };
}

export async function onRequestGet({ env }) {
  let index = await readPhotoIndex(env);
  if (!index.length) {
    // Graceful fallback if only legacy manifest/photos.json exists
    index = await readPhotosManifest(env);
  }
  const layout = await readPhotoLayout(env);
  const items = index.map(enrich);

  return json(
    {
      items,
      layout: layout || {
        order: items.map((item) => item.id),
        pinned: null,
        sizes: {},
        updatedAt: null,
      },
    },
    {
      headers: {
        'cache-control': 'no-cache',
      },
    },
  );
}
