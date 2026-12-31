import {
  createGame,
  normalizeRules,
  replayEvents,
} from "./schlep-engine.js";

export const ENGINE_VERSION = "4";
export const RULES_VERSION = "3";

const MAX_EVENTS = 800;
const MAX_BODY_CHARS = 80_000;
const SESSION_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const AI_LEVELS = new Set(["easy", "medium", "hard", "extreme", "impossible"]);
const CAMPING = new Set(["goalFull", "strict", "noReturn"]);
const FIRST_DIRS = new Set(["forward", "forwardOrDiagonal", "any"]);
const CHAIN_DIRS = new Set(["same", "any"]);

export async function ensureArchive(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS schlep_archive_games (
        id TEXT PRIMARY KEY,
        code_hash TEXT,
        source TEXT NOT NULL,
        mode TEXT NOT NULL,
        rules_json TEXT NOT NULL,
        board_width INTEGER NOT NULL,
        board_length INTEGER NOT NULL,
        engine_version TEXT NOT NULL,
        rules_version TEXT NOT NULL,
        near_kind TEXT NOT NULL,
        far_kind TEXT NOT NULL,
        near_ai TEXT,
        far_ai TEXT,
        first_player INTEGER NOT NULL,
        status TEXT NOT NULL,
        result TEXT,
        started_at TEXT NOT NULL,
        ended_at TEXT,
        updated_at TEXT NOT NULL
      )`,
    )
    .run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS schlep_archive_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        game_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        kind TEXT NOT NULL,
        ply INTEGER,
        actor INTEGER,
        ai TEXT,
        move_json TEXT,
        client_at TEXT,
        recorded_at TEXT NOT NULL,
        UNIQUE(game_id, seq)
      )`,
    )
    .run();
  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_schlep_archive_events_game
       ON schlep_archive_events(game_id, seq)`,
    )
    .run();
  await ensureColumn(db, "schlep_games", "archive_id", "TEXT");
  await ensureColumn(db, "schlep_archive_games", "start_xs_json", "TEXT");
}

async function ensureColumn(db, table, column, ddl) {
  const info = await db.prepare(`PRAGMA table_info(${table})`).all();
  const rows = info.results || [];
  if (rows.some((row) => row.name === column)) return;
  await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`).run();
}

export async function codeHash(code) {
  const data = new TextEncoder().encode(`schlep-code:${code}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function nowIso() {
  return new Date().toISOString();
}

export async function openFriendArchive(db, { code, rules, firstPlayer }) {
  const id = crypto.randomUUID();
  const normalized = normalizeRules(rules || {});
  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO schlep_archive_games (
        id, code_hash, source, mode, rules_json, board_width, board_length,
        engine_version, rules_version, near_kind, far_kind, near_ai, far_ai,
        first_player, status, result, started_at, ended_at, updated_at
      ) VALUES (?, ?, 'server', 'friend', ?, ?, ?, ?, ?, 'human', 'human', NULL, NULL, ?, 'in_progress', NULL, ?, NULL, ?)`,
    )
    .bind(
      id,
      await codeHash(code),
      JSON.stringify(normalized),
      normalized.width,
      normalized.length,
      ENGINE_VERSION,
      RULES_VERSION,
      firstPlayer === 1 ? 1 : 0,
      now,
      now,
    )
    .run();
  return id;
}

async function nextSeq(db, gameId) {
  const row = await db
    .prepare("SELECT MAX(seq) AS seq FROM schlep_archive_events WHERE game_id = ?")
    .bind(gameId)
    .first();
  return (row?.seq || 0) + 1;
}

async function appendEvent(db, gameId, event) {
  const seq = await nextSeq(db, gameId);
  await db
    .prepare(
      `INSERT INTO schlep_archive_events
        (game_id, seq, kind, ply, actor, ai, move_json, client_at, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      gameId,
      seq,
      event.kind,
      event.ply ?? null,
      event.actor ?? null,
      event.ai ?? null,
      event.move ? JSON.stringify(event.move) : null,
      event.clientAt ?? null,
      nowIso(),
    )
    .run();
}

async function setArchiveStatus(db, gameId, status, result) {
  const now = nowIso();
  await db
    .prepare(
      `UPDATE schlep_archive_games
       SET status = ?, result = ?, ended_at = CASE WHEN ? = 'in_progress' THEN NULL ELSE ? END, updated_at = ?
       WHERE id = ?`,
    )
    .bind(status, result, status, now, now, gameId)
    .run();
}

export async function recordFriendMove(db, archiveId, { move, actor, ply, winner }) {
  if (!archiveId) return;
  await appendEvent(db, archiveId, { kind: "move", move, actor, ply });
  if (winner != null) await setArchiveStatus(db, archiveId, "finished", String(winner));
  else {
    await db
      .prepare("UPDATE schlep_archive_games SET updated_at = ? WHERE id = ?")
      .bind(nowIso(), archiveId)
      .run();
  }
}

export async function recordFriendSetup(db, archiveId, event) {
  if (!archiveId) return;
  await appendEvent(db, archiveId, {
    kind: event.kind,
    actor: event.actor,
    ply: event.ply,
    move: event.kind === "place"
      ? { pieceId: event.pieceId, x: event.x }
      : { player: event.player },
  });
  await db
    .prepare("UPDATE schlep_archive_games SET updated_at = ? WHERE id = ?")
    .bind(nowIso(), archiveId)
    .run();
}

export async function recordFriendStartXs(db, archiveId, startXs) {
  if (!archiveId || !startXs) return;
  // Opening start files stay put. Tiebreaker setup finishes later and must not replace them.
  await db
    .prepare("UPDATE schlep_archive_games SET start_xs_json = ?, updated_at = ? WHERE id = ? AND start_xs_json IS NULL")
    .bind(JSON.stringify(startXs), nowIso(), archiveId)
    .run();
}

export async function recordFriendEndChain(db, archiveId, { actor, ply, winner }) {
  if (!archiveId) return;
  await appendEvent(db, archiveId, { kind: "end-chain", actor, ply });
  if (winner != null) await setArchiveStatus(db, archiveId, "finished", String(winner));
}

export async function abandonFriendArchive(db, archiveId) {
  if (!archiveId) return;
  const row = await db.prepare("SELECT status FROM schlep_archive_games WHERE id = ?").bind(archiveId).first();
  if (!row || row.status !== "in_progress") return;
  await appendEvent(db, archiveId, { kind: "abandon" });
  await setArchiveStatus(db, archiveId, "abandoned", null);
}

export async function reopenFriendArchive(db, archiveId) {
  if (!archiveId) return;
  const row = await db.prepare("SELECT status FROM schlep_archive_games WHERE id = ?").bind(archiveId).first();
  if (!row || row.status !== "abandoned") return;
  await setArchiveStatus(db, archiveId, "in_progress", null);
}

function bad(message) {
  throw Object.assign(new Error(message), { status: 400 });
}

function cleanRules(input) {
  if (!input || typeof input !== "object") bad("Rules are required.");
  const rules = normalizeRules(input);
  if (!CAMPING.has(rules.camping)) bad("Unknown camping rule.");
  if (!FIRST_DIRS.has(rules.firstMoveDirs)) bad("Unknown first-move directions.");
  if (!CHAIN_DIRS.has(rules.chainDirs)) bad("Unknown chain directions.");
  for (const key of ["twoSquareFirstMove", "chainJumps", "equalTurns"]) {
    if (typeof rules[key] !== "boolean") bad("Rules flags must be true or false.");
  }
  return rules;
}

function cleanSide(input, label) {
  const kind = input?.kind === "computer" ? "computer" : input?.kind === "human" ? "human" : null;
  if (!kind) bad(`${label} must be human or computer.`);
  if (kind === "human") return { kind, ai: null };
  if (!AI_LEVELS.has(input.ai)) bad(`${label} computer level is invalid.`);
  return { kind, ai: input.ai };
}

function cleanStartXs(input) {
  if (input == null) return null;
  if (!input || typeof input !== "object") bad("Start positions are invalid.");
  const side = (owner) => {
    const raw = input[owner] ?? input[String(owner)];
    if (!Array.isArray(raw) || raw.length > 16) bad("Start positions must list every piece.");
    return raw.map((value) => {
      if (!Number.isInteger(value)) bad("Start squares must be integers.");
      return value;
    });
  };
  return { 0: side(0), 1: side(1) };
}

function replayArchive(rules, firstPlayer, events, startXs) {
  // Opening start files already include the first setup. Drop that opening
  // prefix, and keep place and ready events that follow the race, including
  // the tiebreaker. Records with no start files still replay every event.
  if (!startXs) return replayEvents(rules, firstPlayer, events, null);
  let raceStarted = false;
  const kept = [];
  for (const event of events) {
    if (!raceStarted && (event.kind === "place" || event.kind === "ready")) continue;
    if (event.kind === "move" || event.kind === "end-chain" || event.kind === "undo") raceStarted = true;
    kept.push(event);
  }
  return replayEvents(rules, firstPlayer, kept, startXs);
}

function cleanMove(move) {
  if (!move || typeof move !== "object") bad("Move is required.");
  const kind = move.kind;
  if (kind !== "step" && kind !== "double" && kind !== "jump") bad("Unknown move kind.");
  const fields = ["pieceId", "fromX", "fromY", "toX", "toY"];
  const cleaned = { kind };
  for (const field of fields) {
    if (!Number.isInteger(move[field])) bad("Move coordinates must be integers.");
    cleaned[field] = move[field];
  }
  if (kind === "jump") {
    if (!Number.isInteger(move.overX) || !Number.isInteger(move.overY)) bad("Jump needs the square that was jumped.");
    cleaned.overX = move.overX;
    cleaned.overY = move.overY;
  }
  return cleaned;
}

function cleanClientAt(value) {
  if (typeof value !== "string" || value.length > 40) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return null;
  return new Date(time).toISOString();
}

export function assertRecordBodySize(text) {
  if (text.length > MAX_BODY_CHARS) bad("Game record is too large.");
}

export async function ingestClientReport(db, body) {
  const sessionId = String(body?.sessionId || "");
  if (!SESSION_RE.test(sessionId)) bad("Session id is invalid.");
  const status = body.status;
  if (status !== "in_progress" && status !== "finished" && status !== "abandoned") {
    bad("Unknown game status.");
  }
  const incoming = Array.isArray(body.events) ? body.events : null;
  if (!incoming) bad("Events must be a list.");
  if (incoming.length > 40) bad("Too many events in one request.");

  let game = await db.prepare("SELECT * FROM schlep_archive_games WHERE id = ?").bind(sessionId).first();
  let pendingRules = null;
  let pendingNear = null;
  let pendingFar = null;
  let pendingFirst = null;
  let pendingStartXs = null;
  if (!game) {
    if (status === "abandoned" && incoming.length === 0 && !body.rules) {
      return { id: sessionId, accepted: 0 };
    }
    if (body.engineVersion !== ENGINE_VERSION || body.rulesVersion !== RULES_VERSION) {
      bad("Engine or rules version is not supported.");
    }
    pendingRules = cleanRules(body.rules);
    pendingNear = cleanSide(body.near, "Near");
    pendingFar = cleanSide(body.far, "Far");
    pendingFirst = body.firstPlayer === 1 ? 1 : body.firstPlayer === 0 ? 0 : null;
    if (pendingFirst == null) bad("First player must be Near or Far.");
    pendingStartXs = cleanStartXs(body.startXs);
    try {
      createGame(pendingRules, pendingFirst, pendingStartXs ? { startXs: pendingStartXs } : {});
    } catch {
      bad("Start positions are invalid.");
    }
    game = {
      id: sessionId,
      source: "client-reported",
      status: "in_progress",
      rules_json: JSON.stringify(pendingRules),
      first_player: pendingFirst,
      start_xs_json: pendingStartXs ? JSON.stringify(pendingStartXs) : null,
      near_kind: pendingNear.kind,
      far_kind: pendingFar.kind,
      near_ai: pendingNear.ai,
      far_ai: pendingFar.ai,
    };
  }

  if (game.source !== "client-reported") bad("That session cannot be updated from the browser.");

  const stored = game.id && !pendingRules
    ? await db
        .prepare("SELECT seq, kind, actor, move_json FROM schlep_archive_events WHERE game_id = ? AND kind != 'abandon' ORDER BY seq")
        .bind(sessionId)
        .all()
    : { results: [] };
  const prior = (stored.results || []).map((row) => {
    const payload = row.move_json ? JSON.parse(row.move_json) : undefined;
    if (row.kind === "place") {
      return { kind: "place", pieceId: payload?.pieceId, x: payload?.x };
    }
    if (row.kind === "ready") {
      return { kind: "ready", player: payload?.player === 1 ? 1 : 0 };
    }
    return {
      kind: row.kind,
      move: payload,
    };
  });
  const startXs = cleanStartXs(body.startXs) || (game.start_xs_json ? JSON.parse(game.start_xs_json) : null);
  if (prior.length + incoming.length > MAX_EVENTS) bad("Game record has too many events.");

  let expected = prior.length + 1;
  const replay = prior.map((event) => {
    if (event.kind === "move") return { kind: "move", move: event.move };
    if (event.kind === "place") return { kind: "place", pieceId: event.pieceId, x: event.x };
    if (event.kind === "ready") return { kind: "ready", player: event.player };
    return { kind: event.kind };
  });
  const prepared = [];
  for (const raw of incoming) {
    if (Number.isInteger(raw?.seq) && raw.seq < expected) continue;
    if (!Number.isInteger(raw?.seq) || raw.seq !== expected) bad("Events must arrive in order.");
    const clientAt = cleanClientAt(raw.clientAt);
    if (raw.kind === "move") {
      const move = cleanMove(raw.move);
      const actor = raw.actor === 1 ? 1 : raw.actor === 0 ? 0 : null;
      if (actor == null) bad("Move actor must be Near or Far.");
      const ai = raw.ai == null ? null : AI_LEVELS.has(raw.ai) ? raw.ai : null;
      if (raw.ai != null && ai == null) bad("Move computer level is invalid.");
      replay.push({ kind: "move", move });
      let state;
      try {
        state = replayArchive(JSON.parse(game.rules_json), game.first_player, replay, startXs);
      } catch {
        bad("Recorded move is illegal.");
      }
      prepared.push({ kind: "move", move, actor, ai, ply: state.ply, clientAt });
    } else if (raw.kind === "end-chain") {
      replay.push({ kind: "end-chain" });
      let state;
      try {
        state = replayArchive(JSON.parse(game.rules_json), game.first_player, replay, startXs);
      } catch {
        bad("Recorded chain end is illegal.");
      }
      prepared.push({ kind: "end-chain", ply: state.ply, clientAt });
    } else if (raw.kind === "undo") {
      replay.push({ kind: "undo" });
      let state;
      try {
        state = replayArchive(JSON.parse(game.rules_json), game.first_player, replay, startXs);
      } catch {
        bad("Recorded undo is illegal.");
      }
      prepared.push({ kind: "undo", ply: state.ply, clientAt });
    } else if (raw.kind === "place") {
      if (!Number.isInteger(raw.pieceId) || !Number.isInteger(raw.x)) bad("Setup placement is invalid.");
      const actor = raw.actor === 1 ? 1 : raw.actor === 0 ? 0 : null;
      if (actor == null) bad("Setup actor must be Near or Far.");
      replay.push({ kind: "place", pieceId: raw.pieceId, x: raw.x });
      let state;
      try {
        state = replayArchive(JSON.parse(game.rules_json), game.first_player, replay, startXs);
      } catch {
        bad("Recorded setup placement is illegal.");
      }
      prepared.push({ kind: "place", move: { pieceId: raw.pieceId, x: raw.x }, actor, ply: state.ply, clientAt });
    } else if (raw.kind === "ready") {
      const player = raw.player === 1 || raw.actor === 1 ? 1 : raw.player === 0 || raw.actor === 0 ? 0 : null;
      if (player == null) bad("Setup ready player must be Near or Far.");
      replay.push({ kind: "ready", player });
      let state;
      try {
        state = replayArchive(JSON.parse(game.rules_json), game.first_player, replay, startXs);
      } catch {
        bad("Recorded setup ready is illegal.");
      }
      prepared.push({ kind: "ready", move: { player }, actor: player, ply: state.ply, clientAt });
    } else {
      bad("Unknown event kind.");
    }
    expected += 1;
  }

  if (game.source === "client-reported" && game.status !== "in_progress" && prepared.length > 0) {
    bad("That game is already closed.");
  }
  if (game.source === "client-reported" && game.status !== "in_progress" && status === "in_progress") {
    return { id: sessionId, accepted: 0 };
  }

  let finalState = null;
  if (status === "finished" || status === "abandoned") {
    try {
      finalState = replayArchive(JSON.parse(game.rules_json), game.first_player, replay, startXs);
    } catch {
      bad("Game record could not be replayed.");
    }
    if (status === "finished" && finalState.winner == null) bad("Finished game has no result.");
    if (status === "abandoned" && finalState.winner != null) bad("A finished game cannot be marked abandoned.");
  }

  if (pendingRules) {
    const now = nowIso();
    await db
      .prepare(
        `INSERT INTO schlep_archive_games (
          id, code_hash, source, mode, rules_json, board_width, board_length,
          engine_version, rules_version, near_kind, far_kind, near_ai, far_ai,
          first_player, status, result, started_at, ended_at, updated_at, start_xs_json
        ) VALUES (?, NULL, 'client-reported', 'computer', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_progress', NULL, ?, NULL, ?, ?)`,
      )
      .bind(
        sessionId,
        JSON.stringify(pendingRules),
        pendingRules.width,
        pendingRules.length,
        ENGINE_VERSION,
        RULES_VERSION,
        pendingNear.kind,
        pendingFar.kind,
        pendingNear.ai,
        pendingFar.ai,
        pendingFirst,
        now,
        now,
        pendingStartXs ? JSON.stringify(pendingStartXs) : null,
      )
      .run();
  } else if (startXs) {
    await recordFriendStartXs(db, sessionId, startXs);
  }
  if (!pendingRules && (body.near || body.far)) {
    const near = body.near ? cleanSide(body.near, "Near") : { kind: game.near_kind, ai: game.near_ai };
    const far = body.far ? cleanSide(body.far, "Far") : { kind: game.far_kind, ai: game.far_ai };
    await db
      .prepare("UPDATE schlep_archive_games SET near_kind = ?, far_kind = ?, near_ai = ?, far_ai = ?, updated_at = ? WHERE id = ?")
      .bind(near.kind, far.kind, near.ai, far.ai, nowIso(), sessionId)
      .run();
  }

  for (const event of prepared) {
    await appendEvent(db, sessionId, event);
  }

  if (status === "finished") {
    await setArchiveStatus(db, sessionId, "finished", String(finalState.winner));
  } else if (status === "abandoned") {
    await appendEvent(db, sessionId, { kind: "abandon" });
    await setArchiveStatus(db, sessionId, "abandoned", null);
  }

  return { id: sessionId, accepted: prepared.length };
}

export async function exportArchive(db, { limit, offset }) {
  const cap = Math.max(1, Math.min(500, Number(limit) || 200));
  const skip = Math.max(0, Number(offset) || 0);
  const games = await db
    .prepare("SELECT * FROM schlep_archive_games ORDER BY started_at, id LIMIT ? OFFSET ?")
    .bind(cap, skip)
    .all();
  const rows = games.results || [];
  const payload = [];
  for (const game of rows) {
    const events = await db
      .prepare(
        `SELECT seq, kind, ply, actor, ai, move_json, client_at, recorded_at
         FROM schlep_archive_events WHERE game_id = ? ORDER BY seq`,
      )
      .bind(game.id)
      .all();
    payload.push({
      id: game.id,
      codeHash: game.code_hash,
      source: game.source,
      mode: game.mode,
      rules: JSON.parse(game.rules_json),
      boardWidth: game.board_width,
      boardLength: game.board_length,
      engineVersion: game.engine_version,
      rulesVersion: game.rules_version,
      near: { kind: game.near_kind, ai: game.near_ai },
      far: { kind: game.far_kind, ai: game.far_ai },
      firstPlayer: game.first_player,
      startXs: game.start_xs_json ? JSON.parse(game.start_xs_json) : null,
      status: game.status,
      result: game.result,
      startedAt: game.started_at,
      endedAt: game.ended_at,
      updatedAt: game.updated_at,
      events: (events.results || []).map((event) => ({
        seq: event.seq,
        kind: event.kind,
        ply: event.ply,
        actor: event.actor,
        ai: event.ai,
        move: event.move_json ? JSON.parse(event.move_json) : null,
        clientAt: event.client_at,
        recordedAt: event.recorded_at,
      })),
    });
  }
  return { games: payload, limit: cap, offset: skip };
}
