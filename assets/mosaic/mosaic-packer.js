/**
 * Obstacle-aware 2D Photo Mosaic Packer (Exact MaxRects)
 *
 * Self-contained, zero-DOM, deterministic ES module.
 * - Preserves each photo's exact natural aspect ratio without cropping.
 * - Pins any dropped obstacle at its exact (x, y) pixel position.
 * - Packs all remaining tiles around the obstacle using exact MaxRects
 *   intersection splitting and multi-heuristic search to minimize total
 *   bounding height (primary) and horizontal bounding span (secondary).
 */

const INF = 1e9;
const SIZE_SCALES = {
  S: 0.78,
  M: 1.0,
  L: 1.3,
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function normalizeSizeKey(size) {
  const key = String(size || 'M').toUpperCase();
  return Object.prototype.hasOwnProperty.call(SIZE_SCALES, key) ? key : 'M';
}

/**
 * Computes responsive, aspect-ratio-preserving pixel dimensions for each tile.
 * No tile ever overflows `containerWidth`.
 */
export function computeTileSizes(items, containerWidth, options = {}) {
  const width = Math.max(120, Math.floor(Number(containerWidth) || 0));
  const labelHeight = Number.isFinite(options.labelHeight) ? Math.max(0, options.labelHeight) : 52;
  const sizesMap = options.sizes || {};
  const minAspect = options.minAspect || 0.2;
  const maxAspect = options.maxAspect || 5.0;

  let baseSide;
  if (width >= 1100) {
    baseSide = clamp(width * 0.215, 220, 290);
  } else if (width >= 820) {
    baseSide = clamp(width * 0.26, 190, 255);
  } else if (width >= 560) {
    baseSide = clamp(width * 0.34, 170, 230);
  } else {
    baseSide = clamp(width * 0.45, 136, 210);
  }

  const maxH = Math.max(460, Math.min(720, Math.round(width * 1.35)));
  const minW = Math.min(110, Math.floor(width * 0.45));

  return items.map((item) => {
    const rawAspect =
      Number(item.aspect) > 0
        ? Number(item.aspect)
        : Number(item.width) > 0 && Number(item.height) > 0
          ? Number(item.width) / Number(item.height)
          : 1;
    const aspect = clamp(rawAspect, minAspect, maxAspect);
    const sizeKey = normalizeSizeKey(sizesMap[item.id] ?? item.size);
    const scale = SIZE_SCALES[sizeKey];

    const targetArea = (baseSide * scale) ** 2;
    let imgW = Math.sqrt(targetArea * aspect);
    let imgH = Math.sqrt(targetArea / aspect);

    if (imgW > width) {
      imgW = width;
      imgH = imgW / aspect;
    }
    if (imgH > maxH) {
      imgH = maxH;
      imgW = imgH * aspect;
    }
    if (imgW < minW && minW / aspect <= maxH) {
      imgW = minW;
      imgH = imgW / aspect;
    }

    const w = Math.min(width, Math.max(1, Math.round(imgW)));
    const finalImgH = Math.max(1, Math.round(w / aspect));
    const h = finalImgH + labelHeight;

    return {
      id: item.id,
      w,
      h,
      imgH: finalImgH,
      aspect,
      size: sizeKey,
    };
  });
}

/**
 * Exact MaxRects subtraction: removes the forbidden exclusion zone
 * [x - gap, x + w + gap] x [y - gap, y + h + gap] from every intersecting
 * free rectangle and prunes contained remainders.
 */
function carveObstacle(freeRects, rect, gap) {
  const ex0 = rect.x - gap;
  const ey0 = rect.y - gap;
  const ex1 = rect.x + rect.w + gap;
  const ey1 = rect.y + rect.h + gap;

  const next = [];
  for (let i = 0; i < freeRects.length; i += 1) {
    const r = freeRects[i];
    const rx0 = r.x;
    const ry0 = r.y;
    const rx1 = r.x + r.w;
    const ry1 = r.y + r.h;

    if (ex0 >= rx1 || ex1 <= rx0 || ey0 >= ry1 || ey1 <= ry0) {
      next.push(r);
      continue;
    }

    if (ex0 > rx0) {
      const w = ex0 - rx0;
      if (w >= 1) next.push({ x: rx0, y: ry0, w, h: ry1 - ry0 });
    }
    if (ex1 < rx1) {
      const w = rx1 - ex1;
      if (w >= 1) next.push({ x: ex1, y: ry0, w, h: ry1 - ry0 });
    }
    if (ey0 > ry0) {
      const h = ey0 - ry0;
      if (h >= 1) next.push({ x: rx0, y: ry0, w: rx1 - rx0, h });
    }
    if (ey1 < ry1) {
      const h = ry1 - ey1;
      if (h >= 1) next.push({ x: rx0, y: ey1, w: rx1 - rx0, h });
    }
  }

  return pruneContained(next);
}

function pruneContained(rects) {
  const n = rects.length;
  if (n <= 1) return rects;
  const removed = new Uint8Array(n);

  for (let i = 0; i < n; i += 1) {
    if (removed[i]) continue;
    const a = rects[i];
    const ax1 = a.x + a.w;
    const ay1 = a.y + a.h;

    for (let j = i + 1; j < n; j += 1) {
      if (removed[j]) continue;
      const b = rects[j];
      const bx1 = b.x + b.w;
      const by1 = b.y + b.h;

      if (b.x <= a.x && b.y <= a.y && bx1 >= ax1 && by1 >= ay1) {
        removed[i] = 1;
        break;
      }
      if (a.x <= b.x && a.y <= b.y && ax1 >= bx1 && ay1 >= by1) {
        removed[j] = 1;
      }
    }
  }

  const out = [];
  for (let i = 0; i < n; i += 1) {
    if (!removed[i]) out.push(rects[i]);
  }
  return out;
}

function scorePlacement(rule, r, cw, ch, currentHeight) {
  const newH = r.y + ch > currentHeight ? r.y + ch : currentHeight;
  const shortSide = Math.min(r.w - cw, r.h - ch);
  const longSide = Math.max(r.w - cw, r.h - ch);

  switch (rule) {
    case 'minHeightBL':
      return [newH, r.y, shortSide, r.x];
    case 'bssf':
      return [shortSide, r.y, longSide, r.x];
    case 'blsf':
      return [longSide, r.y, shortSide, r.x];
    case 'baf':
      return [r.w * r.h - cw * ch, r.y, shortSide, r.x];
    case 'bl':
    default:
      return [r.y, r.x, shortSide, 0];
  }
}

function isBetterTuple(a, b) {
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return a[i] < b[i];
  }
  return false;
}

function runSingleHeuristic(orderedCards, containerWidth, gap, pinnedRect, baseFreeRects, rule) {
  let freeRects = baseFreeRects.slice();
  const placed = [];
  let currentHeight = 0;
  let minX = containerWidth;
  let maxX = 0;
  let sumArea = 0;
  let sumY = 0;

  if (pinnedRect) {
    placed.push(pinnedRect);
    currentHeight = pinnedRect.y + pinnedRect.h;
    minX = Math.min(minX, pinnedRect.x);
    maxX = Math.max(maxX, pinnedRect.x + pinnedRect.w);
    sumArea += pinnedRect.w * pinnedRect.h;
    sumY += pinnedRect.y;
  }

  for (let c = 0; c < orderedCards.length; c += 1) {
    const card = orderedCards[c];
    const cw = card.w;
    const ch = card.h;

    let bestScore = null;
    let bestRect = null;

    for (let i = 0; i < freeRects.length; i += 1) {
      const r = freeRects[i];
      if (cw <= r.w && ch <= r.h) {
        const sc = scorePlacement(rule, r, cw, ch, currentHeight);
        if (!bestScore || isBetterTuple(sc, bestScore)) {
          bestScore = sc;
          bestRect = r;
        }
      }
    }

    let x;
    let y;
    if (bestRect) {
      x = bestRect.x;
      y = bestRect.y;
    } else {
      // Guaranteed fallback below everything placed so far
      x = 0;
      y = currentHeight > 0 ? currentHeight + gap : 0;
    }

    const rect = { id: card.id, x, y, w: cw, h: ch };
    placed.push(rect);
    if (y + ch > currentHeight) currentHeight = y + ch;
    if (x < minX) minX = x;
    if (x + cw > maxX) maxX = x + cw;
    sumArea += cw * ch;
    sumY += y;

    freeRects = carveObstacle(freeRects, rect, gap);
  }

  const boundingWidth = placed.length ? Math.max(0, maxX - minX) : 0;
  const deadArea = currentHeight * boundingWidth - sumArea;
  const avgY = placed.length ? sumY / placed.length : 0;

  return {
    placed,
    height: currentHeight,
    width: boundingWidth,
    minX: placed.length ? minX : 0,
    maxX,
    deadArea,
    avgY,
    rule,
  };
}

function isBetterLayout(a, b) {
  if (a.height !== b.height) return a.height < b.height;
  if (a.width !== b.width) return a.width < b.width;
  if (a.deadArea !== b.deadArea) return a.deadArea < b.deadArea;
  return a.avgY < b.avgY;
}

function buildOrderings(cards) {
  const byInput = cards.slice();
  const byArea = cards.slice().sort((a, b) => b.w * b.h - a.w * a.h || b.h - a.h || a.id.localeCompare(b.id));
  const byHeight = cards.slice().sort((a, b) => b.h - a.h || b.w - a.w || a.id.localeCompare(b.id));
  const byWidth = cards.slice().sort((a, b) => b.w - a.w || b.h - a.h || a.id.localeCompare(b.id));
  const byMaxSide = cards.slice().sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h || a.id.localeCompare(b.id));
  const byPerimeter = cards.slice().sort((a, b) => (b.w + b.h) - (a.w + a.h) || b.h - a.h || a.id.localeCompare(b.id));

  return {
    input: byInput,
    area: byArea,
    height: byHeight,
    width: byWidth,
    maxSide: byMaxSide,
    perimeter: byPerimeter,
  };
}

/**
 * Packs `cards` inside `[0, containerWidth] x [0, Infinity)` with minimum spacing `gap`.
 *
 * If `pinned` (`{ id, x, y, w, h }`) is supplied, that tile is locked at its exact
 * clamped `(x, y)` pixel coordinate and all other tiles repack tightly around it.
 *
 * @param {Array<{id: string, w: number, h: number}>} cards
 * @param {number} containerWidth
 * @param {number} [gap=14]
 * @param {{id: string, x: number, y: number, w?: number, h?: number}|null} [pinned=null]
 * @param {{respectOrder?: boolean, centerUnpinned?: boolean}} [options={}]
 */
export function packMosaic(cards, containerWidth, gap = 14, pinned = null, options = {}) {
  const W = Math.max(1, Math.floor(Number(containerWidth) || 0));
  const G = Math.max(0, Math.round(Number(gap) || 0));

  if (!Array.isArray(cards) || cards.length === 0) {
    return { positions: {}, rects: [], height: 0, width: 0, pinned: null };
  }

  const normalized = cards.map((card) => ({
    id: String(card.id),
    w: Math.min(W, Math.max(1, Math.round(card.w))),
    h: Math.max(1, Math.round(card.h)),
  }));

  let pinnedRect = null;
  const remaining = [];

  for (let i = 0; i < normalized.length; i += 1) {
    const card = normalized[i];
    if (pinned && String(pinned.id) === card.id) {
      const pw = pinned.w ? Math.min(W, Math.max(1, Math.round(pinned.w))) : card.w;
      const ph = pinned.h ? Math.max(1, Math.round(pinned.h)) : card.h;
      const px = clamp(Math.round(Number(pinned.x) || 0), 0, Math.max(0, W - pw));
      const py = Math.max(0, Math.round(Number(pinned.y) || 0));
      pinnedRect = { id: card.id, x: px, y: py, w: pw, h: ph };
    } else {
      remaining.push(card);
    }
  }

  let baseFreeRects = [{ x: 0, y: 0, w: W, h: INF }];
  if (pinnedRect) {
    baseFreeRects = carveObstacle(baseFreeRects, pinnedRect, G);
  }

  const orderings = buildOrderings(remaining);
  let candidates;

  if (options.respectOrder && !pinnedRect) {
    candidates = [
      [orderings.input, 'minHeightBL'],
      [orderings.input, 'bl'],
      [orderings.input, 'bssf'],
      [orderings.input, 'baf'],
      [orderings.input, 'blsf'],
    ];
  } else if (remaining.length <= 45) {
    candidates = [
      [orderings.input, 'minHeightBL'],
      [orderings.input, 'bl'],
      [orderings.area, 'minHeightBL'],
      [orderings.area, 'bssf'],
      [orderings.area, 'baf'],
      [orderings.area, 'bl'],
      [orderings.height, 'minHeightBL'],
      [orderings.height, 'bssf'],
      [orderings.width, 'minHeightBL'],
      [orderings.width, 'bssf'],
      [orderings.maxSide, 'minHeightBL'],
      [orderings.perimeter, 'minHeightBL'],
    ];
  } else if (remaining.length <= 80) {
    candidates = [
      [orderings.input, 'minHeightBL'],
      [orderings.area, 'minHeightBL'],
      [orderings.area, 'bssf'],
      [orderings.height, 'minHeightBL'],
      [orderings.width, 'minHeightBL'],
      [orderings.maxSide, 'bssf'],
    ];
  } else {
    candidates = [
      [orderings.area, 'minHeightBL'],
      [orderings.height, 'minHeightBL'],
      [orderings.input, 'bssf'],
    ];
  }

  let best = null;
  for (let i = 0; i < candidates.length; i += 1) {
    const [orderedCards, rule] = candidates[i];
    const candidate = runSingleHeuristic(orderedCards, W, G, pinnedRect, baseFreeRects, rule);
    if (!best || isBetterLayout(candidate, best)) {
      best = candidate;
    }
  }

  // Center the whole mosaic horizontally only when no tile is pinned.
  // Never shift a pinned tile away from its exact drop coordinate.
  let offsetX = 0;
  if (!pinnedRect && options.centerUnpinned !== false && best.width < W) {
    offsetX = Math.floor((W - best.width) / 2) - best.minX;
  }

  const positions = {};
  const rects = best.placed.map((r) => {
    const x = r.x + offsetX;
    positions[r.id] = { x, y: r.y, w: r.w, h: r.h };
    return { id: r.id, x, y: r.y, w: r.w, h: r.h };
  });

  return {
    positions,
    rects,
    height: best.height,
    width: best.width,
    pinned: pinnedRect ? { ...pinnedRect } : null,
  };
}

/**
 * Verifies mathematically that a packed layout has:
 * - Zero overlaps (respecting `gap`)
 * - All tiles within `[0, containerWidth]` and `y >= 0`
 * - Exact pin retention if `expectedPinned` is provided
 */
export function validatePacking(result, containerWidth, gap = 0, expectedPinned = null) {
  const errors = [];
  const rects = result.rects || [];
  const eps = 1e-6;

  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i];
    if (r.x < -eps) errors.push(`Tile ${r.id} has x < 0 (${r.x})`);
    if (r.y < -eps) errors.push(`Tile ${r.id} has y < 0 (${r.y})`);
    if (r.x + r.w > containerWidth + eps) {
      errors.push(`Tile ${r.id} overflows containerWidth (${r.x + r.w} > ${containerWidth})`);
    }
  }

  for (let i = 0; i < rects.length; i += 1) {
    const a = rects[i];
    for (let j = i + 1; j < rects.length; j += 1) {
      const b = rects[j];
      const overlapX = a.x < b.x + b.w + gap - eps && a.x + a.w + gap - eps > b.x;
      const overlapY = a.y < b.y + b.h + gap - eps && a.y + a.h + gap - eps > b.y;
      if (overlapX && overlapY) {
        errors.push(
          `Overlap/gap violation between ${a.id} (${a.x},${a.y},${a.w}x${a.h}) and ${b.id} (${b.x},${b.y},${b.w}x${b.h})`,
        );
      }
    }
  }

  if (expectedPinned) {
    const actual = result.positions?.[expectedPinned.id];
    if (!actual) {
      errors.push(`Pinned tile ${expectedPinned.id} missing from result`);
    } else if (actual.x !== expectedPinned.x || actual.y !== expectedPinned.y) {
      errors.push(
        `Pinned tile ${expectedPinned.id} moved from (${expectedPinned.x},${expectedPinned.y}) to (${actual.x},${actual.y})`,
      );
    }
  }

  return { ok: errors.length === 0, errors };
}
