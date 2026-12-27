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

  // The original sixty levels remain a stable compatibility API. Expansion
  // levels are generated on demand, so a save never has to contain a huge
  // level array and the same level id always produces the same board rules.
  const MAX_LEVEL = Number.MAX_SAFE_INTEGER;
  const BACKEND_CHECKPOINT = 600;
  const HANDCRAFTED_LEVELS = 120;
  const expandedCache = new Map();
  const EXPANDED_NAMES = [
    'Ледяной рассвет','Кристальный лабиринт','Динамитная карамель','Заколоченный сад',
    'Сахарная буря','Призмовый каскад','Мармеладный шторм','Хрустальный вихрь',
    'Радужный сундук','Бесконечный праздник'
  ];
  function expandedWorld(id) {
    const number = Math.floor((id-1)/10)+1;
    if (number <= WORLDS.length) return WORLDS[number-1];
    return {id:number,name:`Бесконечный мир ${number}`,description:'Новые комбинации механик и квестов',color:'#b178f3',icon:'rainbow',range:`${(number-1)*10+1}–${number*10}`};
  }
  function makeExpandedLevel(id) {
    const rng = random((0xC0FFEE ^ Math.imul(id, 2654435761)) >>> 0);
    const stage = Math.floor((id-1)/10)+1;
    const targetType = TYPES[(id-1)%TYPES.length];
    const kind = id % 5 === 0 ? 'score' : id % 4 === 0 ? 'jelly' : 'collect';
    const difficulty = Math.min(40, Math.floor((id-61)/10));
    const mechanics = {
      frozen: id <= 120 ? (id%3===0 ? 8 : id%3===1 ? 5 : 0) : Math.floor(rng()*Math.min(14,5+difficulty)),
      crates: id <= 120 ? (id%4===0 ? 6 : id%4===1 ? 3 : 0) : Math.floor(rng()*Math.min(10,2+Math.floor(difficulty/2))),
      dynamite: id <= 120 ? (id%5===0 ? 2 : id%5===1 ? 1 : 0) : Math.floor(rng()*Math.min(4,1+Math.floor(difficulty/4)))
    };
    // Every expanded stage has at least one new rule; later stages combine
    // several rules instead of merely increasing the score target.
    if (!mechanics.frozen && !mechanics.crates && !mechanics.dynamite) mechanics.frozen = 4;
    const target = kind === 'score' ? 3200+stage*220 : kind === 'jelly' ? Math.min(48,12+Math.floor(stage/2)) : Math.min(42,18+Math.floor(stage/2));
    const moves = Math.max(18,24-Math.floor(stage/8));
    const level = {
      id,world:stage,name:id<=120?EXPANDED_NAMES[(id-61)%EXPANDED_NAMES.length]:`Сладкий вызов ${id}`,
      kind,target,targetType,moves,
      star1:kind==='score'?target:1800+stage*180,
      star2:kind==='score'?target+900:2800+stage*220,
      star3:kind==='score'?target+1800:4200+stage*280,
      mechanics,difficulty,generated:id>60
    };
    if (id > BACKEND_CHECKPOINT) {
      const modifiers = ['combos','frozen','crates','dynamite','score','tightMoves','bonusTargets'];
      const modifier = modifiers[Math.floor(rng()*modifiers.length)];
      level.modifiers = [modifier, id%2 ? 'tightMoves' : 'bonusTargets'];
      level.quest = {
        id:`combo-${id}`,title:`Комбинация ${id}`,
        description:`Усложнение: ${modifier==='tightMoves'?'меньше ходов':modifier==='bonusTargets'?'больше цели':'комбинация механик'}`,
        stat:['tightMoves','bonusTargets'].includes(modifier)?'score':modifier,target:modifier==='combos'?2:['score','tightMoves','bonusTargets'].includes(modifier)?Math.round(target*.35):2,
        reward:120+Math.floor(id/100)*10,item:id%3===0?{id:'rainbow',amount:1}:{id:'hammer',amount:1}
      };
      for(const mod of level.modifiers){
        if(mod==='tightMoves')level.moves=Math.max(12,level.moves-3);
        if(mod==='bonusTargets'){level.target=Math.round(level.target*1.2);level.star1=Math.round(level.star1*1.2);level.star2=Math.round(level.star2*1.2);level.star3=Math.round(level.star3*1.2);}
      }
    }
    return level;
  }
  function levelFor(id) {
    id = Number(id);
    if (!Number.isSafeInteger(id) || id < 1) return null;
    if (id <= LEVELS.length) return LEVELS[id-1];
    if (!expandedCache.has(id)) expandedCache.set(id,makeExpandedLevel(id));
    // Avoid unbounded memory use while retaining deterministic regeneration.
    if (expandedCache.size > 5000) expandedCache.delete(expandedCache.keys().next().value);
    return expandedCache.get(id);
  }
  function levelsThrough(count=1000) {
    count = Math.max(0,Math.min(MAX_LEVEL,Math.floor(Number(count)||0)));
    return Array.from({length:count},(_,i)=>levelFor(i+1));
  }
  function levelSignature(level) {
    return JSON.stringify({id:level.id,kind:level.kind,target:level.target,targetType:level.targetType,mechanics:level.mechanics||null,modifiers:level.modifiers||null});
  }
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
  function isFrozen(game,r,c) { return !!(game&&game.frozen&&Number(game.frozen[key(r,c)])>0); }
  function isCrate(game,r,c) { return !!(game&&game.crates&&Number(game.crates[key(r,c)])>0); }
  function isDynamite(game,r,c) { return !!(game&&game.dynamite&&Number(game.dynamite[key(r,c)])>0); }
  function validSwap(board,a,b,game=null) {
    if (!inBounds(a.r,a.c)||!inBounds(b.r,b.c)||!adjacent(a,b)||!board[a.r][a.c]||!board[b.r][b.c]) return false;
    // Ice and crates are cell rules, not cosmetic overlays: a frozen candy
    // cannot be swapped and a crate has no candy to swap.
    if (isFrozen(game,a.r,a.c)||isFrozen(game,b.r,b.c)||isCrate(game,a.r,a.c)||isCrate(game,b.r,b.c)||isDynamite(game,a.r,a.c)||isDynamite(game,b.r,b.c)) return false;
    if(board[a.r][a.c].type==='rainbow'||board[b.r][b.c].type==='rainbow') return true;
    if(board[a.r][a.c].special&&board[b.r][b.c].special) return true;
    const copy=clone(board); [copy[a.r][a.c],copy[b.r][b.c]]=[copy[b.r][b.c],copy[a.r][a.c]];
    return matchesAt(copy,a.r,a.c).length>0 || matchesAt(copy,b.r,b.c).length>0;
  }
  function findMoves(board,game=null) {
    const moves=[];
    for(let r=0;r<SIZE;r++) for(let c=0;c<SIZE;c++) {
      if(c<SIZE-1&&validSwap(board,{r,c},{r,c:c+1},game)) moves.push([{r,c},{r,c:c+1}]);
      if(r<SIZE-1&&validSwap(board,{r,c},{r:r+1,c},game)) moves.push([{r,c},{r:r+1,c}]);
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
  function shuffle(board,rng=Math.random,game=null) {
    if (!game) {
      const cells=board.flat().filter(Boolean); const copy=clone(board);
      for(let attempt=0;attempt<100;attempt++) {
        for(let i=cells.length-1;i>0;i--) {const j=Math.floor(rng()*(i+1));[cells[i],cells[j]]=[cells[j],cells[i]];}
        let i=0; for(let r=0;r<SIZE;r++) for(let c=0;c<SIZE;c++) if(copy[r][c]) copy[r][c]={...cells[i++]};
        if(!findMatches(copy).length&&findMoves(copy).length) return copy;
      }
      return generateBoard(Math.floor(rng()*100000));
    }
    // Frozen candies stay in their cells during a shuffle. Crates remain
    // empty blockers; only the movable candies are rearranged.
    const copy=clone(board), movable=[];
    for(let r=0;r<SIZE;r++) for(let c=0;c<SIZE;c++) {
      if(copy[r][c]&&!isFrozen(game,r,c)&&!isDynamite(game,r,c)) movable.push({...copy[r][c]});
      if(copy[r][c]&&!isFrozen(game,r,c)&&!isDynamite(game,r,c)) copy[r][c]=null;
    }
    for(let attempt=0;attempt<160;attempt++) {
      for(let i=movable.length-1;i>0;i--) {const j=Math.floor(rng()*(i+1));[movable[i],movable[j]]=[movable[j],movable[i]];}
      let i=0;
      for(let r=0;r<SIZE;r++) for(let c=0;c<SIZE;c++) if(!isCrate(game,r,c)&&!isFrozen(game,r,c)&&!isDynamite(game,r,c)&&board[r][c]) copy[r][c]={...movable[i++]};
      if(!findMatches(copy).length&&findMoves(copy,game).length) return copy;
    }
    // A fresh deterministic board is a safe fallback for heavily crated
    // layouts. Preserve the obstacle maps and refill only playable cells.
    const fresh=generateBoard(Math.floor(rng()*100000)+1);
    for(let r=0;r<SIZE;r++) for(let c=0;c<SIZE;c++) {
      if(isCrate(game,r,c)) fresh[r][c]=null;
      else if(isFrozen(game,r,c)||isDynamite(game,r,c)) fresh[r][c]=copy[r][c]||candy(TYPES[0]);
    }
    return fresh;
  }
  function swap(board,a,b) { const copy=clone(board); [copy[a.r][a.c],copy[b.r][b.c]]=[copy[b.r][b.c],copy[a.r][a.c]]; return copy; }
  function analyze(board,preferred=null,forced=null,game=null) {
    const groups=forced?[]:findMatches(board), cleared=new Set(), specials=[], activated=new Set();
    if(forced) for(const p of forced) cleared.add(key(p.r,p.c));
    const groupMap=new Map();
    groups.forEach((g,i)=>g.cells.forEach(p=>{const k=key(p.r,p.c);if(!groupMap.has(k))groupMap.set(k,[]);groupMap.get(k).push(i);}));
    const intersections=[...groupMap.entries()].filter(([,ids])=>ids.length>1).map(([k])=>({r:Math.floor(k/SIZE),c:k%SIZE}));
    const intersectionKeys=new Set(intersections.map(p=>key(p.r,p.c)));
    const canHoldSpecial=p=>!isFrozen(game,p.r,p.c)&&!isCrate(game,p.r,p.c)&&!isDynamite(game,p.r,p.c);
    for(const p of intersections) if(canHoldSpecial(p)) specials.push({r:p.r,c:p.c,special:'wrapped',type:board[p.r][p.c].type});
    const used=new Set();
    for(const g of groups) {
      for(const p of g.cells) cleared.add(key(p.r,p.c));
      if(g.cells.length>=4&&!g.cells.some(p=>intersectionKeys.has(key(p.r,p.c)))) {
        const at=g.cells.find(p=>preferred&&p.r===preferred.r&&p.c===preferred.c)||g.cells[Math.floor(g.cells.length/2)];
        if(canHoldSpecial(at)&&!used.has(key(at.r,at.c))) {specials.push({...at,type:board[at.r][at.c].type,special:g.cells.length>=5?'rainbow':g.direction==='h'?'row':'column'});used.add(key(at.r,at.c));}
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
  function clear(board,positions,rng=Math.random,game=null) {
    const copy=clone(board), removed=[], brokenFrozen=[], brokenCrates=[], frozenHits=[], defusedDynamite=[];
    const uniquePositions=[...new Map(positions.map(p=>[key(p.r,p.c),p])).values()];
    // A crate is damaged by a match or blast next to it, once per resolution.
    if (game&&game.crates) {
      const damaged=new Set();
      for(const p of uniquePositions) {
        const directKey=key(p.r,p.c);
        // A hammer/blast can target a crate directly. For an ordinary match,
        // only a real candy in the matched cell damages neighbouring crates.
        if(Number(game.crates[directKey])>0) damaged.add(directKey);
        if(!board[p.r]?.[p.c]) continue;
        for(const [dr,dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const r=p.r+dr,c=p.c+dc,k=key(r,c);
          if(inBounds(r,c)&&Number(game.crates[k])>0) damaged.add(k);
        }
      }
      for(const k of damaged) {
        const r=Math.floor(k/SIZE),c=k%SIZE;
        game.crates[k]=Number(game.crates[k])-1;
        if(game.crates[k]<=0) {delete game.crates[k];brokenCrates.push({r,c});}
        copy[r][c]=null;
      }
    }
    for(const p of uniquePositions) {
      if(!board[p.r][p.c]) continue;
      const k=key(p.r,p.c);
      if(game&&Number(game.frozen?.[k])>0) {
        // The first impact breaks ice, not the candy underneath. A later
        // match/blast is required before that candy can be collected.
        game.frozen[k]=Number(game.frozen[k])-1;
        if(game.frozen[k]<=0) delete game.frozen[k];
        brokenFrozen.push({r:p.r,c:p.c});frozenHits.push({r:p.r,c:p.c});
        continue;
      }
      // A match/blast on a fuse defuses it instead of letting it explode.
      // The candy underneath is collected normally and the fuse cannot move.
      if(game&&Number(game.dynamite?.[k])>0) {
        delete game.dynamite[k];
        defusedDynamite.push({r:p.r,c:p.c});
      }
      removed.push({...board[p.r][p.c],r:p.r,c:p.c});
      copy[p.r][p.c]=null;
    }
    const drops=[];
    // Levels 1–60 use the original gravity and drop metadata. In particular,
    // unchanged candies must not receive a falling animation after a match.
    const gravityBarriers=!!game&&(
      frozenHits.length>0||
      Object.values(game.crates||{}).some(value=>Number(value)>0)||
      Object.values(game.frozen||{}).some(value=>Number(value)>0)||
      Object.values(game.dynamite||{}).some(value=>Number(value)>0)
    );
    if (!gravityBarriers) {
      for(let c=0;c<SIZE;c++) {
        let write=SIZE-1;
        for(let r=SIZE-1;r>=0;r--) if(copy[r][c]) {if(r!==write) {copy[write][c]=copy[r][c];copy[r][c]=null;drops.push({r:write,c,distance:write-r});}write--;}
        for(let r=write;r>=0;r--) {copy[r][c]=randomCandy(rng);drops.push({r,c,distance:write+1});}
      }
      return {board:copy,removed,drops,brokenFrozen,brokenCrates,frozenHits,defusedDynamite};
    }
    // Gravity is segmented by crates and by candies that are still frozen.
    // Each playable segment is refilled at its top, keeping heavily crated
    // boards playable instead of leaving an unrecoverable empty column.
    const frozenCells=new Set(frozenHits.map(p=>key(p.r,p.c)));
    for(let c=0;c<SIZE;c++) {
      let start=0;
      for(let r=0;r<=SIZE;r++) {
        const barrier=r===SIZE||isCrate(game,r,c)||isFrozen(game,r,c)||isDynamite(game,r,c)||frozenCells.has(key(r,c));
        if(!barrier) continue;
        const end=r-1;
        if(end>=start) {
          const cells=[];
          for(let y=end;y>=start;y--) if(copy[y][c]) cells.push({piece:copy[y][c],from:y});
          for(let y=start;y<=end;y++) copy[y][c]=null;
          let write=end;
          for(const {piece,from} of cells) {
            copy[write][c]=piece;
            // Only a real move is a drop; stationary candies stay still.
            if(write!==from) drops.push({r:write,c,distance:write-from});
            write--;
          }
          for(let y=write;y>=start;y--) {
            copy[y][c]=randomCandy(rng);
            drops.push({r:y,c,distance:end-y+1});
          }
        }
        start=r+1;
      }
    }
    return {board:copy,removed,drops,brokenFrozen,brokenCrates,frozenHits,defusedDynamite};
  }
  function activate(board,p,other=null) {
    const piece=board[p.r][p.c]; if(!piece) return [];
    const out=new Set(), add=(r,c)=>{if(inBounds(r,c)&&board[r][c])out.add(key(r,c));};
    if(piece.type==='rainbow') {
      if(other&&other.type==='rainbow') {for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++)add(r,c);}
      else {const type=other?other.type:board[p.r][p.c].type;for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++)if(board[r][c]&&(type===board[r][c].type||board[r][c].type==='rainbow'))add(r,c);}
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
  function applyObstacles(game,level) {
    const mechanics=level.mechanics||{frozen:0,crates:0,dynamite:0};
    const rng=random((0xB10C ^ Math.imul(level.id,7919))>>>0);
    const cells=[];
    for(let r=0;r<SIZE;r++) for(let c=0;c<SIZE;c++) cells.push({r,c});
    for(let i=cells.length-1;i>0;i--) {const j=Math.floor(rng()*(i+1));[cells[i],cells[j]]=[cells[j],cells[i]];}
    let cursor=0;
    const take=()=>cells[cursor++];
    for(let i=0;i<Number(mechanics.crates||0);i++) {
      const p=take(),k=key(p.r,p.c);game.crates[k]=2;game.board[p.r][p.c]=null;
    }
    for(let i=0;i<Number(mechanics.frozen||0);i++) {
      const p=take();if(isCrate(game,p.r,p.c))continue;
      game.frozen[key(p.r,p.c)]=1+(level.id%4===0?1:0);
    }
    for(let i=0;i<Number(mechanics.dynamite||0);i++) {
      const p=take();if(isCrate(game,p.r,p.c)||isFrozen(game,p.r,p.c))continue;
      game.dynamite[key(p.r,p.c)]=3+(level.id%3);
    }
  }
  function newGame(level=LEVELS[0],seed=2026+level.id) {
    let board=generateBoard(seed);
    if(level.id===1) {
      // A friendly, varied opening: eight legal moves, including two red matches.
      board=generateBoard(2026);
      board[5][5].special='row';
    }
    const game={level:level.id,board,moves:level.moves,score:0,collected:Object.fromEntries(TYPES.map(t=>[t,0])),jelly:jellyFor(level),status:'playing',combo:0,turn:0,frozen:{},crates:{},dynamite:{}};
    applyObstacles(game,level);
    // Removing crate cells can occasionally remove the only legal move.
    // Regenerate deterministically rather than starting an unwinnable stage.
    for(let attempt=0;attempt<80&&(findMatches(game.board).length||!findMoves(game.board,game).length);attempt++) {
      game.board=generateBoard(seed+attempt+1);
      game.frozen={};game.crates={};game.dynamite={};applyObstacles(game,level);
    }
    return game;
  }
  function tickDynamite(game) {
    const exploded=[],positions=[],seen=new Set();
    let changed=false;
    if(!game||!game.dynamite)return {exploded,positions,changed};
    for(const [k,value] of Object.entries(game.dynamite)) {
      const fuse=Number(value);
      if(!Number.isFinite(fuse)||fuse<=0){delete game.dynamite[k];changed=true;continue;}
      game.dynamite[k]=fuse-1;changed=true;
      if(fuse>1)continue;
      const r=Math.floor(Number(k)/SIZE),c=Number(k)%SIZE;
      delete game.dynamite[k];exploded.push({r,c});
      for(let y=r-1;y<=r+1;y++)for(let x=c-1;x<=c+1;x++) {
        if(!inBounds(y,x))continue;
        const pk=key(y,x);if(!seen.has(pk)){seen.add(pk);positions.push({r:y,c:x});}
      }
    }
    return {exploded,positions,changed};
  }
  return {SIZE,TYPES,NAMES,WORLDS,LEVELS,MAX_LEVEL,BACKEND_CHECKPOINT,HANDCRAFTED_LEVELS,levelFor,levelsThrough,levelSignature,expandedWorld,candy,clone,key,adjacent,inBounds,isFrozen,isCrate,isDynamite,random,randomCandy,findMatches,matchesAt,validSwap,findMoves,generateBoard,shuffle,swap,analyze,clear,activate,detonateAll,jellyFor,won,stars,newGame,tickDynamite};
});
