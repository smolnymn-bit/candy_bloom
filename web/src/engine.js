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
  const LEVEL_NAMES = [
    'Сладкое начало','Ягодный рассвет','Золотой миг','Зелёная мечта','Синее небо','Фиолетовая магия','Сахарный вихрь','Леденцовый сад','Звёздная тропа','Большой праздник',
    'В шоколадном лесу','Тайна какао','Карамельный дождь','Мягкий маршмеллоу','Сладкая тропинка','Шоколадный каскад','Мятная свежесть','Лесной сюрприз','Какао-комбо','Сердце леса',
    'Выше облаков','Мармеладный рассвет','Небесный десерт','Радужный полёт','Сахарная вата','Звёздный дождь','Облачный замок','Сладкая радуга','Последний штрих','Цветение магии',
    'В леденцовых пещерах','Кристальный рассвет','Карамельный лабиринт','Сладкий кристалл','Янтарный каскад','Тёмная какао-щель','Мятный туннель','Леденцовый лабиринт','Сокровище пещеры','Сердце кристалла',
    'Кристальный сад','Цветочный рассвет','Радужный лепесток','Изумрудный каскад','Сад волшебства','Хрустальная тропа','Сладкий бутон','Фиалковый сад','Сад бесконечности','Цветение кристаллов',
    'В радужной вершине','Небесный рассвет','Полёт над облаками','Призма магии','Сладкая радуга','Звёздный каскад','Магический полёт','Радужный каскад','Последний полёт','Великое цветение'
  ];
  const EXPANDED_NAMES = [
    'Ледяной рассвет','Кристальный лабиринт','Динамитная карамель','Заколоченный сад',
    'Сахарная буря','Призмовый каскад','Мармеладный шторм','Хрустальный вихрь',
    'Радужный сундук','Бесконечный праздник'
  ];
  const MAX_LEVEL = Number.MAX_SAFE_INTEGER;
  const BACKEND_CHECKPOINT = 600;
  const HANDCRAFTED_LEVELS = 120;
  const expandedCache = new Map();

  function hashSeed(...values) {
    let x=0xC0FFEE>>>0;
    for(const value of values) {
      const n=Number(value)||0;
      x=Math.imul(x^(n&0xffffffff),16777619);
      x^=x>>>13;
    }
    return x>>>0||1;
  }

  // Objective count is part of the progression contract: levels 1–31 have
  // one required objective, 32–61 have two, and later levels randomly use
  // one, two or three. No four-objective recipes exist.
  const FIRST_RECIPES = [
    // The opening levels rotate every objective family instead of spending
    // a whole block on colours followed by a whole block on score. Levels 1–2
    // remain gentle colour introductions; level 10 keeps the traditional
    // score checkpoint in the original progression.
    'one','one','score','ice','crate','special',
    'dynamite','one','ice','score','crate','special',
    'one','dynamite','score','ice','crate','special',
    'one','dynamite','score','ice','crate','special',
    'one','dynamite','score','ice','crate','special',
    'one','oneScore','oneIce','oneCrate','oneSpecial','iceCrate',
    'iceSpecial','crateSpecial','scoreSpecial','oneDynamite','iceDynamite','crateDynamite',
    'oneScore','oneIce','oneCrate','oneSpecial','iceCrate','iceSpecial',
    'crateSpecial','scoreSpecial','oneDynamite','iceDynamite','crateDynamite','oneScore',
    'oneIce','oneCrate','oneSpecial','iceCrate','iceSpecial','crateSpecial',
    'iceCrate',
  ];
  const ENDLESS_RECIPES = {
    1:['one','score','ice','crate','dynamite','special'],
    2:['oneScore','oneIce','oneCrate','oneSpecial','oneDynamite','iceCrate','iceSpecial','crateSpecial','scoreSpecial','scoreIce','scoreCrate','scoreDynamite','iceDynamite','crateDynamite'],
    3:['twoIce','twoCrate','twoSpecial','twoScore','twoDynamite','oneIceSpecial','oneCrateSpecial','oneDynamiteSpecial','iceCrateSpecial','iceCrateDynamite','iceDynamiteSpecial','crateDynamiteSpecial','scoreIceSpecial','scoreCrateSpecial','scoreDynamiteSpecial']
  };
  function recipeFor(id) {
    if(id<=61)return FIRST_RECIPES[id-1];
    // A short deterministic introduction to the endless rules, followed by
    // seeded random selection of one, two or three objectives.
    if(id===62)return 'oneSpecial';
    if(id===63)return 'iceDynamite';
    if(id===64)return 'crateDynamite';
    if(id===65)return 'iceCrateDynamite';
    const rng=random(hashSeed(0xE11D,id));
    const count=1+Math.floor(rng()*3),group=ENDLESS_RECIPES[count];
    return group[Math.floor(rng()*group.length)];
  }
  function recipeSpec(key) {
    const spec={colors:0,score:false,frozen:false,crates:false,dynamite:false,specials:false};
    const normalized=key.toLowerCase();
    if(normalized.includes('score'))spec.score=true;
    if(normalized.includes('ice'))spec.frozen=true;
    if(normalized.includes('crate'))spec.crates=true;
    if(normalized.includes('dynamite'))spec.dynamite=true;
    if(normalized.includes('special'))spec.specials=true;
    const digit=key.match(/\d/);
    const colorWord=key.match(/^(one|two|three)/);
    spec.colors=digit?Number(digit[0]):colorWord?({one:1,two:2,three:3}[colorWord[1]]||0):0;
    return spec;
  }
  function expandedWorld(id) {
    const number=Math.floor((id-1)/10)+1;
    if(number<=WORLDS.length)return WORLDS[number-1];
    return {id:number,name:`Бесконечный мир ${number}`,description:'Новые комбинации механик и квестов',color:'#b178f3',icon:'rainbow',range:`${(number-1)*10+1}–${number*10}`};
  }
  function makeLevel(id) {
    const recipe=recipeFor(id),spec=recipeSpec(recipe);
    const stageIndex=Math.floor((id-1)/10),stage=stageIndex+1,within=(id-1)%10;
    const difficulty=Math.min(40,Math.floor((id-1)/10));
    const colors=Array.from({length:spec.colors},(_,i)=>TYPES[(id-1+i*2)%TYPES.length]);
    const objectives=[];
    const componentCount=spec.colors+(spec.score?1:0)+(spec.frozen?1:0)+(spec.crates?1:0)+(spec.dynamite?1:0)+(spec.specials?1:0);
    const complex=componentCount>1;
    const colorBase=spec.colors===3?8:spec.colors===2?11:15;
    const rawColorTarget=colorBase+Math.min(12,stageIndex*2)+Math.floor(within/4)-((spec.frozen||spec.crates||spec.dynamite)?3:0)+(spec.colors===1&&!complex?3:0);
    const colorCap=componentCount>=3?12+Math.floor(stageIndex/2):componentCount===2?15+stageIndex:Infinity;
    const colorTarget=Math.max(5,Math.min(rawColorTarget,colorCap));
    for(const targetType of colors)objectives.push({type:'collect',targetType,target:colorTarget});
    if(spec.score)objectives.push({type:'score',target:complex?5000+id*220:7000+id*250});
    const frozen=spec.frozen?Math.min(8,2+Math.floor(id/20)):0;
    const crates=spec.crates?Math.min(9,3+Math.floor(id/20)):0;
    const dynamite=spec.dynamite?Math.min(3,1+Math.floor(id/40)):0;
    const specials=spec.specials?Math.max(1,Math.min(6,2+Math.floor(id/25)-(componentCount>=3?1:0))):0;
    if(frozen)objectives.push({type:'frozen',target:frozen});
    if(crates)objectives.push({type:'crates',target:crates});
    if(dynamite)objectives.push({type:'dynamite',target:dynamite});
    if(specials)objectives.push({type:'specials',target:specials});
    const expectedObjectives=id<=31?1:id<=61?2:0;
    if((expectedObjectives&&objectives.length!==expectedObjectives)||(!expectedObjectives&&(objectives.length<1||objectives.length>3)))throw new Error(`Recipe ${recipe} violates the objective-count curve`);
    const primary=objectives[0];
    const kind=objectives.length>1?'combined':primary.type==='frozen'?'jelly':primary.type;
    const moves=Math.max(18,24-Math.floor((id-1)/15));
    const scoreBase=primary.type==='score'?primary.target:1200+id*75;
    const level={
      id,world:stage,name:id<=60?LEVEL_NAMES[id-1]:id<=120?EXPANDED_NAMES[(id-61)%EXPANDED_NAMES.length]:`Сладкий вызов ${id}`,
      kind,target:primary.target,targetType:primary.targetType||null,objectives,colors,
      moves,star1:scoreBase,star2:scoreBase+700+id*10,star3:scoreBase+1500+id*20,
      mechanics:{frozen,crates,dynamite},difficulty,recipe,generated:id>60
    };
    if(id>BACKEND_CHECKPOINT) {
      const modifiers=['combos','frozen','crates','dynamite','score','tightMoves','bonusTargets'];
      const modifier=modifiers[Math.floor(random(hashSeed(0xC05,id))()*modifiers.length)];
      level.modifiers=[modifier,id%2?'tightMoves':'bonusTargets'];
      level.quest={
        id:`combo-${id}`,title:`Комбинация ${id}`,
        description:`Усложнение: ${modifier==='tightMoves'?'меньше ходов':modifier==='bonusTargets'?'больше цели':'комбинация механик'}`,
        stat:['tightMoves','bonusTargets'].includes(modifier)?'score':modifier,
        target:modifier==='combos'?2:['score','tightMoves','bonusTargets'].includes(modifier)?Math.round(primary.target*.35):2,
        reward:120+Math.floor(id/100)*10,item:id%3===0?{id:'rainbow',amount:1}:{id:'hammer',amount:1}
      };
      for(const mod of level.modifiers) {
        if(mod==='tightMoves')level.moves=Math.max(12,level.moves-3);
        if(mod==='bonusTargets') {
          // Obstacle objectives always equal the number of obstacles actually
          // placed. Only collectable/score goals receive the bonus modifier.
          for(const objective of level.objectives)if(objective.type==='collect'||objective.type==='score')objective.target=Math.round(objective.target*1.2);
          level.target=level.objectives[0].target;
          level.star1=Math.round(level.star1*1.2);level.star2=Math.round(level.star2*1.2);level.star3=Math.round(level.star3*1.2);
        }
      }
    }
    return level;
  }
  function makeExpandedLevel(id) { return makeLevel(id); }
  const LEVELS = Array.from({length:60},(_,i)=>makeLevel(i+1));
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
    return JSON.stringify({id:level.id,kind:level.kind,target:level.target,targetType:level.targetType,objectives:level.objectives||null,colors:level.colors||null,moves:level.moves,mechanics:level.mechanics||null,modifiers:level.modifiers||null});
  }
  let sequence = 0;
  function random(seed) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; }; }
  function candy(type, special = null) { return {id:++sequence,type,special}; }
  function isRainbow(piece) { return !!piece && (piece.type==='rainbow'||piece.special==='rainbow'); }
  function clone(board) { return board.map(row => row.map(c => c ? {...c} : null)); }
  function key(r,c) { return r*SIZE+c; }
  function adjacent(a,b) { return Math.abs(a.r-b.r)+Math.abs(a.c-b.c)===1; }
  function inBounds(r,c) { return r>=0 && c>=0 && r<SIZE && c<SIZE; }
  function spawnProfile(level,seed=0,attempt=0,failures=0) {
    const id=Number(level?.id)||1;
    const rng=random(hashSeed(0x5A17,id,seed,attempt));
    const variation=rng();
    // Roughly one in eight games is intentionally less helpful. The exact
    // percentage moves slightly by level and attempt instead of being fixed.
    const hardChance=Math.min(.20,.08+((id+attempt*3)%6)*.015);
    const mercy=Math.max(0,Number(failures)||0)>=3;
    const hard=!mercy&&rng()<hardChance;
    return {
      mode:mercy?'mercy':hard?'challenging':'helpful',hard,mercy,helpful:!hard,
      helpfulChance:mercy?1:1-hardChance,hardChance,variation,
      colorBoost:mercy?1.25:hard?1:1.03+variation*.07,
      specialChance:mercy?.015:0,
      initialSpecials:mercy?1:0,
      targetScale:mercy?.85:1,bonusMoves:mercy?3:0
    };
  }
  function weightedType(rng,level=null,profile=null) {
    const wanted=level?.colors?.length?level.colors:[];
    const weights=TYPES.map((type,index)=>{
      if(!profile||profile.hard||!wanted.length)return 1;
      const levelVariation=.9+((hashSeed(level?.id||0,index)>>>0)%21)/100;
      return (wanted.includes(type)?profile.colorBoost:1)*levelVariation;
    });
    const total=weights.reduce((sum,weight)=>sum+weight,0);
    let roll=rng()*total;
    for(let i=0;i<weights.length;i++) {roll-=weights[i];if(roll<=0)return TYPES[i];}
    return TYPES[TYPES.length-1];
  }
  function randomCandy(rng,level=null,options={}) {
    options=options||{};
    const profile=options.profile||null;
    const type=weightedType(rng,level,profile);
    const chance=options.allowSpecial===false?0:(options.specialChance??profile?.specialChance??0);
    if(chance>0&&rng()<chance) {
      const roll=rng();
      if(roll<.12)return candy('rainbow');
      return candy(type,roll<.40?'row':roll<.68?'column':roll<.88?'wrapped':'cross');
    }
    return candy(type);
  }
  // Game boards use a serialisable xorshift state. Unlike Math.random this
  // lets the host and guest reproduce every refill and shuffle from a seed.
  function gameRandom(game,fallback=Math.random) {
    if(!game||game.spawnSeed==null)return fallback||Math.random;
    let x=(Number(game.rngState)>>>0)||(Number(game.spawnSeed)>>>0)||1;
    return () => {
      x^=x<<13;x^=x>>>17;x^=x<<5;
      game.rngState=x>>>0||1;
      return (x>>>0)/4294967296;
    };
  }
  function sprinkleSpecials(board,rng,profile,game=null,count=null) {
    const amount=count==null?(profile?.initialSpecials||0):count;
    if(amount<=0)return board;
    const candidates=[];
    for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++) {
      if(board[r][c]&&!isCrate(game,r,c)&&!isFrozen(game,r,c)&&!isDynamite(game,r,c))candidates.push({r,c});
    }
    for(let i=candidates.length-1;i>0;i--) {const j=Math.floor(rng()*(i+1));[candidates[i],candidates[j]]=[candidates[j],candidates[i]];}
    for(const p of candidates.slice(0,amount)) {
      const piece=board[p.r][p.c],roll=rng();
      if(roll<.12) {piece.type='rainbow';piece.special=null;}
      else piece.special=roll<.40?'row':roll<.68?'column':roll<.88?'wrapped':'cross';
    }
    return board;
  }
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
    if(isRainbow(board[a.r][a.c])||isRainbow(board[b.r][b.c])) return true;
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
  function generateBoard(seed=42,avoidMatches=true,level=null,options={}) {
    options=options||{};
    const profile=options.profile||(level?spawnProfile(level,seed,options.attempt||0,options.failures||0):null);
    const rng=random(seed),board=Array.from({length:SIZE},()=>Array(SIZE).fill(null));
    for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++) {
      let type=TYPES[0],tries=0,bad=true;
      while(bad&&tries<48) {
        type=weightedType(rng,level,profile);tries++;
        bad=avoidMatches&&((c>=2&&board[r][c-1].type===type&&board[r][c-2].type===type)||(r>=2&&board[r-1][c].type===type&&board[r-2][c].type===type));
      }
      if(bad) {
        const fallback=TYPES.find(candidate=>!((c>=2&&board[r][c-1].type===candidate&&board[r][c-2].type===candidate)||(r>=2&&board[r-1][c].type===candidate&&board[r-2][c].type===candidate)));
        type=fallback||TYPES[0];
      }
      board[r][c]=candy(type);
    }
    if(avoidMatches&&!findMoves(board).length)return generateBoard(seed+1,avoidMatches,level,options);
    if(options.sprinkle)sprinkleSpecials(board,rng,profile);
    return board;
  }
  function shuffle(board,rng=Math.random,game=null) {
    if(game)rng=gameRandom(game,rng);
    const level=game?levelFor(game.level):null,profile=game?.spawnProfile||null;
    if(!game) {
      const cells=board.flat().filter(Boolean),copy=clone(board);
      for(let attempt=0;attempt<100;attempt++) {
        for(let i=cells.length-1;i>0;i--) {const j=Math.floor(rng()*(i+1));[cells[i],cells[j]]=[cells[j],cells[i]];}
        let i=0;for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++)if(copy[r][c])copy[r][c]={...cells[i++]};
        if(!findMatches(copy).length&&findMoves(copy).length)return copy;
      }
      return generateBoard(Math.floor(rng()*100000)+1);
    }
    // Frozen candies stay in their cells during a shuffle. Crates remain
    // empty blockers; only the movable candies are rearranged.
    const copy=clone(board),movable=[];
    for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++) {
      if(copy[r][c]&&!isFrozen(game,r,c)&&!isDynamite(game,r,c))movable.push({...copy[r][c]});
      if(copy[r][c]&&!isFrozen(game,r,c)&&!isDynamite(game,r,c))copy[r][c]=null;
    }
    for(let attempt=0;attempt<160;attempt++) {
      for(let i=movable.length-1;i>0;i--) {const j=Math.floor(rng()*(i+1));[movable[i],movable[j]]=[movable[j],movable[i]];}
      let i=0;
      for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++)if(!isCrate(game,r,c)&&!isFrozen(game,r,c)&&!isDynamite(game,r,c)&&board[r][c])copy[r][c]={...movable[i++]};
      if(!findMatches(copy).length&&findMoves(copy,game).length)return copy;
    }
    // A fresh deterministic board is a safe fallback for heavily crated
    // layouts. Preserve the obstacle maps and refill only playable cells.
    const fresh=generateBoard(Math.floor(rng()*100000)+1,true,level,{profile});
    for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++) {
      if(isCrate(game,r,c))fresh[r][c]=null;
      else if(isFrozen(game,r,c)||isDynamite(game,r,c))fresh[r][c]=copy[r][c]||candy(TYPES[0]);
    }
    return fresh;
  }
  function swap(board,a,b) { const copy=clone(board); [copy[a.r][a.c],copy[b.r][b.c]]=[copy[b.r][b.c],copy[a.r][a.c]]; return copy; }
  function analyze(board,preferred=null,forced=null,game=null,options={}) {
    options=options||{};
    const groups=forced?[]:findMatches(board), cleared=new Set(), specials=[], activated=new Set(), activations=[], queued=new Set();
    const suppressed=new Set((options.suppress||[]).map(p=>key(p.r,p.c)));
    if(forced) for(const p of forced) cleared.add(key(p.r,p.c));
    const groupMap=new Map();
    groups.forEach((g,i)=>g.cells.forEach(p=>{const k=key(p.r,p.c);if(!groupMap.has(k))groupMap.set(k,[]);groupMap.get(k).push(i);}));
    const intersections=[...groupMap.entries()].filter(([,ids])=>ids.length>1).map(([k])=>({r:Math.floor(k/SIZE),c:k%SIZE}));
    const intersectionKeys=new Set(intersections.map(p=>key(p.r,p.c)));
    const canHoldSpecial=p=>!isFrozen(game,p.r,p.c)&&!isCrate(game,p.r,p.c)&&!isDynamite(game,p.r,p.c);
    for(const p of intersections) if(canHoldSpecial(p)) specials.push({r:p.r,c:p.c,special:'wrapped',type:board[p.r][p.c].type});
    const used=new Set(), lateSpecials=new Set(), existingSpecials=new Set();
    for(const g of groups) {
      const hasExistingSpecial=g.cells.some(p=>board[p.r][p.c]?.special);
      for(const p of g.cells) {
        cleared.add(key(p.r,p.c));
        if(g.cells.length>=4&&board[p.r][p.c]?.special)existingSpecials.add(key(p.r,p.c));
      }
      if(g.cells.length>=4&&!g.cells.some(p=>intersectionKeys.has(key(p.r,p.c)))) {
        const at=g.cells.find(p=>preferred&&p.r===preferred.r&&p.c===preferred.c)||g.cells[Math.floor(g.cells.length/2)];
        if(canHoldSpecial(at)&&!used.has(key(at.r,at.c))) {
          const created={...at,type:board[at.r][at.c].type,special:g.cells.length>=5?'rainbow':g.direction==='h'?'row':'column'};
          specials.push(created);used.add(key(at.r,at.c));
          if(hasExistingSpecial)lateSpecials.add(key(created.r,created.c));
        }
      }
    }
    // Keep the ordinary creation order for matches without an old special.
    for(const s of specials) cleared.delete(key(s.r,s.c));
    // An old special in a new 4+ match must fire even when its cell is
    // reserved for the new special. It is queued explicitly in that case.
    const queue=[...new Set([...cleared,...existingSpecials])].map(k=>({r:Math.floor(k/SIZE),c:k%SIZE}));
    for(const p of queue)queued.add(key(p.r,p.c));
    // Every candy caught by a blast joins the same queue. In particular, a
    // special candy must not become an ordinary disappearing candy: its own
    // row/column/wrapped/cross/rainbow effect is queued and recorded here.
    const add=(r,c)=>{
      if(!inBounds(r,c)||!board[r][c])return;
      const k=key(r,c);
      cleared.add(k);
      // A cell can already be in `cleared` from the initial match while still
      // needing its special activation. Queue it independently of clearance.
      if(!queued.has(k)){queued.add(k);queue.push({r,c});}
    };
    while(queue.length) {
      const p=queue.shift(), k=key(p.r,p.c), piece=board[p.r][p.c];
      // Combo participants already have their combined effect in `forced`.
      // Record their special event for the visible beam/ring, but do not apply
      // a second ordinary rainbow colour effect. Other specials still chain.
      if(suppressed.has(k)){
        activated.add(k);
        if(piece&&(piece.special||isRainbow(piece))){
          const rainbow=isRainbow(piece);
          activations.push({r:p.r,c:p.c,type:piece.type,special:rainbow?'rainbow':piece.special});
        }
        continue;
      }
      if(!piece||activated.has(k)||(!piece.special&&!isRainbow(piece))) continue;
      activated.add(k);
      const rainbow=isRainbow(piece),special=rainbow?'rainbow':piece.special;
      activations.push({r:p.r,c:p.c,type:piece.type,special});
      if(rainbow) {
        const counts=Object.fromEntries(TYPES.map(type=>[type,0]));
        for(const row of board)for(const candy of row)if(candy&&TYPES.includes(candy.type))counts[candy.type]++;
        const type=TYPES.slice().sort((a,b)=>counts[b]-counts[a]||TYPES.indexOf(a)-TYPES.indexOf(b))[0];
        activations[activations.length-1].color=type;
        for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++)if(board[r][c]&&(board[r][c].type===type||isRainbow(board[r][c])))add(r,c);
        continue;
      }
      if(special==='row') for(let c=0;c<SIZE;c++) add(p.r,c);
      if(special==='column') for(let r=0;r<SIZE;r++) add(r,p.c);
      if(special==='wrapped') for(let r=p.r-1;r<=p.r+1;r++) for(let c=p.c-1;c<=p.c+1;c++) add(r,c);
      if(special==='cross') {
        for(let c=0;c<SIZE;c++) add(p.r,c);
        for(let r=0;r<SIZE;r++) add(r,p.c);
      }
    }
    // Only a new special created alongside an old special is preserved after
    // that old special's mechanic. Other creation rules keep their old order.
    for(const k of lateSpecials) cleared.delete(k);
    return {groups,cleared:[...cleared].map(k=>({r:Math.floor(k/SIZE),c:k%SIZE})),specials,activations};
  }
  function refillWouldMatch(board,r,c,type) {
    if(type==='rainbow')return false;
    const same=(rr,cc)=>!!board[rr]?.[cc]&&board[rr][cc].type===type;
    return (same(r,c-1)&&same(r,c-2))||(same(r,c+1)&&same(r,c+2))||(same(r,c-1)&&same(r,c+1))||
      (same(r-1,c)&&same(r-2,c))||(same(r+1,c)&&same(r+2,c))||(same(r-1,c)&&same(r+1,c));
  }
  function refillCandy(rng,level,options,board,r,c) {
    let piece=randomCandy(rng,level,options);
    if(options?.allowMatches)return piece;
    for(let attempt=0;attempt<10;attempt++) {
      if(!refillWouldMatch(board,r,c,piece.type))return piece;
      piece=randomCandy(rng,level,options);
    }
    if(!refillWouldMatch(board,r,c,piece.type))return piece;
    // Weighted colors can make every random attempt match. A deterministic
    // safe fallback keeps the game moving without disabling normal cascades
    // caused by candies falling from other cells.
    const safe=TYPES.filter(type=>!refillWouldMatch(board,r,c,type));
    return safe.length?candy(safe[Math.floor(rng()*safe.length)]):piece;
  }
  function clear(board,positions,rng=Math.random,game=null,options={}) {
    if(game)rng=gameRandom(game,rng);
    const spawnLevel=game?levelFor(game.level):null;
    const spawnOptions={...(game?.spawnProfile?{profile:game.spawnProfile}:{}),...(options?.noSpecials?{allowSpecial:false}:{})};
    const copy=clone(board), removed=[], brokenFrozen=[], brokenCrates=[], frozenHits=[], defusedDynamite=[];
    const uniquePositions=[...new Map(positions.map(p=>[key(p.r,p.c),p])).values()];
    const directFrozenHits=new Set();
    const damageIce=k=>{
      const r=Math.floor(k/SIZE),c=k%SIZE;
      game.frozen[k]=Number(game.frozen[k])-1;
      if(game.frozen[k]<=0)delete game.frozen[k];
      if(game.jelly) {
        if(game.frozen[k]>0)game.jelly[k]=game.frozen[k];
        else delete game.jelly[k];
      }
      brokenFrozen.push({r,c});frozenHits.push({r,c});
    };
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
        directFrozenHits.add(k);damageIce(k);
        continue;
      }
      // A match/blast on a fuse defuses it instead of letting it explode.
      // The candy underneath is collected normally and the fuse cannot move.
      if(game&&Number(game.dynamite?.[k])>0) {
        delete game.dynamite[k];
        defusedDynamite.push({r:p.r,c:p.c});
      }
      if(game?.jelly)delete game.jelly[k];
      removed.push({...board[p.r][p.c],r:p.r,c:p.c});
      copy[p.r][p.c]=null;
    }
    if(game&&game.spawnProfile?.mercy) {
      const adjacentIce=new Set();
      for(const p of uniquePositions) {
        const k=key(p.r,p.c);
        if(!board[p.r]?.[p.c]||directFrozenHits.has(k))continue;
        for(const [dr,dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const r=p.r+dr,c=p.c+dc,nk=key(r,c);
          if(inBounds(r,c)&&Number(game.frozen?.[nk])>0&&!directFrozenHits.has(nk))adjacentIce.add(nk);
        }
      }
      for(const k of adjacentIce)if(Number(game.frozen[k])>0)damageIce(k);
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
        for(let r=write;r>=0;r--) {copy[r][c]=refillCandy(rng,spawnLevel,spawnOptions,copy,r,c);drops.push({r,c,distance:write+1});}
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
            copy[y][c]=refillCandy(rng,spawnLevel,spawnOptions,copy,y,c);
            drops.push({r:y,c,distance:end-y+1});
          }
        }
        start=r+1;
      }
    }
    return {board:copy,removed,drops,brokenFrozen,brokenCrates,frozenHits,defusedDynamite};
  }
  function activate(board,p,other=null,otherPosition=null) {
    const piece=board[p.r]?.[p.c]; if(!piece) return [];
    const out=new Set(), add=(r,c)=>{if(inBounds(r,c)&&board[r][c])out.add(key(r,c));};
    const cross=center=>{
      for(let c=0;c<SIZE;c++)add(center.r,c);
      for(let r=0;r<SIZE;r++)add(r,center.c);
    };
    const doubleCross=(a,b)=>{
      const rows=new Set([a.r,b.r]),cols=new Set([a.c,b.c]);
      if(rows.size===1){const r=a.r;rows.add(r+1<SIZE?r+1:r-1);}
      if(cols.size===1){const c=a.c;cols.add(c+1<SIZE?c+1:c-1);}
      for(const r of rows)for(let c=0;c<SIZE;c++)add(r,c);
      for(const c of cols)for(let r=0;r<SIZE;r++)add(r,c);
    };
    const wrapped=center=>{
      for(let r=center.r-1;r<=center.r+1;r++)for(let c=center.c-1;c<=center.c+1;c++)add(r,c);
    };
    if(isRainbow(piece)) {
      if(other&&isRainbow(other)) {
        // Two rainbows clear the whole field, including every colour.
        for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++)out.add(key(r,c));
      } else {
        const type=other&&!isRainbow(other)?other.type:piece.type;
        for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++)if(board[r][c]&&(type===board[r][c].type||isRainbow(board[r][c])))add(r,c);
        // A rainbow combined with a four-candy special clears that colour
        // and adds two complete rows and two complete columns.
        if(other&&other.special&&!isRainbow(other)) {
          doubleCross(p,otherPosition||p);
          if(other.special==='wrapped') {
            wrapped(p);
            if(otherPosition)wrapped(otherPosition);
          }
        }
      }
    } else if(piece.special&&other&&other.special&&!isRainbow(other)) {
      // The UI calls this once for each swapped special. Each one therefore
      // becomes a cross; together the two crosses clear both directions.
      cross(p);
      if(piece.special==='wrapped')wrapped(p);
    } else if(piece.special==='row') {for(let c=0;c<SIZE;c++)add(p.r,c);}
    else if(piece.special==='column') {for(let r=0;r<SIZE;r++)add(r,p.c);}
    else if(piece.special==='wrapped') wrapped(p);
    else if(piece.special==='cross') cross(p);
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
  function legacyObjectives(level) {
    if(level.objectives?.length)return level.objectives;
    if(level.kind==='score')return [{type:'score',target:level.target}];
    if(level.kind==='jelly')return [{type:'frozen',target:level.target}];
    if(level.kind==='collect')return [{type:'collect',targetType:level.targetType,target:level.target}];
    const objectives=[];
    if(level.targetType)objectives.push({type:'collect',targetType:level.targetType,target:level.target});
    for(const type of ['frozen','crates','dynamite'])if(Number(level.mechanics?.[type])>0)objectives.push({type,target:Number(level.mechanics[type])});
    return objectives.length?objectives:[{type:'score',target:level.target}];
  }
  function objectiveTarget(objective,state) {
    const scalable=objective.type==='collect'||objective.type==='score'||objective.type==='specials';
    const scale=scalable?Math.max(.1,Number(state?.targetScale)||1):1;
    return Math.max(1,Math.round(objective.target*scale));
  }
  function objectiveProgress(level,state={}) {
    return legacyObjectives(level).map(objective=>{
      const target=objectiveTarget(objective,state);
      let value=0;
      if(objective.type==='collect')value=Number(state.collected?.[objective.targetType])||0;
      else if(objective.type==='score')value=Number(state.score)||0;
      else if(objective.type==='specials')value=Number(state.specials||state.specialProgress)||0;
      else if(objective.type==='frozen') {
        const remaining=state.frozen&&typeof state.frozen==='object'?Object.keys(state.frozen).length:state.jelly&&typeof state.jelly==='object'?Object.keys(state.jelly).length:target;
        value=Math.max(0,target-remaining);
      } else if(objective.type==='crates') {
        const remaining=state.crates&&typeof state.crates==='object'?Object.keys(state.crates).length:target;
        value=Math.max(0,target-remaining);
      } else if(objective.type==='dynamite') {
        const remaining=state.dynamite&&typeof state.dynamite==='object'?Object.keys(state.dynamite).length:target;
        value=Math.max(0,target-remaining);
      }
      return {...objective,target,value,done:value>=target};
    });
  }
  function won(level,state) { return objectiveProgress(level,state||{}).every(objective=>objective.done); }
  function stars(level,score) { return score>=level.star3?3:score>=level.star2?2:score>=level.star1?1:0; }
  function obstacleLayout(level,seed=null) {
    const mechanics=level.mechanics||{frozen:0,crates:0,dynamite:0};
    const rng=random(seed==null?hashSeed(0xB10C,level.id):seed);
    const cells=[];
    for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++)cells.push({r,c});
    for(let i=cells.length-1;i>0;i--) {const j=Math.floor(rng()*(i+1));[cells[i],cells[j]]=[cells[j],cells[i]];}
    const layout={crates:{},frozen:{},dynamite:{}};
    let cursor=0;
    const take=predicate=>{
      while(cursor<cells.length) {
        const p=cells[cursor++],k=key(p.r,p.c);
        if(predicate(p,k))return {p,k};
      }
      return null;
    };
    for(let i=0;i<Number(mechanics.crates||0);i++) {
      const found=take((p,k)=>!layout.crates[k]&&!layout.frozen[k]&&!layout.dynamite[k]);
      if(!found)break;
      layout.crates[found.k]=2;
    }
    for(let i=0;i<Number(mechanics.frozen||0);i++) {
      const found=take((p,k)=>!layout.crates[k]&&!layout.frozen[k]&&!layout.dynamite[k]);
      if(!found)break;
      layout.frozen[found.k]=1+(level.id%4===0?1:0);
    }
    for(let i=0;i<Number(mechanics.dynamite||0);i++) {
      const found=take((p,k)=>!layout.crates[k]&&!layout.frozen[k]&&!layout.dynamite[k]);
      if(!found)break;
      layout.dynamite[found.k]=3+(level.id%3);
    }
    return layout;
  }
  function jellyFor(level) {
    const layout=obstacleLayout(level);
    if(Object.keys(layout.frozen).length)return Object.fromEntries(Object.entries(layout.frozen).map(([k,value])=>[k,value]));
    // Compatibility for a hand-written jelly-only level without a mechanics
    // map. New levels always use obstacleLayout above.
    const jelly={};
    if(level.kind!=='jelly')return jelly;
    const spots=[[2,2],[2,3],[2,4],[2,5],[3,2],[3,5],[4,2],[4,5],[5,2],[5,3],[5,4],[5,5]];
    const occupied=new Set(spots.map(([r,c])=>key(r,c)));
    for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++)if(!occupied.has(key(r,c))){spots.push([r,c]);occupied.add(key(r,c));}
    spots.slice(0,level.target).forEach(([r,c])=>{jelly[key(r,c)]=1;});
    return jelly;
  }
  function applyObstacles(game,level,seed=null) {
    const layout=obstacleLayout(level,seed);
    game.crates=layout.crates;game.frozen=layout.frozen;game.dynamite=layout.dynamite;
    if(game.spawnProfile?.mercy) {
      // Pity help changes the attempt, not the static level or online seed:
      // one layer per obstacle and shorter fuses on the fourth attempt.
      for(const k of Object.keys(game.crates))game.crates[k]=1;
      for(const k of Object.keys(game.frozen))game.frozen[k]=1;
      for(const k of Object.keys(game.dynamite))game.dynamite[k]=Math.max(1,Number(game.dynamite[k])-1);
    }
    game.jelly=Object.fromEntries(Object.entries(game.frozen).map(([k,value])=>[k,value]));
    if(game.board)for(const k of Object.keys(layout.crates))game.board[Math.floor(Number(k)/SIZE)][Number(k)%SIZE]=null;
    return layout;
  }
  function newGame(level=LEVELS[0],seed=2026+level.id,options={}) {
    options=options||{};
    const attempt=Math.max(0,Math.floor(Number(options.attempt)||0));
    const failures=Math.max(0,Math.floor(Number(options.failures)||0));
    const profile=options.profile||spawnProfile(level,seed,attempt,failures);
    const game={
      level:level.id,recipe:level.recipe,board:null,moves:level.moves+(profile.bonusMoves||0),score:0,
      collected:Object.fromEntries(TYPES.map(t=>[t,0])),jelly:{},status:'playing',combo:0,turn:0,
      frozen:{},crates:{},dynamite:{},specials:0,spawnSeed:Number(seed)>>>0||1,
      rngState:hashSeed(0xA16,seed,level.id,attempt)>>>0||1,attempt,failures,
      targetScale:profile.targetScale||1,spawnProfile:profile
    };
    let currentSeed=Number(seed)||1,valid=false;
    for(let attemptIndex=0;attemptIndex<160;attemptIndex++) {
      currentSeed=(Number(seed)+attemptIndex*1009)>>>0||1;
      game.board=generateBoard(currentSeed,true,level,{profile});
      game.frozen={};game.crates={};game.dynamite={};game.jelly={};
      applyObstacles(game,level,hashSeed(0xB10C,level.id,currentSeed));
      game.rngState=hashSeed(0xA16,currentSeed,level.id,attempt)>>>0||1;
      if(level.id===1&&game.board[5][5]&&!isCrate(game,5,5)&&!isFrozen(game,5,5)&&!isDynamite(game,5,5))game.board[5][5].special='row';
      sprinkleSpecials(game.board,gameRandom(game,random(currentSeed)),profile,game);
      valid=!findMatches(game.board).length&&findMoves(game.board,game).length>0;
      if(valid)break;
    }
    // This is only a last-resort safety net for an exceptionally dense
    // obstacle layout. It never changes the static level or online seed.
    if(!valid) {
      game.board=generateBoard(currentSeed,true,null,{});
      game.frozen={};game.crates={};game.dynamite={};game.jelly={};game.emergencyLayout=true;
      game.rngState=hashSeed(0xA16,currentSeed,level.id,attempt)>>>0||1;
      sprinkleSpecials(game.board,gameRandom(game,random(currentSeed)),profile,game);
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
  return {SIZE,TYPES,NAMES,WORLDS,LEVELS,MAX_LEVEL,BACKEND_CHECKPOINT,HANDCRAFTED_LEVELS,levelFor,levelsThrough,levelSignature,expandedWorld,candy,isRainbow,clone,key,adjacent,inBounds,isFrozen,isCrate,isDynamite,random,hashSeed,spawnProfile,weightedType,gameRandom,sprinkleSpecials,randomCandy,findMatches,matchesAt,validSwap,findMoves,generateBoard,shuffle,swap,analyze,clear,activate,detonateAll,jellyFor,legacyObjectives,objectiveTarget,objectiveProgress,won,stars,newGame,tickDynamite};
});
