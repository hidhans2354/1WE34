"use strict";

const Core = window.ChessCore;
const BOARD = document.querySelector("#board");
const STATUS = document.querySelector("#status");
const NOTE = document.querySelector("#note");
const PIECES = { K:"♔",Q:"♕",R:"♖",B:"♗",N:"♘",P:"♙",k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟" };
const CURRENT_KEY = "grandmaster-chess-current-v1";
const BACKUP_KEY = "grandmaster-chess-backups-v1";
const MOVE_TIME_MS = 5000;
const MAX_DEPTH = 8;
let game = Core.initialGame();
let undoStack = [];
let selected = null;
let selectedMoves = [];
let result = null;
let backupError = null;
let aiThinking = false;
let aiStartedAt = 0;
let searchId = 0;
let worker = null;

function installWorker() {
  worker = new Worker("ai-worker.js");
  worker.onmessage = event => {
    if (event.data.id !== searchId) return;
    aiThinking = false;
    if (event.data.error) {
      NOTE.textContent = `AI search problem: ${event.data.error}`;
    } else if (event.data.move && game.turn === "b") {
      const move = Core.legalMoves(game).find(m => m.from === event.data.move.from && m.to === event.data.move.to && m.promotion === event.data.move.promotion);
      if (move) commitMove(move);
    }
    update();
  };
  worker.onerror = () => { aiThinking = false; NOTE.textContent = "AI worker could not start."; update(); };
}

function readSavedGame() {
  try {
    const saved = localStorage.getItem(CURRENT_KEY);
    if (!saved) {
      localStorage.setItem(CURRENT_KEY, JSON.stringify({ game, undoStack }));
      return;
    }
    const data = JSON.parse(saved);
    if (!data.game || !Array.isArray(data.game.board) || data.game.board.length !== 64) throw new Error("Saved board is not valid.");
    game = data.game;
    undoStack = Array.isArray(data.undoStack) ? data.undoStack : [];
  } catch (error) {
    backupError = `Saved game could not be loaded: ${error.message}`;
  }
}

function recordBackup(state, action) {
  const entries = JSON.parse(localStorage.getItem(BACKUP_KEY) || "[]");
  entries.push({ savedAt: new Date().toISOString(), action, state });
  localStorage.setItem(BACKUP_KEY, JSON.stringify(entries));
}

function saveCurrent(nextGame, nextUndo) {
  localStorage.setItem(CURRENT_KEY, JSON.stringify({ game: nextGame, undoStack: nextUndo }));
}

function commitMove(move) {
  if (backupError || result) return false;
  const before = Core.clone(game);
  const nextUndo = [...undoStack, before];
  const next = Core.applyUnchecked(game, move);
  try {
    // Persist the pre-move position before changing the visible game state.
    recordBackup(before, "move");
    saveCurrent(next, nextUndo);
  } catch (error) {
    backupError = `Backup failed; move was not made: ${error.message}`;
    update();
    return false;
  }
  game = next;
  undoStack = nextUndo;
  selected = null;
  selectedMoves = [];
  backupError = null;
  result = Core.outcome(game);
  if (!result && game.turn === "b") startAI();
  update();
  return true;
}

function cancelAI() {
  searchId++;
  aiThinking = false;
  if (worker) worker.terminate();
  installWorker();
}

function startAI() {
  if (backupError || result || game.turn !== "b" || aiThinking) return;
  aiThinking = true;
  aiStartedAt = performance.now();
  update();
  worker.postMessage({ id: searchId, state: game, depth: MAX_DEPTH, timeLimit: MOVE_TIME_MS });
}

function undoTurn() {
  if (backupError || !undoStack.length) return;
  cancelAI();
  const current = Core.clone(game);
  const count = game.turn === "w" && undoStack.length >= 2 ? 2 : 1;
  const target = undoStack[undoStack.length - count];
  const nextUndo = undoStack.slice(0, -count);
  try {
    recordBackup(current, "undo");
    saveCurrent(target, nextUndo);
  } catch (error) {
    backupError = `Backup failed; undo was not made: ${error.message}`;
    update();
    return;
  }
  game = target;
  undoStack = nextUndo;
  result = Core.outcome(game);
  selected = null; selectedMoves = []; backupError = null;
  update();
}

function newGame() {
  cancelAI();
  const before = Core.clone(game), fresh = Core.initialGame();
  try {
    recordBackup(before, "restart");
    saveCurrent(fresh, []);
  } catch (error) {
    backupError = `Backup failed; game was not reset: ${error.message}`;
    update();
    return;
  }
  game = fresh; undoStack = []; selected = null; selectedMoves = [];
  result = null; backupError = null; NOTE.textContent = "A new game is ready.";
  update();
}

function makeBoard() {
  const fragment = document.createDocumentFragment();
  for (let square = 0; square < 64; square++) {
    const r = square >> 3, c = square & 7;
    const button = document.createElement("button");
    button.type = "button"; button.className = `square ${(r + c) % 2 ? "dark" : "light"}`;
    button.dataset.square = square;
    button.setAttribute("aria-label", `${"abcdefgh"[c]}${8-r}`);
    button.addEventListener("click", () => clickSquare(square));
    fragment.appendChild(button);
  }
  BOARD.appendChild(fragment);
}

function clickSquare(square) {
  if (backupError || result || game.turn !== "w" || aiThinking) return;
  if (selected !== null) {
    const move = selectedMoves.find(m => m.to === square);
    if (move) {
      if (move.promotion) {
        const choice = (prompt("Promote to: Q, R, B, or N", "Q") || "q").toLowerCase();
        const chosen = selectedMoves.find(m => m.to === square && m.promotion === ("qrbn".includes(choice) ? choice : "q"));
        if (chosen) commitMove(chosen);
      } else commitMove(move);
      return;
    }
  }
  if (Core.color(game.board[square]) === "w") {
    selected = square;
    selectedMoves = Core.legalMoves(game).filter(m => m.from === square);
  } else { selected = null; selectedMoves = []; }
  update();
}

function squareName(s) { return `${"abcdefgh"[s & 7]}${8-(s >> 3)}`; }
function update() {
  const cells = BOARD.children;
  const checkedKing = Core.inCheck(game) ? Core.findKing(game, game.turn) : -1;
  for (let s=0;s<64;s++) {
    const cell=cells[s], piece=game.board[s];
    const r=s>>3,c=s&7;
    cell.dataset.label=r===7?"abcdefgh"[c]:c===0?String(8-r):"";
    cell.textContent=piece==="."?"":PIECES[piece];
    cell.classList.toggle("selected", selected===s);
    cell.classList.toggle("last-move", !!game.lastMove && (game.lastMove.from===s || game.lastMove.to===s));
    cell.classList.toggle("hint", selectedMoves.some(m=>m.to===s && game.board[s]==="."));
    cell.classList.toggle("capture", selectedMoves.some(m=>m.to===s && game.board[s]!=="."));
    cell.classList.toggle("checked", checkedKing===s);
  }
  if (backupError) STATUS.textContent="Backup unavailable — moves are disabled";
  else if (result) STATUS.textContent=result;
  else if (aiThinking) {
    const remaining=Math.max(0,(MOVE_TIME_MS-(performance.now()-aiStartedAt))/1000);
    STATUS.textContent=`Black AI thinking — ${remaining.toFixed(1)} seconds`;
  } else STATUS.textContent=game.turn==="w"?"Your move · White":"Black to move";
  document.querySelector("#undo").disabled=backupError||undoStack.length===0;
  document.querySelector("#new-game").disabled=!!backupError;
}

document.querySelector("#undo").addEventListener("click",undoTurn);
document.querySelector("#new-game").addEventListener("click",newGame);
document.addEventListener("keydown",event=>{if(event.key.toLowerCase()==="u")undoTurn();if(event.key.toLowerCase()==="r")newGame();});
makeBoard();
readSavedGame();
try { installWorker(); } catch (error) { backupError=`AI could not start: ${error.message}`; }
result=Core.outcome(game);
update();
setInterval(()=>{if(aiThinking)update();},100);
