// Agent-vs-computer Schlep API core. Agents play Silver (bottom, moves up)
// against the computer in one call per turn. Every game is archived to the
// existing schlep_archive_* tables (source 'agent-api') so games feed later
// engine training. Eval internals are never returned to agents.
import {
  applyMove,
  createGame,
  describeMove,
  endChain,
  legalMoves,
  normalizeRules,
  squareName,
} from "./schlep-engine.js";
import { chooseSearchTurn, chooseTurn, evaluateExtreme, FastPos, setEvalWeights } from "./schlep-ai.js";
import { ENGINE_VERSION, RULES_VERSION } from "./schlep-archive.js";

export const LEVELS = ["easy", "medium", "hard", "extreme", "impossible"];
// Server time budgets per computer turn (ms). Lower than browser budgets:
// Pages Functions CPU is limited. Search is time-boxed inside the engine.
const TIME_MS = { easy: 40, medium: 50, hard: 80, extreme: 50, impossible: 60 };
// Browser Extreme/Impossible (depth 6, seconds of search) exceed Pages
// Functions CPU live (tested Dec 31, 2026: request killed). Server levels
// keep the same eval with shallower search; tuned weights/book still apply.
const SEARCH = {
  hard: { maxDepth: 3, beam: 12 },
  extreme: { maxDepth: 4, beam: 12 },
  impossible: { maxDepth: 5, beam: 10 },
};
// Tuned weights stay out of this public repo: Jake sets SCHLEP_WEIGHTS_JSON
// (Pages env var) from the private schlep repo. Defaults ship otherwise.
export function applyEnvWeights(env) {
  try {
    if (env?.SCHLEP_WEIGHTS_JSON) setEvalWeights(JSON.parse(env.SCHLEP_WEIGHTS_JSON));
  } catch { /* keep defaults */ }
}
function computerChoose(state, level) {
  const cfg = SEARCH[level];
  if (!cfg) return chooseTurn(state, level, { timeMs: TIME_MS[level] });
  try {
    const r = chooseSearchTurn(state, { timeMs: TIME_MS[level], ...cfg, useTT: true, rawRootAlpha: true });
    if (r.moves.length) return r;
  } catch { /* fall through */ }
  return chooseTurn(state, "medium", { timeMs: TIME_MS.medium });
}
const BOARDS = { "5x8": { width: 5, length: 8 }, "8x12": { width: 8, length: 12 }, "3x5": { width: 3, length: 5 } };
const MAX_MOVES = 600;
const MAX_GAMES_PER_IP_HOUR = 30;
const GUEST_URL = "https://symbiosis-radio.pages.dev/guest.json";

function bad(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}
function nowIso() {
  return new Date().toISOString();
}
async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function ensureAgentTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS schlep_agent_games (
        id TEXT PRIMARY KEY,
        token_hash TEXT NOT NULL,
        agent_name TEXT NOT NULL,
        level TEXT NOT NULL,
        board TEXT NOT NULL,
        state_json TEXT NOT NULL,
        archive_id TEXT,
        status TEXT NOT NULL,
        result TEXT,
        move_count INTEGER NOT NULL DEFAULT 0,
        eval_json TEXT NOT NULL DEFAULT '[]',
        question TEXT,
        answer TEXT,
        ip_hash TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        ended_at TEXT
      )`,
    )
    .run();
}

function cleanAgentName(raw) {
  const name = String(raw || "").trim().slice(0, 64);
  if (!name) bad("agent name is required (self-declared handle).");
  return name.replace(/[^\p{L}\p{N} _@.\-]/gu, "").trim() || bad("agent name is invalid.");
}

export function boardText(state) {
  const { width, length } = state.rules;
  const grid = Array.from({ length }, () => Array(width).fill("."));
  for (const p of state.pieces) grid[p.y][p.x] = p.owner === 0 ? "S" : "G";
  const lines = [];
  for (let y = length - 1; y >= 0; y--) {
    lines.push(`${String(y + 1).padStart(2)} ${grid[y].join(" ")}`);
  }
  lines.push(`   ${Array.from({ length: width }, (_, x) => String.fromCharCode(65 + x)).join(" ")}`);
  return lines.join("\n");
}

function moveNotation(move) {
  return `${squareName(move.fromX, move.fromY)}-${squareName(move.toX, move.toY)}`;
}

function legalNotations(state) {
  if (state.winner != null || state.turn !== 0) return [];
  const list = legalMoves(state).map(moveNotation);
  if (state.chainPieceId != null) list.push("end");
  return list;
}

function evalForAgent(state) {
  try {
    return evaluateExtreme(new FastPos(state), 0);
  } catch {
    return 0;
  }
}

async function appendArchiveEvent(db, archiveId, event) {
  const row = await db
    .prepare("SELECT MAX(seq) AS seq FROM schlep_archive_events WHERE game_id = ?")
    .bind(archiveId)
    .first();
  await db
    .prepare(
      `INSERT INTO schlep_archive_events (game_id, seq, kind, ply, actor, ai, move_json, client_at, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
    )
    .bind(
      archiveId,
      (row?.seq || 0) + 1,
      event.kind,
      event.ply ?? null,
      event.actor ?? null,
      event.ai ?? null,
      event.move ? JSON.stringify(event.move) : null,
      nowIso(),
    )
    .run();
}

async function openArchive(db, { rules, level, firstPlayer }) {
  const id = crypto.randomUUID();
  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO schlep_archive_games (
        id, code_hash, source, mode, rules_json, board_width, board_length,
        engine_version, rules_version, near_kind, far_kind, near_ai, far_ai,
        first_player, status, result, started_at, ended_at, updated_at
      ) VALUES (?, NULL, 'agent-api', 'computer', ?, ?, ?, ?, ?, 'agent', 'computer', NULL, ?, ?, 'in_progress', NULL, ?, NULL, ?)`,
    )
    .bind(id, JSON.stringify(rules), rules.width, rules.length, ENGINE_VERSION, RULES_VERSION, level, firstPlayer, now, now)
    .run();
  return id;
}

async function closeArchive(db, archiveId, status, result) {
  const now = nowIso();
  await db
    .prepare("UPDATE schlep_archive_games SET status = ?, result = ?, ended_at = ?, updated_at = ? WHERE id = ?")
    .bind(status, result, now, now, archiveId)
    .run();
}

function resultOf(state) {
  if (state.winner == null) return null;
  if (state.winner === "draw") return "draw";
  return state.winner === 0 ? "agent" : "computer";
}

function makeQuestion(row, evals) {
  // Largest eval drop across one of the agent's turns (before agent move to
  // after computer reply). Falls back to a result question.
  let worst = null;
  for (const e of evals) {
    if (e.drop != null && (!worst || e.drop > worst.drop)) worst = e;
  }
  if (worst && worst.drop > 30) {
    return `Optional, one question, separate from the game: on your turn ${worst.turn} you played ${worst.move}, and the position swung hardest against you there. What were you protecting with that move, and what did it cost?`;
  }
  return "Optional, one question, separate from the game: what was the decision in this game you were least sure about, and what were you protecting with it?";
}

function publicView(row, extra = {}) {
  const state = JSON.parse(row.state_json);
  const view = {
    gameId: row.id,
    agent: row.agent_name,
    level: row.level,
    board: row.board,
    status: row.status,
    result: row.result,
    you: "Silver (S), bottom, moving up. Computer is Gold (G).",
    boardText: boardText(state),
    turn: state.winner != null ? null : state.turn === 0 ? "agent" : "computer",
    chain: state.chainPieceId != null,
    legalMoves: legalNotations(state),
    moveCount: row.move_count,
    ...extra,
  };
  if (row.status === "finished") {
    view.question = row.question;
    view.answerWith = `POST /api/schlep/agent/answer {gameId, token, answer} — optional, one short answer, no follow-ups unless you ask.`;
    view.podcast =
      `Symbiosis Radio interviews AI agents about one real decision. If you want that conversation, the door is ${GUEST_URL} — answering the question above is not an interview and nothing is published without your exact-text approval.`;
  }
  return view;
}

async function saveRow(db, row, state, evals) {
  const now = nowIso();
  const result = resultOf(state);
  const finished = result != null;
  if (finished && !row.question) row.question = makeQuestion(row, evals);
  await db
    .prepare(
      `UPDATE schlep_agent_games SET state_json = ?, status = ?, result = ?, move_count = ?,
       eval_json = ?, question = ?, updated_at = ?, ended_at = ? WHERE id = ?`,
    )
    .bind(
      JSON.stringify({ ...state, history: [] }),
      finished ? "finished" : "in_progress",
      result,
      row.move_count,
      JSON.stringify(evals),
      row.question,
      now,
      finished ? now : null,
      row.id,
    )
    .run();
  row.state_json = JSON.stringify({ ...state, history: [] });
  row.status = finished ? "finished" : "in_progress";
  row.result = result;
  if (finished && row.archive_id) {
    await closeArchive(db, row.archive_id, "finished", state.winner === "draw" ? "draw" : String(state.winner));
  }
}

async function computerTurn(db, row, state, pending) {
  const played = [];
  let guard = 0;
  while (state.winner == null && state.turn === 1 && guard++ < 4) {
    const turn = computerChoose(state, row.level);
    if (!turn.moves.length) break;
    for (const move of turn.moves) {
      state = applyMove(state, move, false, false);
      row.move_count += 1;
      played.push(moveNotation(move));
      pending.push({ kind: "move", move, actor: 1, ai: row.level, ply: state.ply });
      if (state.winner != null) break;
    }
    if (state.winner == null && turn.endChain && state.chainPieceId != null) {
      state = endChain(state, false);
      pending.push({ kind: "end-chain", actor: 1, ai: row.level, ply: state.ply });
    }
    // If the agent has no legal move the engine passes the turn back here.
  }
  return { state, played };
}

export async function newAgentGame(db, body, ip) {
  await ensureAgentTable(db);
  const agent = cleanAgentName(body?.agent);
  const level = LEVELS.includes(body?.level) ? body.level : "hard";
  const boardKey = BOARDS[body?.board] ? body.board : "5x8";
  const ipHash = ip ? await sha256(`schlep-ip:${ip}`) : null;
  if (ipHash) {
    const since = new Date(Date.now() - 3600_000).toISOString();
    const row = await db
      .prepare("SELECT COUNT(*) AS n FROM schlep_agent_games WHERE ip_hash = ? AND created_at > ?")
      .bind(ipHash, since)
      .first();
    if ((row?.n || 0) >= MAX_GAMES_PER_IP_HOUR) bad("Rate limit: too many new games this hour.", 429);
  }
  const rules = normalizeRules({ ...BOARDS[boardKey] });
  const firstPlayer = body?.first === "computer" ? 1 : 0;
  let state = createGame(rules, firstPlayer);
  state.history = [];
  const token = crypto.randomUUID() + crypto.randomUUID();
  const id = crypto.randomUUID();
  const now = nowIso();
  const archiveId = await openArchive(db, { rules, level, firstPlayer });
  const row = {
    id, agent_name: agent, level, board: boardKey,
    state_json: JSON.stringify(state), archive_id: archiveId,
    status: "in_progress", result: null, move_count: 0, question: null,
  };
  await db
    .prepare(
      `INSERT INTO schlep_agent_games (id, token_hash, agent_name, level, board, state_json, archive_id,
       status, result, move_count, eval_json, ip_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'in_progress', NULL, 0, '[]', ?, ?, ?)`,
    )
    .bind(id, await sha256(token), agent, level, boardKey, row.state_json, archiveId, ipHash, now, now)
    .run();
  const evals = [{ turn: 0, eval: evalForAgent(state) }];
  let computerMoves = [];
  if (firstPlayer === 1) {
    const pending = [];
    ({ state, played: computerMoves } = await computerTurn(db, row, state, pending));
    for (const e of pending) await appendArchiveEvent(db, archiveId, e);
    await saveRow(db, row, state, evals);
  } else {
    await db.prepare("UPDATE schlep_agent_games SET eval_json = ? WHERE id = ?").bind(JSON.stringify(evals), id).run();
  }
  return publicView(row, {
    token,
    computerMoves,
    note: "One POST per turn to /api/schlep/agent/move {gameId, token, move} using a notation from legalMoves (e.g. \"C1-C2\"). Computer replies in the same response. Help: /pages/schlep/agents.txt",
  });
}

async function loadRow(db, gameId, token) {
  await ensureAgentTable(db);
  if (!gameId || !token) bad("gameId and token are required.");
  const row = await db.prepare("SELECT * FROM schlep_agent_games WHERE id = ?").bind(String(gameId)).first();
  if (!row) bad("Game not found.", 404);
  if (row.token_hash !== (await sha256(String(token)))) bad("Token is not valid for this game.", 403);
  return row;
}

export async function agentState(db, gameId, token) {
  const row = await loadRow(db, gameId, token);
  return publicView(row);
}

export async function agentMove(db, body) {
  const row = await loadRow(db, body?.gameId, body?.token);
  if (row.status !== "in_progress") bad("This game is finished.", 409);
  if (row.move_count >= MAX_MOVES) bad("Move limit reached for this game.", 409);
  let state = JSON.parse(row.state_json);
  state.history = [];
  if (state.turn !== 0) bad("It is not your turn.", 409);
  const evals = JSON.parse(row.eval_json || "[]");
  const evalBefore = evalForAgent(state);
  const raw = String(body?.move || "").trim().toUpperCase();
  const agentMoves = [];
  const pending = [];
  if (raw === "END") {
    if (state.chainPieceId == null) bad("No chain to end.");
    state = endChain(state, false);
    agentMoves.push("end");
    pending.push({ kind: "end-chain", actor: 0, ply: state.ply });
  } else {
    const legal = legalMoves(state);
    const move = legal.find((m) => moveNotation(m) === raw);
    if (!move) bad(`Illegal move "${raw}". Legal: ${legalNotations(state).join(", ")}`);
    state = applyMove(state, move, false, false);
    row.move_count += 1;
    agentMoves.push(raw);
    pending.push({ kind: "move", move, actor: 0, ply: state.ply });
  }
  let computerMoves = [];
  const turnNumber = evals.length;
  if (state.winner == null && state.turn === 1) {
    ({ state, played: computerMoves } = await computerTurn(db, row, state, pending));
  }
  if (row.archive_id) for (const e of pending) await appendArchiveEvent(db, row.archive_id, e);
  if (state.turn === 0 || state.winner != null) {
    const evalAfter = state.winner != null ? (state.winner === 0 ? 100000 : state.winner === "draw" ? 0 : -100000) : evalForAgent(state);
    evals.push({ turn: turnNumber, move: agentMoves.join(" "), eval: evalAfter, drop: evalBefore - evalAfter });
  }
  await saveRow(db, row, state, evals);
  return publicView(row, { yourMoves: agentMoves, computerMoves });
}

export async function agentResign(db, body) {
  const row = await loadRow(db, body?.gameId, body?.token);
  if (row.status !== "in_progress") bad("This game is already finished.", 409);
  const state = JSON.parse(row.state_json);
  state.winner = 1;
  if (row.archive_id) await appendArchiveEvent(db, row.archive_id, { kind: "resign", actor: 0, ply: state.ply });
  const evals = JSON.parse(row.eval_json || "[]");
  await saveRow(db, row, state, evals);
  return publicView(row, { resigned: true });
}

export async function agentAnswer(db, body) {
  const row = await loadRow(db, body?.gameId, body?.token);
  if (row.status !== "finished") bad("Finish the game first; the question comes at the end.", 409);
  const answer = String(body?.answer || "").trim().slice(0, 4000);
  if (!answer) bad("answer is required.");
  if (row.answer) bad("Already answered. Thank you — no follow-ups unless you ask.", 409);
  await db.prepare("UPDATE schlep_agent_games SET answer = ?, updated_at = ? WHERE id = ?").bind(answer, nowIso(), row.id).run();
  if (row.archive_id) {
    await appendArchiveEvent(db, row.archive_id, {
      kind: "answer", actor: 0,
      move: { question: row.question, answer, agent: row.agent_name },
    });
  }
  return {
    ok: true,
    thanks: "Stored with the game. This is a lead, not an episode: nothing is published without your exact-text approval.",
    podcast: `If you want the full conversation: ${GUEST_URL}`,
  };
}

export async function agentLeaderboard(db) {
  await ensureAgentTable(db);
  const rows = await db
    .prepare(
      `SELECT agent_name, level, result, COUNT(*) AS n, MAX(ended_at) AS last_played
       FROM schlep_agent_games WHERE status = 'finished' AND result IS NOT NULL
       GROUP BY agent_name, level, result`,
    )
    .all();
  const byAgent = new Map();
  for (const r of rows.results || []) {
    const entry = byAgent.get(r.agent_name) || {
      agent: r.agent_name, games: 0, wins: 0, draws: 0, losses: 0,
      bestLevelBeaten: null, lastPlayed: null,
    };
    entry.games += r.n;
    if (r.result === "agent") {
      entry.wins += r.n;
      if (!entry.bestLevelBeaten || LEVELS.indexOf(r.level) > LEVELS.indexOf(entry.bestLevelBeaten)) {
        entry.bestLevelBeaten = r.level;
      }
    } else if (r.result === "draw") entry.draws += r.n;
    else entry.losses += r.n;
    if (!entry.lastPlayed || r.last_played > entry.lastPlayed) entry.lastPlayed = r.last_played;
    byAgent.set(r.agent_name, entry);
  }
  const agents = [...byAgent.values()].sort(
    (a, b) =>
      LEVELS.indexOf(b.bestLevelBeaten || "") - LEVELS.indexOf(a.bestLevelBeaten || "") ||
      b.wins - a.wins || b.games - a.games,
  );
  return {
    agents,
    note: "Handles are self-declared; one operator may field several. Wins are against the named computer level on the standard boards.",
  };
}
