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
function onFrontRow(x, y, player, rules) {
  if (!isFourPlayer(rules) || rules.fourFinish === "anyOther") return false;
  if (player === 0) return y === rules.length - 2;
  if (player === 1) return x === rules.width - 2;
  if (player === 2) return y === 1;
  return x === 1;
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
function isGoalSquare(x, y, player, rules) {
  return onGoalEdge(x, y, player, rules);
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
    chainVisited: cloneVisited(state.chainVisited),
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
function pieceAt(state, x, y) {
  return state.pieces.find((piece) => piece.x === x && piece.y === y) ?? null;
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
function startXsFromState(state) {
  const side = (owner) => state.pieces.filter((piece) => piece.owner === owner).sort((a, b) => a.id - b.id).map((piece) => piece.x);
  return { 0: side(0), 1: side(1) };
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
    chainVisited: null,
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
function cloneVisited(visited) {
  if (!visited) return visited ?? null;
  return visited.map((square) => ({ x: square.x, y: square.y }));
}
function squareKey(x, y) {
  return `${x},${y}`;
}
function chainVisitedSquares(state) {
  if (state.chainPieceId == null) return [];
  if (state.chainVisited && state.chainVisited.length > 0) {
    return state.chainVisited;
  }
  const squares = [];
  const seen = /* @__PURE__ */ new Set();
  const add = (x, y) => {
    const key = squareKey(x, y);
    if (seen.has(key)) return;
    seen.add(key);
    squares.push({ x, y });
  };
  const piece = state.pieces.find((entry) => entry.id === state.chainPieceId);
  if (piece) add(piece.x, piece.y);
  let cursor = state;
  while (cursor.lastMove && cursor.lastMove.kind === "jump" && cursor.lastMove.pieceId === state.chainPieceId) {
    add(cursor.lastMove.fromX, cursor.lastMove.fromY);
    add(cursor.lastMove.toX, cursor.lastMove.toY);
    const previous = cursor.history[cursor.history.length - 1];
    if (!previous) break;
    cursor = previous;
    if (cursor.chainPieceId == null) break;
  }
  return squares;
}
function chainHasVisited(state, x, y) {
  return chainVisitedSquares(state).some((square) => square.x === x && square.y === y);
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
    if (state.chainPieceId != null && chainHasVisited(state, toX, toY)) continue;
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
function lateralVector(player, rules) {
  const [, fy] = forwardVector(player, rules);
  return fy !== 0 ? [1, 0] : [0, 1];
}
function goalHeldByOther(state, player, x, y) {
  const occupant = pieceAt(state, x, y);
  return occupant != null && occupant.owner !== player;
}
function waitingPieceCredits(state, piece, player) {
  if (!onFrontRow(piece.x, piece.y, player, state.rules)) return false;
  const [fx, fy] = forwardVector(player, state.rules);
  const [lx, ly] = lateralVector(player, state.rules);
  const aheadX = piece.x + fx;
  const aheadY = piece.y + fy;
  if (isGoalSquare(aheadX, aheadY, player, state.rules) && goalHeldByOther(state, player, aheadX, aheadY)) {
    return true;
  }
  for (const side of [-1, 1]) {
    const diagX = aheadX + lx * side;
    const diagY = aheadY + ly * side;
    if (isGoalSquare(diagX, diagY, player, state.rules) && goalHeldByOther(state, player, diagX, diagY)) {
      return true;
    }
  }
  return false;
}
function fourOppositeHasWon(state, player) {
  const goals = goalSquares(player, state.rules);
  let ownOnGoal = 0;
  for (const square of goals) {
    const occupant = pieceAt(state, square.x, square.y);
    if (!occupant) return false;
    if (occupant.owner === player) ownOnGoal += 1;
  }
  if (ownOnGoal < 1) return false;
  const own = state.pieces.filter((piece) => piece.owner === player);
  if (own.length === 0) return false;
  return own.every(
    (piece) => onGoalEdge(piece.x, piece.y, player, state.rules) || waitingPieceCredits(state, piece, player)
  );
}
function playerHasWon(state, player) {
  const own = state.pieces.filter((piece) => piece.owner === player);
  if (isFourPlayer(state.rules)) {
    if (state.rules.fourFinish === "anyOther") {
      return own.length > 0 && own.every((piece) => onGoalEdge(piece.x, piece.y, player, state.rules));
    }
    return fourOppositeHasWon(state, player);
  }
  if (usesCustomPieces(state.rules) || state.rules.camping === "strict" || state.rules.camping === "noReturn") {
    return own.length > 0 && own.every((piece) => onGoalEdge(piece.x, piece.y, player, state.rules));
  }
  const goal = goalRow(player, state.rules);
  const row = piecesOnRow(state, goal);
  if (row.length !== state.rules.width) return false;
  return row.some((piece) => piece.owner === player);
}
function finishedPlayers(state) {
  return playersInGame(state.rules).filter((player) => playerHasWon(state, player));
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
  state.chainVisited = null;
}
function settleTurn(state, mover) {
  if (isFourPlayer(state.rules)) {
    const finished = finishedPlayers(state);
    if (finished.length === 1) {
      state.winner = finished[0];
      clearChain(state);
      return;
    }
    if (finished.length > 1) {
      state.winner = "draw";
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
  const continueChain = next.rules.chainJumps && legal.kind === "jump" && finishedPlayers(next).length === 0;
  if (continueChain) {
    next.chainPieceId = piece.id;
    next.chainLength = Math.max(
      Math.abs((legal.overX ?? legal.fromX) - legal.fromX),
      Math.abs((legal.overY ?? legal.fromY) - legal.fromY)
    );
    next.chainDx = Math.sign(legal.toX - legal.fromX);
    next.chainDy = Math.sign(legal.toY - legal.fromY);
    const visited = state.chainPieceId != null ? cloneVisited(chainVisitedSquares(state)) ?? [] : [];
    if (visited.length === 0) {
      visited.push({ x: legal.fromX, y: legal.fromY });
    }
    if (!visited.some((square) => square.x === legal.toX && square.y === legal.toY)) {
      visited.push({ x: legal.toX, y: legal.toY });
    }
    next.chainVisited = visited;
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
function undo(state) {
  const previous = state.history[state.history.length - 1];
  if (!previous) return state;
  const restored = cloneState(previous, false);
  restored.history = state.history.slice(0, -1).map((entry) => cloneState(entry, false));
  return restored;
}
function undoToHuman(state, human, vsComputer) {
  let current = undo(state);
  if (!vsComputer) return current;
  while (current.history.length > 0 && (current.turn !== human || current.chainPieceId != null)) {
    current = undo(current);
  }
  return current;
}
function undoLearn(state, human) {
  return undoToHuman(state, human, true);
}
function undoLearnTimes(state, human, times) {
  let current = state;
  for (let i = 0; i < times; i++) {
    if (current.history.length === 0) break;
    current = undoLearn(current, human);
  }
  return current;
}
function undoToHumans(state, humans, vsComputer) {
  let current = undo(state);
  if (!vsComputer) return current;
  while (current.history.length > 0 && (!humans.includes(current.turn) || current.chainPieceId != null)) {
    current = undo(current);
  }
  return current;
}
function baselineTaken(state, owner, x, ignoreId) {
  const y = homeRow(owner, state.rules);
  return state.pieces.find((piece) => piece.x === x && piece.y === y && piece.id !== ignoreId) ?? null;
}
function remember(state, recordHistory) {
  const next = cloneState(state, false);
  next.history = recordHistory ? [...state.history, cloneState(state, false)] : [];
  return next;
}
function placeSetupPiece(state, pieceId, x, recordHistory = true) {
  if (!inSetup(state)) throw new Error("Setup is already finished");
  const piece = state.pieces.find((entry) => entry.id === pieceId);
  if (!piece) throw new Error("Missing piece");
  if (state.setupReady?.[piece.owner === 1 ? 1 : 0]) {
    throw new Error("That side is already ready");
  }
  if (!Number.isInteger(x) || x < 0 || x >= state.rules.width) {
    throw new Error("Start square is off the board");
  }
  const y = homeRow(piece.owner, state.rules);
  if (piece.y !== y) throw new Error("Pieces stay on their baseline during setup");
  if (piece.x === x) return state;
  const occupant = baselineTaken(state, piece.owner, x, piece.id);
  if (occupant && occupant.owner !== piece.owner) {
    throw new Error("That square is occupied");
  }
  const next = remember(state, recordHistory);
  const moving = next.pieces.find((entry) => entry.id === pieceId);
  if (!moving) throw new Error("Missing piece");
  if (occupant) {
    const other = next.pieces.find((entry) => entry.id === occupant.id);
    if (!other) throw new Error("Missing piece");
    other.x = moving.x;
  }
  moving.x = x;
  return next;
}
function confirmSetup(state, player, recordHistory = true) {
  if (!inSetup(state)) return state;
  const seat = player === 1 ? 1 : 0;
  if (state.setupReady?.[seat]) return maybeBeginRace(state, recordHistory);
  const next = remember(state, recordHistory);
  const ready = [
    next.setupReady?.[0] === true,
    next.setupReady?.[1] === true
  ];
  ready[seat] = true;
  next.setupReady = ready;
  return maybeBeginRace(next, false);
}
function maybeBeginRace(state, _recordHistory) {
  if (!inSetup(state)) return state;
  if (!state.setupReady?.[0] || !state.setupReady?.[1]) return state;
  const next = cloneState(state, false);
  next.setup = false;
  next.startXs = startXsFromState(next);
  next.turn = next.firstPlayer;
  next.ply = 0;
  next.lastMove = null;
  next.history = [];
  return next;
}
function sensibleStartXs(rules) {
  const count = resolvedPieceCount(rules);
  const width = rules.width;
  if (count <= 1) return [Math.floor((width - 1) / 2)];
  if (count >= width) return Array.from({ length: width }, (_, i) => i);
  const chosen = [];
  const taken = /* @__PURE__ */ new Set();
  for (let i = 0; i < count; i++) {
    let x = Math.round(i * (width - 1) / (count - 1));
    if (taken.has(x)) {
      let found = -1;
      for (let delta = 1; delta < width; delta++) {
        if (x - delta >= 0 && !taken.has(x - delta)) {
          found = x - delta;
          break;
        }
        if (x + delta < width && !taken.has(x + delta)) {
          found = x + delta;
          break;
        }
      }
      x = found === -1 ? x : found;
    }
    taken.add(x);
    chosen.push(x);
  }
  return chosen.sort((a, b) => a - b);
}
function applyComputerSetup(state, player, recordHistory = true) {
  if (!inSetup(state)) return state;
  const xs = sensibleStartXs(state.rules);
  const own = state.pieces.filter((piece) => piece.owner === player).sort((a, b) => a.id - b.id);
  let next = state;
  for (let i = 0; i < own.length; i++) {
    const piece = next.pieces.find((entry) => entry.id === own[i].id);
    if (!piece) continue;
    next = placeSetupPiece(next, piece.id, xs[i], recordHistory);
  }
  return confirmSetup(next, player, recordHistory);
}
function setupSquares(state, player) {
  if (!inSetup(state)) return [];
  const y = homeRow(player, state.rules);
  const squares = [];
  for (let x = 0; x < state.rules.width; x++) squares.push({ x, y });
  return squares;
}
function replayEvents(rules, firstPlayer, events, startXs) {
  const hasSetupEvents = events.some((event) => event.kind === "place" || event.kind === "ready");
  let state = startXs ? createGame(rules, firstPlayer, { startXs }) : createGame(rules, firstPlayer, { setup: hasSetupEvents });
  let openingSetupDone = !inSetup(state);
  for (let index = 0; index < events.length; index++) {
    const event = events[index];
    if (startXs && !openingSetupDone && (event.kind === "place" || event.kind === "ready")) {
      continue;
    }
    if ((event.kind === "place" || event.kind === "ready") && state.winner === "draw" && !state.tiebreaker) {
      state = beginTiebreaker(state);
    }
    if (event.kind === "move") state = applyMove(state, event.move, true, false);
    else if (event.kind === "end-chain") {
      if (state.chainPieceId == null) throw new Error("No chain to end");
      state = endChain(state, false);
    } else if (event.kind === "undo") state = undo(state);
    else if (event.kind === "place") state = placeSetupPiece(state, event.pieceId, event.x, true);
    else if (event.kind === "ready") state = confirmSetup(state, event.player, true);
    else throw new Error("Unknown event");
    if (!inSetup(state)) openingSetupDone = true;
  }
  return state;
}
function resultLabel(winner, names) {
  if (winner == null) return "";
  if (winner === "draw") return "The game is a tie.";
  return `${names[winner] ?? "A player"} wins.`;
}
function squareName(x, y) {
  return `${String.fromCharCode(65 + x)}${y + 1}`;
}
function describeMove(move) {
  const from = squareName(move.fromX, move.fromY);
  const to = squareName(move.toX, move.toY);
  if (move.kind === "jump") {
    const over = move.overX != null && move.overY != null ? squareName(move.overX, move.overY) : "?";
    return `${from} jumps ${over} to ${to}`;
  }
  if (move.kind === "double") return `${from} leaps to ${to}`;
  return `${from} to ${to}`;
}
export {
  applyComputerSetup,
  applyMove,
  beginTiebreaker,
  chainVisitedSquares,
  clonePieces,
  cloneRules,
  cloneStartXs,
  cloneState,
  confirmSetup,
  createGame,
  describeMove,
  endChain,
  findLegalMove,
  forwardDelta,
  forwardVector,
  goalRow,
  goalSquares,
  homeRow,
  inBounds,
  inSetup,
  isFourPlayer,
  isGameOver,
  isGoalSquare,
  legalMoves,
  legalMovesForPiece,
  movesEqual,
  nextPlayer,
  normalizeRules,
  normalizeStartXs,
  occupancy,
  onFrontRow,
  onGoalEdge,
  onHomeEdge,
  opponentOf,
  pieceAt,
  placeSetupPiece,
  playerHasWon,
  playersInGame,
  progressOf,
  replayEvents,
  resolvedPieceCount,
  resultLabel,
  sensibleStartXs,
  setupSquares,
  squareName,
  startXsFromState,
  startingSquares,
  tiebreakerPieceCount,
  undo,
  undoLearn,
  undoLearnTimes,
  undoToHuman,
  undoToHumans,
  usesCustomPieces
};
