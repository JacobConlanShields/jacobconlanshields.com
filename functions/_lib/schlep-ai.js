// src/engine/types.ts
var DEFAULT_RULES = {
  width: 8,
  length: 12,
  pieceCount: null,
  twoSquareFirstMove: false,
  firstMoveDirs: "forward",
  camping: "goalFull",
  chainJumps: true,
  chainDirs: "same",
  equalTurns: true,
  playerCount: 2,
  fourFinish: "opposite"
};
var OPENING_RULES = {
  ...DEFAULT_RULES,
  width: 5,
  length: 8
};
var DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1]
];

// src/engine/game.ts
function cloneRules(rules) {
  return { ...rules };
}
function isFourPlayer(rules) {
  return rules.playerCount === 4;
}
function resolvedPieceCount(rules) {
  if (isFourPlayer(rules)) return 10;
  const raw = rules.pieceCount ?? rules.width;
  return Math.max(1, Math.min(rules.width, Math.floor(raw)));
}
function usesCustomPieces(rules) {
  return !isFourPlayer(rules) && rules.pieceCount != null;
}
function inSetup(state) {
  return state.setup === true;
}
function homeRow(player, rules) {
  if (isFourPlayer(rules)) {
    if (player === 0) return 0;
    if (player === 2) return rules.length - 1;
    return -1;
  }
  return player === 0 ? 0 : rules.length - 1;
}
function goalRow(player, rules) {
  if (isFourPlayer(rules)) {
    if (player === 0) return rules.length - 1;
    if (player === 2) return 0;
    return -1;
  }
  return player === 0 ? rules.length - 1 : 0;
}
function forwardDelta(player) {
  if (player === 2) return -1;
  return player === 0 ? 1 : -1;
}
function forwardVector(player, rules) {
  if (!isFourPlayer(rules)) return [0, forwardDelta(player)];
  if (player === 0) return [0, 1];
  if (player === 1) return [1, 0];
  if (player === 2) return [0, -1];
  return [-1, 0];
}
function inBounds(x, y, rules) {
  if (x < 0 || y < 0 || x >= rules.width || y >= rules.length) return false;
  if (isFourPlayer(rules)) {
    const lastX = rules.width - 1;
    const lastY = rules.length - 1;
    if ((x === 0 || x === lastX) && (y === 0 || y === lastY)) return false;
  }
  return true;
}
function opponentOf(player) {
  return player === 0 ? 1 : 0;
}
function nextPlayer(player, rules) {
  if (isFourPlayer(rules)) return (player + 1) % 4;
  return opponentOf(player === 2 || player === 3 ? 0 : player);
}
function playersInGame(rules) {
  return isFourPlayer(rules) ? [0, 1, 2, 3] : [0, 1];
}
function onHomeEdge(x, y, player, rules) {
  if (!isFourPlayer(rules)) return y === homeRow(player, rules);
  if (player === 0) return y === 0;
  if (player === 1) return x === 0;
  if (player === 2) return y === rules.length - 1;
  return x === rules.width - 1;
}
function onGoalEdge(x, y, player, rules) {
  if (!isFourPlayer(rules)) return y === goalRow(player, rules);
  if (rules.fourFinish === "anyOther") {
    if (!inBounds(x, y, rules) || onHomeEdge(x, y, player, rules)) return false;
    return x === 0 || y === 0 || x === rules.width - 1 || y === rules.length - 1;
  }
  if (player === 0) return y === rules.length - 1;
  if (player === 1) return x === rules.width - 1;
  if (player === 2) return y === 0;
  return x === 0;
}
function progressOf(x, y, player, rules) {
  if (!isFourPlayer(rules)) return player === 0 ? y : rules.length - 1 - y;
  if (player === 0) return y;
  if (player === 1) return x;
  if (player === 2) return rules.length - 1 - y;
  return rules.width - 1 - x;
}
function edgeSquares(edge, rules) {
  const squares = [];
  if (edge === 0) {
    for (let x = 1; x <= 10; x++) squares.push({ x, y: 0 });
  } else if (edge === 1) {
    for (let y = 1; y <= 10; y++) squares.push({ x: 0, y });
  } else if (edge === 2) {
    for (let x = 1; x <= 10; x++) squares.push({ x, y: rules.length - 1 });
  } else {
    for (let y = 1; y <= 10; y++) squares.push({ x: rules.width - 1, y });
  }
  return squares;
}
function goalSquares(player, rules) {
  if (!isFourPlayer(rules)) {
    const squares = [];
    const y = goalRow(player, rules);
    for (let x = 0; x < rules.width; x++) squares.push({ x, y });
    return squares;
  }
  if (rules.fourFinish === "anyOther") {
    const squares = [];
    for (const edge of [0, 1, 2, 3]) {
      if (edge === player) continue;
      squares.push(...edgeSquares(edge, rules));
    }
    return squares;
  }
  const opposite = (player + 2) % 4;
  return edgeSquares(opposite, rules);
}
function clonePieces(pieces) {
  return pieces.map((piece) => ({ ...piece }));
}
function cloneState(state, keepHistory = false) {
  return {
    rules: cloneRules(state.rules),
    pieces: clonePieces(state.pieces),
    turn: state.turn,
    firstPlayer: state.firstPlayer,
    ply: state.ply,
    lastMove: state.lastMove ? { ...state.lastMove } : null,
    winner: state.winner,
    awaitingEqualTurn: state.awaitingEqualTurn,
    chainPieceId: state.chainPieceId,
    chainLength: state.chainLength,
    chainDx: state.chainDx,
    chainDy: state.chainDy,
    history: keepHistory ? state.history.map((entry) => cloneState(entry, false)) : [],
    setup: state.setup === true,
    setupReady: state.setupReady ? [state.setupReady[0], state.setupReady[1]] : [false, false],
    startXs: cloneStartXs(state.startXs),
    tiebreaker: state.tiebreaker === true
  };
}
function cloneStartXs(startXs) {
  if (!startXs) return null;
  return { 0: [...startXs[0] ?? []], 1: [...startXs[1] ?? []] };
}
function occupancy(state) {
  const grid = Array.from(
    { length: state.rules.length },
    () => Array.from({ length: state.rules.width }, () => null)
  );
  for (const piece of state.pieces) {
    grid[piece.y][piece.x] = piece;
  }
  return grid;
}
function startingSquares(rules) {
  const count = resolvedPieceCount(rules);
  const start = Math.floor((rules.width - count) / 2);
  return Array.from({ length: count }, (_, i) => start + i);
}
function normalizeRules(input = {}) {
  const rules = { ...DEFAULT_RULES, ...input };
  if (typeof input.equalTurns === "boolean") {
    rules.equalTurns = input.equalTurns;
  }
  rules.playerCount = rules.playerCount === 4 ? 4 : 2;
  if (rules.playerCount === 4) {
    rules.width = 12;
    rules.length = 12;
    rules.pieceCount = 10;
    rules.twoSquareFirstMove = false;
    rules.equalTurns = false;
    rules.camping = rules.camping === "noReturn" ? "noReturn" : "strict";
    rules.fourFinish = rules.fourFinish === "anyOther" ? "anyOther" : "opposite";
    return rules;
  }
  rules.fourFinish = "opposite";
  rules.width = clampInt(rules.width, 3, 16);
  rules.length = clampInt(rules.length, 4, 24);
  if (rules.pieceCount != null) {
    rules.pieceCount = clampInt(rules.pieceCount, 1, rules.width);
  }
  return rules;
}
function clampInt(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}
function startingFirstPlayer(firstPlayer, rules) {
  if (isFourPlayer(rules)) {
    return firstPlayer === 1 || firstPlayer === 2 || firstPlayer === 3 ? firstPlayer : 0;
  }
  return firstPlayer === 1 ? 1 : 0;
}
function normalizeStartXs(rules, startXs) {
  const count = resolvedPieceCount(rules);
  const clean = (owner) => {
    const raw = startXs[owner];
    if (!Array.isArray(raw) || raw.length !== count) {
      throw new Error("Start positions must list every piece");
    }
    const xs = raw.map((value) => {
      if (!Number.isInteger(value) || value < 0 || value >= rules.width) {
        throw new Error("Start square is off the board");
      }
      return value;
    });
    if (new Set(xs).size !== xs.length) throw new Error("Start squares must be unique");
    return xs;
  };
  return { 0: clean(0), 1: clean(1) };
}
function placeSide(pieces, owner, xs, y, nextId) {
  for (const x of xs) {
    pieces.push({
      id: nextId.value++,
      owner,
      x,
      y,
      hasMoved: false,
      leftHome: false
    });
  }
}
function createGame(partial = {}, firstPlayer = 0, options = {}) {
  const rules = normalizeRules(partial);
  const pieces = [];
  const nextId = { value: 0 };
  const locked = options.startXs ? normalizeStartXs(rules, options.startXs) : null;
  if (isFourPlayer(rules)) {
    for (const owner of playersInGame(rules)) {
      for (let i = 1; i <= 10; i++) {
        const x = owner === 1 ? 0 : owner === 3 ? 11 : i;
        const y = owner === 0 ? 0 : owner === 2 ? 11 : i;
        pieces.push({
          id: nextId.value++,
          owner,
          x,
          y,
          hasMoved: false,
          leftHome: false
        });
      }
    }
  } else {
    const defaults = startingSquares(rules);
    for (const owner of [0, 1]) {
      const y = homeRow(owner, rules);
      placeSide(pieces, owner, locked ? locked[owner === 1 ? 1 : 0] : defaults, y, nextId);
    }
  }
  const start = startingFirstPlayer(firstPlayer, rules);
  const setup = !locked && options.setup !== false && usesCustomPieces(rules);
  return {
    rules,
    pieces,
    turn: start,
    firstPlayer: start,
    ply: 0,
    lastMove: null,
    winner: null,
    awaitingEqualTurn: false,
    chainPieceId: null,
    chainLength: null,
    chainDx: null,
    chainDy: null,
    history: [],
    setup,
    setupReady: [false, false],
    startXs: locked,
    tiebreaker: false
  };
}
function tiebreakerPieceCount(rules) {
  return Math.ceil(resolvedPieceCount(rules) / 2);
}
function beginTiebreaker(state) {
  if (state.winner !== "draw" || state.tiebreaker || isFourPlayer(state.rules)) return state;
  const rules = normalizeRules({
    ...state.rules,
    pieceCount: tiebreakerPieceCount(state.rules)
  });
  const next = createGame(rules, state.firstPlayer, { setup: true });
  next.tiebreaker = true;
  next.history = [];
  return next;
}
function offeredTiebreaker(state, offer) {
  if (!offer || state.winner !== "draw" || state.tiebreaker || isFourPlayer(state.rules)) return state;
  return beginTiebreaker(state);
}
function firstMoveDirAllowed(player, dx, dy, dirs) {
  const forward = forwardDelta(player);
  if (dirs === "any") return dx !== 0 || dy !== 0;
  if (dirs === "forward") return dx === 0 && dy === forward;
  return dy === forward && Math.abs(dx) <= 1;
}
function destinationAllowed(piece, toX, toY, rules) {
  if (!inBounds(toX, toY, rules)) return false;
  if (rules.camping === "noReturn" && piece.leftHome && onHomeEdge(toX, toY, piece.owner, rules)) {
    return false;
  }
  return true;
}
function collectSteps(state, piece, grid) {
  const moves = [];
  for (const [dx, dy] of DIRS) {
    const toX = piece.x + dx;
    const toY = piece.y + dy;
    if (!destinationAllowed(piece, toX, toY, state.rules)) continue;
    if (grid[toY][toX]) continue;
    moves.push({
      kind: "step",
      pieceId: piece.id,
      fromX: piece.x,
      fromY: piece.y,
      toX,
      toY
    });
  }
  return moves;
}
function collectDoubles(state, piece, grid) {
  if (!state.rules.twoSquareFirstMove || piece.hasMoved) return [];
  const moves = [];
  for (const [dx, dy] of DIRS) {
    if (!firstMoveDirAllowed(piece.owner, dx, dy, state.rules.firstMoveDirs)) continue;
    const midX = piece.x + dx;
    const midY = piece.y + dy;
    const toX = piece.x + dx * 2;
    const toY = piece.y + dy * 2;
    if (!inBounds(midX, midY, state.rules) || !inBounds(toX, toY, state.rules)) continue;
    if (grid[midY][midX] || grid[toY][toX]) continue;
    if (!destinationAllowed(piece, toX, toY, state.rules)) continue;
    moves.push({
      kind: "double",
      pieceId: piece.id,
      fromX: piece.x,
      fromY: piece.y,
      toX,
      toY
    });
  }
  return moves;
}
function collectJumps(state, piece, grid) {
  const moves = [];
  for (const [dx, dy] of DIRS) {
    let x = piece.x + dx;
    let y = piece.y + dy;
    while (inBounds(x, y, state.rules) && !grid[y][x]) {
      x += dx;
      y += dy;
    }
    if (!inBounds(x, y, state.rules)) continue;
    const pivot = grid[y][x];
    if (!pivot || pivot.owner !== piece.owner) continue;
    const distX = x - piece.x;
    const distY = y - piece.y;
    const hopLength = Math.max(Math.abs(distX), Math.abs(distY));
    if (state.chainLength != null && hopLength !== state.chainLength) continue;
    if (state.rules.chainDirs === "same" && state.chainDx != null && state.chainDy != null && (dx !== state.chainDx || dy !== state.chainDy)) {
      continue;
    }
    const toX = x + distX;
    const toY = y + distY;
    if (!destinationAllowed(piece, toX, toY, state.rules)) continue;
    if (grid[toY]?.[toX]) continue;
    let blocked = false;
    let px = x + dx;
    let py = y + dy;
    while (px !== toX || py !== toY) {
      if (!inBounds(px, py, state.rules) || grid[py][px]) {
        blocked = true;
        break;
      }
      px += dx;
      py += dy;
    }
    if (blocked) continue;
    moves.push({
      kind: "jump",
      pieceId: piece.id,
      fromX: piece.x,
      fromY: piece.y,
      toX,
      toY,
      overX: x,
      overY: y
    });
  }
  return moves;
}
function legalMovesForPiece(state, piece) {
  if (inSetup(state)) return [];
  if (piece.owner !== state.turn) return [];
  if (state.chainPieceId != null && piece.id !== state.chainPieceId) return [];
  const grid = occupancy(state);
  if (state.chainPieceId != null) {
    return collectJumps(state, piece, grid);
  }
  return [
    ...collectSteps(state, piece, grid),
    ...collectDoubles(state, piece, grid),
    ...collectJumps(state, piece, grid)
  ];
}
function isGameOver(state) {
  return state.winner != null;
}
function legalMoves(state) {
  if (isGameOver(state) || inSetup(state)) return [];
  const moves = [];
  for (const piece of state.pieces) {
    if (piece.owner !== state.turn) continue;
    moves.push(...legalMovesForPiece(state, piece));
  }
  return moves;
}
function movesEqual(a, b) {
  return a.kind === b.kind && a.pieceId === b.pieceId && a.toX === b.toX && a.toY === b.toY;
}
function findLegalMove(state, move) {
  return legalMoves(state).find((candidate) => movesEqual(candidate, move)) ?? null;
}
function piecesOnRow(state, y) {
  return state.pieces.filter((piece) => piece.y === y);
}
function playerHasWon(state, player) {
  const own = state.pieces.filter((piece) => piece.owner === player);
  if (isFourPlayer(state.rules) || usesCustomPieces(state.rules) || state.rules.camping === "strict" || state.rules.camping === "noReturn") {
    return own.length > 0 && own.every((piece) => onGoalEdge(piece.x, piece.y, player, state.rules));
  }
  const goal = goalRow(player, state.rules);
  const row = piecesOnRow(state, goal);
  if (row.length !== state.rules.width) return false;
  return row.some((piece) => piece.owner === player);
}
function bothStuck(state) {
  const current = legalMoves(state);
  if (current.length > 0) return false;
  const swapped = cloneState(state);
  swapped.turn = opponentOf(state.turn);
  clearChain(swapped);
  return legalMoves(swapped).length === 0;
}
function clearChain(state) {
  state.chainPieceId = null;
  state.chainLength = null;
  state.chainDx = null;
  state.chainDy = null;
}
function settleTurn(state, mover) {
  if (isFourPlayer(state.rules)) {
    if (playerHasWon(state, mover)) {
      state.winner = mover;
      clearChain(state);
      return;
    }
    clearChain(state);
    let next = nextPlayer(mover, state.rules);
    for (let i = 0; i < 4; i++) {
      state.turn = next;
      if (legalMoves(state).length > 0) return;
      next = nextPlayer(next, state.rules);
    }
    state.winner = "draw";
    return;
  }
  const moverWon = playerHasWon(state, mover);
  const other = opponentOf(mover);
  const otherWon = playerHasWon(state, other);
  if (state.awaitingEqualTurn) {
    if (moverWon && otherWon) state.winner = "draw";
    else if (otherWon) state.winner = other;
    else if (moverWon) state.winner = mover;
    else state.winner = other;
    state.awaitingEqualTurn = false;
    clearChain(state);
    return;
  }
  if (moverWon) {
    if (state.rules.equalTurns && mover === state.firstPlayer) {
      state.awaitingEqualTurn = true;
      clearChain(state);
      state.turn = other;
      if (legalMoves(state).length === 0) {
        state.winner = mover;
        state.awaitingEqualTurn = false;
      }
      return;
    }
    state.winner = mover;
    clearChain(state);
    return;
  }
  clearChain(state);
  state.turn = other;
  if (legalMoves(state).length === 0) {
    if (bothStuck(state)) {
      state.winner = "draw";
      return;
    }
    state.turn = mover;
    if (legalMoves(state).length === 0) {
      state.winner = "draw";
    }
  }
}
function applyMove(state, move, recordHistory = true, offerTiebreakerOnDraw = true) {
  if (inSetup(state)) {
    throw new Error("Place pieces before starting");
  }
  const legal = findLegalMove(state, move);
  if (!legal) {
    throw new Error("Illegal move");
  }
  const next = cloneState(state, false);
  if (recordHistory) {
    next.history = [...state.history, cloneState(state, false)];
  } else {
    next.history = [];
  }
  const piece = next.pieces.find((entry) => entry.id === legal.pieceId);
  if (!piece) throw new Error("Missing piece");
  piece.x = legal.toX;
  piece.y = legal.toY;
  piece.hasMoved = true;
  if (!onHomeEdge(piece.x, piece.y, piece.owner, next.rules)) {
    piece.leftHome = true;
  }
  next.lastMove = { ...legal };
  next.ply += 1;
  const continueChain = next.rules.chainJumps && legal.kind === "jump" && !playerHasWon(next, piece.owner);
  if (continueChain) {
    next.chainPieceId = piece.id;
    next.chainLength = Math.max(
      Math.abs((legal.overX ?? legal.fromX) - legal.fromX),
      Math.abs((legal.overY ?? legal.fromY) - legal.fromY)
    );
    next.chainDx = Math.sign(legal.toX - legal.fromX);
    next.chainDy = Math.sign(legal.toY - legal.fromY);
    const further = legalMovesForPiece(next, piece);
    if (further.length > 0) {
      return next;
    }
  }
  settleTurn(next, piece.owner);
  return offeredTiebreaker(next, offerTiebreakerOnDraw);
}
function endChain(state, offerTiebreakerOnDraw = true) {
  if (inSetup(state) || state.chainPieceId == null || isGameOver(state)) return state;
  const next = cloneState(state, false);
  next.history = [...state.history, cloneState(state, false)];
  const mover = state.turn;
  settleTurn(next, mover);
  return offeredTiebreaker(next, offerTiebreakerOnDraw);
}

// src/engine/ai4.ts
var LIMITS = {
  easy: 40,
  medium: 180,
  hard: 700,
  extreme: 1600,
  impossible: 2200
};
function chebyshev(ax, ay, bx, by) {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}
function ownPieces(state, player) {
  return state.pieces.filter((piece) => piece.owner === player);
}
function emptyGoals(state, player) {
  return goalSquares(player, state.rules).filter(
    (square) => !state.pieces.some((piece) => piece.x === square.x && piece.y === square.y)
  );
}
function goalDistance(state, x, y, player) {
  const goals = goalSquares(player, state.rules);
  let best = 24;
  for (const goal of goals) best = Math.min(best, chebyshev(x, y, goal.x, goal.y));
  return best;
}
function raceProgress(state, x, y, player) {
  if (state.rules.fourFinish === "anyOther") return 11 - goalDistance(state, x, y, player);
  return progressOf(x, y, player, state.rules);
}
function lateralStep(state, move, player) {
  if (state.rules.fourFinish === "anyOther") return 0;
  const [fx, fy] = forwardVector(player, state.rules);
  return Math.abs((move.toX - move.fromX) * fy - (move.toY - move.fromY) * fx);
}
function sideDistance(x, y, player) {
  return player === 0 || player === 2 ? Math.min(x, 11 - x) : Math.min(y, 11 - y);
}
function holeDistance(state, player) {
  const holes = emptyGoals(state, player);
  if (holes.length === 0) return 0;
  let total = 0;
  for (const piece of ownPieces(state, player)) {
    if (onGoalEdge(piece.x, piece.y, player, state.rules)) continue;
    let best = 24;
    for (const hole of holes) best = Math.min(best, chebyshev(piece.x, piece.y, hole.x, hole.y));
    total += best;
  }
  return total;
}
function assignmentCost(state, player) {
  const goals = goalSquares(player, state.rules);
  const pieces = ownPieces(state, player);
  const used = /* @__PURE__ */ new Set();
  let cost = 0;
  const ranked = pieces.map((piece, index) => ({
    index,
    dist: Math.min(...goals.map((goal) => chebyshev(piece.x, piece.y, goal.x, goal.y)))
  })).sort((a, b) => b.dist - a.dist);
  for (const entry of ranked) {
    const piece = pieces[entry.index];
    let best = 24;
    let bestGoal = -1;
    for (let i = 0; i < goals.length; i++) {
      if (used.has(i)) continue;
      const dist = chebyshev(piece.x, piece.y, goals[i].x, goals[i].y);
      if (dist < best) {
        best = dist;
        bestGoal = i;
      }
    }
    if (bestGoal >= 0) used.add(bestGoal);
    cost += best;
  }
  return cost;
}
function evaluateFour(state, player) {
  if (state.winner === player) return 1e5 - state.ply;
  if (state.winner != null && state.winner !== "draw") return -1e5 + state.ply;
  if (state.winner === "draw") return 0;
  let score = 0;
  for (const seat of playersInGame(state.rules)) {
    const own = ownPieces(state, seat);
    let progress = 0;
    let lag = 99;
    let onGoal = 0;
    for (const piece of own) {
      const prog = raceProgress(state, piece.x, piece.y, seat);
      progress += prog;
      lag = Math.min(lag, prog);
      if (onGoalEdge(piece.x, piece.y, seat, state.rules)) onGoal += 1;
      if (state.rules.fourFinish !== "anyOther" && prog < 9 && sideDistance(piece.x, piece.y, seat) <= 1) {
        progress -= 1;
      }
    }
    const holes = emptyGoals(state, seat).length;
    const pack = assignmentCost(state, seat);
    const holeDist = holeDistance(state, seat);
    const seatScore = progress * 18 + lag * 22 + onGoal * 110 - holes * 16 - pack * 14 - holeDist * 20 - (onGoal >= 7 ? pack * 28 + holeDist * 24 : 0);
    if (seat === player) score += seatScore;
    else score -= seatScore * 0.92;
  }
  return score;
}
function applySearchMove(state, move) {
  return applyMove(state, move, false);
}
function finishChain(state, player) {
  let current = state;
  let hops = 0;
  while (current.chainPieceId != null && current.winner == null && hops < 8) {
    const moves = orderedMoves(current);
    if (moves.length === 0) return endChain({ ...current, history: [] });
    const hop = moves[0];
    const before = evaluateFour(current, player);
    const next = applySearchMove(current, hop);
    if (evaluateFour(next, player) + 4 < before && !onGoalEdge(hop.toX, hop.toY, player, current.rules)) {
      return endChain({ ...current, history: [] });
    }
    current = next;
    hops += 1;
  }
  if (current.chainPieceId != null) return endChain({ ...current, history: [] });
  return current;
}
function raceMoveScore(state, move) {
  const piece = state.pieces.find((entry) => entry.id === move.pieceId);
  if (!piece) return -999;
  const player = piece.owner;
  const [fx, fy] = forwardVector(player, state.rules);
  const anyOther = state.rules.fourFinish === "anyOther";
  const forward = anyOther ? raceProgress(state, move.toX, move.toY, player) - raceProgress(state, piece.x, piece.y, player) : (move.toX - move.fromX) * fx + (move.toY - move.fromY) * fy;
  const wasGoal = onGoalEdge(piece.x, piece.y, player, state.rules);
  const nowGoal = onGoalEdge(move.toX, move.toY, player, state.rules);
  let score = forward * 14;
  if (!anyOther) {
    score -= lateralStep(state, move, player) * 8;
    const sideBefore = sideDistance(piece.x, piece.y, player);
    const sideAfter = sideDistance(move.toX, move.toY, player);
    if (sideAfter === 0 && !nowGoal) score -= 50;
    if (sideAfter < sideBefore && forward <= 0) score -= 16;
  }
  if (nowGoal && !wasGoal) score += 120;
  if (wasGoal && !nowGoal) score -= 70;
  if (wasGoal && ownOnGoal(state, player) < ownPieces(state, player).length) score -= 90;
  if (move.kind === "jump" && forward > 0) score += 18;
  if (state.chainPieceId != null && move.kind === "jump") score += 8;
  const own = ownPieces(state, player);
  const lag = Math.min(...own.map((entry) => raceProgress(state, entry.x, entry.y, player)));
  if (raceProgress(state, piece.x, piece.y, player) === lag) score += 20;
  const holes = emptyGoals(state, player);
  if (holes.length > 0 && !wasGoal) {
    const before = Math.min(...holes.map((hole) => chebyshev(piece.x, piece.y, hole.x, hole.y)));
    const after = Math.min(...holes.map((hole) => chebyshev(move.toX, move.toY, hole.x, hole.y)));
    const close = anyOther ? goalDistance(state, piece.x, piece.y, player) <= 4 : raceProgress(state, piece.x, piece.y, player) >= 6;
    score += (before - after) * (close ? 16 : 4);
  }
  if (wasGoal && nowGoal) {
    const occupied = holes.some((hole) => hole.x === move.toX && hole.y === move.toY);
    score += occupied ? 46 : -28;
  }
  if (!wasGoal && holes.length <= 3) {
    const afterHoles = holes.filter((hole) => !(hole.x === move.toX && hole.y === move.toY)).length;
    if (nowGoal && afterHoles < holes.length) score += 40;
  }
  return score;
}
function orderedMoves(state) {
  return legalMoves(state).sort((a, b) => {
    const delta = raceMoveScore(state, b) - raceMoveScore(state, a);
    if (delta !== 0) return delta;
    const pieceA = state.pieces.find((entry) => entry.id === a.pieceId);
    const pieceB = state.pieces.find((entry) => entry.id === b.pieceId);
    if (!pieceA || !pieceB) return 0;
    return lateralStep(state, a, pieceA.owner) - lateralStep(state, b, pieceB.owner);
  });
}
function winningMove(state) {
  for (const move of orderedMoves(state)) {
    const next = finishChain(applySearchMove(state, move), state.turn);
    if (next.winner === state.turn) return move;
  }
  return null;
}
function ownOnGoal(state, player) {
  return ownPieces(state, player).filter((piece) => onGoalEdge(piece.x, piece.y, player, state.rules)).length;
}
function pickEndgame(state) {
  const player = state.turn;
  if (ownOnGoal(state, player) < 7) return null;
  const win = winningMove(state);
  if (win) return win;
  let best = null;
  let bestCost = Infinity;
  let bestHoles = Infinity;
  let bestOnGoal = -1;
  for (const move of legalMoves(state)) {
    const next = finishChain(applySearchMove(state, move), player);
    if (next.winner === player) return move;
    const cost = assignmentCost(next, player);
    const holes = holeDistance(next, player);
    const onGoal = ownOnGoal(next, player);
    if (cost < bestCost || cost === bestCost && holes < bestHoles || cost === bestCost && holes === bestHoles && onGoal > bestOnGoal) {
      best = move;
      bestCost = cost;
      bestHoles = holes;
      bestOnGoal = onGoal;
    }
  }
  return best;
}
function someoneWinsNext(state, player) {
  if (state.winner != null && state.winner !== player) return true;
  if (state.turn === player || state.winner != null) return false;
  for (const reply of orderedMoves(state).slice(0, 16)) {
    const after = finishChain(applySearchMove(state, reply), state.turn);
    if (after.winner != null && after.winner !== player) return true;
  }
  return false;
}
function pickEasy(state, rng) {
  const moves = legalMoves(state);
  if (moves.length === 0) throw new Error("No legal moves");
  const finishing = moves.filter((move) => {
    const piece = state.pieces.find((entry) => entry.id === move.pieceId);
    if (!piece) return false;
    return onGoalEdge(move.toX, move.toY, piece.owner, state.rules) && !onGoalEdge(piece.x, piece.y, piece.owner, state.rules);
  });
  if (finishing.length > 0 && rng() < 0.4) {
    return finishing[Math.floor(rng() * finishing.length)];
  }
  const forward = moves.filter((move) => raceMoveScore(state, move) > 0);
  const pool = rng() < 0.6 && forward.length > 0 ? forward : moves;
  return pool[Math.floor(rng() * pool.length)];
}
function pickMedium(state, rng) {
  const win = winningMove(state);
  if (win) return win;
  const packed = pickEndgame(state);
  if (packed) return packed;
  const moves = orderedMoves(state);
  if (moves.length > 1 && rng() < 0.18) return moves[1];
  return moves[0];
}
function pickSearch(state, difficulty, timeMs, rng) {
  const win = winningMove(state);
  if (win) return win;
  const packed = pickEndgame(state);
  if (packed) return packed;
  const baseline = pickMedium(state, () => 1);
  if (difficulty === "medium") return pickMedium(state, rng);
  const deadline = Date.now() + timeMs;
  const player = state.turn;
  const afterBaseline = finishChain(applySearchMove(state, baseline), player);
  let bestMove = baseline;
  let bestScore = evaluateFour(afterBaseline, player);
  if (someoneWinsNext(afterBaseline, player)) bestScore -= 4e3;
  const consider = difficulty === "extreme" || difficulty === "impossible" ? 20 : 12;
  const depthTwo = difficulty === "extreme" || difficulty === "impossible";
  for (const move of orderedMoves(state).slice(0, consider)) {
    if (Date.now() >= deadline) break;
    const next = finishChain(applySearchMove(state, move), player);
    if (next.winner === player) return move;
    let score = evaluateFour(next, player) + raceMoveScore(state, move);
    if (someoneWinsNext(next, player)) score -= 5e3;
    if (depthTwo && next.winner == null && Date.now() < deadline) {
      const reply = orderedMoves(next)[0];
      if (reply) {
        const afterReply = finishChain(applySearchMove(next, reply), next.turn);
        score = score * 0.35 + evaluateFour(afterReply, player) * 0.65;
        if (afterReply.winner != null && afterReply.winner !== player) score -= 5e3;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }
  return bestMove;
}
function chooseFourMove(state, difficulty, options = {}) {
  const working = cloneState(state);
  working.history = [];
  const rng = options.rng ?? Math.random;
  const timeMs = options.timeMs ?? LIMITS[difficulty];
  if (working.chainPieceId != null && legalMoves(working).length === 0) {
    throw new Error("Chain has no continuation");
  }
  if (difficulty === "easy") return pickEasy(working, rng);
  if (difficulty === "medium") return pickMedium(working, rng);
  return pickSearch(working, difficulty, timeMs, rng);
}
function chooseFourTurn(state, difficulty, options = {}) {
  const moves = [];
  let current = cloneState(state);
  current.history = [];
  const started = Date.now();
  const budget = options.timeMs ?? LIMITS[difficulty];
  while (current.winner == null) {
    const remaining = Math.max(20, budget - (Date.now() - started));
    const move = chooseFourMove(current, difficulty, { ...options, timeMs: remaining });
    moves.push(move);
    current = applyMove(current, move, false);
    if (current.chainPieceId == null) break;
    if (moves.length >= 12) {
      current = endChain(current);
      return { moves, endChain: true };
    }
    if (difficulty === "easy" && (options.rng ?? Math.random)() < 0.4) {
      current = endChain(current);
      return { moves, endChain: true };
    }
    if (difficulty !== "easy") {
      const last = moves[moves.length - 1];
      const piece = current.pieces.find((entry) => entry.id === last.pieceId);
      const gained = piece != null && (raceProgress(current, last.toX, last.toY, piece.owner) > raceProgress(current, last.fromX, last.fromY, piece.owner) || onGoalEdge(last.toX, last.toY, piece.owner, current.rules)) && (current.rules.fourFinish === "anyOther" || onGoalEdge(last.toX, last.toY, piece.owner, current.rules) || sideDistance(last.toX, last.toY, piece.owner) > 0);
      if (!gained) {
        current = endChain(current);
        return { moves, endChain: true };
      }
    }
    if (legalMoves(current).length === 0) break;
  }
  return { moves, endChain: current.chainPieceId != null };
}

// src/engine/fastpos.ts
var END_CHAIN = {
  kind: "step",
  pieceId: -1,
  fromX: -1,
  fromY: -1,
  toX: -1,
  toY: -1
};
function isEndChain(move) {
  return move.pieceId < 0;
}
var FastPos = class {
  rules;
  width;
  length;
  pieceCount;
  owner;
  xs;
  ys;
  hasMoved;
  leftHome;
  grid;
  turn;
  firstPlayer;
  ply;
  winner;
  awaitingEqualTurn;
  chainPieceId;
  chainLength;
  chainDx;
  chainDy;
  lastMove;
  hash;
  undo = [];
  zobristPiece;
  zobristTurn;
  zobristChain;
  constructor(state) {
    this.rules = { ...state.rules };
    this.width = state.rules.width;
    this.length = state.rules.length;
    this.pieceCount = state.pieces.length;
    this.owner = new Int8Array(this.pieceCount);
    this.xs = new Int8Array(this.pieceCount);
    this.ys = new Int8Array(this.pieceCount);
    this.hasMoved = new Uint8Array(this.pieceCount);
    this.leftHome = new Uint8Array(this.pieceCount);
    this.grid = new Int16Array(this.width * this.length);
    this.grid.fill(-1);
    this.turn = state.turn;
    this.firstPlayer = state.firstPlayer;
    this.ply = state.ply;
    this.winner = state.winner;
    this.awaitingEqualTurn = state.awaitingEqualTurn;
    this.chainPieceId = state.chainPieceId;
    this.chainLength = state.chainLength;
    this.chainDx = state.chainDx;
    this.chainDy = state.chainDy;
    this.lastMove = state.lastMove ? { ...state.lastMove } : null;
    this.zobristPiece = new Int32Array(this.pieceCount * this.width * this.length);
    this.zobristChain = new Int32Array(this.pieceCount + 8);
    let seed = 2654435769;
    const next = () => {
      seed = Math.imul(seed, 1664525) + 1013904223 | 0;
      return seed;
    };
    for (let i = 0; i < this.zobristPiece.length; i++) this.zobristPiece[i] = next();
    for (let i = 0; i < this.zobristChain.length; i++) this.zobristChain[i] = next();
    this.zobristTurn = next();
    this.hash = 0;
    for (const piece of state.pieces) {
      this.owner[piece.id] = piece.owner;
      this.xs[piece.id] = piece.x;
      this.ys[piece.id] = piece.y;
      this.hasMoved[piece.id] = piece.hasMoved ? 1 : 0;
      this.leftHome[piece.id] = piece.leftHome ? 1 : 0;
      this.grid[piece.y * this.width + piece.x] = piece.id;
    }
    this.hash = this.computeHash();
  }
  idx(x, y) {
    return y * this.width + x;
  }
  at(x, y) {
    return this.grid[y * this.width + x];
  }
  computeHash() {
    let h = this.turn === 1 ? this.zobristTurn : 0;
    const stride = this.width * this.length;
    for (let id = 0; id < this.pieceCount; id++) {
      h ^= this.zobristPiece[id * stride + this.ys[id] * this.width + this.xs[id]];
    }
    if (this.chainPieceId != null) {
      h ^= this.zobristChain[this.chainPieceId];
      h ^= this.zobristChain[this.pieceCount + ((this.chainLength ?? 0) & 3)];
      h ^= this.zobristChain[this.pieceCount + 4 + ((this.chainDx ?? 0) + 1)];
    }
    if (this.awaitingEqualTurn) h ^= this.zobristTurn ^ 1540483477;
    return h | 0;
  }
  destAllowed(id, toY) {
    if (this.rules.camping === "noReturn" && this.leftHome[id] && toY === homeRow(this.owner[id], this.rules)) {
      return false;
    }
    return true;
  }
  firstDirOk(player, dx, dy) {
    const forward = forwardDelta(player);
    const dirs = this.rules.firstMoveDirs;
    if (dirs === "any") return dx !== 0 || dy !== 0;
    if (dirs === "forward") return dx === 0 && dy === forward;
    return dy === forward && Math.abs(dx) <= 1;
  }
  generateMoves(out = []) {
    out.length = 0;
    if (this.winner != null) return out;
    if (this.chainPieceId != null) {
      this.collectJumps(this.chainPieceId, out);
      if (out.length > 0) out.push(END_CHAIN);
      return out;
    }
    for (let id = 0; id < this.pieceCount; id++) {
      if (this.owner[id] !== this.turn) continue;
      this.collectSteps(id, out);
      this.collectDoubles(id, out);
      this.collectJumps(id, out);
    }
    return out;
  }
  collectSteps(id, out) {
    const x = this.xs[id];
    const y = this.ys[id];
    for (const [dx, dy] of DIRS) {
      const toX = x + dx;
      const toY = y + dy;
      if (toX < 0 || toY < 0 || toX >= this.width || toY >= this.length) continue;
      if (this.grid[toY * this.width + toX] !== -1) continue;
      if (!this.destAllowed(id, toY)) continue;
      out.push({ kind: "step", pieceId: id, fromX: x, fromY: y, toX, toY });
    }
  }
  collectDoubles(id, out) {
    if (!this.rules.twoSquareFirstMove || this.hasMoved[id]) return;
    const player = this.owner[id];
    const x = this.xs[id];
    const y = this.ys[id];
    for (const [dx, dy] of DIRS) {
      if (!this.firstDirOk(player, dx, dy)) continue;
      const midX = x + dx;
      const midY = y + dy;
      const toX = x + dx * 2;
      const toY = y + dy * 2;
      if (midX < 0 || midY < 0 || midX >= this.width || midY >= this.length) continue;
      if (toX < 0 || toY < 0 || toX >= this.width || toY >= this.length) continue;
      if (this.grid[midY * this.width + midX] !== -1) continue;
      if (this.grid[toY * this.width + toX] !== -1) continue;
      if (!this.destAllowed(id, toY)) continue;
      out.push({ kind: "double", pieceId: id, fromX: x, fromY: y, toX, toY });
    }
  }
  collectJumps(id, out) {
    const player = this.owner[id];
    const x = this.xs[id];
    const y = this.ys[id];
    for (const [dx, dy] of DIRS) {
      let px = x + dx;
      let py = y + dy;
      while (px >= 0 && py >= 0 && px < this.width && py < this.length && this.grid[py * this.width + px] === -1) {
        px += dx;
        py += dy;
      }
      if (px < 0 || py < 0 || px >= this.width || py >= this.length) continue;
      const pivot = this.grid[py * this.width + px];
      if (this.owner[pivot] !== player) continue;
      const distX = px - x;
      const distY = py - y;
      const hopLength = Math.max(Math.abs(distX), Math.abs(distY));
      if (this.chainLength != null && hopLength !== this.chainLength) continue;
      if (this.rules.chainDirs === "same" && this.chainDx != null && this.chainDy != null && (dx !== this.chainDx || dy !== this.chainDy)) {
        continue;
      }
      const toX = px + distX;
      const toY = py + distY;
      if (toX < 0 || toY < 0 || toX >= this.width || toY >= this.length) continue;
      if (!this.destAllowed(id, toY)) continue;
      if (this.grid[toY * this.width + toX] !== -1) continue;
      let blocked = false;
      let lx = px + dx;
      let ly = py + dy;
      while (lx !== toX || ly !== toY) {
        if (lx < 0 || ly < 0 || lx >= this.width || ly >= this.length || this.grid[ly * this.width + lx] !== -1) {
          blocked = true;
          break;
        }
        lx += dx;
        ly += dy;
      }
      if (blocked) continue;
      out.push({
        kind: "jump",
        pieceId: id,
        fromX: x,
        fromY: y,
        toX,
        toY,
        overX: px,
        overY: py
      });
    }
  }
  hasWon(player) {
    const goal = goalRow(player, this.rules);
    const custom = this.rules.pieceCount != null && this.rules.playerCount !== 4;
    if (custom || this.rules.camping === "strict" || this.rules.camping === "noReturn") {
      let any = false;
      for (let id = 0; id < this.pieceCount; id++) {
        if (this.owner[id] !== player) continue;
        any = true;
        if (this.ys[id] !== goal) return false;
      }
      return any;
    }
    let filled = 0;
    let own = false;
    for (let x = 0; x < this.width; x++) {
      const id = this.grid[goal * this.width + x];
      if (id === -1) return false;
      filled += 1;
      if (this.owner[id] === player) own = true;
    }
    return filled === this.width && own;
  }
  sideHasMove(player) {
    const savedTurn = this.turn;
    const savedChain = this.chainPieceId;
    const savedLen = this.chainLength;
    const savedDx = this.chainDx;
    const savedDy = this.chainDy;
    this.turn = player;
    this.chainPieceId = null;
    this.chainLength = null;
    this.chainDx = null;
    this.chainDy = null;
    const moves = this.generateMoves([]);
    const ok = moves.length > 0;
    this.turn = savedTurn;
    this.chainPieceId = savedChain;
    this.chainLength = savedLen;
    this.chainDx = savedDx;
    this.chainDy = savedDy;
    return ok;
  }
  clearChain() {
    this.chainPieceId = null;
    this.chainLength = null;
    this.chainDx = null;
    this.chainDy = null;
  }
  settleTurn(mover) {
    const moverWon = this.hasWon(mover);
    const other = opponentOf(mover);
    const otherWon = this.hasWon(other);
    if (this.awaitingEqualTurn) {
      if (moverWon && otherWon) this.winner = "draw";
      else if (otherWon) this.winner = other;
      else if (moverWon) this.winner = mover;
      else this.winner = other;
      this.awaitingEqualTurn = false;
      this.clearChain();
      return;
    }
    if (moverWon) {
      if (this.rules.equalTurns && mover === this.firstPlayer) {
        this.awaitingEqualTurn = true;
        this.clearChain();
        this.turn = other;
        if (!this.sideHasMove(other)) {
          this.winner = mover;
          this.awaitingEqualTurn = false;
        }
        return;
      }
      this.winner = mover;
      this.clearChain();
      return;
    }
    this.clearChain();
    this.turn = other;
    if (!this.sideHasMove(other)) {
      if (!this.sideHasMove(mover)) {
        this.winner = "draw";
        return;
      }
      this.turn = mover;
      if (!this.sideHasMove(mover)) this.winner = "draw";
    }
  }
  make(move) {
    this.undo.push({
      move,
      capturedHasMoved: false,
      capturedLeftHome: false,
      turn: this.turn,
      ply: this.ply,
      winner: this.winner,
      awaitingEqualTurn: this.awaitingEqualTurn,
      chainPieceId: this.chainPieceId,
      chainLength: this.chainLength,
      chainDx: this.chainDx,
      chainDy: this.chainDy,
      lastMove: this.lastMove
    });
    const rec = this.undo[this.undo.length - 1];
    if (isEndChain(move)) {
      this.settleTurn(this.turn);
      this.hash = this.computeHash();
      return;
    }
    const id = move.pieceId;
    rec.capturedHasMoved = this.hasMoved[id] === 1;
    rec.capturedLeftHome = this.leftHome[id] === 1;
    this.grid[move.fromY * this.width + move.fromX] = -1;
    this.grid[move.toY * this.width + move.toX] = id;
    this.xs[id] = move.toX;
    this.ys[id] = move.toY;
    this.hasMoved[id] = 1;
    if (move.toY !== homeRow(this.owner[id], this.rules)) this.leftHome[id] = 1;
    this.lastMove = move;
    this.ply += 1;
    const continueChain = this.rules.chainJumps && move.kind === "jump" && !this.hasWon(this.owner[id]);
    if (continueChain) {
      this.chainPieceId = id;
      this.chainLength = Math.max(
        Math.abs((move.overX ?? move.fromX) - move.fromX),
        Math.abs((move.overY ?? move.fromY) - move.fromY)
      );
      this.chainDx = Math.sign(move.toX - move.fromX);
      this.chainDy = Math.sign(move.toY - move.fromY);
      const further = [];
      this.collectJumps(id, further);
      if (further.length > 0) {
        this.hash = this.computeHash();
        return;
      }
    }
    this.settleTurn(this.owner[id]);
    this.hash = this.computeHash();
  }
  unmake() {
    const rec = this.undo.pop();
    if (!rec) return;
    if (!isEndChain(rec.move)) {
      const id = rec.move.pieceId;
      this.grid[rec.move.toY * this.width + rec.move.toX] = -1;
      this.grid[rec.move.fromY * this.width + rec.move.fromX] = id;
      this.xs[id] = rec.move.fromX;
      this.ys[id] = rec.move.fromY;
      this.hasMoved[id] = rec.capturedHasMoved ? 1 : 0;
      this.leftHome[id] = rec.capturedLeftHome ? 1 : 0;
    }
    this.turn = rec.turn;
    this.ply = rec.ply;
    this.winner = rec.winner;
    this.awaitingEqualTurn = rec.awaitingEqualTurn;
    this.chainPieceId = rec.chainPieceId;
    this.chainLength = rec.chainLength;
    this.chainDx = rec.chainDx;
    this.chainDy = rec.chainDy;
    this.lastMove = rec.lastMove;
    this.hash = this.computeHash();
  }
  toGameState() {
    const pieces = [];
    for (let id = 0; id < this.pieceCount; id++) {
      pieces.push({
        id,
        owner: this.owner[id],
        x: this.xs[id],
        y: this.ys[id],
        hasMoved: this.hasMoved[id] === 1,
        leftHome: this.leftHome[id] === 1
      });
    }
    return {
      rules: { ...this.rules },
      pieces,
      turn: this.turn,
      firstPlayer: this.firstPlayer,
      ply: this.ply,
      lastMove: this.lastMove ? { ...this.lastMove } : null,
      winner: this.winner,
      awaitingEqualTurn: this.awaitingEqualTurn,
      chainPieceId: this.chainPieceId,
      chainLength: this.chainLength,
      chainDx: this.chainDx,
      chainDy: this.chainDy,
      history: [],
      setup: false,
      setupReady: [true, true],
      startXs: null
    };
  }
};

// src/engine/turns.ts
var WIN = 1e6;
function copyMove(move) {
  return { ...move };
}
function progressOf2(y, player, length) {
  return player === 0 ? y : length - 1 - y;
}
function campingStrict(pos) {
  return pos.rules.pieceCount != null || pos.rules.camping === "strict" || pos.rules.camping === "noReturn";
}
function holesFor(pos, player) {
  const goal = goalRow(player, pos.rules);
  if (campingStrict(pos)) {
    let missing = 0;
    for (let id = 0; id < pos.pieceCount; id++) {
      if (pos.owner[id] === player && pos.ys[id] !== goal) missing += 1;
    }
    return missing;
  }
  let empty = 0;
  for (let x = 0; x < pos.width; x++) {
    if (pos.grid[goal * pos.width + x] === -1) empty += 1;
  }
  return empty;
}
function sideFeatures(pos, player) {
  const goal = goalRow(player, pos.rules);
  let remain = 0;
  let lag = 0;
  let lead = 0;
  let onGoal = 0;
  let jumpReady = 0;
  for (let id = 0; id < pos.pieceCount; id++) {
    if (pos.owner[id] !== player) continue;
    const dist = Math.abs(goal - pos.ys[id]);
    remain += dist;
    lag = Math.max(lag, dist);
    lead = Math.max(lead, progressOf2(pos.ys[id], player, pos.length));
    if (pos.ys[id] === goal) onGoal += 1;
    for (let other = 0; other < pos.pieceCount; other++) {
      if (other === id || pos.owner[other] !== player) continue;
      const dx = pos.xs[other] - pos.xs[id];
      const dy = pos.ys[other] - pos.ys[id];
      if (dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy)) {
        const lx = pos.xs[other] + dx;
        const ly = pos.ys[other] + dy;
        if (lx >= 0 && ly >= 0 && lx < pos.width && ly < pos.length) {
          const occupied = pos.grid[ly * pos.width + lx] !== -1;
          if (!occupied || ly === goal) {
            const hopped = Math.abs(goal - ly);
            if (hopped < dist) jumpReady += dist - hopped;
          }
        }
      }
    }
  }
  let holeDist = 0;
  const targets = [];
  for (let x = 0; x < pos.width; x++) {
    const occupant = pos.grid[goal * pos.width + x];
    if (occupant === -1 || pos.owner[occupant] !== player) targets.push(x);
  }
  for (let id = 0; id < pos.pieceCount; id++) {
    if (pos.owner[id] !== player || pos.ys[id] === goal) continue;
    let best = pos.length + pos.width;
    for (const x of targets) {
      best = Math.min(best, Math.max(Math.abs(pos.xs[id] - x), Math.abs(pos.ys[id] - goal)));
    }
    if (targets.length === 0) best = 0;
    holeDist += best;
  }
  return { remain, lag, lead, onGoal, jumpReady, holes: holesFor(pos, player), holeDist };
}
var DEFAULT_EVAL_WEIGHTS = {
  remain: 34,
  lag: 26,
  lagStrict: 78,
  onGoal: 58,
  hole: 50,
  holeStrict: 64,
  jumpReady: 7,
  holeDist: 18,
  nearHoleOwn: 36,
  nearHoleOpp: 40,
  lagPenalty: 8,
  lagPenaltyStrict: 16,
  lagBonus: 9,
  lagBonusStrict: 18
};
var activeWeights = { ...DEFAULT_EVAL_WEIGHTS };
function setEvalWeights(weights) {
  activeWeights = weights == null ? { ...DEFAULT_EVAL_WEIGHTS } : { ...DEFAULT_EVAL_WEIGHTS, ...weights };
}
function evaluateExtreme(pos, player, weights = activeWeights) {
  if (pos.winner === player) return WIN - pos.ply;
  if (pos.winner != null && pos.winner !== "draw") return -WIN + pos.ply;
  if (pos.winner === "draw") return 0;
  const opp = 1 - player;
  const own = sideFeatures(pos, player);
  const other = sideFeatures(pos, opp);
  const strict = campingStrict(pos);
  const lagW = strict ? weights.lagStrict : weights.lag;
  const holeW = strict ? weights.holeStrict : weights.hole;
  let score = 0;
  score += (other.remain - own.remain) * weights.remain;
  score += (other.lag - own.lag) * lagW;
  score += (own.onGoal - other.onGoal) * weights.onGoal;
  score += (other.holes - own.holes) * holeW;
  score += (own.jumpReady - other.jumpReady) * weights.jumpReady;
  score += (other.holeDist - own.holeDist) * weights.holeDist;
  if (own.holes <= 3) score += (3 - own.holes) * weights.nearHoleOwn;
  if (other.holes <= 3) score -= (3 - other.holes) * weights.nearHoleOpp;
  if (own.lag > 0) score -= own.lag * (strict ? weights.lagPenaltyStrict : weights.lagPenalty);
  if (other.lag > 0) score += other.lag * (strict ? weights.lagBonusStrict : weights.lagBonus);
  return score;
}
function moveScore(pos, move) {
  if (isEndChain(move)) return -4;
  const player = pos.owner[move.pieceId];
  const goal = goalRow(player, pos.rules);
  const fwd = (move.toY - move.fromY) * forwardDelta(player);
  let score = fwd * 16;
  if (move.kind === "jump") {
    const hop = Math.max(Math.abs(move.toX - move.fromX), Math.abs(move.toY - move.fromY));
    score += 12 + hop * 4 + Math.max(0, fwd) * 5;
  }
  if (move.kind === "double") score += 10;
  if (move.toY === goal && move.fromY !== goal) score += 80;
  const dist = Math.abs(goal - move.fromY);
  let lag = 0;
  for (let id = 0; id < pos.pieceCount; id++) {
    if (pos.owner[id] !== player) continue;
    lag = Math.max(lag, Math.abs(goal - pos.ys[id]));
  }
  if (dist === lag) score += campingStrict(pos) ? 28 : 12;
  if (move.fromY === goal && move.toY === goal) {
    const before = holesFor(pos, player);
    pos.grid[move.fromY * pos.width + move.fromX] = -1;
    pos.grid[move.toY * pos.width + move.toX] = move.pieceId;
    const after = holesFor(pos, player);
    pos.grid[move.toY * pos.width + move.toX] = -1;
    pos.grid[move.fromY * pos.width + move.fromX] = move.pieceId;
    score += after < before ? 50 : -80;
  }
  if (move.fromY !== goal && holesFor(pos, player) > 0 && dist <= 3) score += 20;
  return score;
}
function orderedMoves2(pos) {
  const moves = pos.generateMoves([]);
  moves.sort((a, b) => moveScore(pos, b) - moveScore(pos, a));
  return moves;
}
function applyLine(pos, line) {
  let n = 0;
  for (const move of line.moves) {
    pos.make(move);
    n += 1;
  }
  if (line.endChain && pos.chainPieceId != null) {
    pos.make({ kind: "step", pieceId: -1, fromX: -1, fromY: -1, toX: -1, toY: -1 });
    n += 1;
  }
  return n;
}
function undoLine(pos, count) {
  for (let i = 0; i < count; i++) pos.unmake();
}
function generateTurns(pos, limit) {
  const player = pos.turn;
  const lines = [];
  const starts = orderedMoves2(pos);
  if (starts.length === 0) {
    if (pos.chainPieceId != null) return [{ moves: [], endChain: true }];
    return [];
  }
  const consider = Math.min(starts.length, Math.max(limit + 6, 16));
  const forced = starts.filter((move) => {
    if (isEndChain(move)) return false;
    const mover = pos.owner[move.pieceId];
    const goal = goalRow(mover, pos.rules);
    let lag = 0;
    for (let id = 0; id < pos.pieceCount; id++) {
      if (pos.owner[id] !== mover) continue;
      lag = Math.max(lag, Math.abs(goal - pos.ys[id]));
    }
    const dist = Math.abs(goal - move.fromY);
    return dist === lag || move.fromY !== goal && move.toY === goal;
  });
  const selected = [];
  const seenStart = /* @__PURE__ */ new Set();
  for (const move of [...forced, ...starts.slice(0, consider)]) {
    const key = `${move.pieceId}:${move.toX},${move.toY}:${move.kind}`;
    if (seenStart.has(key)) continue;
    seenStart.add(key);
    selected.push(move);
  }
  for (const start of selected) {
    if (isEndChain(start)) {
      lines.push({ line: { moves: [], endChain: true }, score: evaluateExtreme(pos, player) - 20 });
      continue;
    }
    pos.make(start);
    const moves = [copyMove(start)];
    let hops = 0;
    let stopped = false;
    while (pos.chainPieceId != null && pos.winner == null && hops < 10) {
      const cont = orderedMoves2(pos).filter((move) => !isEndChain(move));
      if (cont.length === 0) break;
      const hop = cont[0];
      const fwd = (hop.toY - hop.fromY) * forwardDelta(player);
      const goal = goalRow(player, pos.rules);
      if (fwd <= 0 && hop.toY !== goal) {
        const snapshotMoves = moves.map(copyMove);
        pos.make({ kind: "step", pieceId: -1, fromX: -1, fromY: -1, toX: -1, toY: -1 });
        lines.push({
          line: { moves: snapshotMoves, endChain: true },
          score: evaluateExtreme(pos, player)
        });
        pos.unmake();
        stopped = true;
        break;
      }
      pos.make(hop);
      moves.push(copyMove(hop));
      hops += 1;
    }
    if (!stopped) {
      let endChain2 = false;
      if (pos.chainPieceId != null && pos.winner == null) {
        pos.make({ kind: "step", pieceId: -1, fromX: -1, fromY: -1, toX: -1, toY: -1 });
        endChain2 = true;
      }
      lines.push({
        line: { moves: moves.map(copyMove), endChain: endChain2 },
        score: evaluateExtreme(pos, player)
      });
      if (endChain2) pos.unmake();
    }
    for (let i = 0; i < moves.length; i++) pos.unmake();
  }
  lines.sort((a, b) => b.score - a.score);
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const entry of lines) {
    const applied = applyLine(pos, entry.line);
    const key = `${pos.hash}:${pos.winner}:${pos.turn}`;
    undoLine(pos, applied);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry.line);
    if (out.length >= limit) break;
  }
  return out;
}
function generateAllTurns(pos, hopCap = 8, turnCap = 96) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  const consider = (line) => {
    const applied = applyLine(pos, line);
    const key = `${pos.hash}:${pos.winner}:${pos.turn}:${pos.awaitingEqualTurn ? 1 : 0}`;
    undoLine(pos, applied);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ moves: line.moves.map(copyMove), endChain: line.endChain });
  };
  const walk = (moves, hops) => {
    if (out.length >= turnCap) return;
    if (pos.winner != null || pos.chainPieceId == null) {
      consider({ moves, endChain: false });
      return;
    }
    pos.make({ kind: "step", pieceId: -1, fromX: -1, fromY: -1, toX: -1, toY: -1 });
    consider({ moves, endChain: true });
    pos.unmake();
    if (hops >= hopCap) return;
    for (const hop of orderedMoves2(pos).filter((move) => !isEndChain(move))) {
      pos.make(hop);
      walk([...moves, hop], hops + 1);
      pos.unmake();
      if (out.length >= turnCap) return;
    }
  };
  if (pos.chainPieceId != null) {
    walk([], 0);
    return out;
  }
  for (const start of orderedMoves2(pos)) {
    if (isEndChain(start)) continue;
    pos.make(start);
    walk([start], start.kind === "jump" ? 1 : 0);
    pos.unmake();
    if (out.length >= turnCap) break;
  }
  return out;
}
function immediateWin(pos, full = false) {
  const player = pos.turn;
  const turns = full ? generateAllTurns(pos, 8, 64) : generateTurns(pos, 24);
  for (const turn of turns) {
    const applied = applyLine(pos, turn);
    const won = pos.winner === player;
    undoLine(pos, applied);
    if (won) return turn;
  }
  return null;
}
function finishingTurn(pos, full = false) {
  const player = pos.turn;
  const turns = full ? generateAllTurns(pos, 8, 96) : generateTurns(pos, 32);
  let draw = null;
  for (const turn of turns) {
    const applied = applyLine(pos, turn);
    const winner = pos.winner;
    undoLine(pos, applied);
    if (winner === player) return turn;
    if (winner === "draw" && draw == null) draw = turn;
  }
  return draw;
}
function allowsReplyFinish(pos, turn, full = false) {
  const applied = applyLine(pos, turn);
  const finished = pos.winner != null;
  const reply = finished ? null : immediateWin(pos, full);
  undoLine(pos, applied);
  return reply != null;
}
function saferTurn(pos, preferred, full = false) {
  if (pos.winner != null) return preferred;
  if (!allowsReplyFinish(pos, preferred, full)) return preferred;
  const turns = full ? generateAllTurns(pos, 8, 64) : generateTurns(pos, 24);
  let best = null;
  let bestScore = -Infinity;
  const player = pos.turn;
  for (const turn of turns) {
    if (allowsReplyFinish(pos, turn, full)) continue;
    const applied = applyLine(pos, turn);
    const score = evaluateExtreme(pos, player);
    undoLine(pos, applied);
    if (score > bestScore) {
      bestScore = score;
      best = turn;
    }
  }
  return best ?? preferred;
}

// src/engine/endgame.ts
function shouldSolveEndgame(pos) {
  if (pos.winner != null) return false;
  const squares = pos.width * pos.length;
  if (squares <= 12) return true;
  let ownRemain = 0;
  let oppRemain = 0;
  let ownMissing = 0;
  let oppMissing = 0;
  for (let id = 0; id < pos.pieceCount; id++) {
    const goal = pos.owner[id] === 0 ? pos.length - 1 : 0;
    const dist = Math.abs(goal - pos.ys[id]);
    if (pos.owner[id] === pos.turn) {
      ownRemain += dist;
      if (dist > 0) ownMissing += 1;
    } else {
      oppRemain += dist;
      if (dist > 0) oppMissing += 1;
    }
  }
  if (ownMissing + oppMissing <= 2 && ownRemain + oppRemain <= 4) return true;
  if (squares <= 24 && pos.ply >= 10 && ownRemain + oppRemain <= 8) return true;
  if (squares <= 36 && pos.ply >= 16 && ownRemain + oppRemain <= 8) return true;
  return false;
}
function terminalScore(pos) {
  if (pos.winner == null) return null;
  if (pos.winner === "draw") return 0;
  return pos.winner === pos.firstPlayer ? 1 : -1;
}
function canonicalKey(pos) {
  const needMoved = pos.rules.twoSquareFirstMove;
  const needHome = pos.rules.camping === "noReturn";
  const pieces = [];
  for (let id = 0; id < pos.pieceCount; id++) {
    let token = `${pos.owner[id]}${pos.xs[id]}${pos.ys[id]}`;
    if (needMoved) token += pos.hasMoved[id];
    if (needHome) token += pos.leftHome[id];
    pieces.push(token);
  }
  pieces.sort();
  return `${pos.turn}:${pos.firstPlayer}:${pos.awaitingEqualTurn ? 1 : 0}:${pos.winner ?? "-"}:${pieces.join("")}`;
}
function solveGraph(state, limits) {
  const started = Date.now();
  const maxStates = limits.maxStates ?? Math.max(limits.maxNodes, 8e4);
  const start = new FastPos(state);
  const startKey = canonicalKey(start);
  const snapshots = /* @__PURE__ */ new Map();
  const edges = /* @__PURE__ */ new Map();
  const queue = [start.toGameState()];
  snapshots.set(startKey, start.toGameState());
  while (queue.length > 0) {
    if (snapshots.size > maxStates) {
      return { outcome: "unknown", turn: null, states: snapshots.size, reason: "state cap" };
    }
    if (Date.now() - started > limits.timeMs) {
      return { outcome: "unknown", turn: null, states: snapshots.size, reason: "time cap" };
    }
    const current = queue.pop();
    const pos = new FastPos(current);
    const key = canonicalKey(pos);
    if (terminalScore(pos) != null) {
      edges.set(key, []);
      continue;
    }
    const succs = [];
    for (const turn of generateAllTurns(pos, 8, 240)) {
      const applied = applyLine(pos, turn);
      const nextKey = canonicalKey(pos);
      succs.push({ key: nextKey, turn });
      if (!snapshots.has(nextKey)) {
        const snap = pos.toGameState();
        snapshots.set(nextKey, snap);
        queue.push(snap);
      }
      undoLine(pos, applied);
    }
    edges.set(key, succs);
  }
  const score = /* @__PURE__ */ new Map();
  const unknown = /* @__PURE__ */ new Set();
  for (const [key, snap] of snapshots) {
    const done = terminalScore(new FastPos(snap));
    if (done != null) score.set(key, done);
    else unknown.add(key);
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const key of [...unknown]) {
      const snap = snapshots.get(key);
      const succs = edges.get(key) ?? [];
      const maximizing = snap.turn === snap.firstPlayer;
      let best = maximizing ? -2 : 2;
      let unresolved = 0;
      let decided = false;
      for (const next of succs) {
        const value = score.get(next.key);
        if (value == null) {
          unresolved += 1;
          continue;
        }
        if (maximizing) {
          if (value > best) best = value;
          if (best === 1) {
            decided = true;
            break;
          }
        } else {
          if (value < best) best = value;
          if (best === -1) {
            decided = true;
            break;
          }
        }
      }
      if (!decided && unresolved > 0) continue;
      score.set(key, best === -2 || best === 2 ? 0 : best);
      unknown.delete(key);
      changed = true;
    }
  }
  for (const key of unknown) score.set(key, 0);
  const result = score.get(startKey) ?? 0;
  const want = result;
  const choice = (edges.get(startKey) ?? []).find((edge) => (score.get(edge.key) ?? 0) === want) ?? (edges.get(startKey) ?? [])[0];
  return {
    outcome: result > 0 ? "first" : result < 0 ? "second" : "draw",
    turn: choice?.turn ?? null,
    states: snapshots.size,
    reason: "solved"
  };
}
function solveEndgame(state, limits) {
  const pos = new FastPos(state);
  const win = immediateWin(pos, true);
  if (win) {
    return { solved: true, score: WIN, turn: win, nodes: 0, depth: 0 };
  }
  if (pos.width * pos.length <= 24) {
    const graph = solveGraph(state, limits);
    if (graph.outcome !== "unknown") {
      const firstToMove = state.turn === state.firstPlayer;
      const score = graph.outcome === "draw" ? 0 : graph.outcome === "first" === firstToMove ? WIN : -WIN;
      return {
        solved: true,
        score,
        turn: graph.turn,
        nodes: graph.states,
        depth: graph.states
      };
    }
  }
  const player = pos.turn;
  const deadline = Date.now() + Math.max(20, limits.timeMs);
  let nodes = 0;
  const tt = /* @__PURE__ */ new Map();
  const search = (depth, alpha2, beta) => {
    nodes += 1;
    if (pos.winner != null) {
      if (pos.winner === "draw") return 0;
      return pos.winner === player ? WIN - pos.ply : -WIN + pos.ply;
    }
    if (depth <= 0 || nodes >= limits.maxNodes || Date.now() >= deadline) return Number.NaN;
    const key = canonicalKey(pos);
    const hit = tt.get(key);
    if (hit != null) return hit;
    const maximizing = pos.turn === player;
    const turns = generateAllTurns(pos, 8, 80);
    if (turns.length === 0) return 0;
    let best = maximizing ? -Infinity : Infinity;
    let complete2 = true;
    for (const turn of turns) {
      const applied = applyLine(pos, turn);
      const score = search(depth - 1, alpha2, beta);
      undoLine(pos, applied);
      if (Number.isNaN(score)) {
        complete2 = false;
        continue;
      }
      if (maximizing) {
        if (score > best) best = score;
        if (best > alpha2) alpha2 = best;
      } else {
        if (score < best) best = score;
        if (best < beta) beta = best;
      }
      if (alpha2 >= beta) break;
    }
    if (!complete2 || !Number.isFinite(best)) return Number.NaN;
    tt.set(key, best);
    return best;
  };
  const root = generateAllTurns(pos, 8, 80);
  let bestTurn = root[0] ?? null;
  let bestScore = -Infinity;
  let complete = root.length > 0;
  let alpha = -Infinity;
  for (const turn of root) {
    const applied = applyLine(pos, turn);
    const score = search(limits.maxDepth - 1, alpha, Infinity);
    undoLine(pos, applied);
    if (Number.isNaN(score)) {
      complete = false;
      continue;
    }
    if (score > bestScore) {
      bestScore = score;
      bestTurn = turn;
    }
    if (score > alpha) alpha = score;
  }
  const solved = Number.isFinite(bestScore) && (complete || Math.abs(bestScore) > WIN / 2);
  return {
    solved,
    score: solved ? bestScore : 0,
    turn: bestTurn,
    nodes,
    depth: solved ? limits.maxDepth : 0
  };
}
function chooseEndgameTurn(state, limits) {
  const pos = new FastPos(state);
  if (!shouldSolveEndgame(pos) && pos.width * pos.length > 36) return null;
  if (shouldSolveEndgame(pos)) {
    const graph = solveGraph(state, { ...limits, timeMs: Math.min(limits.timeMs, 1200), maxStates: 8e4 });
    if (graph.outcome !== "unknown" && graph.turn) {
      return { moves: graph.turn.moves, endChain: graph.turn.endChain };
    }
  }
  const result = solveEndgame(state, limits);
  if (!result.solved || !result.turn) return null;
  return { moves: result.turn.moves, endChain: result.turn.endChain };
}

// src/engine/search.ts
var EXACT = 0;
var LOWER = 1;
var UPPER = 2;
var Search = class {
  pos;
  deadline;
  nodes = 0;
  stopped = false;
  player;
  beam;
  useTT;
  fullTurns;
  progressBonus;
  shrinkBeam;
  leafThreats;
  rawRootAlpha;
  tt;
  constructor(pos, limits, player, tt) {
    this.pos = pos;
    this.deadline = Date.now() + Math.max(20, limits.timeMs);
    this.player = player;
    this.beam = limits.beam ?? 12;
    this.useTT = limits.useTT ?? true;
    this.fullTurns = limits.fullTurns ?? false;
    this.progressBonus = limits.progressBonus ?? true;
    this.shrinkBeam = limits.shrinkBeam ?? true;
    this.leafThreats = limits.leafThreats ?? false;
    this.rawRootAlpha = limits.rawRootAlpha ?? true;
    this.tt = tt;
  }
  timeUp() {
    if ((this.nodes & 63) === 0 && Date.now() >= this.deadline) this.stopped = true;
    return this.stopped;
  }
  key() {
    return this.pos.hash ^ this.pos.firstPlayer * 2654435769 ^ (this.pos.awaitingEqualTurn ? 2246822507 : 0) | 0;
  }
  turns(limit) {
    if (this.fullTurns) return generateAllTurns(this.pos, 8, Math.max(limit, 48));
    return generateTurns(this.pos, limit);
  }
  go(depth, alpha, beta) {
    this.nodes += 1;
    if (this.pos.winner != null || depth <= 0 || this.timeUp()) {
      let score = evaluateExtreme(this.pos, this.player);
      if (this.leafThreats && this.pos.winner == null) {
        const threat = immediateWin(this.pos, false);
        if (threat) score += this.pos.turn === this.player ? WIN / 4 : -WIN / 4;
      }
      return score;
    }
    const hash = this.key();
    if (this.useTT) {
      const hit = this.tt.get(hash);
      if (hit && hit.depth >= depth) {
        if (hit.flag === EXACT) return hit.score;
        if (hit.flag === LOWER && hit.score >= beta) return hit.score;
        if (hit.flag === UPPER && hit.score <= alpha) return hit.score;
      }
    }
    const maximizing = this.pos.turn === this.player;
    const beam = this.shrinkBeam ? Math.max(6, this.beam - (depth > 2 ? 2 : 0)) : this.beam;
    const turns = this.turns(beam);
    if (turns.length === 0) return evaluateExtreme(this.pos, this.player);
    const ttMove = this.useTT ? this.tt.get(hash)?.turn : void 0;
    if (ttMove) {
      const idx = turns.findIndex(
        (turn) => turn.endChain === ttMove.endChain && turn.moves.length === ttMove.moves.length && turn.moves.every((move, i) => move.toX === ttMove.moves[i]?.toX && move.toY === ttMove.moves[i]?.toY)
      );
      if (idx > 0) {
        const [picked] = turns.splice(idx, 1);
        turns.unshift(picked);
      }
    }
    let best = maximizing ? -Infinity : Infinity;
    let bestTurn = turns[0];
    let flag = maximizing ? UPPER : LOWER;
    const alpha0 = alpha;
    const beta0 = beta;
    for (const turn of turns) {
      const applied = applyLine(this.pos, turn);
      const score = this.go(depth - 1, alpha, beta);
      undoLine(this.pos, applied);
      if (maximizing) {
        if (score > best) {
          best = score;
          bestTurn = turn;
        }
        if (best > alpha) alpha = best;
      } else {
        if (score < best) {
          best = score;
          bestTurn = turn;
        }
        if (best < beta) beta = best;
      }
      if (alpha >= beta || this.stopped) break;
    }
    if (this.useTT && !this.stopped) {
      if (maximizing) {
        if (best <= alpha0) flag = UPPER;
        else if (best >= beta0) flag = LOWER;
        else flag = EXACT;
      } else if (best >= beta0) flag = LOWER;
      else if (best <= alpha0) flag = UPPER;
      else flag = EXACT;
      this.tt.set(hash, { depth, score: best, flag, turn: bestTurn });
      if (this.tt.size > 18e4) this.tt.clear();
    }
    return best;
  }
};
function chooseSearchTurn(state, limits) {
  const pos = new FastPos(state);
  const win = immediateWin(pos, limits.fullTurns);
  if (win) {
    return { moves: win.moves, endChain: win.endChain, stats: { nodes: 0, depth: 0, score: WIN } };
  }
  const player = pos.turn;
  const tt = /* @__PURE__ */ new Map();
  const search = new Search(pos, limits, player, tt);
  let best = generateTurns(pos, 12)[0] ?? { moves: [], endChain: pos.chainPieceId != null };
  let bestScore = -Infinity;
  let reached = 0;
  for (let depth = 1; depth <= limits.maxDepth; depth++) {
    if (search.timeUp()) break;
    const beam = limits.beam ?? (depth <= 2 ? 16 : 14);
    search.beam = beam;
    const root = search.turns(beam);
    if (root.length === 0) break;
    let depthBest = root[0];
    let depthScore = -Infinity;
    let completed = true;
    const before = sideFeatures(pos, player);
    let alpha = -Infinity;
    for (const turn of root) {
      if (search.timeUp()) {
        completed = false;
        break;
      }
      const applied = applyLine(pos, turn);
      let score = search.go(depth - 1, alpha, Infinity);
      const raw = score;
      const after = sideFeatures(pos, player);
      undoLine(pos, applied);
      if (search.progressBonus && (after.remain < before.remain || after.holes < before.holes || after.lag < before.lag)) {
        score += 12;
      }
      if (score > depthScore) {
        depthScore = score;
        depthBest = turn;
      }
      const window = search.rawRootAlpha ? raw : score;
      if (window > alpha) alpha = window;
    }
    if (!completed && reached > 0) break;
    best = depthBest;
    bestScore = depthScore;
    reached = depth;
    if (depthScore > WIN / 2) break;
  }
  return {
    moves: best.moves,
    endChain: best.endChain,
    stats: { nodes: search.nodes, depth: reached, score: bestScore }
  };
}

// src/engine/ai.ts
var LIMITS2 = {
  easy: { timeMs: 40, maxDepth: 1 },
  medium: { timeMs: 250, maxDepth: 1 },
  hard: { timeMs: 1400, maxDepth: 3 },
  extreme: { timeMs: 2800, maxDepth: 6 },
  impossible: { timeMs: 4500, maxDepth: 8 }
};
function winningTurn(state) {
  const pos = new FastPos(state);
  const player = pos.turn;
  for (const turn of generateTurns(pos, 24)) {
    const applied = applyLine(pos, turn);
    const won = pos.winner === player;
    undoLine(pos, applied);
    if (won) return turn;
  }
  return null;
}
function pickEasyTurn(state, rng) {
  const win = winningTurn(state);
  if (win && rng() < 0.7) return win;
  const moves = [];
  let current = cloneState(state);
  current.history = [];
  while (current.winner == null) {
    const legal = legalMoves(current);
    if (legal.length === 0) break;
    const forward = legal.filter((move2) => {
      const piece = current.pieces.find((entry) => entry.id === move2.pieceId);
      if (!piece) return false;
      return (move2.toY - move2.fromY) * forwardDelta(piece.owner) > 0;
    });
    const finishing = legal.filter((move2) => {
      const piece = current.pieces.find((entry) => entry.id === move2.pieceId);
      if (!piece) return false;
      return move2.toY === goalRow(piece.owner, current.rules) && piece.y !== move2.toY;
    });
    let move = legal[Math.floor(rng() * legal.length)];
    if (finishing.length > 0 && rng() < 0.35) {
      move = finishing[Math.floor(rng() * finishing.length)];
    } else if (rng() < 0.55 && forward.length > 0) {
      move = forward[Math.floor(rng() * forward.length)];
    }
    moves.push(move);
    current = applyMove(current, move, false);
    if (current.chainPieceId == null) break;
    if (moves.length >= 12 || rng() < 0.45) {
      current = endChain(current);
      return { moves, endChain: true };
    }
  }
  if (moves.length === 0) throw new Error("No legal moves");
  return { moves, endChain: current.chainPieceId != null };
}
function pickMediumTurn(state, rng) {
  const win = winningTurn(state);
  if (win) return win;
  const pos = new FastPos(state);
  const turns = generateTurns(pos, 14);
  if (turns.length === 0) throw new Error("No legal moves");
  const scored = turns.map((turn) => {
    const applied = applyLine(pos, turn);
    const score = evaluateExtreme(pos, state.turn);
    undoLine(pos, applied);
    return { turn, score };
  });
  scored.sort((a, b) => b.score - a.score);
  if (scored.length > 1 && rng() < 0.1) return scored[1].turn;
  return scored[0].turn;
}
function pickHardTurn(state, timeMs) {
  const win = winningTurn(state);
  if (win) return win;
  const chosen = chooseSearchTurn(state, { timeMs, maxDepth: 3, beam: 12, useTT: true, rawRootAlpha: true });
  return { moves: chosen.moves, endChain: chosen.endChain };
}
function pickExtremeTurn(state, timeMs) {
  const chosen = chooseSearchTurn(state, { timeMs, maxDepth: 6, beam: 16, useTT: true, rawRootAlpha: true });
  return { moves: chosen.moves, endChain: chosen.endChain };
}
function pickImpossibleTurn(state, timeMs) {
  const pos = new FastPos(state);
  const squares = pos.width * pos.length;
  const fullTurns = squares <= 48;
  const win = immediateWin(pos, fullTurns);
  if (win) return win;
  if (pos.awaitingEqualTurn) {
    const finish = finishingTurn(pos, true);
    if (finish) return finish;
  }
  if (shouldSolveEndgame(pos) || squares <= 12) {
    const solved = chooseEndgameTurn(state, {
      timeMs: Math.min(900, Math.max(80, Math.floor(timeMs * 0.3))),
      maxNodes: 12e4,
      maxDepth: 20
    });
    if (solved) return solved;
  }
  const chosen = chooseSearchTurn(state, {
    timeMs: Math.max(80, timeMs),
    maxDepth: 6,
    beam: 16,
    useTT: true,
    rawRootAlpha: true
  });
  const safe = saferTurn(pos, { moves: chosen.moves, endChain: chosen.endChain }, fullTurns);
  return { moves: safe.moves, endChain: safe.endChain };
}
function chooseTurn(state, difficulty, options = {}) {
  const current = cloneState(state);
  current.history = [];
  if (isFourPlayer(current.rules)) return chooseFourTurn(current, difficulty, options);
  const rng = options.rng ?? Math.random;
  const budget = options.timeMs ?? LIMITS2[difficulty].timeMs;
  if (current.chainPieceId != null && legalMoves(current).length === 0) {
    throw new Error("Chain has no continuation");
  }
  if (difficulty === "easy") return pickEasyTurn(current, rng);
  if (difficulty === "medium") return pickMediumTurn(current, rng);
  if (difficulty === "hard") return pickHardTurn(current, budget);
  if (difficulty === "impossible") return pickImpossibleTurn(current, budget);
  return pickExtremeTurn(current, budget);
}
export {
  FastPos,
  chooseSearchTurn,
  chooseTurn,
  evaluateExtreme,
  setEvalWeights
};
