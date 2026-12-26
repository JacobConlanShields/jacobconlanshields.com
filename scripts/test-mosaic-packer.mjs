import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

import {
  computeTileSizes,
  packMosaic,
  validatePacking,
} from '../assets/mosaic/mosaic-packer.js';
import {
  cacheControlForPhotoKey,
  onRequestGet as photoProxyGet,
  onRequestHead as photoProxyHead,
} from '../functions/photos/[[key]].js';
import { checkAdminAuth } from '../functions/_lib/media.js';
import { onRequestGet as publicPhotographyGet } from '../functions/api/public/photography.js';
import { onRequestPost as adminPhotoUpload } from '../functions/api/admin/photos/upload.js';
import { onRequestPost as adminPhotoLayout } from '../functions/api/admin/photos/layout.js';
import {
  onRequestDelete as adminPhotoDelete,
  onRequestPatch as adminPhotoPatch,
} from '../functions/api/admin/photos/item.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createMockR2Bucket() {
  const store = new Map();
  return {
    store,
    async get(key) {
      const entry = store.get(key);
      if (!entry) return null;
      return {
        body: entry.body,
        httpEtag: entry.etag,
        httpMetadata: entry.httpMetadata || {},
        async text() {
          if (typeof entry.body === 'string') return entry.body;
          if (entry.body instanceof Uint8Array) return new TextDecoder().decode(entry.body);
          return String(entry.body);
        },
        writeHttpMetadata(headers) {
          if (entry.httpMetadata?.contentType) {
            headers.set('content-type', entry.httpMetadata.contentType);
          }
        },
      };
    },
    async head(key) {
      const entry = store.get(key);
      if (!entry) return null;
      return {
        httpEtag: entry.etag,
        httpMetadata: entry.httpMetadata || {},
        writeHttpMetadata(headers) {
          if (entry.httpMetadata?.contentType) {
            headers.set('content-type', entry.httpMetadata.contentType);
          }
        },
      };
    },
    async put(key, value, opts = {}) {
      let body = value;
      if (value && typeof value.getReader === 'function') {
        const reader = value.getReader();
        const chunks = [];
        while (true) {
          const { done, value: chunk } = await reader.read();
          if (done) break;
          chunks.push(chunk);
        }
        const total = chunks.reduce((acc, c) => acc + c.byteLength, 0);
        const merged = new Uint8Array(total);
        let offset = 0;
        for (const c of chunks) {
          merged.set(c, offset);
          offset += c.byteLength;
        }
        body = merged;
      }
      store.set(key, {
        body,
        httpMetadata: opts.httpMetadata || {},
        etag: `"etag-${key.length}-${store.size}"`,
      });
    },
    async delete(key) {
      store.delete(key);
    },
  };
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

await test('computeTileSizes preserves exact natural aspect ratios & never overflows container', () => {
  const aspects = [0.25, 0.35, 0.5, 0.67, 1.0, 1.33, 1.5, 1.78, 2.5, 3.6, 4.5];
  const items = aspects.map((aspect, idx) => ({ id: `p-${idx}`, aspect }));

  for (const containerWidth of [360, 390, 640, 960, 1400]) {
    const sized = computeTileSizes(items, containerWidth, { labelHeight: 52 });
    for (const tile of sized) {
      assert.ok(tile.w <= containerWidth, `tile ${tile.id} width ${tile.w} > ${containerWidth}`);
      assert.ok(tile.w >= 1 && tile.imgH >= 1);
      assert.equal(tile.h, tile.imgH + 52);
      const renderedAspect = tile.w / tile.imgH;
      const relErr = Math.abs(renderedAspect - tile.aspect) / tile.aspect;
      assert.ok(relErr < 0.03, `aspect distortion ${relErr} too high for ${tile.id} (${tile.aspect})`);
    }
  }
});

await test('computeTileSizes respects S / M / L size presets', () => {
  const items = [
    { id: 's', aspect: 1.5 },
    { id: 'm', aspect: 1.5 },
    { id: 'l', aspect: 1.5 },
  ];
  const sized = computeTileSizes(items, 1400, { sizes: { s: 'S', m: 'M', l: 'L' } });
  const byId = Object.fromEntries(sized.map((t) => [t.id, t]));
  assert.ok(byId.s.w < byId.m.w && byId.m.w < byId.l.w, 'Expected S < M < L widths');
});

await test('packMosaic maintains exact pin-at-drop + zero overlaps across 120 randomized trials', () => {
  const rand = mulberry32(20261226);
  const ratioPool = [0.3, 0.42, 0.56, 0.67, 0.8, 1.0, 1.25, 1.5, 1.78, 2.2, 2.8, 3.5];
  const widthPool = [360, 390, 700, 1024, 1400];
  let maxMs = 0;

  for (let trial = 0; trial < 120; trial += 1) {
    const count = 6 + Math.floor(rand() * 32);
    const containerWidth = widthPool[trial % widthPool.length];
    const gap = trial % 3 === 0 ? 10 : 14;
    const items = [];
    for (let i = 0; i < count; i += 1) {
      items.push({
        id: `t${trial}_${i}`,
        aspect: ratioPool[Math.floor(rand() * ratioPool.length)],
      });
    }

    const sized = computeTileSizes(items, containerWidth, { labelHeight: 52 });
    const pinIdx = Math.floor(rand() * sized.length);
    const pinTile = sized[pinIdx];

    const maxX = Math.max(0, containerWidth - pinTile.w);
    const rawX = trial % 7 === 0 ? -50 : trial % 7 === 1 ? containerWidth + 80 : Math.floor(rand() * (maxX + 1));
    const rawY = trial % 9 === 0 ? -25 : Math.floor(rand() * 900);
    const expectedX = Math.min(maxX, Math.max(0, rawX));
    const expectedY = Math.max(0, rawY);

    const t0 = performance.now();
    const res = packMosaic(sized, containerWidth, gap, {
      id: pinTile.id,
      x: rawX,
      y: rawY,
      w: pinTile.w,
      h: pinTile.h,
    });
    const dt = performance.now() - t0;
    if (dt > maxMs) maxMs = dt;

    const check = validatePacking(res, containerWidth, gap, {
      id: pinTile.id,
      x: expectedX,
      y: expectedY,
    });
    assert.ok(check.ok, `Trial ${trial} failed: ${check.errors.join('; ')}`);
    assert.equal(res.rects.length, sized.length);
  }

  console.log(`  (max single pack time across 120 trials up to 37 tiles: ${maxMs.toFixed(2)}ms)`);
  assert.ok(maxMs < 50, `Packing unexpectedly slow: ${maxMs.toFixed(2)}ms`);
});

await test('packMosaic performance stays under 20ms for a typical 30-photo desktop mosaic', () => {
  const rand = mulberry32(42);
  const items = Array.from({ length: 30 }, (_, i) => ({
    id: `photo-${i}`,
    aspect: 0.4 + rand() * 2.4,
  }));
  const sized = computeTileSizes(items, 1400, { labelHeight: 52 });

  // Warmup
  packMosaic(sized, 1400, 14, { id: 'photo-5', x: 420, y: 180, w: sized[5].w, h: sized[5].h });

  const times = [];
  for (let i = 0; i < 10; i += 1) {
    const t0 = performance.now();
    const res = packMosaic(sized, 1400, 14, { id: `photo-${i}`, x: 100 + i * 70, y: 80 + i * 35 });
    times.push(performance.now() - t0);
    assert.ok(validatePacking(res, 1400, 14).ok);
  }
  const avg = times.reduce((a, b) => a + b, 0) / times.length;
  console.log(`  (30-photo average pack time: ${avg.toFixed(2)}ms)`);
  assert.ok(avg < 20, `Expected <20ms average, got ${avg.toFixed(2)}ms`);
});

await test('packMosaic is deterministic and respects curated order when unpinned', () => {
  const items = [
    { id: 'a', aspect: 2.2 },
    { id: 'b', aspect: 0.6 },
    { id: 'c', aspect: 1.4 },
    { id: 'd', aspect: 0.8 },
    { id: 'e', aspect: 1.9 },
  ];
  const sized1 = computeTileSizes(items, 1000, { labelHeight: 52 });
  const r1 = packMosaic(sized1, 1000, 14, null, { respectOrder: true });
  const r2 = packMosaic(sized1, 1000, 14, null, { respectOrder: true });
  assert.deepEqual(r1, r2);
  assert.ok(validatePacking(r1, 1000, 14).ok);

  const reversed = sized1.slice().reverse();
  const rRev = packMosaic(reversed, 1000, 14, null, { respectOrder: true });
  assert.ok(validatePacking(rRev, 1000, 14).ok);
  assert.notDeepEqual(r1.positions, rRev.positions, 'Different curated orders should change unpinned layout');
});

await test('functions/photos/[[key]].js serves JSON as no-store and image binaries as immutable (GET + HEAD)', async () => {
  assert.equal(cacheControlForPhotoKey('photography/meta/index.json'), 'no-store');
  assert.equal(cacheControlForPhotoKey('photography/meta/layout.json'), 'no-store');
  assert.equal(cacheControlForPhotoKey('manifest/photos.json'), 'no-store');
  assert.equal(cacheControlForPhotoKey('photography/thumb/p1.webp'), 'public, max-age=31536000, immutable');
  assert.equal(cacheControlForPhotoKey('photography/display/p1.webp'), 'public, max-age=31536000, immutable');
  assert.equal(cacheControlForPhotoKey('photography/original/p1.jpg'), 'public, max-age=31536000, immutable');

  const bucket = createMockR2Bucket();
  await bucket.put('photography/meta/index.json', '[]', { httpMetadata: { contentType: 'application/json' } });
  await bucket.put('photography/thumb/p1.webp', new Uint8Array([1, 2, 3]), {});

  const env = { PHOTO_BUCKET: bucket };
  const jsonResp = await photoProxyGet({
    request: new Request('https://jacobconlanshields.com/photos/photography/meta/index.json'),
    params: { key: ['photography', 'meta', 'index.json'] },
    env,
  });
  assert.equal(jsonResp.status, 200);
  assert.equal(jsonResp.headers.get('cache-control'), 'no-store');

  const imgHeadResp = await photoProxyHead({
    request: new Request('https://jacobconlanshields.com/photos/photography/thumb/p1.webp', { method: 'HEAD' }),
    params: { key: ['photography', 'thumb', 'p1.webp'] },
    env,
  });
  assert.equal(imgHeadResp.status, 200);
  assert.equal(imgHeadResp.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(imgHeadResp.headers.get('content-type'), 'image/webp');
});

await test('admin auth enforces cf-access-jwt-assertion in production and allows local dev', async () => {
  const prodUnauth = new Request('https://jacobconlanshields.com/api/admin/photos/layout', { method: 'POST' });
  const prodAuth = new Request('https://jacobconlanshields.com/api/admin/photos/layout', {
    method: 'POST',
    headers: { 'cf-access-jwt-assertion': 'valid.jwt.token' },
  });
  const localDev = new Request('http://localhost:8788/api/admin/photos/layout', { method: 'POST' });

  assert.equal(checkAdminAuth(prodUnauth)?.status, 401);
  assert.equal(checkAdminAuth(prodAuth), null);
  assert.equal(checkAdminAuth(localDev), null);

  const env = { PHOTO_BUCKET: createMockR2Bucket() };
  const denied = await adminPhotoLayout({ request: prodUnauth, env });
  assert.equal(denied.status, 401);
});

await test('end-to-end R2 admin photo upload -> public read -> layout save -> edit -> delete', async () => {
  const bucket = createMockR2Bucket();
  const env = { PHOTO_BUCKET: bucket };
  const authHeaders = { 'cf-access-jwt-assertion': 'test-jwt' };

  const form = new FormData();
  form.append('destination', 'photography');
  form.append('thumbFile', new File([new Uint8Array([1, 2])], 'p1.webp', { type: 'image/webp' }));
  form.append('displayFile', new File([new Uint8Array([3, 4])], 'p1.webp', { type: 'image/webp' }));
  form.append('originalFile', new File([new Uint8Array([5, 6])], 'p1.jpg', { type: 'image/jpeg' }));
  form.append('meta', JSON.stringify([{
    id: 'photo-1',
    title: 'Canyon Light',
    location: 'Utah',
    width: 1600,
    height: 1000,
    originalName: 'canyon.jpg',
  }]));

  const uploadResp = await adminPhotoUpload({
    request: new Request('https://jacobconlanshields.com/api/admin/photos/upload', {
      method: 'POST',
      headers: authHeaders,
      body: form,
    }),
    env,
  });
  assert.equal(uploadResp.status, 200);
  const uploadJson = await uploadResp.json();
  assert.equal(uploadJson.uploaded, 1);
  assert.equal(uploadJson.items[0].id, 'photo-1');

  // Save curated layout with pin & size
  const layoutResp = await adminPhotoLayout({
    request: new Request('https://jacobconlanshields.com/api/admin/photos/layout', {
      method: 'POST',
      headers: { ...authHeaders, 'content-type': 'application/json' },
      body: JSON.stringify({
        order: ['photo-1'],
        pinned: { id: 'photo-1', xRatio: 0.42, y: 120 },
        sizes: { 'photo-1': 'L' },
      }),
    }),
    env,
  });
  assert.equal(layoutResp.status, 200);

  // Public read reflects uploaded item + saved pin/sizes
  const pubResp = await publicPhotographyGet({ env });
  assert.equal(pubResp.status, 200);
  assert.equal(pubResp.headers.get('cache-control'), 'no-cache');
  const pubData = await pubResp.json();
  assert.equal(pubData.items.length, 1);
  assert.equal(pubData.items[0].title, 'Canyon Light');
  assert.equal(pubData.layout.pinned.id, 'photo-1');
  assert.equal(pubData.layout.pinned.xRatio, 0.42);
  assert.equal(pubData.layout.sizes['photo-1'], 'L');

  // Edit title/location/size
  const patchResp = await adminPhotoPatch({
    request: new Request('https://jacobconlanshields.com/api/admin/photos/item', {
      method: 'PATCH',
      headers: { ...authHeaders, 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'photo-1', title: 'Red Rock Dusk', location: 'Moab, UT', size: 'S' }),
    }),
    env,
  });
  assert.equal(patchResp.status, 200);
  const pubAfterPatch = await (await publicPhotographyGet({ env })).json();
  assert.equal(pubAfterPatch.items[0].title, 'Red Rock Dusk');
  assert.equal(pubAfterPatch.items[0].location, 'Moab, UT');
  assert.equal(pubAfterPatch.layout.sizes['photo-1'], 'S');

  // Delete removes item + R2 keys + clears pin
  const delResp = await adminPhotoDelete({
    request: new Request('https://jacobconlanshields.com/api/admin/photos/item?id=photo-1', {
      method: 'DELETE',
      headers: authHeaders,
    }),
    env,
  });
  assert.equal(delResp.status, 200);
  assert.equal(bucket.store.has('photography/original/photo-1.jpg'), false);
  assert.equal(bucket.store.has('photography/display/photo-1.webp'), false);
  assert.equal(bucket.store.has('photography/thumb/photo-1.webp'), false);
  assert.equal(bucket.store.has('photography/meta/photo-1.json'), false);

  const pubAfterDel = await (await publicPhotographyGet({ env })).json();
  assert.equal(pubAfterDel.items.length, 0);
  assert.equal(pubAfterDel.layout.pinned, null);
});

console.log(`\nAll ${passed} tests passed.`);
