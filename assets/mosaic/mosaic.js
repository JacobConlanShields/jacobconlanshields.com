import { computeTileSizes, normalizeSizeKey, packMosaic } from '/assets/mosaic/mosaic-packer.js';

const DEFAULT_CONFIG = {
  gapPx: 14,
  labelHeight: 52,
  dragThresholdPx: 4,
  touchHoldMs: 220,
  touchCancelMovePx: 8,
  maxTiltDeg: 4,
  resizeDebounceMs: 140,
  publicApiUrl: '/api/public/photography',
  adminLayoutUrl: '/api/admin/photos/layout',
  adminItemUrl: '/api/admin/photos/item',
};

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function toPhotoUrl(key) {
  return key ? `/photos/${String(key).split('/').map(encodeURIComponent).join('/')}` : null;
}

function normalizePhoto(photo) {
  const aspect =
    Number(photo.aspect) > 0
      ? Number(photo.aspect)
      : Number(photo.width) > 0 && Number(photo.height) > 0
        ? Number(photo.width) / Number(photo.height)
        : 1;
  return {
    ...photo,
    id: String(photo.id),
    title: String(photo.title || 'Untitled'),
    location: String(photo.location || photo.description || ''),
    aspect,
    hasKnownAspect: Boolean(Number(photo.aspect) > 0 || (Number(photo.width) > 0 && Number(photo.height) > 0)),
    thumbUrl: photo.thumbUrl || toPhotoUrl(photo.thumbKey),
    displayUrl: photo.displayUrl || toPhotoUrl(photo.displayKey),
    originalUrl: photo.originalUrl || toPhotoUrl(photo.originalKey),
  };
}

function orderPhotos(items, order = []) {
  const byId = new Map(items.map((item) => [String(item.id), normalizePhoto(item)]));
  const ordered = [];
  for (const id of order) {
    const found = byId.get(String(id));
    if (found) {
      ordered.push(found);
      byId.delete(String(id));
    }
  }
  ordered.push(...byId.values());
  return ordered;
}

function createSkeleton(container) {
  const el = document.createElement('div');
  el.className = 'mosaic-skeleton';
  el.setAttribute('aria-hidden', 'true');
  const dims = [
    [220, 260], [310, 210], [185, 290], [260, 260],
    [340, 195], [200, 275], [275, 225], [235, 250],
  ];
  for (const [w, h] of dims) {
    const tile = document.createElement('div');
    tile.className = 'mosaic-skeleton-tile';
    tile.style.width = `${w}px`;
    tile.style.height = `${h}px`;
    el.appendChild(tile);
  }
  container.appendChild(el);
  return el;
}

/**
 * Reusable, site-agnostic Photo Mosaic controller.
 * Can be mounted into any DOM container on any domain with custom data or API endpoints.
 */
export function createPhotoMosaic(options = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...options };
  const adminMode = Boolean(cfg.adminMode);

  const container = cfg.container;
  const statusEl = cfg.statusEl || null;
  const resetBtn = cfg.resetBtn || null;
  const saveBtn = cfg.saveBtn || null;
  const overlayEl = cfg.overlayEl || null;
  const editModalEl = cfg.editModalEl || null;

  if (!container) {
    throw new Error('createPhotoMosaic requires a container element');
  }

  const state = {
    photos: [],
    cards: new Map(), // id -> card record
    sizes: {}, // id -> 'S' | 'M' | 'L'
    baseLayout: { order: [], pinned: null, sizes: {} },
    activePinned: null, // { id, x, y } | null (exact pixels at current container width)
    pinnedRatio: null, // { id, xRatio, y } | null (responsive representation)
    dirty: false,
    hasCuratedOrder: false,
    containerWidth: 0,
    overlayIndex: -1,
    editingId: null,
    io: null,
  };

  function setStatus(message, variant = '') {
    if (!statusEl) return;
    statusEl.className = 'mosaic-status' + (variant ? ` mosaic-status--${variant}` : '');
    statusEl.textContent = message;
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function updateToolbarState() {
    if (resetBtn) {
      const hasVisitorPin = Boolean(state.activePinned) && (
        !state.baseLayout.pinned ||
        state.activePinned.id !== state.baseLayout.pinned.id ||
        Math.abs((state.pinnedRatio?.xRatio ?? 0) - (state.baseLayout.pinned.xRatio ?? 0)) > 0.005 ||
        Math.abs((state.activePinned.y ?? 0) - (state.baseLayout.pinned.y ?? 0)) > 2
      );
      if (adminMode) {
        resetBtn.hidden = !state.activePinned;
      } else {
        resetBtn.hidden = !hasVisitorPin;
      }
    }
    if (saveBtn && adminMode) {
      saveBtn.disabled = !state.dirty;
      saveBtn.textContent = state.dirty ? 'Save layout' : 'Saved';
    }
  }

  function markDirty() {
    if (!adminMode) return;
    state.dirty = true;
    updateToolbarState();
  }

  async function fetchData() {
    if (typeof cfg.loadData === 'function') {
      return cfg.loadData();
    }
    if (Array.isArray(cfg.items)) {
      return { items: cfg.items, layout: cfg.layout || { order: [], pinned: null, sizes: {} } };
    }

    const resp = await fetch(cfg.publicApiUrl, { credentials: 'same-origin', cache: 'no-store' });
    if (resp.ok) {
      return resp.json();
    }

    const [indexResp, layoutResp] = await Promise.all([
      fetch('/photos/photography/meta/index.json', { credentials: 'same-origin', cache: 'no-store' }),
      fetch('/photos/photography/meta/layout.json', { credentials: 'same-origin', cache: 'no-store' }),
    ]);
    if (!indexResp.ok) throw new Error(`HTTP ${indexResp.status}`);
    const items = await indexResp.json();
    const layout = layoutResp.ok ? await layoutResp.json() : { order: [], pinned: null, sizes: {} };
    return { items, layout };
  }

  function pinnedFromRatio(pinSpec, containerWidth) {
    if (!pinSpec || !pinSpec.id) return null;
    const card = state.cards.get(String(pinSpec.id));
    if (!card) return null;
    const maxX = Math.max(0, containerWidth - card.w);
    const x =
      typeof pinSpec.xRatio === 'number'
        ? Math.round(clamp(pinSpec.xRatio, 0, 1) * maxX)
        : clamp(Math.round(Number(pinSpec.x) || 0), 0, maxX);
    const y = Math.max(0, Math.round(Number(pinSpec.y) || 0));
    return { id: card.id, x, y, w: card.w, h: card.h };
  }

  function ratioFromPinned(pin, containerWidth) {
    if (!pin || !pin.id) return null;
    const card = state.cards.get(String(pin.id));
    const cardW = card ? card.w : pin.w || 0;
    const maxX = Math.max(0, containerWidth - cardW);
    const xRatio = maxX > 0 ? clamp(pin.x / maxX, 0, 1) : 0;
    return { id: String(pin.id), xRatio: Number(xRatio.toFixed(5)), y: Math.max(0, Math.round(pin.y)) };
  }

  function sizeCards() {
    const width = Math.max(120, Math.floor(container.clientWidth || window.innerWidth - 48));
    state.containerWidth = width;
    const orderedItems = state.photos.map((photo) => ({
      id: photo.id,
      aspect: state.cards.get(photo.id)?.aspect || photo.aspect || 1,
      size: state.sizes[photo.id] || 'M',
    }));
    const sized = computeTileSizes(orderedItems, width, {
      labelHeight: cfg.labelHeight,
      sizes: state.sizes,
    });

    for (const dim of sized) {
      const card = state.cards.get(dim.id);
      if (!card) continue;
      card.w = dim.w;
      card.h = dim.h;
      card.imgH = dim.imgH;
      card.size = dim.size;
      card.node.style.width = `${dim.w}px`;
      card.node.style.height = `${dim.h}px`;
      card.imageWrap.style.height = `${dim.imgH}px`;
      syncAdminPills(card);
    }
  }

  function applyPacking({ pinned = state.activePinned, animate = true } = {}) {
    const width = Math.max(120, Math.floor(container.clientWidth || state.containerWidth || window.innerWidth - 48));
    state.containerWidth = width;

    const cards = state.photos
      .map((photo) => state.cards.get(photo.id))
      .filter(Boolean)
      .map((card) => ({ id: card.id, w: card.w, h: card.h }));

    let pinArg = null;
    if (pinned && state.cards.has(String(pinned.id))) {
      const pinnedCard = state.cards.get(String(pinned.id));
      const maxX = Math.max(0, width - pinnedCard.w);
      pinArg = {
        id: pinnedCard.id,
        x: clamp(Math.round(pinned.x), 0, maxX),
        y: Math.max(0, Math.round(pinned.y)),
        w: pinnedCard.w,
        h: pinnedCard.h,
      };
    }

    const packed = packMosaic(cards, width, cfg.gapPx, pinArg, {
      respectOrder: state.hasCuratedOrder && !pinArg,
      centerUnpinned: true,
    });

    const skipAnim = !animate || prefersReducedMotion();
    state.activePinned = packed.pinned ? { id: packed.pinned.id, x: packed.pinned.x, y: packed.pinned.y } : null;
    state.pinnedRatio = packed.pinned ? ratioFromPinned(packed.pinned, width) : null;

    for (const card of state.cards.values()) {
      const pos = packed.positions[card.id];
      if (!pos) continue;
      card.x = pos.x;
      card.y = pos.y;
      card.node.classList.toggle('is-pinned', Boolean(packed.pinned && packed.pinned.id === card.id));
      if (skipAnim) {
        card.node.classList.add('no-anim');
      } else {
        card.node.classList.remove('no-anim');
      }
      card.node.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0)`;
    }

    if (skipAnim) {
      // Flush style synchronously before re-enabling transitions for future drags
      void container.offsetHeight;
      for (const card of state.cards.values()) {
        card.node.classList.remove('no-anim');
      }
    }

    container.style.height = `${Math.ceil(packed.height)}px`;
    updateToolbarState();
    return packed;
  }

  function syncAdminPills(card) {
    if (!adminMode || !card.adminBar) return;
    const current = normalizeSizeKey(state.sizes[card.id] || card.size || 'M');
    card.adminBar.querySelectorAll('[data-size]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.size === current);
    });
  }

  function buildCard(photo) {
    const cardEl = document.createElement('article');
    cardEl.className = 'mosaic-card';
    cardEl.dataset.id = photo.id;

    const innerEl = document.createElement('div');
    innerEl.className = 'mosaic-card-inner';

    const imageWrap = document.createElement('div');
    imageWrap.className = 'mosaic-image-wrap';

    const img = document.createElement('img');
    img.className = 'mosaic-image';
    img.src = photo.thumbUrl || photo.displayUrl || photo.originalUrl || '';
    img.alt = photo.title || 'Photograph';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.draggable = false;
    imageWrap.appendChild(img);

    const label = document.createElement('div');
    label.className = 'mosaic-label';

    const titleEl = document.createElement('h2');
    titleEl.className = 'mosaic-title';
    titleEl.textContent = photo.title || 'Untitled';

    const locEl = document.createElement('p');
    locEl.className = 'mosaic-location';
    locEl.textContent = photo.location || '';

    label.append(titleEl, locEl);
    innerEl.append(imageWrap, label);
    cardEl.appendChild(innerEl);

    let adminBar = null;
    if (adminMode) {
      adminBar = document.createElement('div');
      adminBar.className = 'mosaic-admin-bar';

      const sizeGroup = document.createElement('div');
      sizeGroup.className = 'mosaic-admin-group';
      for (const sz of ['S', 'M', 'L']) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mosaic-admin-pill';
        btn.dataset.size = sz;
        btn.textContent = sz;
        btn.title = `Set tile size ${sz}`;
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          setCardSize(photo.id, sz);
        });
        sizeGroup.appendChild(btn);
      }

      const actionGroup = document.createElement('div');
      actionGroup.className = 'mosaic-admin-group';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'mosaic-admin-pill';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openEditModal(photo.id);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mosaic-admin-pill mosaic-admin-pill--danger';
      delBtn.textContent = 'Del';
      delBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        deleteCard(photo.id);
      });

      actionGroup.append(editBtn, delBtn);
      adminBar.append(sizeGroup, actionGroup);
      innerEl.appendChild(adminBar);
    }

    const record = {
      id: photo.id,
      photo,
      node: cardEl,
      inner: innerEl,
      imageWrap,
      image: img,
      titleEl,
      locEl,
      adminBar,
      aspect: photo.aspect || 1,
      w: 0,
      h: 0,
      imgH: 0,
      x: 0,
      y: 0,
      size: normalizeSizeKey(state.sizes[photo.id]),
      displayLoaded: false,
    };

    // Fallback image chain if thumb fails
    img.addEventListener('error', () => {
      if (photo.displayUrl && img.src !== new URL(photo.displayUrl, location.href).href) {
        img.src = photo.displayUrl;
      } else if (photo.originalUrl && img.src !== new URL(photo.originalUrl, location.href).href) {
        img.src = photo.originalUrl;
      }
    });

    // If aspect ratio wasn't stored in metadata, capture true natural aspect on load
    img.addEventListener('load', () => {
      if (!photo.hasKnownAspect && img.naturalWidth > 0 && img.naturalHeight > 0) {
        const naturalAspect = img.naturalWidth / img.naturalHeight;
        if (Math.abs(naturalAspect - record.aspect) > 0.02) {
          record.aspect = naturalAspect;
          photo.aspect = naturalAspect;
          photo.hasKnownAspect = true;
          sizeCards();
          applyPacking({ pinned: state.pinnedRatio ? pinnedFromRatio(state.pinnedRatio, state.containerWidth) : null, animate: false });
        }
      }
    });

    bindCardPointerEvents(record);
    return record;
  }

  function bindCardPointerEvents(card) {
    let gesture = null;

    function clearHoldTimer() {
      if (gesture?.holdTimer) {
        clearTimeout(gesture.holdTimer);
        gesture.holdTimer = null;
      }
    }

    const onActiveTouchMove = (ev) => {
      if (gesture?.dragging) ev.preventDefault();
    };

    function enterDrag(ev) {
      if (!gesture || gesture.dragging) return;
      gesture.dragging = true;
      clearHoldTimer();

      if (ev.pointerType === 'touch') {
        window.addEventListener('touchmove', onActiveTouchMove, { passive: false });
      }

      try {
        card.node.setPointerCapture(ev.pointerId);
      } catch {}

      card.node.classList.add('is-dragging');
      container.classList.add('is-active-drag');
      document.body.classList.add('mosaic-dragging');
      card.inner.style.setProperty('--drag-tilt', '0deg');
      if (ev.pointerType === 'touch' && navigator.vibrate) {
        try { navigator.vibrate(12); } catch {}
      }
    }

    function abortGesture(ev) {
      if (!gesture) return;
      const wasDragging = gesture.dragging;
      clearHoldTimer();
      window.removeEventListener('touchmove', onActiveTouchMove);
      const pid = gesture.pointerId;
      gesture = null;

      if (wasDragging) {
        try { card.node.releasePointerCapture(pid); } catch {}
        card.node.classList.remove('is-dragging');
        container.classList.remove('is-active-drag');
        document.body.classList.remove('mosaic-dragging');
        card.inner.style.setProperty('--drag-tilt', '0deg');
        card.node.style.transform = `translate3d(${card.x}px, ${card.y}px, 0)`;
      }
    }

    card.node.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      if (ev.target.closest('.mosaic-admin-bar')) return;

      gesture = {
        pointerId: ev.pointerId,
        pointerType: ev.pointerType,
        startX: ev.clientX,
        startY: ev.clientY,
        baseX: card.x,
        baseY: card.y,
        currX: card.x,
        currY: card.y,
        lastMoveX: ev.clientX,
        lastMoveT: performance.now(),
        dragging: false,
        holdTimer: null,
      };

      if (ev.pointerType === 'touch') {
        gesture.holdTimer = setTimeout(() => {
          if (gesture && !gesture.dragging) {
            enterDrag(ev);
          }
        }, cfg.touchHoldMs);
      }
    });

    card.node.addEventListener('pointermove', (ev) => {
      if (!gesture || ev.pointerId !== gesture.pointerId) return;

      const dx = ev.clientX - gesture.startX;
      const dy = ev.clientY - gesture.startY;
      const dist = Math.hypot(dx, dy);

      if (!gesture.dragging) {
        if (gesture.pointerType === 'touch') {
          if (dist > cfg.touchCancelMovePx) {
            // User is scrolling vertically; abort hold so native scroll stays smooth
            clearHoldTimer();
            gesture = null;
          }
          return;
        }
        if (dist < cfg.dragThresholdPx) return;
        enterDrag(ev);
      }

      const maxX = Math.max(0, state.containerWidth - card.w);
      const nextX = clamp(gesture.baseX + dx, 0, maxX);
      const nextY = Math.max(0, gesture.baseY + dy);
      gesture.currX = nextX;
      gesture.currY = nextY;

      const now = performance.now();
      const dt = Math.max(1, now - gesture.lastMoveT);
      const velX = (ev.clientX - gesture.lastMoveX) / dt;
      gesture.lastMoveX = ev.clientX;
      gesture.lastMoveT = now;

      const tilt = prefersReducedMotion() ? 0 : clamp(velX * 14, -cfg.maxTiltDeg, cfg.maxTiltDeg);
      card.inner.style.setProperty('--drag-tilt', `${tilt.toFixed(2)}deg`);
      card.node.style.transform = `translate3d(${nextX}px, ${nextY}px, 0)`;

      // Expand container dynamically if dragged downward past current bottom
      const neededHeight = Math.ceil(nextY + card.h + cfg.gapPx);
      if (neededHeight > parseInt(container.style.height || '0', 10)) {
        container.style.height = `${neededHeight}px`;
      }
    });

    card.node.addEventListener('pointerup', (ev) => {
      if (!gesture || ev.pointerId !== gesture.pointerId) return;

      const wasDragging = gesture.dragging;
      const dropX = Math.round(gesture.currX);
      const dropY = Math.round(gesture.currY);
      const pid = gesture.pointerId;
      clearHoldTimer();
      window.removeEventListener('touchmove', onActiveTouchMove);
      gesture = null;

      if (!wasDragging) {
        openLightboxById(card.id);
        return;
      }

      try { card.node.releasePointerCapture(pid); } catch {}
      card.node.classList.remove('is-dragging');
      card.node.classList.add('is-settling');
      container.classList.remove('is-active-drag');
      document.body.classList.remove('mosaic-dragging');
      card.inner.style.setProperty('--drag-tilt', '0deg');

      // Pin strictly at exact drop (x, y) and repack every other tile tightly around it
      applyPacking({
        pinned: { id: card.id, x: dropX, y: dropY },
        animate: true,
      });

      markDirty();

      setTimeout(() => {
        card.node.classList.remove('is-settling');
      }, 400);
    });

    card.node.addEventListener('pointercancel', (ev) => {
      if (!gesture || ev.pointerId !== gesture.pointerId) return;
      abortGesture(ev);
    });
  }

  function setCardSize(id, sizeKey) {
    const normalized = normalizeSizeKey(sizeKey);
    if (normalized === 'M') {
      delete state.sizes[id];
    } else {
      state.sizes[id] = normalized;
    }
    sizeCards();
    const pinned = state.pinnedRatio ? pinnedFromRatio(state.pinnedRatio, state.containerWidth) : null;
    applyPacking({ pinned, animate: true });
    markDirty();
  }

  function resetLayout() {
    if (adminMode) {
      state.activePinned = null;
      state.pinnedRatio = null;
      applyPacking({ pinned: null, animate: true });
      markDirty();
      setStatus('Pin cleared. Save layout to persist.', 'accent');
      return;
    }

    const basePin = state.baseLayout.pinned
      ? pinnedFromRatio(state.baseLayout.pinned, state.containerWidth)
      : null;
    state.activePinned = basePin ? { id: basePin.id, x: basePin.x, y: basePin.y } : null;
    state.pinnedRatio = state.baseLayout.pinned ? { ...state.baseLayout.pinned } : null;
    applyPacking({ pinned: basePin, animate: true });
  }

  async function saveAdminLayout() {
    if (!adminMode || !saveBtn) return;
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';

    // Persist reading order (top-to-bottom, left-to-right), optional exact pin ratio, and sizes
    const orderedIds = [...state.cards.values()]
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .map((c) => c.id);

    const payload = {
      order: orderedIds,
      pinned: state.pinnedRatio ? { ...state.pinnedRatio } : null,
      sizes: { ...state.sizes },
    };

    try {
      const resp = await fetch(cfg.adminLayoutUrl, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) {
        const detail = await resp.text();
        throw new Error(`HTTP ${resp.status} ${detail}`);
      }
      state.baseLayout = {
        order: orderedIds,
        pinned: payload.pinned,
        sizes: { ...payload.sizes },
      };
      state.hasCuratedOrder = orderedIds.length > 0;
      state.dirty = false;
      updateToolbarState();
      setStatus('Layout saved to photography/meta/layout.json.', 'accent');
    } catch (err) {
      state.dirty = true;
      updateToolbarState();
      setStatus(`Failed to save layout: ${err.message}`, 'error');
    }
  }

  function openEditModal(id) {
    if (!editModalEl) return;
    const card = state.cards.get(id);
    if (!card) return;
    state.editingId = id;
    const titleInput = editModalEl.querySelector('#edit-photo-title');
    const locInput = editModalEl.querySelector('#edit-photo-location');
    if (titleInput) titleInput.value = card.photo.title || '';
    if (locInput) locInput.value = card.photo.location || '';
    editModalEl.hidden = false;
    titleInput?.focus();
  }

  function closeEditModal() {
    if (!editModalEl) return;
    editModalEl.hidden = true;
    state.editingId = null;
  }

  async function submitEditModal(ev) {
    ev.preventDefault();
    if (!state.editingId || !editModalEl) return;
    const id = state.editingId;
    const card = state.cards.get(id);
    if (!card) return;

    const title = editModalEl.querySelector('#edit-photo-title')?.value.trim() || 'Untitled';
    const location = editModalEl.querySelector('#edit-photo-location')?.value.trim() || '';

    try {
      const resp = await fetch(cfg.adminItemUrl, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, title, location }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status} ${await resp.text()}`);

      card.photo.title = title;
      card.photo.location = location;
      card.titleEl.textContent = title;
      card.locEl.textContent = location;
      closeEditModal();
      setStatus(`Updated "${title}".`, 'accent');
    } catch (err) {
      setStatus(`Failed to update photo: ${err.message}`, 'error');
    }
  }

  async function deleteCard(id) {
    const card = state.cards.get(id);
    if (!card) return;
    const ok = window.confirm(`Delete "${card.photo.title}" and its R2 image files? This cannot be undone.`);
    if (!ok) return;

    try {
      const resp = await fetch(`${cfg.adminItemUrl}?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status} ${await resp.text()}`);

      if (state.io) state.io.unobserve(card.node);
      card.node.remove();
      state.cards.delete(id);
      state.photos = state.photos.filter((p) => p.id !== id);
      delete state.sizes[id];

      if (state.activePinned?.id === id) {
        state.activePinned = null;
        state.pinnedRatio = null;
      }

      if (!state.photos.length) {
        container.style.height = '0px';
        setStatus('No photos remaining.');
      } else {
        sizeCards();
        const pinned = state.pinnedRatio ? pinnedFromRatio(state.pinnedRatio, state.containerWidth) : null;
        applyPacking({ pinned, animate: true });
        setStatus(`Deleted "${card.photo.title}".`, 'accent');
      }
      updateToolbarState();
    } catch (err) {
      setStatus(`Failed to delete photo: ${err.message}`, 'error');
    }
  }

  /* ── Lightbox ─────────────────────────────────────────────────────────── */

  let zoomMode = 'fit';
  let overlayOpenedAt = 0;

  function bindOverlay() {
    if (!overlayEl) return;
    const img = overlayEl.querySelector('.photo-overlay-image');
    const closeBtn = overlayEl.querySelector('.photo-overlay-close');
    const toggleBtn = overlayEl.querySelector('.photo-overlay-toggle');
    const prevBtn = overlayEl.querySelector('.photo-overlay-prev');
    const nextBtn = overlayEl.querySelector('.photo-overlay-next');
    const scrollArea = overlayEl.querySelector('.photo-overlay-scroll');

    function setZoom(mode) {
      zoomMode = mode;
      if (mode === 'native' && img.naturalWidth > 0) {
        img.style.maxWidth = 'none';
        img.style.maxHeight = 'none';
        img.style.width = `${img.naturalWidth}px`;
        if (toggleBtn) toggleBtn.textContent = 'Fit';
      } else {
        img.style.width = '';
        img.style.maxWidth = '100%';
        img.style.maxHeight = 'calc(100vh - 120px)';
        if (toggleBtn) toggleBtn.textContent = '100%';
        scrollArea?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      }
    }

    function close() {
      overlayEl.classList.remove('is-open');
      document.body.classList.remove('overlay-open');
      state.overlayIndex = -1;
      setTimeout(() => {
        if (!overlayEl.classList.contains('is-open')) {
          overlayEl.hidden = true;
          if (img) img.src = '';
          setZoom('fit');
        }
      }, prefersReducedMotion() ? 0 : 200);
    }

    function step(delta) {
      if (state.overlayIndex < 0 || !state.photos.length) return;
      const ordered = getDisplayOrderedPhotos();
      const nextIdx = (state.overlayIndex + delta + ordered.length) % ordered.length;
      showLightboxPhoto(ordered, nextIdx);
    }

    closeBtn?.addEventListener('click', close);
    toggleBtn?.addEventListener('click', () => setZoom(zoomMode === 'fit' ? 'native' : 'fit'));
    prevBtn?.addEventListener('click', () => step(-1));
    nextBtn?.addEventListener('click', () => step(1));

    overlayEl.addEventListener('click', (ev) => {
      if (performance.now() - overlayOpenedAt < 220) return;
      if (ev.target === overlayEl || ev.target === scrollArea) close();
    });

    window.addEventListener('keydown', (ev) => {
      if (overlayEl.hidden) return;
      if (ev.key === 'Escape') close();
      if (ev.key === 'ArrowLeft') step(-1);
      if (ev.key === 'ArrowRight') step(1);
    });
  }

  function getDisplayOrderedPhotos() {
    return [...state.cards.values()]
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .map((c) => c.photo);
  }

  function showLightboxPhoto(ordered, index) {
    if (!overlayEl) return;
    const photo = ordered[index];
    if (!photo) return;
    const src = photo.originalUrl || photo.displayUrl || photo.thumbUrl;
    if (!src) return;

    state.overlayIndex = index;
    const img = overlayEl.querySelector('.photo-overlay-image');
    const titleEl = overlayEl.querySelector('.photo-overlay-title');
    const locEl = overlayEl.querySelector('.photo-overlay-location');
    const toggleBtn = overlayEl.querySelector('.photo-overlay-toggle');

    if (img) {
      img.style.width = '';
      img.style.maxWidth = '100%';
      img.style.maxHeight = 'calc(100vh - 120px)';
      img.src = src;
      img.alt = photo.title || 'Photograph';
    }
    if (titleEl) titleEl.textContent = photo.title || 'Untitled';
    if (locEl) locEl.textContent = photo.location || '';
    if (toggleBtn) toggleBtn.textContent = '100%';
    zoomMode = 'fit';

    overlayOpenedAt = performance.now();
    overlayEl.hidden = false;
    document.body.classList.add('overlay-open');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        overlayEl.classList.add('is-open');
      });
    });
  }

  function openLightboxById(id) {
    const ordered = getDisplayOrderedPhotos();
    const idx = ordered.findIndex((p) => p.id === id);
    if (idx >= 0) showLightboxPhoto(ordered, idx);
  }

  /* ── Init & Resize ────────────────────────────────────────────────────── */

  let resizeTimer = null;
  function handleResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!state.photos.length) return;
      const newWidth = Math.max(120, Math.floor(container.clientWidth || window.innerWidth - 48));
      if (Math.abs(newWidth - state.containerWidth) < 2) return;
      sizeCards();
      const pin = state.pinnedRatio ? pinnedFromRatio(state.pinnedRatio, newWidth) : null;
      applyPacking({ pinned: pin, animate: false });
    }, cfg.resizeDebounceMs);
  }

  async function init() {
    const skeleton = createSkeleton(container);
    setStatus('Loading photographs...');

    try {
      const data = await fetchData();
      const layout = data.layout || {};
      const order = Array.isArray(layout.order) ? layout.order : [];
      state.hasCuratedOrder = order.length > 0;
      state.sizes = layout.sizes && typeof layout.sizes === 'object' ? { ...layout.sizes } : {};
      state.photos = orderPhotos(data.items || [], order);
      state.baseLayout = {
        order: state.photos.map((p) => p.id),
        pinned: layout.pinned || null,
        sizes: { ...state.sizes },
      };

      skeleton.remove();

      if (!state.photos.length) {
        if (statusEl) {
          statusEl.innerHTML = 'No photographs yet. Upload from <a href="/admin/upload">/admin/upload</a>.';
        }
        return;
      }

      setStatus('');

      // Progressive upgrade: thumb -> display as cards approach viewport
      state.io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const id = entry.target.dataset.id;
            const card = state.cards.get(id);
            if (!card || card.displayLoaded || !card.photo.displayUrl) continue;
            card.displayLoaded = true;
            const preload = new Image();
            preload.onload = () => {
              card.image.src = card.photo.displayUrl;
            };
            preload.src = card.photo.displayUrl;
          }
        },
        { rootMargin: '320px' },
      );

      const frag = document.createDocumentFragment();
      for (const photo of state.photos) {
        const record = buildCard(photo);
        state.cards.set(photo.id, record);
        frag.appendChild(record.node);
        state.io.observe(record.node);
      }
      container.appendChild(frag);

      if (document.fonts?.ready) {
        try { await document.fonts.ready; } catch {}
      }

      sizeCards();
      const initialPin = layout.pinned ? pinnedFromRatio(layout.pinned, state.containerWidth) : null;
      applyPacking({ pinned: initialPin, animate: false });

      bindOverlay();
      resetBtn?.addEventListener('click', resetLayout);
      saveBtn?.addEventListener('click', saveAdminLayout);
      window.addEventListener('resize', handleResize);

      if (editModalEl) {
        editModalEl.querySelector('form')?.addEventListener('submit', submitEditModal);
        editModalEl.querySelector('[data-modal-close]')?.addEventListener('click', closeEditModal);
        editModalEl.addEventListener('click', (ev) => {
          if (ev.target === editModalEl) closeEditModal();
        });
      }
    } catch (err) {
      skeleton.remove();
      console.error('[mosaic] init failed', err);
      setStatus('Could not load photographs.', 'error');
    }
  }

  init();

  return {
    reset: resetLayout,
    getState: () => ({
      count: state.photos.length,
      containerWidth: state.containerWidth,
      pinned: state.activePinned ? { ...state.activePinned } : null,
      positions: Object.fromEntries(
        [...state.cards.values()].map((c) => [c.id, { x: c.x, y: c.y, w: c.w, h: c.h }]),
      ),
    }),
  };
}

// Auto-bootstrap when mounted on /photography/ or /admin/photography/
const autoContainer = document.getElementById('mosaic-container');
if (autoContainer && !window.__MOSAIC_MANUAL_MOUNT__) {
  window.__photoMosaic = createPhotoMosaic({
    container: autoContainer,
    statusEl: document.getElementById('photo-status'),
    resetBtn: document.getElementById('mosaic-reset'),
    saveBtn: document.getElementById('mosaic-save'),
    overlayEl: document.getElementById('photo-overlay'),
    editModalEl: document.getElementById('photo-edit-modal'),
    adminMode: Boolean(window.__ENABLE_PHOTO_LAYOUT_WRITE__),
  });
}
