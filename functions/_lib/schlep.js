import {
  applyMove,
  confirmSetup,
  createGame,
  endChain,
  inSetup,
  normalizeRules,
  placeSetupPiece,
} from "./schlep-engine.js";
import {
  abandonFriendArchive,
  ensureArchive,
  openFriendArchive,
  recordFriendEndChain,
  recordFriendMove,
  recordFriendSetup,
  recordFriendStartXs,
  reopenFriendArchive,
} from "./schlep-archive.js";

async function safeArchive(task) {
  try {
    await task();
  } catch (err) {
    console.error("schlep archive", err);
  }
}

async function attachArchive(db, row, code) {
  if (row.archive_id) return row.archive_id;
  const game = JSON.parse(row.state_json);
  const id = await openFriendArchive(db, {
    code,
    rules: game.rules,
    firstPlayer: game.firstPlayer,
  });
  await db
    .prepare("UPDATE schlep_games SET archive_id = ? WHERE code = ? AND archive_id IS NULL")
    .bind(id, code)
    .run();
  const updated = await readGame(db, code);
  return updated?.archive_id || id;
}

const CODE_RE = /^[A-Z0-9]{3,12}$/;

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export function error(message, status = 400) {
  return json({ error: message }, status);
}

export function normalizeCode(code) {
  return String(code || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 12);
}

export function validCode(code) {
  return CODE_RE.test(code);
}

export function publicState(row, token) {
  const game = JSON.parse(row.state_json);
  game.history = [];
  const seat = row.near_token === token ? 0 : row.far_token === token ? 1 : null;
  return {
    code: row.code,
    token,
    seat,
    waitingForOpponent: !row.near_token || !row.far_token,
    game,
    version: row.version,
    respawnRequest: row.respawn_request_json ? JSON.parse(row.respawn_request_json) : null,
    respawnDeclined:
      row.respawn_declined_from != null && seat != null && seat !== row.respawn_declined_from,
  };
}

export async function ensureTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS schlep_games (
        code TEXT PRIMARY KEY,
        state_json TEXT NOT NULL,
        near_token TEXT,
        far_token TEXT,
        version INTEGER NOT NULL DEFAULT 1,
        winner TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        archive_id TEXT,
        respawn_request_json TEXT,
        respawn_declined_from INTEGER
      )`,
    )
    .run();
  for (const [column, ddl] of [
    ["respawn_request_json", "TEXT"],
    ["respawn_declined_from", "INTEGER"],
  ]) {
    const info = await db.prepare("PRAGMA table_info(schlep_games)").all();
    if (!(info.results || []).some((row) => row.name === column)) {
      await db.prepare(`ALTER TABLE schlep_games ADD COLUMN ${column} ${ddl}`).run();
    }
  }
  await ensureArchive(db);
}

export async function readGame(db, code) {
  return db.prepare("SELECT * FROM schlep_games WHERE code = ?").bind(code).first();
}

function freshState(rules, firstPlayer) {
  const game = createGame(normalizeRules(rules || {}), firstPlayer === 1 ? 1 : 0);
  game.history = [];
  return game;
}

export async function joinGame(db, { code, token, rules, firstPlayer }) {
  const now = new Date().toISOString();
  let row = await readGame(db, code);
  if (!row) {
    const game = freshState(rules, firstPlayer);
    const near = token || crypto.randomUUID();
    await db
      .prepare(
        `INSERT INTO schlep_games (code, state_json, near_token, far_token, version, winner, created_at, updated_at)
         VALUES (?, ?, ?, NULL, 1, NULL, ?, ?)`,
      )
      .bind(code, JSON.stringify(game), near, now, now)
      .run();
    row = await readGame(db, code);
    await safeArchive(async () => {
      const archiveId = await attachArchive(db, row, code);
      row.archive_id = archiveId;
    });
    return publicState(row, near);
  }

  if (token && (row.near_token === token || row.far_token === token)) {
    await safeArchive(() => reopenFriendArchive(db, row.archive_id));
    return publicState(row, token);
  }
  if (!row.far_token) {
    const far = crypto.randomUUID();
    const result = await db
      .prepare(
        `UPDATE schlep_games SET far_token = ?, updated_at = ? WHERE code = ? AND far_token IS NULL`,
      )
      .bind(far, now, code)
      .run();
    if (!result.meta?.changes) {
      row = await readGame(db, code);
      if (token && (row.near_token === token || row.far_token === token)) {
        return publicState(row, token);
      }
      throw Object.assign(new Error("That game already has two players."), { status: 409 });
    }
    row = await readGame(db, code);
    await safeArchive(() => reopenFriendArchive(db, row.archive_id));
    return publicState(row, far);
  }
  if (!row.near_token) {
    const near = crypto.randomUUID();
    await db
      .prepare(`UPDATE schlep_games SET near_token = ?, updated_at = ? WHERE code = ? AND near_token IS NULL`)
      .bind(near, now, code)
      .run();
    row = await readGame(db, code);
    return publicState(row, near);
  }
  throw Object.assign(new Error("That game already has two players."), { status: 409 });
}

function seatFor(row, token) {
  if (row.near_token === token) return 0;
  if (row.far_token === token) return 1;
  return null;
}

async function writeState(db, row, game, { clearRespawn = false } = {}) {
  const now = new Date().toISOString();
  const winner = game.winner == null ? null : String(game.winner);
  const stored = { ...game, history: [] };
  const result = await db
    .prepare(
      `UPDATE schlep_games
       SET state_json = ?, version = version + 1, winner = ?, updated_at = ?
       ${clearRespawn ? ", respawn_request_json = NULL, respawn_declined_from = NULL" : ""}
       WHERE code = ? AND version = ?`,
    )
    .bind(JSON.stringify(stored), winner, now, row.code, row.version)
    .run();
  if (!result.meta?.changes) {
    throw Object.assign(new Error("The game changed. Try again."), { status: 409 });
  }
  return readGame(db, row.code);
}

export async function applyPlayerMove(db, { code, token, move }) {
  const row = await readGame(db, code);
  if (!row) throw Object.assign(new Error("Game not found."), { status: 404 });
  const seat = seatFor(row, token);
  if (seat == null) throw Object.assign(new Error("Seat token is not valid for this game."), { status: 403 });
  if (!row.far_token || !row.near_token) {
    throw Object.assign(new Error("Waiting for the other player."), { status: 409 });
  }
  const game = JSON.parse(row.state_json);
  game.history = [];
  if (game.winner != null) throw Object.assign(new Error("This game is already finished."), { status: 409 });
  if (inSetup(game)) throw Object.assign(new Error("Place pieces before starting."), { status: 409 });
  if (game.turn !== seat) throw Object.assign(new Error("It is not your turn."), { status: 409 });
  let next;
  try {
    next = applyMove(game, move, false);
  } catch {
    throw Object.assign(new Error("Illegal move."), { status: 400 });
  }
  const updated = await writeState(db, row, next);
  await safeArchive(async () => {
    const archiveId = await attachArchive(db, updated, code);
    await recordFriendMove(db, archiveId, {
      move,
      actor: seat,
      ply: next.ply,
      winner: next.winner,
    });
  });
  return publicState(updated, token);
}

export async function applySetupPlace(db, { code, token, pieceId, x }) {
  const row = await readGame(db, code);
  if (!row) throw Object.assign(new Error("Game not found."), { status: 404 });
  const seat = seatFor(row, token);
  if (seat == null) throw Object.assign(new Error("Seat token is not valid for this game."), { status: 403 });
  if (!row.far_token || !row.near_token) {
    throw Object.assign(new Error("Waiting for the other player."), { status: 409 });
  }
  const game = JSON.parse(row.state_json);
  game.history = [];
  if (game.winner != null) throw Object.assign(new Error("This game is already finished."), { status: 409 });
  if (!inSetup(game)) throw Object.assign(new Error("Setup is already finished."), { status: 409 });
  const piece = game.pieces.find((entry) => entry.id === pieceId);
  if (!piece || piece.owner !== seat) {
    throw Object.assign(new Error("That piece is not yours."), { status: 403 });
  }
  let next;
  try {
    next = placeSetupPiece(game, pieceId, x, false);
  } catch (err) {
    throw Object.assign(new Error(err.message || "Illegal setup."), { status: 400 });
  }
  next.history = [];
  const updated = await writeState(db, row, next);
  await safeArchive(async () => {
    const archiveId = await attachArchive(db, updated, code);
    await recordFriendSetup(db, archiveId, {
      kind: "place",
      actor: seat,
      pieceId,
      x,
      ply: next.ply,
    });
  });
  return publicState(updated, token);
}

export async function applySetupReady(db, { code, token }) {
  const row = await readGame(db, code);
  if (!row) throw Object.assign(new Error("Game not found."), { status: 404 });
  const seat = seatFor(row, token);
  if (seat == null) throw Object.assign(new Error("Seat token is not valid for this game."), { status: 403 });
  if (!row.far_token || !row.near_token) {
    throw Object.assign(new Error("Waiting for the other player."), { status: 409 });
  }
  const game = JSON.parse(row.state_json);
  game.history = [];
  if (game.winner != null) throw Object.assign(new Error("This game is already finished."), { status: 409 });
  if (!inSetup(game)) throw Object.assign(new Error("Setup is already finished."), { status: 409 });
  let next;
  try {
    next = confirmSetup(game, seat, false);
  } catch (err) {
    throw Object.assign(new Error(err.message || "Could not start the game."), { status: 400 });
  }
  next.history = [];
  const updated = await writeState(db, row, next);
  await safeArchive(async () => {
    const archiveId = await attachArchive(db, updated, code);
    await recordFriendSetup(db, archiveId, {
      kind: "ready",
      actor: seat,
      player: seat,
      ply: next.ply,
    });
    if (!inSetup(next) && next.startXs) {
      await recordFriendStartXs(db, archiveId, next.startXs);
    }
  });
  return publicState(updated, token);
}

export async function applyEndChain(db, { code, token }) {
  const row = await readGame(db, code);
  if (!row) throw Object.assign(new Error("Game not found."), { status: 404 });
  const seat = seatFor(row, token);
  if (seat == null) throw Object.assign(new Error("Seat token is not valid for this game."), { status: 403 });
  const game = JSON.parse(row.state_json);
  game.history = [];
  if (game.winner != null) throw Object.assign(new Error("This game is already finished."), { status: 409 });
  if (game.turn !== seat) throw Object.assign(new Error("It is not your turn."), { status: 409 });
  if (game.chainPieceId == null) throw Object.assign(new Error("No chain to end."), { status: 400 });
  const next = endChain(game);
  next.history = [];
  const updated = await writeState(db, row, next);
  await safeArchive(async () => {
    const archiveId = await attachArchive(db, updated, code);
    await recordFriendEndChain(db, archiveId, {
      actor: seat,
      ply: next.ply,
      winner: next.winner,
    });
  });
  return publicState(updated, token);
}

export async function resetFinishedGame(db, { code, token }) {
  const row = await readGame(db, code);
  if (!row) throw Object.assign(new Error("Game not found."), { status: 404 });
  const seat = seatFor(row, token);
  if (seat == null) throw Object.assign(new Error("Seat token is not valid for this game."), { status: 403 });
  const game = JSON.parse(row.state_json);
  if (game.winner == null) {
    throw Object.assign(new Error("Show the result before resetting."), { status: 409 });
  }
  const next = freshState(game.rules, game.firstPlayer);
  const updated = await writeState(db, row, next, { clearRespawn: true });
  await safeArchive(async () => {
    const archiveId = await openFriendArchive(db, {
      code,
      rules: next.rules,
      firstPlayer: next.firstPlayer,
    });
    await db.prepare("UPDATE schlep_games SET archive_id = ? WHERE code = ?").bind(archiveId, code).run();
  });
  return publicState(updated, token);
}

export async function requestRespawn(db, { code, token, rules, firstPlayer }) {
  const row = await readGame(db, code);
  if (!row) throw Object.assign(new Error("Game not found."), { status: 404 });
  const seat = seatFor(row, token);
  if (seat == null) throw Object.assign(new Error("Seat token is not valid for this game."), { status: 403 });
  if (!row.near_token || !row.far_token) {
    throw Object.assign(new Error("Wait until both players are in the game."), { status: 409 });
  }
  const game = JSON.parse(row.state_json);
  const request = {
    fromSeat: seat,
    rules: normalizeRules(rules || game.rules),
    firstPlayer: firstPlayer === 1 ? 1 : 0,
  };
  const result = await db
    .prepare(
      `UPDATE schlep_games
       SET respawn_request_json = ?, respawn_declined_from = NULL,
           version = version + 1, updated_at = ?
       WHERE code = ? AND version = ?`,
    )
    .bind(JSON.stringify(request), new Date().toISOString(), code, row.version)
    .run();
  if (!result.meta?.changes) {
    throw Object.assign(new Error("The game changed. Try again."), { status: 409 });
  }
  return publicState(await readGame(db, code), token);
}

export async function replyRespawn(db, { code, token, accept }) {
  const row = await readGame(db, code);
  if (!row) throw Object.assign(new Error("Game not found."), { status: 404 });
  const seat = seatFor(row, token);
  if (seat == null) throw Object.assign(new Error("Seat token is not valid for this game."), { status: 403 });
  const request = row.respawn_request_json ? JSON.parse(row.respawn_request_json) : null;
  if (!request) throw Object.assign(new Error("There is no respawn request."), { status: 409 });
  if (request.fromSeat === seat) {
    throw Object.assign(new Error("The other player has to answer the respawn request."), { status: 409 });
  }
  if (!accept) {
    const result = await db
      .prepare(
        `UPDATE schlep_games
         SET respawn_request_json = NULL, respawn_declined_from = ?,
             version = version + 1, updated_at = ?
         WHERE code = ? AND version = ?`,
      )
      .bind(seat, new Date().toISOString(), code, row.version)
      .run();
    if (!result.meta?.changes) {
      throw Object.assign(new Error("The game changed. Try again."), { status: 409 });
    }
    return publicState(await readGame(db, code), token);
  }
  const next = freshState(request.rules, request.firstPlayer);
  const updated = await writeState(db, row, next, { clearRespawn: true });
  await safeArchive(async () => {
    const archiveId = await openFriendArchive(db, {
      code,
      rules: next.rules,
      firstPlayer: next.firstPlayer,
    });
    await db.prepare("UPDATE schlep_games SET archive_id = ? WHERE code = ?").bind(archiveId, code).run();
  });
  return publicState(await readGame(db, code), token);
}

export async function abandonWaitingGame(db, { code, token }) {
  const row = await readGame(db, code);
  if (!row) throw Object.assign(new Error("Game not found."), { status: 404 });
  const seat = seatFor(row, token);
  if (seat == null) throw Object.assign(new Error("Seat token is not valid for this game."), { status: 403 });
  if (row.near_token && row.far_token) {
    throw Object.assign(new Error("A game with two players stays saved."), { status: 409 });
  }
  await safeArchive(() => abandonFriendArchive(db, row.archive_id));
  return { ok: true };
}

export async function requireDb(env) {
  if (!env.DB || typeof env.DB.prepare !== "function") {
    throw Object.assign(new Error("Game storage is not configured."), { status: 503 });
  }
  await ensureTable(env.DB);
  return env.DB;
}

export async function readBody(request) {
  try {
    return await request.json();
  } catch {
    throw Object.assign(new Error("Expected JSON."), { status: 400 });
  }
}
