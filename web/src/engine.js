/* Candy Bloom — pure match-3 engine. No network, no dependencies. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CandyEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const SIZE = 8;
  const TYPES = ['red','orange','yellow','green','blue','purple'];
  const NAMES = {red:'красная',orange:'оранжевая',yellow:'жёлтая',green:'зелёная',blue:'синяя',purple:'фиолетовая',rainbow:'радужная'};
  const WORLDS = [
    {id:1,name:'Сахарная долина',description:'Где начинается магия',color:'#f65e9e',icon:'candy',range:'1–10'},
    {id:2,name:'Шоколадный лес',description:'Сладкие тайны под деревьями',color:'#aa73e9',icon:'tree',range:'11–20'},
    {id:3,name:'Мармеладные облака',description:'Приключение над облаками',color:'#59bddb',icon:'cloud',range:'21–30'},
    {id:4,name:'Леденцовые пещеры',description:'Кристаллы и сладкие тайны под землёй',color:'#e99a62',icon:'tree',range:'31–40'},
    {id:5,name:'Кристальный сад',description:'Хрустальные лепестки и яркий свет',color:'#58c79b',icon:'leaf',range:'41–50'},
    {id:6,name:'Радужная вершина',description:'Финальное приключение над радугой',color:'#df78bd',icon:'rainbow',range:'51–60'}
  ];
  const LEVELS = Array.from({length:60}, (_,i) => {
    const n = i + 1, stage = Math.floor(i/10) + 1;
    const names = [
      'Сладкое начало','Ягодный рассвет','Золотой миг','Зелёная мечта','Синее небо','Фиолетовая магия','Сахарный вихрь','Леденцовый сад','Звёздная тропа','Большой праздник',
      'В шоколадном лесу','Тайна какао','Карамельный дождь','Мягкий маршмеллоу','Сладкая тропинка','Шоколадный каскад','Мятная свежесть','Лесной сюрприз','Какао-комбо','Сердце леса',
      'Выше облаков','Мармеладный рассвет','Небесный десерт','Радужный полёт','Сахарная вата','Звёздный дождь','Облачный замок','Сладкая радуга','Последний штрих','Цветение магии',
      'В леденцовых пещерах','Кристальный рассвет','Карамельный лабиринт','Сладкий кристалл','Янтарный каскад','Тёмная какао-щель','Мятный туннель','Леденцовый лабиринт','Сокровище пещеры','Сердце кристалла',
      'Кристальный сад','Цветочный рассвет','Радужный лепесток','Изумрудный каскад','Сад волшебства','Хрустальная тропа','Сладкий бутон','Фиалковый сад','Сад бесконечности','Цветение кристаллов',
      'В радужной вершине','Небесный рассвет','Полёт над облаками','Призма магии','Сладкая радуга','Звёздный каскад','Магический полёт','Радужный каскад','Последний полёт','Великое цветение'
    ];
    const targetType = TYPES[i % 6];
    const kind = n % 5 === 0 ? 'score' : (n >= 11 && n % 4 === 0 ? 'jelly' : 'collect');
    const originalTarget = kind === 'score' ? 2200 + (stage-1)*1000 + (i%5)*200 : kind === 'jelly' ? 8 + (stage-2)*4 : 18 + Math.floor(i/3)*2;
    // Keep the original first thirty levels intact. New worlds start with a
    // recovery level, then ramp up within each pack instead of making the last
    // levels impossible with an ever-shrinking move allowance.
    const target = n <= 30 ? originalTarget : kind === 'score' ? 2200 + (stage-1)*700 + (i%5)*160 : kind === 'jelly' ? 12 + (stage-4)*4 : 18 + Math.floor((i%10)/2)*2 + (stage-4)*4;
    const recovery = n > 30 && n % 5 === 0 ? 2 : 0;
    const moves = n <= 30 ? 24-Math.floor(i/10)*2 : 22-Math.floor((i%10)/3);
    return {id:n,world:stage,name:names[i],kind,target,targetType,moves:moves+recovery,star1:kind==='score'?target:1200+(stage-1)*400,star2:kind==='score'?target+800:2000+(stage-1)*500,star3:kind==='score'?target+1600:3000+(stage-1)*600};
  });
  let sequence = 0;
  function random(seed) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; }; }
  function candy(type, special = null) { return {id:++sequence,type,special}; }
  function clone(board) { return board.map(row => row.map(c => c ? {...c} : null)); }
  function key(r,c) { return r*SIZE+c; }
  function adjacent(a,b) { return Math.abs(a.r-b.r)+Math.abs(a.c-b.c)===1; }
  function inBounds(r,c) { return r>=0 && c>=0 && r<SIZE && c<SIZE; }
  function randomCandy(rng) { return candy(TYPES[Math.floor(rng()*TYPES.length)]); }
  function findMatches(board) {
    const groups = [];
    for (let r=0;r<SIZE;r++) for (let c=0;c<SIZE;) {
      if (!board[r][c] || board[r][c].type==='rainbow') {c++;continue;}
      let end=c+1; while(end<SIZE && board[r][end] && board[r][end].type===board[r][c].type) end++;
      if(end-c>=3) groups.push({cells:Array.from({length:end-c},(_,i)=>({r,c:c+i})),direction:'h',type:board[r][c].type});
      c=end;
    }
    for (let c=0;c<SIZE;c++) for (let r=0;r<SIZE;) {
      if (!board[r][c] || board[r][c].type==='rainbow') {r++;continue;}
      let end=r+1; while(end<SIZE && board[end][c] && board[end][c].type===board[r][c].type) end++;
      if(end-r>=3) groups.push({cells:Array.from({length:end-r},(_,i)=>({r:r+i,c})),direction:'v',type:board[r][c].type});
      r=end;
    }
    return groups;
  }
  function matchesAt(board,r,c) { return findMatches(board).filter(g=>g.cells.some(p=>p.r===r&&p.c===c)); }
  function validSwap(board,a,b) {
    if (!inBounds(a.r,a.c)||!inBounds(b.r,b.c)||!adjacent(a,b)||!board[a.r][a.c]||!board[b.r][b.c]) return false;
    if(board[a.r][a.c].type==='rainbow'||board[b.r][b.c].type==='rainbow') return true;
    if(board[a.r][a.c].special&&board[b.r][b.c].special) return true;
    const copy=clone(board); [copy[a.r][a.c],copy[b.r][b.c]]=[copy[b.r][b.c],copy[a.r][a.c]];
    return matchesAt(copy,a.r,a.c).length>0 || matchesAt(copy,b.r,b.c).length>0;
  }
  function findMoves(board) {
    const moves=[];
    for(let r=0;r<SIZE;r++) for(let c=0;c<SIZE;c++) {
      if(c<SIZE-1&&validSwap(board,{r,c},{r,c:c+1})) moves.push([{r,c},{r,c:c+1}]);
      if(r<SIZE-1&&validSwap(board,{r,c},{r:r+1,c})) moves.push([{r,c},{r:r+1,c}]);
    }
    return moves;
  }
  function generateBoard(seed=42, avoidMatches=true) {
    const rng=random(seed), board=Array.from({length:SIZE},()=>Array(SIZE).fill(null));
    for(let r=0;r<SIZE;r++) for(let c=0;c<SIZE;c++) {
      let type;
      do { type=TYPES[Math.floor(rng()*TYPES.length)]; }
      while(avoidMatches && ((c>=2&&board[r][c-1].type===type&&board[r][c-2].type===type)||(r>=2&&board[r-1][c].type===type&&board[r-2][c].type===type)));
      board[r][c]=candy(type);
    }
    if(avoidMatches&&!findMoves(board).length) return generateBoard(seed+1,true);
    return board;
  }
  function shuffle(board,rng=Math.random) {
    const cells=board.flat().filter(Boolean); const copy=clone(board);
    for(let attempt=0;attempt<100;attempt++) {
      for(let i=cells.length-1;i>0;i--) {const j=Math.floor(rng()*(i+1));[cells[i],cells[j]]=[cells[j],cells[i]];}
      let i=0; for(let r=0;r<SIZE;r++) for(let c=0;c<SIZE;c++) if(copy[r][c]) copy[r][c]={...cells[i++]};
      if(!findMatches(copy).length&&findMoves(copy).length) return copy;
    }
    return generateBoard(Math.floor(rng()*100000));
  }
  function swap(board,a,b) { const copy=clone(board); [copy[a.r][a.c],copy[b.r][b.c]]=[copy[b.r][b.c],copy[a.r][a.c]]; return copy; }
  function analyze(board,preferred=null,forced=null) {
    const groups=forced?[]:findMatches(board), cleared=new Set(), specials=[], activated=new Set();
    if(forced) for(const p of forced) cleared.add(key(p.r,p.c));
    const groupMap=new Map();
    groups.forEach((g,i)=>g.cells.forEach(p=>{const k=key(p.r,p.c);if(!groupMap.has(k))groupMap.set(k,[]);groupMap.get(k).push(i);}));
    const intersections=[...groupMap.entries()].filter(([,ids])=>ids.length>1).map(([k])=>({r:Math.floor(k/SIZE),c:k%SIZE}));
    const intersectionKeys=new Set(intersections.map(p=>key(p.r,p.c)));
    for(const p of intersections) specials.push({r:p.r,c:p.c,special:'wrapped',type:board[p.r][p.c].type});
    const used=new Set();
    for(const g of groups) {
      for(const p of g.cells) cleared.add(key(p.r,p.c));
      if(g.cells.length>=4&&!g.cells.some(p=>intersectionKeys.has(key(p.r,p.c)))) {
        const at=g.cells.find(p=>preferred&&p.r===preferred.r&&p.c===preferred.c)||g.cells[Math.floor(g.cells.length/2)];
        if(!used.has(key(at.r,at.c))) {specials.push({...at,type:board[at.r][at.c].type,special:g.cells.length>=5?'rainbow':g.direction==='h'?'row':'column'});used.add(key(at.r,at.c));}
      }
    }
    for(const s of specials) cleared.delete(key(s.r,s.c));
    // Special candies activate when matched or hit by another special.
    const queue=[...cleared].map(k=>({r:Math.floor(k/SIZE),c:k%SIZE}));
    while(queue.length) {
      const p=queue.shift(), k=key(p.r,p.c), piece=board[p.r][p.c];
      if(!piece||activated.has(k)||(!piece.special&&piece.type!=='rainbow')) continue;
      activated.add(k);
      const add=(r,c)=>{if(inBounds(r,c)&&board[r][c]&&!cleared.has(key(r,c))) {cleared.add(key(r,c));queue.push({r,c});}};
      if(piece.type==='rainbow') {
        const counts=Object.fromEntries(TYPES.map(type=>[type,0]));
        for(const row of board)for(const candy of row)if(candy&&TYPES.includes(candy.type))counts[candy.type]++;
        const type=TYPES.slice().sort((a,b)=>counts[b]-counts[a]||TYPES.indexOf(a)-TYPES.indexOf(b))[0];
        for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++)if(board[r][c]&&(board[r][c].type===type||board[r][c].type==='rainbow'))add(r,c);
        continue;
      }
      if(piece.special==='row') for(let c=0;c<SIZE;c++) add(p.r,c);
      if(piece.special==='column') for(let r=0;r<SIZE;r++) add(r,p.c);
      if(piece.special==='wrapped') for(let r=p.r-1;r<=p.r+1;r++) for(let c=p.c-1;c<=p.c+1;c++) add(r,c);
      if(piece.special==='cross') {
        for(let c=0;c<SIZE;c++) add(p.r,c);
        for(let r=0;r<SIZE;r++) add(r,p.c);
      }
    }
    return {groups,cleared:[...cleared].map(k=>({r:Math.floor(k/SIZE),c:k%SIZE})),specials};
  }
  function clear(board,positions,rng=Math.random) {
    const copy=clone(board), removed=[]; const set=new Set(positions.map(p=>key(p.r,p.c)));
    for(const p of positions) if(board[p.r][p.c]) removed.push({...board[p.r][p.c],r:p.r,c:p.c});
    for(const p of positions) copy[p.r][p.c]=null;
    const drops=[];
    for(let c=0;c<SIZE;c++) {
      let write=SIZE-1;
      for(let r=SIZE-1;r>=0;r--) if(copy[r][c]) {if(r!==write) {copy[write][c]=copy[r][c];copy[r][c]=null;drops.push({r:write,c,distance:write-r});}write--;}
      for(let r=write;r>=0;r--) {copy[r][c]=randomCandy(rng);drops.push({r,c,distance:write+1});}
    }
    return {board:copy,removed,drops};
  }
  function activate(board,p,other=null) {
    const piece=board[p.r][p.c]; if(!piece) return [];
    const out=new Set(), add=(r,c)=>{if(inBounds(r,c)&&board[r][c])out.add(key(r,c));};
    if(piece.type==='rainbow') {
      if(other&&other.type==='rainbow') {for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++)add(r,c);}
      else {const type=other?other.type:board[p.r][p.c].type;for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++)if(type===board[r][c].type||board[r][c].type==='rainbow')add(r,c);}
    } else if(piece.special==='row') {for(let c=0;c<SIZE;c++)add(p.r,c);}
    else if(piece.special==='column') {for(let r=0;r<SIZE;r++)add(r,p.c);}
    else if(piece.special==='wrapped') {for(let r=p.r-1;r<=p.r+1;r++)for(let c=p.c-1;c<=p.c+1;c++)add(r,c);}
    else if(piece.special==='cross') {for(let c=0;c<SIZE;c++)add(p.r,c);for(let r=0;r<SIZE;r++)add(r,p.c);}
    else add(p.r,p.c);
    return [...out].map(k=>({r:Math.floor(k/SIZE),c:k%SIZE}));
  }
  // A deterministic end-of-stage detonation. All specials already on the board
  // are queued, and any special caught by another blast joins the same chain.
  // The caller remains responsible for scoring, objective updates and gravity.
  function detonateAll(board, options={}) {
    options=options||{};
    const source=clone(board), cleared=new Set(), activated=new Set(), activations=[], queue=[];
    const counts=Object.fromEntries(TYPES.map(type=>[type,0]));
    for(const row of source)for(const piece of row)if(piece&&TYPES.includes(piece.type))counts[piece.type]++;
    const color=TYPES.includes(options.color)?options.color:TYPES.slice().sort((a,b)=>counts[b]-counts[a]||TYPES.indexOf(a)-TYPES.indexOf(b))[0];
    const add=(r,c)=>{
      if(!inBounds(r,c)||!source[r][c])return;
      const k=key(r,c);
      if(!cleared.has(k)){cleared.add(k);queue.push({r,c});}
    };
    const fire=p=>{
      const k=key(p.r,p.c), piece=source[p.r]?.[p.c];
      if(!piece||activated.has(k))return;
      const rainbow=piece.type==='rainbow'||piece.special==='rainbow';
      if(!rainbow&&!piece.special)return;
      activated.add(k); add(p.r,p.c);
      const special=rainbow?'rainbow':piece.special;
      activations.push({r:p.r,c:p.c,type:piece.type,special,color:rainbow?color:undefined});
      if(rainbow) {
        for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++)if(source[r][c]&&(source[r][c].type===color||source[r][c].type==='rainbow'))add(r,c);
      } else if(special==='row') {
        for(let c=0;c<SIZE;c++)add(p.r,c);
      } else if(special==='column') {
        for(let r=0;r<SIZE;r++)add(r,p.c);
      } else if(special==='wrapped') {
        for(let r=p.r-1;r<=p.r+1;r++)for(let c=p.c-1;c<=p.c+1;c++)add(r,c);
      } else if(special==='cross') {
        for(let c=0;c<SIZE;c++)add(p.r,c);
        for(let r=0;r<SIZE;r++)add(r,p.c);
      } else add(p.r,p.c);
    };
    // Row-major order makes both the logic and the animation reproducible.
    for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++) {
      const piece=source[r][c];
      if(piece&&(piece.type==='rainbow'||piece.special))fire({r,c});
    }
    while(queue.length)fire(queue.shift());
    return {
      cleared:[...cleared].map(k=>({r:Math.floor(k/SIZE),c:k%SIZE})),
      activations,
      color,
      // Normal candy points are added by the UI; this is an extra finale bonus.
      bonus:activations.length*150
    };
  }
  function jellyFor(level) {
    const jelly={}; if(level.kind!=='jelly') return jelly;
    const spots=[[2,2],[2,3],[2,4],[2,5],[3,2],[3,5],[4,2],[4,5],[5,2],[5,3],[5,4],[5,5]];
    // Later worlds use larger jelly patches. Fill the remaining board in a
    // deterministic order instead of silently capping the objective at 12.
    const occupied=new Set(spots.map(([r,c])=>key(r,c)));
    for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++)if(!occupied.has(key(r,c))){spots.push([r,c]);occupied.add(key(r,c));}
    spots.slice(0,level.target).forEach(([r,c])=>jelly[key(r,c)]=1);
    return jelly;
  }
  function won(level,state) { return level.kind==='score' ? state.score>=level.target : level.kind==='jelly' ? Object.keys(state.jelly||{}).length===0 : (state.collected[level.targetType]||0)>=level.target; }
  function stars(level,score) { return score>=level.star3?3:score>=level.star2?2:score>=level.star1?1:0; }
  function newGame(level=LEVELS[0],seed=2026+level.id) {
    let board=generateBoard(seed);
    if(level.id===1) {
      // A friendly, varied opening: eight legal moves, including two red matches.
      board=generateBoard(2026);
      board[5][5].special='row';
    }
    return {level:level.id,board,moves:level.moves,score:0,collected:Object.fromEntries(TYPES.map(t=>[t,0])),jelly:jellyFor(level),status:'playing',combo:0,turn:0};
  }
  return {SIZE,TYPES,NAMES,WORLDS,LEVELS,candy,clone,key,adjacent,inBounds,random,randomCandy,findMatches,matchesAt,validSwap,findMoves,generateBoard,shuffle,swap,analyze,clear,activate,detonateAll,jellyFor,won,stars,newGame};
});
