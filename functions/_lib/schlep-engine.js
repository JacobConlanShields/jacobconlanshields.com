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
  equalTurns: false,
  playerCount: 2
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
function goalSquares(player, rules) {
  const squares = [];
  if (!isFourPlayer(rules)) {
    const y = goalRow(player, rules);
    for (let x = 0; x < rules.width; x++) squares.push({ x, y });
    return squares;
  }
  if (player === 0) {
    for (let x = 1; x <= 10; x++) squares.push({ x, y: rules.length - 1 });
  } else if (player === 1) {
    for (let y = 1; y <= 10; y++) squares.push({ x: rules.width - 1, y });
  } else if (player === 2) {
    for (let x = 1; x <= 10; x++) squares.push({ x, y: 0 });
  } else {
    for (let y = 1; y <= 10; y++) squares.push({ x: 0, y });
  }
  return squares;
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
    history: keepHistory ? state.history.map((entry) => cloneState(entry, false)) : []
  };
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
  rules.playerCount = rules.playerCount === 4 ? 4 : 2;
  if (rules.playerCount === 4) {
    rules.width = 12;
    rules.length = 12;
    rules.pieceCount = 10;
    rules.twoSquareFirstMove = false;
    rules.equalTurns = false;
    rules.camping = rules.camping === "noReturn" ? "noReturn" : "strict";
    return rules;
  }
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
function createGame(partial = {}, firstPlayer = 0) {
  const rules = normalizeRules(partial);
  const pieces = [];
  let id = 0;
  if (isFourPlayer(rules)) {
    for (const owner of playersInGame(rules)) {
      for (let i = 1; i <= 10; i++) {
        const x = owner === 1 ? 0 : owner === 3 ? 11 : i;
        const y = owner === 0 ? 0 : owner === 2 ? 11 : i;
        pieces.push({
          id: id++,
          owner,
          x,
          y,
          hasMoved: false,
          leftHome: false
        });
      }
    }
  } else {
    const squares = startingSquares(rules);
    for (const owner of [0, 1]) {
      const y = homeRow(owner, rules);
      for (const x of squares) {
        pieces.push({
          id: id++,
          owner,
          x,
          y,
          hasMoved: false,
          leftHome: false
        });
      }
    }
  }
  const start = startingFirstPlayer(firstPlayer, rules);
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
    history: []
  };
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
  if (isGameOver(state)) return [];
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
  if (isFourPlayer(state.rules) || state.rules.camping === "strict" || state.rules.camping === "noReturn") {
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
function applyMove(state, move, recordHistory = true) {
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
  return next;
}
function endChain(state) {
  if (state.chainPieceId == null || isGameOver(state)) return state;
  const next = cloneState(state, false);
  next.history = [...state.history, cloneState(state, false)];
  const mover = state.turn;
  settleTurn(next, mover);
  return next;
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
function undoToHumans(state, humans, vsComputer) {
  let current = undo(state);
  if (!vsComputer) return current;
  while (current.history.length > 0 && (!humans.includes(current.turn) || current.chainPieceId != null)) {
    current = undo(current);
  }
  return current;
}
function replayEvents(rules, firstPlayer, events) {
  let state = createGame(rules, firstPlayer);
  for (const event of events) {
    if (event.kind === "move") state = applyMove(state, event.move, true);
    else if (event.kind === "end-chain") {
      if (state.chainPieceId == null) throw new Error("No chain to end");
      state = endChain(state);
    } else if (event.kind === "undo") state = undo(state);
    else throw new Error("Unknown event");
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
  applyMove,
  clonePieces,
  cloneRules,
  cloneState,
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
  isFourPlayer,
  isGameOver,
  legalMoves,
  legalMovesForPiece,
  movesEqual,
  nextPlayer,
  normalizeRules,
  occupancy,
  onGoalEdge,
  onHomeEdge,
  opponentOf,
  pieceAt,
  playerHasWon,
  playersInGame,
  progressOf,
  replayEvents,
  resolvedPieceCount,
  resultLabel,
  squareName,
  startingSquares,
  undo,
  undoToHuman,
  undoToHumans
};
