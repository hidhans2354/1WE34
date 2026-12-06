/* Iterative deepening minimax runs in a worker so the phone UI stays smooth. */
importScripts("chess.js");
const C = self.ChessCore;
const VALUES = C.VALUES;
class SearchTimeout extends Error {}
function checkTime(deadline) { if (performance.now() >= deadline) throw new SearchTimeout(); }
function orderScore(state, move) {
  const mover = state.board[move.from].toLowerCase();
  let victim = state.board[move.to].toLowerCase();
  if (move.enPassant) victim = "p";
  return (VALUES[victim] || 0) * 10 - VALUES[mover] + (move.promotion ? VALUES[move.promotion] + 800 : 0);
}
function search(state, depth, alpha, beta, ply, deadline) {
  checkTime(deadline);
  const moves = C.legalMoves(state);
  checkTime(deadline);
  if (!moves.length) {
    if (C.inCheck(state)) return state.turn === "w" ? -C.MATE + ply : C.MATE - ply;
    return 0;
  }
  if (depth <= 0) return C.evaluate(state);
  moves.sort((a,b) => orderScore(state,b) - orderScore(state,a));
  const maximizing = state.turn === "w";
  let best = maximizing ? -C.MATE : C.MATE;
  for (const move of moves) {
    const score = search(C.applyUnchecked(state,move), depth-1, alpha, beta, ply+1, deadline);
    if (maximizing) { best = Math.max(best,score); alpha = Math.max(alpha,best); }
    else { best = Math.min(best,score); beta = Math.min(beta,best); }
    if (alpha >= beta) break;
  }
  return best;
}
function chooseMove(state, maxDepth, timeLimit) {
  const deadline = performance.now() + timeLimit;
  const moves = C.legalMoves(state);
  if (!moves.length) return null;
  moves.sort((a,b) => orderScore(state,b) - orderScore(state,a));
  let chosen = moves[0];
  const maximizing = state.turn === "w";
  for (let depth=1; depth<=maxDepth; depth++) {
    let iterationMove=null, iterationBest=maximizing?-C.MATE:C.MATE;
    let alpha=-C.MATE, beta=C.MATE;
    try {
      for (const move of moves) {
        checkTime(deadline);
        const score = search(C.applyUnchecked(state,move),depth-1,alpha,beta,1,deadline);
        if (iterationMove===null || (maximizing?score>iterationBest:score<iterationBest)) {
          iterationMove=move; iterationBest=score;
        }
        if (maximizing) alpha=Math.max(alpha,iterationBest); else beta=Math.min(beta,iterationBest);
      }
    } catch (error) {
      if (!(error instanceof SearchTimeout)) throw error;
      break;
    }
    if (iterationMove) chosen=iterationMove;
  }
  return chosen;
}
self.onmessage = event => {
  try {
    const { id, state, depth, timeLimit } = event.data;
    self.postMessage({ id, move: chooseMove(state, depth, timeLimit) });
  } catch (error) {
    self.postMessage({ id: event.data.id, error: String(error && error.message || error) });
  }
};
