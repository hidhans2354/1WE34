/* Standalone chess rules and evaluation. No chess libraries or APIs. */
(function (root) {
  "use strict";
  const VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  const PROMOTIONS = ["q", "r", "b", "n"];
  const KNIGHT = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  const KING = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
  const DIAG = [[-1,-1],[-1,1],[1,-1],[1,1]], ORTHO = [[-1,0],[1,0],[0,-1],[0,1]];
  const MATE = 100000;
  function initialGame() {
    return { board: Array.from("rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR"),
      turn:"w", castle:{K:true,Q:true,k:true,q:true}, ep:-1, halfmove:0, fullmove:1, lastMove:null };
  }
  function color(p) { return p === "." ? null : p === p.toUpperCase() ? "w" : "b"; }
  function inside(r,c) { return r>=0 && r<8 && c>=0 && c<8; }
  function clone(g) { return {board:g.board.slice(),turn:g.turn,castle:{...g.castle},ep:g.ep,halfmove:g.halfmove,fullmove:g.fullmove,lastMove:g.lastMove?{...g.lastMove}:null}; }
  function findKing(g,side) { return g.board.indexOf(side === "w" ? "K" : "k"); }
  function isAttacked(g,sq,by) {
    const r=sq>>3,c=sq&7,pawnRow=r+(by==="w"?1:-1),pawn=by==="w"?"P":"p";
    for(const dc of [-1,1]) if(inside(pawnRow,c+dc)&&g.board[pawnRow*8+c+dc]===pawn)return true;
    const n=by==="w"?"N":"n";
    for(const [dr,dc] of KNIGHT)if(inside(r+dr,c+dc)&&g.board[(r+dr)*8+c+dc]===n)return true;
    const k=by==="w"?"K":"k";
    for(const [dr,dc] of KING)if(inside(r+dr,c+dc)&&g.board[(r+dr)*8+c+dc]===k)return true;
    for(const [dr,dc] of [...DIAG,...ORTHO]){
      let nr=r+dr,nc=c+dc,d=1;
      while(inside(nr,nc)){
        const p=g.board[nr*8+nc];
        if(p!=="."){
          if(color(p)===by){const kind=p.toLowerCase();if(kind==="q"||(kind==="r"&&(dr===0||dc===0))||(kind==="b"&&dr!==0&&dc!==0)||(d===1&&kind==="k"))return true;}
          break;
        }
        nr+=dr;nc+=dc;d++;
      }
    }
    return false;
  }
  function inCheck(g,side=g.turn){const k=findKing(g,side);return k>=0&&isAttacked(g,k,side==="w"?"b":"w");}
  function addPawn(moves,from,to,promoteRow,extra={}){
    if((to>>3)===promoteRow)for(const promotion of PROMOTIONS)moves.push({from,to,promotion,...extra});
    else moves.push({from,to,...extra});
  }
  function pseudoMoves(g){
    const moves=[],side=g.turn,b=g.board;
    for(let from=0;from<64;from++){
      const p=b[from];if(color(p)!==side)continue;
      const kind=p.toLowerCase(),r=from>>3,c=from&7;
      if(kind==="p"){
        const dir=side==="w"?-1:1,start=side==="w"?6:1,promote=side==="w"?0:7;
        const nr=r+dir,one=nr*8+c;
        if(inside(nr,c)&&b[one]==="."){
          addPawn(moves,from,one,promote);
          const two=(r+2*dir)*8+c;if(r===start&&b[two]===".")moves.push({from,to:two});
        }
        for(const dc of [-1,1]){
          const rr=r+dir,cc=c+dc;if(!inside(rr,cc))continue;
          const to=rr*8+cc,v=b[to];
          if(v!=="."&&color(v)!==side&&v.toLowerCase()!=="k")addPawn(moves,from,to,promote);
          else if(to===g.ep)moves.push({from,to,enPassant:true});
        }
      }else if(kind==="n"){
        for(const [dr,dc] of KNIGHT){const rr=r+dr,cc=c+dc;if(!inside(rr,cc))continue;const to=rr*8+cc;if(color(b[to])!==side&&b[to].toLowerCase()!=="k")moves.push({from,to});}
      }else if(["b","r","q"].includes(kind)){
        const dirs=kind==="b"?DIAG:kind==="r"?ORTHO:[...DIAG,...ORTHO];
        for(const [dr,dc] of dirs){let rr=r+dr,cc=c+dc;while(inside(rr,cc)){const to=rr*8+cc,v=b[to];if(color(v)===side)break;if(v.toLowerCase()!=="k")moves.push({from,to});if(v!==".")break;rr+=dr;cc+=dc;}}
      }else if(kind==="k"){
        for(const [dr,dc] of KING){const rr=r+dr,cc=c+dc;if(!inside(rr,cc))continue;const to=rr*8+cc;if(color(b[to])!==side&&b[to].toLowerCase()!=="k")moves.push({from,to});}
        const home=side==="w"?60:4,row=side==="w"?7:0,enemy=side==="w"?"b":"w";
        const kr=side==="w"?"K":"k",qr=side==="w"?"Q":"q",rook=side==="w"?"R":"r";
        if(from===home&&!inCheck(g,side)){
          if(g.castle[kr]&&b[row*8+7]===rook&&b[row*8+5]==="."&&b[row*8+6]==="."&&!isAttacked(g,row*8+5,enemy)&&!isAttacked(g,row*8+6,enemy))moves.push({from,to:row*8+6,castle:true});
          if(g.castle[qr]&&b[row*8]===rook&&b[row*8+1]==="."&&b[row*8+2]==="."&&b[row*8+3]==="."&&!isAttacked(g,row*8+3,enemy)&&!isAttacked(g,row*8+2,enemy))moves.push({from,to:row*8+2,castle:true});
        }
      }
    }
    return moves;
  }
  function applyUnchecked(g,m){
    const n=clone(g),b=n.board,side=g.turn,p=b[m.from];let taken=b[m.to];b[m.from]=".";
    if(m.enPassant){const at=m.to+(side==="w"?8:-8);taken=b[at];b[at]=".";}
    b[m.to]=m.promotion?(side==="w"?m.promotion.toUpperCase():m.promotion):p;
    if(m.castle){const row=m.from>>3;if((m.to&7)===6){b[row*8+5]=b[row*8+7];b[row*8+7]=".";}else{b[row*8+3]=b[row*8];b[row*8]=".";}}
    if(p==="K")n.castle.K=n.castle.Q=false;if(p==="k")n.castle.k=n.castle.q=false;
    const rights={56:"Q",63:"K",0:"q",7:"k"};
    if(p.toLowerCase()==="r"&&rights[m.from])n.castle[rights[m.from]]=false;
    if(taken.toLowerCase()==="r"&&rights[m.to])n.castle[rights[m.to]]=false;
    n.ep=-1;if(p.toLowerCase()==="p"&&Math.abs(m.to-m.from)===16)n.ep=(m.to+m.from)>>1;
    n.halfmove=p.toLowerCase()==="p"||taken!=="."?0:g.halfmove+1;
    if(side==="b")n.fullmove++;
    n.lastMove={from:m.from,to:m.to};n.turn=side==="w"?"b":"w";return n;
  }
  function legalMoves(g){const side=g.turn;return pseudoMoves(g).filter(m=>!inCheck(applyUnchecked(g,m),side));}
  function outcome(g){if(legalMoves(g).length)return null;if(!inCheck(g))return"Stalemate — draw";return g.turn==="w"?"Checkmate — Black wins":"Checkmate — White wins";}
  function makeTable(kind){return Array.from({length:64},(_,s)=>{const r=s>>3,c=s&7,center=Math.trunc(7-2*Math.abs(3.5-r)-2*Math.abs(3.5-c)),advance=6-r;return({p:advance*7+center*2,n:center*12,b:center*6,r:advance*2+center,q:center*4,k:-center*5})[kind];});}
  const TABLES=Object.fromEntries(Object.keys(VALUES).map(k=>[k,makeTable(k)]));
  function evaluate(g){let score=0;for(let s=0;s<64;s++){const p=g.board[s];if(p===".")continue;const k=p.toLowerCase(),sq=p===p.toUpperCase()?s:(7-(s>>3))*8+(s&7),v=VALUES[k]+TABLES[k][sq];score+=p===p.toUpperCase()?v:-v;}return score;}
  root.ChessCore={initialGame,clone,color,legalMoves,applyUnchecked,outcome,inCheck,findKing,evaluate,VALUES,MATE};
})(self);
