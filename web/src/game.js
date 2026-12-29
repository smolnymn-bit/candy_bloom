/* Candy Bloom — UI, progression, audio and Android bridge. */
(function(){
'use strict';
const E=window.CandyEngine,A=window.CandyArt,KEY='candy-bloom-v1',Q=window.CandyQuests;
const MAX_LEVEL=E.MAX_LEVEL||Number.MAX_SAFE_INTEGER;
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const today=()=>Q.dateKey(new Date());
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const copy=o=>JSON.parse(JSON.stringify(o));
function freshNetworkData(){return{name:'',avatar:'pink',levelScores:{},levelTimes:{},levelsCompleted:0,totalScore:0,totalTimeMs:0,levelStartedAt:Date.now(),lastResult:null,finished:false,finishedAt:null,eventCounter:0};}
function recalculateNetworkData(data){let totalScore=0,totalTimeMs=0,completed=0;while(data.levelScores[completed+1]!=null){const level=completed+1,score=Number(data.levelScores[level]);if(!Number.isFinite(score)||score<0)break;totalScore+=score;const time=Number(data.levelTimes[level]);if(Number.isFinite(time)&&time>=0)totalTimeMs+=time;completed=level;}data.totalScore=Math.round(totalScore);data.totalTimeMs=Math.round(totalTimeMs);data.levelsCompleted=completed;/* Endless mode has no fixed final level. */data.finished=!!data.finished&&completed===60;if(!data.finished)data.finishedAt=null;return data;}
function normalizeNetworkData(value){const source=value&&typeof value==='object'?value:{},data={...freshNetworkData(),...source,levelScores:{...(source.levelScores||{})},levelTimes:{...(source.levelTimes||{})}};data.name=String(data.name||'').trim().slice(0,24);data.avatar=String(data.avatar||'pink');data.eventCounter=Number.isFinite(Number(data.eventCounter))?Number(data.eventCounter):0;data.levelStartedAt=Number.isFinite(Number(data.levelStartedAt))?Number(data.levelStartedAt):Date.now();return recalculateNetworkData(data);}
function networkData(){if(!state.game.network)state.game.network=freshNetworkData();else state.game.network=normalizeNetworkData(state.game.network);return state.game.network;}
function setNetworkProfile(profile){if(!profile)return null;const name=String(profile.name||'').trim().slice(0,24),avatar=String(profile.avatar||'').trim();if(!name||!avatar)return null;const data=networkData();data.name=name;data.avatar=avatar;save();return data;}
function recordNetworkWin(){const data=networkData(),level=state.game.level,now=Date.now(),started=Number(data.levelStartedAt)||now,elapsed=Math.max(0,Math.round(now-started)),score=Math.max(0,Math.round(state.game.score||0));data.levelScores[level]=Math.max(Number(data.levelScores[level])||0,score);const previousTime=Number(data.levelTimes[level]);data.levelTimes[level]=data.levelTimes[level]==null||!Number.isFinite(previousTime)?elapsed:Math.min(previousTime,elapsed);recalculateNetworkData(data);const result={eventId:`${now}-${++data.eventCounter}-${Math.random().toString(36).slice(2,8)}`,level,score,timeMs:elapsed,totalScore:data.totalScore,totalTimeMs:data.totalTimeMs,levelsCompleted:data.levelsCompleted,completedAt:now,name:data.name,avatar:data.avatar};data.lastResult=result;if(data.finished&&!data.finishedAt)data.finishedAt=now;save();return result;}
function announceNetworkWin(result){try{window.dispatchEvent(new CustomEvent('candy-network-level-complete',{detail:copy(result)}));}catch{}}
const freshDaily=()=>Q.freshDaily();
const BOOSTER_INFO={
  hammer:{name:'Молоток',description:'Убрать одну конфету',price:60},
  shuffle:{name:'Перемешать',description:'Новое поле без потери хода',price:45},
  rainbow:{name:'Радуга',description:'Убрать цвет; на радуге — всё поле',price:120},
  blast:{name:'Супер-взрыв',description:'Очистить область 3×3',price:150},
  storm:{name:'Супер-радуга',description:'Убрать цвет и все специальные конфеты',price:220},
  superMoves:{name:'Супер-ходы',description:'Добавить 5 ходов',price:100}
};
const BOOSTER_IDS=Object.keys(BOOSTER_INFO);
const MUSIC_TRACKS={
  bloom:{name:'Сахарная фея',description:'Исходная мягкая мелодия'},
  moon:{name:'Лунная карамель',description:'Спокойная ночная мелодия'},
  pop:{name:'Фруктовый поп',description:'Бодрый ритмичный вариант'}
};
const UI_FONT_LEVELS=[
  {label:'Очень маленький',scale:.8},
  {label:'Маленький',scale:.9},
  {label:'Средний',scale:1},
  {label:'Большой',scale:1.15},
  {label:'Очень большой',scale:1.3}
];
const normalizeFontSize=value=>{
  if(value==null||value==='')return 3;
  const level=Math.round(Number(value));
  return Number.isFinite(level)?Math.max(1,Math.min(UI_FONT_LEVELS.length,level)):3;
};
const defaultState=()=>({version:2,coins:120,lives:5,lastLifeAt:Date.now(),inventory:{hammer:3,shuffle:2,rainbow:1,blast:1,storm:1,superMoves:1},unlocked:1,completed:{},levelAttempts:{},stats:{matches:0,candies:0,combos:0,boosters:0,specials:0,wins:0,perfect:0,score:0},achievements:{},daily:freshDaily(),weekly:Q.freshWeekly(),path:Q.freshPath(),challenges:Q.freshChallenges(),wheel:Q.freshWheel(),levelQuests:{},giftDate:null,settings:{sound:true,music:false,musicTrack:'bloom',musicVolume:.55,haptics:true,hapticDuration:45,hapticStrength:60,motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,theme:'light',fontSize:3},game:E.newGame(E.LEVELS[0])});
let state=load(),selected=null,activeBooster=null,busy=false,hinted=[],focus={r:0,c:0},modalType=null,lastFocus=null,toastTimer,hintTimer,musicTimer,audioContext=null,fullscreen=false,uiGeneration=0,networkActive=false,confettiTimer,hapticPreviewTimer,wheelAutoTimer=null,musicMenuOpen=false,wheelRotation=0,wheelSpinning=false,wheelAnimationFrame=0,wheelSpinGeneration=0,paidSpinLockUntil=0;
let pointerStart=null,suppressClick=false,dragState=null;
function load(){
  try{
    const s=JSON.parse(localStorage.getItem(KEY));
    if(s&&s.version===2&&s.game&&s.game.board?.length===8&&s.game.board.every(r=>r.length===8&&r.every(c=>!c||(E.TYPES.includes(c.type)||c.type==='rainbow')))&&Number.isSafeInteger(Number(s.game.level))&&Number(s.game.level)>=1){
      const d=defaultState(),now=new Date();
      const daily=Q.normalizeDaily(s.daily,now),weekly=Q.normalizeWeekly(s.weekly,now),path=Q.normalizePath(s.path);
      const completed={...(s.completed&&typeof s.completed==='object'?s.completed:{})};
      let unlocked=Math.max(1,Number(s.unlocked)||1);
      // Saves from the 30-level version keep every star and unlock the next
      // world instead of being discarded or permanently capped at level 30.
      for(const id of Object.keys(completed))if(completed[id]&&Number(id)>=unlocked)unlocked=Number(id)+1;
      const theme=['light','dark','system'].includes(s.settings?.theme)?s.settings.theme:'light';
      const musicTrack=Object.prototype.hasOwnProperty.call(MUSIC_TRACKS,s.settings?.musicTrack)?s.settings.musicTrack:'bloom';
      const settings={...d.settings,...s.settings,theme,musicTrack};
      settings.fontSize=normalizeFontSize(settings.fontSize);
      settings.hapticDuration=Math.max(30,Math.min(500,Number(settings.hapticDuration)||45));
      settings.hapticStrength=Math.max(10,Math.min(100,Number(settings.hapticStrength)||60));
      const savedRecipe=typeof s.game.recipe==='string'?s.game.recipe:null,savedLevel=E.levelFor(Number(s.game.level));
      // Recipe metadata lets a save made before the opening-level rotation be
      // migrated once, without discarding stars, unlocks or network progress.
      const legacyRecipeChange=savedRecipe==null&&Number(s.game.level)>=3&&Number(s.game.level)<=31;
      let game={...d.game,...s.game,collected:{...d.game.collected,...s.game.collected},frozen:{...d.game.frozen,...(s.game.frozen||{})},crates:{...d.game.crates,...(s.game.crates||{})},dynamite:{...d.game.dynamite,...(s.game.dynamite||{})}};
      if(savedLevel&&((savedRecipe&&savedRecipe!==savedLevel.recipe)||legacyRecipeChange)){
        const id=game.level,attempts=Math.max(0,Math.floor(Number(s.levelAttempts?.[id])||0)),network=game.network;
        game=E.newGame(savedLevel,2026+id+attempts*1009,{attempt:attempts,failures:attempts});
        if(network)game.network=network;
      }else if(!savedRecipe&&savedLevel)game.recipe=savedLevel.recipe;
      return {...d,...s,lives:Math.max(0,Math.min(Q.MAX_LIVES,Math.floor(Number(s.lives==null?d.lives:s.lives)||0))),completed,unlocked,inventory:{...d.inventory,...s.inventory},stats:{...d.stats,...s.stats},settings,daily:s.daily&&typeof s.daily==='object'?s.daily:d.daily,weekly:s.weekly&&typeof s.weekly==='object'?s.weekly:d.weekly,path,challenges:Q.normalizeChallenges(s.challenges),wheel:Q.normalizeWheel(s.wheel),levelQuests:s.levelQuests&&typeof s.levelQuests==='object'?s.levelQuests:{},levelAttempts:s.levelAttempts&&typeof s.levelAttempts==='object'?s.levelAttempts:{},game};
    }
  }catch{}
  return defaultState();
}
function save(){state.version=2;try{localStorage.setItem(KEY,JSON.stringify(state));}catch{}}
function resetDaily(){const now=new Date(),daily=Q.normalizeDaily(state.daily,now),weekly=Q.normalizeWeekly(state.weekly,now);const dailyChanged=daily.date!==state.daily?.date,weeklyChanged=weekly.week!==state.weekly?.week;state.daily=daily;state.weekly=weekly;state.path=Q.normalizePath(state.path);state.challenges=Q.normalizeChallenges(state.challenges);state.wheel=Q.normalizeWheel(state.wheel);if(dailyChanged||weeklyChanged)save();if(dailyChanged)scheduleWheelAutoOpen('daily',500);}
function lifeTick(){if(state.lives<5){const elapsed=Date.now()-state.lastLifeAt;const add=Math.floor(elapsed/600000);if(add>0){state.lives=Math.min(5,state.lives+add);state.lastLifeAt=Date.now();save();renderHeader();}}}
function icon(name){return A.icon(name);}
function candy(type,special=null){return A.candy(type,special);}
function level(){return E.levelFor(state.game.level)||E.LEVELS[0];}
function world(){return E.expandedWorld(level().id);}
function format(n){return Number(n||0).toLocaleString('ru-RU');}
function toast(text,type='sparkles'){clearTimeout(toastTimer);const el=$('#toast');el.innerHTML=icon(type)+`<span>${text}</span>`;el.hidden=false;toastTimer=setTimeout(()=>el.hidden=true,3200);}
function feedback(text){const el=$('#boardFeedback');el.textContent=text;el.classList.remove('show');void el.offsetWidth;el.classList.add('show');}
function sound(kind){window.CandyAudio?.sfx(kind);}
function haptic(duration=null,strength=null){
  if(!state.settings.haptics)return false;
  const requestedDuration=duration==null?Number(state.settings.hapticDuration)||45:Number(duration);
  const requestedStrength=strength==null?Number(state.settings.hapticStrength)||60:Number(strength);
  const durationMs=Math.max(1,Math.min(2000,Number.isFinite(requestedDuration)?requestedDuration:45));
  const strengthPercent=Math.max(1,Math.min(100,Number.isFinite(requestedStrength)?requestedStrength:60));
  try{
    if(window.AndroidGame?.haptic){
      let nativeResult;
      try{nativeResult=window.AndroidGame.haptic(durationMs,strengthPercent);}
      catch{nativeResult=window.AndroidGame.haptic(durationMs);}
      if(nativeResult)return true;
    }
    // The Web Vibration API controls duration; Android additionally honours strength.
    if(navigator.vibrate&&navigator.vibrate(durationMs))return true;
  }catch{}
  return false;
}
function music(){window.CandyAudio?.setTrack(state.settings.musicTrack);window.CandyAudio?.setMusic(state.settings.music);}
function setMusicTrack(id){
  if(!MUSIC_TRACKS[id])return;
  state.settings.musicTrack=id;state.settings.music=true;
  closeMusicTrackMenu(true);save();
  window.CandyAudio?.setTrack(id);window.CandyAudio?.setMusic(true);
  updateMusicTrackUI();
  toast(`Музыка: ${MUSIC_TRACKS[id].name}`,'music');
}
function restoreMusicTrackMenu(){
  const menu=$('#musicTrackList'),picker=$('.music-track-picker');
  if(!menu)return;
  if(picker){if(menu.parentElement!==picker)picker.appendChild(menu);}
  else if(menu.parentElement===document.body)menu.remove();
  ['position','left','top','right','bottom','width','max-width','max-height','overflow-y','z-index'].forEach(property=>menu.style.removeProperty(property));
}
function positionMusicTrackMenu(){
  const menu=$('#musicTrackList'),trigger=$('[data-action="music-track-toggle"]');
  if(!menu||!trigger||!musicMenuOpen||modalType!=='settings'||$('#modal')?.hidden)return;
  // A portal escape is necessary here: both the modal and its scrollable list
  // clip absolutely positioned descendants, even when their z-index is high.
  if(menu.parentElement!==document.body)document.body.appendChild(menu);
  menu.hidden=false;menu.style.position='fixed';menu.style.zIndex='1000';
  ['left','top','right','bottom','width','max-width','max-height','overflow-y'].forEach(property=>menu.style.removeProperty(property));
  const viewport=window.visualViewport;
  const viewportWidth=viewport?.width||window.innerWidth,viewportHeight=viewport?.height||window.innerHeight;
  const viewportLeft=viewport?.offsetLeft||0,viewportTop=viewport?.offsetTop||0;
  const margin=8,gap=6;
  const availableWidth=Math.max(1,viewportWidth-margin*2),availableHeight=Math.max(1,viewportHeight-margin*2);
  menu.style.width=`${Math.min(menu.offsetWidth||210,availableWidth)}px`;
  menu.style.maxWidth=`${availableWidth}px`;menu.style.maxHeight=`${availableHeight}px`;menu.style.overflowY='auto';
  const triggerRect=trigger.getBoundingClientRect(),menuRect=menu.getBoundingClientRect();
  const width=menuRect.width,height=menuRect.height;
  const minLeft=viewportLeft+margin,maxLeft=viewportLeft+viewportWidth-width-margin;
  const minTop=viewportTop+margin,maxTop=viewportTop+viewportHeight-height-margin;
  let left=triggerRect.right-width;left=Math.max(minLeft,Math.min(left,Math.max(minLeft,maxLeft)));
  let top=triggerRect.bottom+gap;
  if(top>maxTop){
    const above=triggerRect.top-gap-(viewportTop+margin);
    top=above>=height?triggerRect.top-gap-height:maxTop;
  }
  top=Math.max(minTop,Math.min(top,Math.max(minTop,maxTop)));
  menu.style.left=`${left}px`;menu.style.top=`${top}px`;
  // Flush the portal's new fixed position before the browser paints it.
  const settledRect=menu.getBoundingClientRect();
  if(Math.abs(settledRect.height-height)>1){
    const settledMaxTop=viewportTop+viewportHeight-settledRect.height-margin;
    menu.style.top=`${Math.max(minTop,Math.min(top,Math.max(minTop,settledMaxTop)))}px`;
  }
}
function updateMusicTrackUI(){
  const track=MUSIC_TRACKS[state.settings.musicTrack]||MUSIC_TRACKS.bloom;
  $$('[data-music-track-label]').forEach(el=>el.textContent=track.name);
  $$('[data-music-track-description]').forEach(el=>el.textContent=track.description);
  const trigger=$('[data-action="music-track-toggle"]');
  if(trigger)trigger.setAttribute('aria-expanded',String(musicMenuOpen));
  const menu=$('#musicTrackList');
  if(menu){
    menu.hidden=!musicMenuOpen;
    if(musicMenuOpen)positionMusicTrackMenu();else restoreMusicTrackMenu();
  }
  $$('[data-action="music-track"]').forEach(el=>{const selected=el.dataset.track===state.settings.musicTrack;el.classList.toggle('selected',selected);el.setAttribute('aria-selected',String(selected));});
}
function closeMusicTrackMenu(returnFocus=false){
  const wasOpen=musicMenuOpen;musicMenuOpen=false;updateMusicTrackUI();
  if(returnFocus&&wasOpen)$('[data-action="music-track-toggle"]')?.focus();
}
function toggleMusicTrackMenu(){
  if(musicMenuOpen){closeMusicTrackMenu(true);return;}
  musicMenuOpen=true;updateMusicTrackUI();
  requestAnimationFrame(scheduleMusicTrackMenuPosition);setTimeout(scheduleMusicTrackMenuPosition,80);
  setTimeout(()=>{if(musicMenuOpen)$('#musicTrackList [aria-selected="true"]')?.focus();},0);
}
function modalFocusableElements(){
  const content=$('#modalContent'),menu=musicMenuOpen?$('#musicTrackList'):null;
  if(!content)return[];
  const selector='button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]';
  const visible=el=>el.getClientRects().length&&!el.closest('[hidden]');
  const contentElements=$$(selector,content).filter(el=>visible(el)&&!el.closest('#musicTrackList'));
  if(!menu||menu.hidden)return contentElements;
  const menuElements=$$(selector,menu).filter(visible),trigger=$('[data-action="music-track-toggle"]',content);
  const triggerIndex=contentElements.indexOf(trigger);
  if(triggerIndex<0)return[...contentElements,...menuElements];
  // Keep the portaled options next to their trigger in the keyboard order.
  return[...contentElements.slice(0,triggerIndex+1),...menuElements,...contentElements.slice(triggerIndex+1)];
}
function scheduleMusicTrackMenuPosition(){requestAnimationFrame(()=>{if(musicMenuOpen)positionMusicTrackMenu();});}
window.addEventListener('resize',scheduleMusicTrackMenuPosition);
window.visualViewport?.addEventListener('resize',scheduleMusicTrackMenuPosition);
window.visualViewport?.addEventListener('scroll',scheduleMusicTrackMenuPosition);
window.addEventListener('load',scheduleMusicTrackMenuPosition);
document.fonts?.ready?.then(scheduleMusicTrackMenuPosition);
document.addEventListener('scroll',e=>{if(!musicMenuOpen)return;const menu=$('#musicTrackList');if(e.target===menu||menu?.contains(e.target))return;scheduleMusicTrackMenuPosition();},true);
const systemDark=()=>{
  try{if(window.AndroidGame?.isSystemDark){const native=window.AndroidGame.isSystemDark();if(typeof native==='boolean')return native;}}catch{}
  return matchMedia('(prefers-color-scheme: dark)').matches;
};
function resolvedTheme(){return state.settings.theme==='system'?(systemDark()?'dark':'light'):state.settings.theme;}
function applyFontSize(){
  const level=normalizeFontSize(state.settings.fontSize),option=UI_FONT_LEVELS[level-1];
  document.documentElement.style.fontSize=`${16*option.scale}px`;
  document.documentElement.style.setProperty('--ui-font-scale',String(option.scale));
  document.documentElement.dataset.fontSize=String(level);
  const input=$('[data-action="font-size"]');
  if(input){input.value=String(level);input.setAttribute('aria-valuetext',option.label);}
  $$('[data-font-size-value]').forEach(el=>el.textContent=option.label);
}
function setFontSize(value){state.settings.fontSize=normalizeFontSize(value);save();applyFontSize();}
function applyTheme(){
  const resolved=resolvedTheme();
  document.documentElement.dataset.theme=resolved;
  document.documentElement.dataset.themeChoice=state.settings.theme;
  document.body.classList.toggle('dark-theme',resolved==='dark');
  document.documentElement.style.colorScheme=resolved;
  const meta=$('meta[name="theme-color"]');if(meta)meta.content=resolved==='dark'?'#211729':'#a66cf2';
  if(window.AndroidGame?.setTheme)window.AndroidGame.setTheme(resolved==='dark');
}
function setTheme(mode){
  if(!['light','dark','system'].includes(mode))return;
  state.settings.theme=mode;save();applyTheme();
  if(modalType==='settings')showModal('settings');
  toast(mode==='system'?'Тема следует за системой':mode==='dark'?'Включена тёмная тема':'Включена светлая тема',mode==='dark'?'moon':'sun');
}
function confetti(mode='normal'){
  if(!state.settings.motion)return;
  const el=$('#confetti');if(!el)return;
  clearTimeout(confettiTimer);el.innerHTML='';
  const victory=mode==='victory',count=victory?180:45;
  el.classList.toggle('victory-confetti',victory);
  for(let i=0;i<count;i++){
    const p=document.createElement('i');p.style.left=Math.random()*100+'%';p.style.background=['#ff8cba','#b68af5','#ffe07b','#8ee4c0','#8ed6ff'][i%5];p.style.animationDelay=Math.random()*(victory?1.4:.6)+'s';p.style.setProperty('--drift',(Math.random()-.5)*(victory?320:200)+'px');p.style.setProperty('--spin',Math.random()*720+'deg');el.append(p);
  }
  if(victory)for(let i=0;i<8;i++){
    const burst=document.createElement('span');burst.className='firework';burst.style.left=(10+Math.random()*80)+'%';burst.style.top=(12+Math.random()*48)+'%';
    for(let j=0;j<14;j++){
      const p=document.createElement('i');p.className='firework-particle';p.style.background=['#fff','#ff8cba','#ffe07b','#8ed6ff','#b68af5'][j%5];p.style.setProperty('--angle',`${j*360/14}deg`);p.style.setProperty('--distance',`${45+Math.random()*75}px`);p.style.animationDelay=`${i*90}ms`;burst.append(p);
    }
    el.append(burst);
  }
  confettiTimer=setTimeout(()=>el.innerHTML='',victory?5600:3600);
}
function particles(positions,count=5){if(!state.settings.motion)return;const board=$('#board'),rect=board.getBoundingClientRect();for(const p of positions){const cell=$(`[data-r="${p.r}"][data-c="${p.c}"]`,board);if(!cell)continue;const cr=cell.getBoundingClientRect();for(let i=0;i<count;i++){const el=document.createElement('i');el.className='particle';el.style.left=(cr.left-rect.left+cr.width/2)+'px';el.style.top=(cr.top-rect.top+cr.height/2)+'px';el.style.background=['#fff','#ffb6d9','#ffe77d','#b6a0ff'][i%4];el.style.setProperty('--x',(Math.random()-.5)*95+'px');el.style.setProperty('--y',(Math.random()-.5)*95+'px');board.append(el);setTimeout(()=>el.remove(),700);}}}
function blastEffects(activations){
  if(!state.settings.motion||!activations?.length)return;
  const board=$('#board'),rect=board.getBoundingClientRect();
  activations.forEach((a,i)=>{
    const cell=$(`[data-r="${a.r}"][data-c="${a.c}"]`,board);if(!cell)return;
    const cr=cell.getBoundingClientRect(),delay=`${Math.min(i*90,540)}ms`;
    const make=(cls,style)=>{const el=document.createElement('span');el.className=`blast-effect ${cls}`;Object.assign(el.style,style);el.style.setProperty('--delay',delay);board.append(el);setTimeout(()=>el.remove(),1200);};
    if(a.special==='row'||a.special==='cross')make('beam-row',{left:'0px',top:(cr.top-rect.top+cr.height/2-3)+'px',width:rect.width+'px',height:'6px'});
    if(a.special==='column'||a.special==='cross')make('beam-column',{left:(cr.left-rect.left+cr.width/2-3)+'px',top:'0px',width:'6px',height:rect.height+'px'});
    if(a.special==='wrapped')make('blast-ring',{left:(cr.left-rect.left-cr.width)+'px',top:(cr.top-rect.top-cr.height)+'px',width:(cr.width*3)+'px',height:(cr.height*3)+'px'});
    if(a.special==='rainbow')make('rainbow-flash',{left:'0px',top:'0px',width:rect.width+'px',height:rect.height+'px'});
    if(!['row','column','wrapped','cross','rainbow'].includes(a.special))make('blast-ring',{left:(cr.left-rect.left-cr.width/2)+'px',top:(cr.top-rect.top-cr.height/2)+'px',width:(cr.width*2)+'px',height:(cr.height*2)+'px'});
  });
}
function renderBoard(opts={}){
  const board=$('#board');if(!board)return;
  const clearing=new Set((opts.clearing||[]).map(p=>E.key(p.r,p.c)));
  const drops=new Map((opts.drops||[]).map(p=>[E.key(p.r,p.c),p.distance]));
  const activating=new Map((opts.activations||[]).map(a=>[E.key(a.r,a.c),a]));
  const swapping=opts.swapping||[],swapKeys=new Set(swapping.map(p=>E.key(p.r,p.c)));
  const swapOriginKey=swapping.length?E.key(swapping[0].r,swapping[0].c):null;
  const invalidKeys=new Set((opts.invalid||[]).map(p=>E.key(p.r,p.c)));
  const hintedKeys=new Set(hinted.map(p=>E.key(p.r,p.c)));
  const selectedKey=selected?E.key(selected.r,selected.c):null;
  const motionClasses=['clearing','falling','swapping','invalid','detonating'];
  const oldCells=Array.from(board.children).filter(el=>el.classList?.contains('cell'));
  const byPosition=new Map();
  for(const el of oldCells){
    const r=Number(el.dataset.r),c=Number(el.dataset.c);
    if(Number.isInteger(r)&&Number.isInteger(c))byPosition.set(`${r},${c}`,el);
  }
  const used=new Set();
  const setAttr=(el,name,value)=>{if(el.getAttribute(name)!==value)el.setAttribute(name,value);};
  for(let r=0;r<8;r++)for(let c=0;c<8;c++){
    const k=E.key(r,c),position=`${r},${c}`;
    let el=byPosition.get(position);
    if(!el){
      el=document.createElement('button');el.type='button';el.className='cell';
      el.dataset.r=r;el.dataset.c=c;el.setAttribute('role','gridcell');board.append(el);
    }
    used.add(el);
    const piece=state.game.board[r][c],frozen=Number(state.game.frozen?.[k])>0;
    const crateLayers=Number(state.game.crates?.[k])||0,crate=crateLayers>0,dynamite=Number(state.game.dynamite?.[k])||0;
    const nextType=piece?.type||'',nextSpecial=piece?.special||'',nextId=piece?.id==null?'':String(piece.id);
    const previousId=el.dataset.pieceId||'',previousType=el.dataset.candy||'',previousSpecial=el.dataset.special||'';
    const identityChanged=el.dataset.rendered!=='true'||previousId!==nextId||previousType!==nextType||previousSpecial!==nextSpecial;
    // Update only the candy artwork when its visible type/special changes.
    // Stable nodes are important: replacing them restarts CSS animations.
    const artType=piece&&(piece.type==='rainbow'||piece.special==='rainbow')?'rainbow':nextType;
    const artSpecial=artType==='rainbow'?'':nextSpecial;
    const desiredArt=!crate&&piece?`${artType}|${artSpecial}`:'';
    let art=$('.candy-art',el),currentArt='';
    if(art){
      const oldType=art.dataset.artType==null?previousType:art.dataset.artType;
      const oldSpecial=art.dataset.artSpecial==null?previousSpecial:art.dataset.artSpecial;
      currentArt=`${oldType}|${oldSpecial}`;
    }
    if(desiredArt&&currentArt!==desiredArt){
      const template=document.createElement('template');template.innerHTML=candy(artType,artSpecial);
      const nextArt=template.content.firstElementChild;
      if(nextArt){
        nextArt.dataset.artType=artType;nextArt.dataset.artSpecial=artSpecial;
        if(art)art.replaceWith(nextArt);else el.prepend(nextArt);
      }
    }else if(!desiredArt&&art)art.remove();
    else if(art){art.dataset.artType=artType;art.dataset.artSpecial=artSpecial;}
    let crateBlock=$('.crate-block',el);
    if(crate){
      if(!crateBlock){crateBlock=document.createElement('span');crateBlock.className='crate-block';crateBlock.setAttribute('aria-hidden','true');el.append(crateBlock);}
      const crateLabel=`▦<small>${crateLayers}</small>`;
      if(crateBlock.dataset.layers!==String(crateLayers)){crateBlock.innerHTML=crateLabel;crateBlock.dataset.layers=String(crateLayers);}
    }else if(crateBlock)crateBlock.remove();
    let frozenOverlay=$('.frozen-overlay',el);
    if(frozen&&!frozenOverlay)el.insertAdjacentHTML('beforeend','<span class="frozen-overlay" aria-hidden="true">❄</span>');
    else if(!frozen&&frozenOverlay)frozenOverlay.remove();
    let dynamiteOverlay=$('.dynamite-overlay',el);
    if(dynamite){
      if(!dynamiteOverlay){el.insertAdjacentHTML('beforeend',`<span class="dynamite-overlay" aria-hidden="true">✹<small>${dynamite}</small></span>`);dynamiteOverlay=$('.dynamite-overlay',el);}
      const small=$('small',dynamiteOverlay);if(small&&small.textContent!==String(dynamite))small.textContent=String(dynamite);
    }else if(dynamiteOverlay)dynamiteOverlay.remove();
    el.dataset.pieceId=nextId;el.dataset.candy=nextType;el.dataset.special=nextSpecial;el.dataset.rendered='true';
    if(dynamite)el.dataset.fuse=String(dynamite);else delete el.dataset.fuse;
    const targetObstacle=activeBooster==='hammer'||activeBooster==='blast';
    el.disabled=(crate||!!dynamite)&&!targetObstacle;
    el.classList.toggle('frozen',frozen);el.classList.toggle('crate',crate);el.classList.toggle('dynamite',!!dynamite);
    el.classList.toggle('jelly',!!state.game.jelly?.[k]);el.classList.toggle('selected',selectedKey===k);el.classList.toggle('hinted',hintedKeys.has(k));
    setAttr(el,'aria-label',`Строка ${r+1}, столбец ${c+1}: ${E.NAMES[piece?.type]||'пусто'} конфета${piece?.special?', бонус':''}${frozen?', заморожено':''}${crate?`, ящик ${crateLayers} слоя`:''}${dynamite?`, динамит: ${dynamite} хода до взрыва; совпадение на клетке обезвредит`:''}`);
    setAttr(el,'aria-selected',selectedKey===k?'true':'false');el.tabIndex=focus.r===r&&focus.c===c?0:-1;
    const desiredMotion=new Set();
    if(clearing.has(k))desiredMotion.add('clearing');
    if(activating.has(k))desiredMotion.add('detonating');
    // A drop is animated only when the piece at this cell really changed.
    if(drops.has(k)&&identityChanged)desiredMotion.add('falling');
    if(swapKeys.has(k))desiredMotion.add('swapping');
    el.classList.toggle('swap-origin',k===swapOriginKey);
    el.classList.toggle('swap-target',swapKeys.has(k)&&k!==swapOriginKey);
    if(invalidKeys.has(k))desiredMotion.add('invalid');
    for(const cls of motionClasses){
      if(desiredMotion.has(cls)){
        if(el.classList.contains(cls)){el.classList.remove(cls);void el.offsetWidth;}
        el.classList.add(cls);
      }else el.classList.remove(cls);
    }
    for(const cls of [...el.classList])if(cls.startsWith('auto-'))el.classList.remove(cls);
    if(activating.has(k)){
      const a=activating.get(k);el.classList.add(`auto-${a.special}`);
      el.style.setProperty('--auto-delay',`${Math.min([...activating.keys()].indexOf(k)*90,540)}ms`);
    }else el.style.removeProperty('--auto-delay');
    if(desiredMotion.has('falling')){
      el.style.setProperty('--distance',String(Math.max(1,Number(drops.get(k))||1)));
      el.style.setProperty('--delay',`${Math.min(c*12,70)}ms`);
    }else{el.style.removeProperty('--distance');el.style.removeProperty('--delay');}
    if(desiredMotion.has('swapping')){
      const other=swapping.find(p=>p.r!==r||p.c!==c);
      if(other){
        let x=(other.c-c)*100,y=(other.r-r)*100;const motion=opts.dragMotion;
        if(motion){
          const first=swapping[0],delta=(r===first.r&&c===first.c?-1:1)*(Number(motion.offset)||0),suffix=`${delta>=0?'+':'-'} ${Math.abs(delta)}px`;
          if(motion.axis==='x')x=`calc(${x}% ${suffix})`;else y=`calc(${y}% ${suffix})`;
        }
        el.style.setProperty('--swap-x',typeof x==='number'?`${x}%`:x);el.style.setProperty('--swap-y',typeof y==='number'?`${y}%`:y);
      }
    }else{el.style.removeProperty('--swap-x');el.style.removeProperty('--swap-y');}
  }
  for(const el of oldCells)if(!used.has(el))el.remove();
  board.classList.toggle('auto-complete',!!opts.auto);
  board.classList.toggle('is-swapping',swapping.length>0);
  board.setAttribute('aria-busy',busy?'true':'false');
}
function targetValue(){const objectives=E.objectiveProgress(level(),state.game),primary=objectives[0];return primary?primary.value:0;}
function objectiveArt(objective){
  if(objective.type==='collect')return candy(objective.targetType);
  if(objective.type==='score')return icon('star');
  if(objective.type==='frozen')return '<span class="objective-symbol ice">❄</span>';
  if(objective.type==='crates')return '<span class="objective-symbol crate">▦</span>';
  if(objective.type==='dynamite')return '<span class="objective-symbol dynamite">✹</span>';
  return candy('rainbow');
}
function objectiveLabel(objective){
  if(objective.type==='collect')return `Собери ${E.NAMES[objective.targetType]} конфеты`;
  if(objective.type==='score')return 'Набери очки';
  if(objective.type==='frozen')return 'Очисти лёд';
  if(objective.type==='crates')return 'Сломай ящики';
  if(objective.type==='dynamite')return 'Обезвреди динамит';
  return 'Используй супер-конфеты';
}
function renderHUD(){
  const l=level(),w=world(),objectives=E.objectiveProgress(l,state.game),primary=objectives[0]||{type:'score',value:state.game.score,target:l.target||1,done:false};
  const complete=objectives.filter(objective=>objective.done).length,total=objectives.length;
  const overall=total?objectives.reduce((sum,objective)=>sum+Math.min(1,objective.value/Math.max(1,objective.target)),0)/total:0;
  $('#levelKicker').textContent=`УРОВЕНЬ ${l.id}`;$('#levelWorld').textContent=w.name.toUpperCase();$('#levelTitle').textContent=l.name;
  $('#movesCount').textContent=state.game.moves;$('#movesCount').style.color=state.game.moves<=5?'#ed5b96':'';
  $('#targetCount').innerHTML=total>1?`${complete} <small>/ ${total} цели</small>`:`${format(primary.value)} <small>/ ${format(primary.target)}</small>`;
  $('#targetProgress').style.width=Math.min(100,overall*100)+'%';
  $('#targetCandy').innerHTML=total>1?icon('flag'):objectiveArt(primary);
  $('#targetCandy').setAttribute('title',total>1?'Все цели обязательны для победы':objectiveLabel(primary));
  const targetCard=$('.target-card');if(targetCard)targetCard.classList.toggle('combined',total>1);
  const objectivesElement=$('#targetObjectives');
  if(objectivesElement){
    objectivesElement.hidden=total<=1;
    objectivesElement.innerHTML=total>1?objectives.map(objective=>`<span class="target-objective ${objective.done?'done':''}" title="${objectiveLabel(objective)}: ${format(objective.value)}/${format(objective.target)}"><span class="target-objective-icon">${objectiveArt(objective)}</span><b>${format(Math.min(objective.value,objective.target))}/${format(objective.target)}</b>${objective.done?icon('check'):''}</span>`).join(''):'';
  }
  $('#scoreCount').textContent=format(state.game.score);const stars=E.stars(l,state.game.score);$$('#starMeter span').forEach((el,i)=>el.classList.toggle('earned',i<stars));
  const mercy=state.game.spawnProfile?.mercy;
  $('#boardHint').textContent=activeBooster==='hammer'?'Выбери конфету — молоток уберёт её':activeBooster==='rainbow'?'Выбери цвет — радуга уберёт все конфеты этого цвета':activeBooster==='blast'?'Выбери центр — супер-взрыв очистит область 3×3':activeBooster==='storm'?'Выбери цвет — супер-радуга уберёт цвет и специальные':state.game.status==='won'?'Уровень пройден! Выбери «Ещё раз» или продолжение.':state.game.status==='lost'?'Ходы закончились. Выбери «Ещё раз» или добавь ходы.':mercy?'Четвёртая попытка: полезные спавны и супер-конфеты усилены':l.mechanics&&(l.mechanics.frozen||l.mechanics.crates||l.mechanics.dynamite)?'Лёд снимай ударом; ящик — двумя ударами рядом; динамит обезвреживай совпадением':'Меняй соседние конфеты. Собери 3 в ряд!';
}
function renderHeader(){window.CandyAudio?.setSound(state.settings.sound);$('#livesCount').textContent=state.lives;$('#coinsCount').textContent=format(state.coins);$('#soundButton').innerHTML=icon(state.settings.sound?'sound':'mute');$('#soundButton').setAttribute('aria-label',state.settings.sound?'Выключить звуки':'Включить звуки');$('#fullscreenButton').innerHTML=icon(fullscreen?'window':'fullscreen');$('#fullscreenButton').setAttribute('aria-label',fullscreen?'Оконный режим':'Полный экран');$('#fullscreenButton').title=fullscreen?'Оконный режим':'Полный экран';}
const QUESTS=Q.DAILY,WEEKLY_QUESTS=Q.WEEKLY,PATH_QUESTS=Q.PATH,CHALLENGE_QUESTS=Q.CHALLENGES;
const ACHIEVEMENTS=[
  {id:'first',title:'Первый шаг',description:'Пройди первый уровень',target:1,value:()=>state.stats.wins},
  {id:'combo',title:'Сладкий комбо',description:'Сделай 10 комбо',target:10,value:()=>state.stats.combos},
  {id:'collector',title:'Коллекционер',description:'Собери 100 конфет',target:100,value:()=>state.stats.candies},
  {id:'perfect',title:'Безупречно',description:'Получи 3 звезды на уровне',target:1,value:()=>state.stats.perfect},
  {id:'explorer',title:'Исследователь',description:'Пройди 10 уровней',target:10,value:()=>Object.keys(state.completed).length},
  {id:'booster',title:'Мастер бонусов',description:'Используй 5 бонусов',target:5,value:()=>state.stats.boosters},
  {id:'specialist',badge:'perfect',title:'Мастер специальных',description:'Создай 25 специальных',target:25,value:()=>state.stats.specials,reward:{id:'rainbow',amount:1}},
  {id:'cascade-50',badge:'combo',title:'Поток каскадов',description:'Сделай 50 комбо',target:50,value:()=>state.stats.combos,reward:{id:'blast',amount:1}},
  {id:'collector-500',badge:'collector',title:'Большой улов',description:'Собери 500 конфет',target:500,value:()=>state.stats.candies,reward:{id:'coins',amount:150}},
  {id:'perfect-10',badge:'perfect',title:'Десять идеальных',description:'Получи 10 трёхзвёздных уровней',target:10,value:()=>state.stats.perfect,reward:{id:'storm',amount:1}},
  {id:'explorer-25',badge:'explorer',title:'Путешественник',description:'Пройди 25 уровней',target:25,value:()=>Object.keys(state.completed).length,reward:{id:'shuffle',amount:2}},
  {id:'booster-25',badge:'booster',title:'Коллекционер бонусов',description:'Используй 25 бонусов',target:25,value:()=>state.stats.boosters,reward:{id:'superMoves',amount:2}}
];
function achievementReward(a){return a.reward||{id:'coins',amount:20};}
function achievementRewardLabel(reward){
  const value=reward||{id:'coins',amount:20},amount=Math.max(1,Math.floor(Number(value.amount)||1));
  if(value.id==='coins')return `+${format(amount)} монет`;
  if(value.id==='lives')return `+${amount} ${amount===1?'жизнь':'жизни'}`;
  const info=BOOSTER_INFO[value.id];return info?`${info.name}${amount>1?` ×${amount}`:''}`:`${value.id} ×${amount}`;
}
function grantAchievementReward(reward){
  const amount=Math.max(1,Math.floor(Number(reward.amount)||1));
  if(reward.id==='coins'){state.coins+=amount;return;}
  if(reward.id==='lives'){state.lives=Math.min(Q.MAX_LIVES,state.lives+amount);return;}
  state.inventory[reward.id]=(Number(state.inventory[reward.id])||0)+amount;
}
function questIcon(q){return q.icon==='red'?candy('red'):icon(q.icon);}
function questRow(q,full=false,category='daily'){
  const value=Math.min(q.target,Q.value(state,category,q)),claimed=Q.isClaimed(state,category,q),ready=Q.canClaim(state,category,q),locked=(category==='weekly'&&Q.weeklyLocked(state,q))||(category==='challenge'&&Q.questLocked(state,q));
  const action=category==='challenge'?'claim-challenge':'claim-quest';
  const label=claimed?'Получено ✓':locked?(category==='challenge'?`После уровня ${q.minLevel}`:'Сначала предыдущий'):ready?`+${q.reward}`:`${q.reward} монет`;
  return `<div class="${full?'modal-card':'quest-row'}${locked?' quest-locked':''}" data-quest-category="${category}" data-quest-id="${q.id}"><div class="quest-icon ${q.stat==='combos'?'combo':q.stat==='wins'?'level':''}">${questIcon(q)}</div><div class="quest-copy"><strong>${q.title}</strong>${full?`<small>${q.description}</small>`:''}<div class="quest-meta"><div class="quest-track"><i style="width:${value/q.target*100}%"></i></div><small>${value}/${q.target}</small>${!full?`<span class="quest-reward">${icon('coin')}${q.reward}</span>`:''}</div></div>${full?`<button class="claim-button" data-action="${action}" data-id="${q.id}" data-category="${category}" ${!ready?'disabled':''}>${label}</button>`:''}</div>`;
}
function refreshQuestRow(category,id,root=document){
  if(!root)return;
  const row=$(`[data-quest-category="${category}"][data-quest-id="${id}"]`,root),q=Q.findQuest(category,id);
  if(!row||!q)return;
  const value=Math.min(q.target,Q.value(state,category,q)),claimed=Q.isClaimed(state,category,q),ready=Q.canClaim(state,category,q),locked=(category==='weekly'&&Q.weeklyLocked(state,q))||(category==='challenge'&&Q.questLocked(state,q));
  const bar=$('.quest-track i',row);if(bar)bar.style.width=value/q.target*100+'%';
  const progress=$('.quest-meta small',row);if(progress)progress.textContent=`${value}/${q.target}`;
  const button=$('.claim-button',row);
  if(button){button.disabled=!ready;button.textContent=claimed?'Получено ✓':locked?(category==='challenge'?`После уровня ${q.minLevel}`:'Сначала предыдущий'):ready?`+${q.reward}`:`${q.reward} монет`;}
  row.classList.toggle('quest-locked',locked);
}
function refreshQuestAfterClaim(category,id){
  refreshQuestRow(category,id,$('#modalContent'));refreshQuestRow(category,id,$('#questPreview'));
  if(category==='weekly'){
    const index=WEEKLY_QUESTS.findIndex(q=>q.id===id),next=WEEKLY_QUESTS[index+1];
    if(next){refreshQuestRow(category,next.id,$('#modalContent'));refreshQuestRow(category,next.id,$('#questPreview'));}
  }
  renderHeader();renderBoosters();
}
function questSection(title,subtitle,quests,category){return `<section class="quest-section ${category}-quests"><div class="quest-section-title"><h3>${title}</h3><small>${subtitle}</small></div><div class="modal-list">${quests.map(q=>questRow(q,true,category)).join('')}</div></section>`;}
function renderSidebars(){const w=world(),done=Object.keys(state.completed).filter(k=>Math.floor((Number(k)-1)/10)+1===w.id).length;$('#worldName').textContent=w.name;$('#worldDescription').textContent=w.description;$('#worldNumber').textContent=w.id;$('#worldProgress').textContent=done;$('#worldProgressBar').style.width=done/10*100+'%';$('#worldList').innerHTML=[...E.WORLDS,...(w.id>6?[w]:[])].map(x=>`<button class="world-item ${x.id===w.id?'active':x.id>Math.ceil(state.unlocked/10)?'locked':''}" data-action="map" data-world="${x.id}"><span class="world-item-icon">${icon(x.icon)}</span><span class="world-item-copy"><strong>${x.name}</strong><small>Уровни ${x.range}</small></span>${icon(x.id>Math.ceil(state.unlocked/10)?'lock':'chevron')}</button>`).join('');$('#questPreview').innerHTML=QUESTS.map(q=>questRow(q)).join('');$('#achievementCount').textContent=`${Object.keys(state.achievements).length}/${ACHIEVEMENTS.length}`;$('#achievementPreview').innerHTML=ACHIEVEMENTS.slice(0,3).map(a=>`<button class="achievement-item" data-action="achievements"><span class="badge ${state.achievements[a.id]?'':'locked'}">${A.badge(a.badge||a.id)}</span><div class="badge-label">${a.title}</div></button>`).join('');const claimed=state.giftDate===today(),gift=$('#dailyGiftButton');gift.classList.toggle('claimed',claimed);gift.disabled=claimed;gift.innerHTML=icon(claimed?'check':'gift')+`<span>${claimed?'Подарок получен':'Забрать подарок'}</span>`;}
function renderBoosters(){for(const id of BOOSTER_IDS){const count=$(`#${id}Count`);if(count)count.textContent=state.inventory[id]||0;const b=$(`[data-booster="${id}"]`);if(!b)continue;b.classList.toggle('active',activeBooster===id);b.setAttribute('aria-pressed',activeBooster===id?'true':'false');b.setAttribute('aria-label',`${BOOSTER_INFO[id].name}: ${BOOSTER_INFO[id].description}. В запасе: ${state.inventory[id]||0}`);}}
function renderAll(){if(!busy)clearVortex();renderHeader();renderHUD();renderBoard();renderSidebars();renderBoosters();document.body.classList.toggle('reduce-motion',!state.settings.motion);}
function checkAchievements(){
  let unlocked=[];
  for(const a of ACHIEVEMENTS)if(!state.achievements[a.id]&&a.value()>=a.target){
    state.achievements[a.id]=true;
    const reward=achievementReward(a);grantAchievementReward(reward);unlocked.push({...a,reward});
  }
  if(unlocked.length){
    const first=unlocked[0],extra=unlocked.length>1?` +${unlocked.length-1} ещё`:'';
    toast(`Достижение: ${first.title}! ${achievementRewardLabel(first.reward)}${extra}`,'trophy');
  }
}
function resetHint(){clearTimeout(hintTimer);hinted=[];hintTimer=setTimeout(()=>{if(!busy&&!modalType&&state.game.status==='playing'&&!selected&&!activeBooster&&!pointerStart&&!dragState){const move=bestMove();if(move){hinted=move;renderBoard();}}},11000);}
function ensureVortex(){
  let overlay=$('#boardVortex');
  if(overlay)return overlay;
  const frame=$('.board-frame');if(!frame)return null;
  overlay=document.createElement('div');overlay.id='boardVortex';overlay.className='board-vortex vortex-overlay';overlay.hidden=true;
  overlay.setAttribute('role','status');overlay.setAttribute('aria-live','polite');overlay.setAttribute('aria-label','Перемешивание поля');
  overlay.innerHTML='<span class="vortex-visual" aria-hidden="true"><i></i><i></i><i></i></span><span class="vortex-text">Перемешиваем поле…</span>';
  frame.append(overlay);return overlay;
}
function clearVortex(generation=null){
  const board=$('#board'),overlay=$('#boardVortex');if(!board)return;
  // A stale async recovery must never clear the overlay of a newer game.
  if(generation!=null&&overlay?.dataset.generation&&overlay.dataset.generation!==String(generation))return;
  board.classList.remove('is-shuffling','vortex','vortex-reduced');delete board.dataset.shuffle;
  board.setAttribute('aria-busy',busy?'true':'false');
  if(overlay){overlay.hidden=true;overlay.classList.remove('is-active','reduced');overlay.dataset.generation='';}
  for(const el of $$('.cell',board)){
    el.classList.remove('vortex-cell');
    for(const property of ['--vortex-x','--vortex-y','--vortex-delay'])el.style.removeProperty(property);
  }
}
function vortexReducedMotion(){return !state.settings.motion||(typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches);}
function showVortex(generation){
  const board=$('#board'),overlay=ensureVortex();if(!board||!overlay)return null;
  const reduced=vortexReducedMotion();
  overlay.dataset.generation=String(generation);overlay.hidden=false;overlay.classList.add('is-active');overlay.classList.toggle('reduced',reduced);
  board.classList.add('is-shuffling','vortex');board.classList.toggle('vortex-reduced',reduced);board.dataset.shuffle='vortex';board.setAttribute('aria-busy','true');
  // Tangential offsets make the candies themselves travel around the centre,
  // while the overlay supplies a high-contrast, screen-reader-visible status.
  for(const el of $$('.cell',board)){
    const r=Number(el.dataset.r),c=Number(el.dataset.c),dx=c-3.5,dy=r-3.5,length=Math.hypot(dx,dy)||1;
    el.classList.add('vortex-cell');
    el.style.setProperty('--vortex-x',`${(-dy/length*20+dx/length*7).toFixed(1)}px`);
    el.style.setProperty('--vortex-y',`${(dx/length*20+dy/length*7).toFixed(1)}px`);
    el.style.setProperty('--vortex-delay',`${Math.min(180,(r+c)*18)}ms`);
  }
  feedback('Перемешиваем поле…');sound('combo');haptic(80,65);
  return {reduced};
}
async function recoverBoard(force=false,notify=false,generation=uiGeneration){
  let shuffles=0;
  const invalid=()=>E.findMatches(state.game.board).length>0||E.findMoves(state.game.board,state.game).length===0;
  while((force||invalid())&&shuffles<8){
    state.game.board=E.shuffle(state.game.board,Math.random,state.game);
    shuffles++;force=false;
  }
  if(!shuffles||generation!==uiGeneration)return shuffles;
  const animation=showVortex(generation);
  if(!animation){renderBoard();if(notify&&!invalid())toast('Поле перемешалось — есть новые ходы!','shuffle');return shuffles;}
  // Keep the old candies visible for the first half of the vortex, then commit
  // the shuffled state underneath the same overlay. This is one shared path
  // for automatic recovery and the shuffle booster, not a random rerender.
  await wait(animation.reduced?60:360);
  if(generation!==uiGeneration)return shuffles;
  renderBoard();
  await wait(animation.reduced?100:540);
  if(generation!==uiGeneration)return shuffles;
  clearVortex(generation);
  if(notify&&!invalid())toast('Поле перемешалось — есть новые ходы!','shuffle');
  return shuffles;
}
function bestMove(){
  const moves=E.findMoves(state.game.board,state.game);if(!moves.length)return null;
  if(state.game.level===1&&state.game.turn===0&&E.validSwap(state.game.board,{r:2,c:2},{r:3,c:2},state.game))return [{r:2,c:2},{r:3,c:2}];
  const objectives=E.objectiveProgress(level(),state.game),wanted=new Set(objectives.filter(objective=>!objective.done&&objective.type==='collect').map(objective=>objective.targetType));
  const needIce=objectives.some(objective=>!objective.done&&objective.type==='frozen'),needCrates=objectives.some(objective=>!objective.done&&objective.type==='crates'),needSpecials=objectives.some(objective=>!objective.done&&objective.type==='specials'),needDynamite=objectives.some(objective=>!objective.done&&objective.type==='dynamite');
  let best=moves[0],score=-1;
  for(const move of moves){
    const board=E.swap(state.game.board,move[0],move[1]),analysis=E.analyze(board,null,null,state.game);
    let value=analysis.cleared.length;
    for(const group of analysis.groups){if(wanted.has(group.type))value+=12;if(group.cells.length>=4)value+=10;}
    if(needIce)for(const p of analysis.cleared)if(state.game.frozen?.[E.key(p.r,p.c)]||state.game.jelly?.[E.key(p.r,p.c)])value+=20;
    if(needCrates)for(const p of analysis.cleared)for(const [dr,dc] of [[1,0],[-1,0],[0,1],[0,-1]])if(state.game.crates?.[E.key(p.r+dr,p.c+dc)]>0)value+=12;
    if(needDynamite)for(const p of analysis.cleared)if(state.game.dynamite?.[E.key(p.r,p.c)]>0)value+=24;
    if(needSpecials&&(analysis.specials.length||analysis.cleared.some(p=>state.game.board[p.r]?.[p.c]?.special||state.game.board[p.r]?.[p.c]?.type==='rainbow')))value+=18;
    if(value>score){score=value;best=move;}
  }
  return best;
}
function hint(){if(ensureTerminalModal())return;if(busy||state.game.status!=='playing')return;const move=bestMove();if(!move){shuffleBoard(true);return;}hinted=move;selected=null;renderBoard();toast('Поменяй подсвеченные конфеты','bulb');clearTimeout(hintTimer);hintTimer=setTimeout(()=>{hinted=[];renderBoard();},4500);}
function terminalModalType(){return state.game.status==='won'?'win':state.game.status==='lost'?'lose':null;}
function ensureTerminalModal(){
  const type=terminalModalType();
  if(!type)return false;
  if(modalType!==type||$('#modal').hidden)showModal(type);
  return true;
}
function selectCell(r,c){if(ensureTerminalModal())return;if(busy||state.game.status!=='playing'||modalType)return;focus={r,c};resetHint();if(activeBooster){useTargetBooster(activeBooster,{r,c});return;}if(selected?.r===r&&selected?.c===c){selected=null;renderBoard();return;}if(selected&&E.adjacent(selected,{r,c})){const a=selected;selected=null;attemptSwap(a,{r,c});return;}selected={r,c};hinted=[];sound('select');haptic();renderBoard();}
function clearDragVisuals(){
  const board=$('#board');if(!board)return;
  board.classList.remove('is-dragging');
  $$('.drag-origin,.drag-target',board).forEach(el=>el.classList.remove('drag-origin','drag-target'));
  $$('.drag-candy',board).forEach(el=>{el.classList.remove('drag-candy');el.style.transform='';});
  dragState=null;
}
function beginDrag(pointer,event){
  if(ensureTerminalModal())return false;
  if(!pointerStart||pointerStart.id!==event.pointerId||busy||modalType||activeBooster||state.game.status!=='playing')return false;
  const dx=event.clientX-pointerStart.x,dy=event.clientY-pointerStart.y;
  const horizontal=Math.abs(dx)>=Math.abs(dy);
  const a={r:pointerStart.r,c:pointerStart.c};
  const b={r:a.r+(horizontal?0:Math.sign(dy)),c:a.c+(horizontal?Math.sign(dx):0)};
  if(!E.inBounds(b.r,b.c)||!E.adjacent(a,b))return false;
  dragState={a,b,axis:horizontal?'x':'y',pointerId:event.pointerId};
  const board=$('#board');board.classList.add('is-dragging');
  try{board.setPointerCapture(event.pointerId);}catch{}
  for(const p of [a,b]){const cell=$(`[data-r="${p.r}"][data-c="${p.c}"]`,board);if(cell){cell.classList.add(p===a?'drag-origin':'drag-target');const art=$('.candy-art',cell);if(art)art.classList.add('drag-candy');}}
  updateDrag(event);return true;
}
function updateDrag(event){
  if(!dragState||!pointerStart||dragState.pointerId!==event.pointerId)return;
  const dx=event.clientX-pointerStart.x,dy=event.clientY-pointerStart.y;
  const value=dragState.axis==='x'?dx:dy;
  const cell=$(`[data-r="${dragState.a.r}"][data-c="${dragState.a.c}"]`);
  if(!cell)return;
  const rect=cell.getBoundingClientRect(),size=dragState.axis==='x'?rect.width:rect.height;
  const offset=Math.max(-size,Math.min(size,value));
  const a=$('.candy-art',cell),b=$(`[data-r="${dragState.b.r}"][data-c="${dragState.b.c}"] .candy-art`);
  const transform=amount=>`translate(${dragState.axis==='x'?amount:0}px,${dragState.axis==='y'?amount:0}px) scale(1.08)`;
  if(a)a.style.transform=transform(offset);if(b)b.style.transform=transform(-offset);
  dragState.offset=offset;
}
function finishDrag(event,cancelled=false){
  if(ensureTerminalModal()){pointerStart=null;clearDragVisuals();return;}
  if(!pointerStart||(event&&event.pointerId!==pointerStart.id))return;
  const start=pointerStart,drag=dragState,dx=event?event.clientX-start.x:0,dy=event?event.clientY-start.y:0;
  pointerStart=null;
  if(activeBooster||modalType||busy||state.game.status!=='playing'){clearDragVisuals();return;}
  if(drag){clearDragVisuals();suppressClick=true;setTimeout(()=>suppressClick=false,150);if(!cancelled&&Math.max(Math.abs(dx),Math.abs(dy))>12)attemptSwap(drag.a,drag.b,true,{axis:drag.axis,offset:drag.offset});return;}
  clearDragVisuals();
  if(!cancelled&&Math.max(Math.abs(dx),Math.abs(dy))>18){
    const horizontal=Math.abs(dx)>=Math.abs(dy),a={r:start.r,c:start.c},b={r:a.r+(horizontal?0:Math.sign(dy)),c:a.c+(horizontal?Math.sign(dx):0)};
    suppressClick=true;setTimeout(()=>suppressClick=false,150);if(E.inBounds(b.r,b.c))attemptSwap(a,b);
  }
}
async function attemptSwap(a,b,fromDrag=false,dragMotion=null){if(ensureTerminalModal())return;if(busy||state.game.status!=='playing'||!E.adjacent(a,b))return;selected=null;hinted=[];if(!E.validSwap(state.game.board,a,b,state.game)){busy=true;renderBoard({invalid:[a,b]});sound('invalid');haptic();await wait(320);busy=false;renderBoard();return;}busy=true;const beforeA=state.game.board[a.r][a.c],beforeB=state.game.board[b.r][b.c];state.game.board=E.swap(state.game.board,a,b);state.game.moves--;state.game.turn++;renderBoard({swapping:[a,b],dragMotion});renderHUD();sound('select');haptic();await wait(180);let initial=null,suppress=[];
if(E.isRainbow(beforeA)||E.isRainbow(beforeB)){
  const rainbowAt=E.isRainbow(beforeA)?b:a,otherAt=E.isRainbow(beforeA)?a:b,other=E.isRainbow(beforeA)?beforeB:beforeA;
  initial=E.activate(state.game.board,rainbowAt,other,otherAt);
  suppress=[rainbowAt,otherAt];
}else if(beforeA.special&&beforeB.special){
  // After the swap each special sits at the opposite cell. Passing the other
  // original piece makes both activations use the combined cross rule.
  initial=[...E.activate(state.game.board,a,beforeA),...E.activate(state.game.board,b,beforeB)];
  suppress=[a,b];
}
await resolve(initial,b,true,suppress);}
async function resolve(initial=null,preferred=null,turn=false,suppress=[]){
  const generation=uiGeneration;
  let positions=initial,cascade=0,combo=false,autoPasses=0;
  while(true){
    if(generation!==uiGeneration)return;
    if(cascade>=30)break;
    const forced=positions?.length?positions:null;
    let analysis=forced?E.analyze(state.game.board,null,forced,state.game,{suppress}):E.analyze(state.game.board,preferred,null,state.game);
    let unique=[...new Map(analysis.cleared.map(p=>[E.key(p.r,p.c),p])).values()],auto=null;
    // Auto-finish is a feature, but it is capped so a chain cannot become a
    // free win or an endless source of new special candies.
    if(!unique.length&&!forced&&turn&&autoPasses<3&&state.game.status==='playing'&&E.won(level(),state.game)&&state.game.board.some(row=>row.some(p=>p&&(p.special||p.type==='rainbow')))){
      autoPasses++;
      const detonation=E.detonateAll(state.game.board);
      if(detonation.cleared.length){
        auto=detonation;
        analysis={groups:[],cleared:detonation.cleared,specials:[],activations:detonation.activations,autoBonus:detonation.bonus,auto:true};
        unique=[...new Map(analysis.cleared.map(p=>[E.key(p.r,p.c),p])).values()];
      }
    }
    if(!unique.length)break;
    const activations=analysis.activations||[];
    const removed=unique.filter(p=>state.game.board[p.r]?.[p.c]&&!Number(state.game.frozen?.[E.key(p.r,p.c)])).map(p=>({...state.game.board[p.r][p.c],...p}));
    const defusing=unique.filter(p=>state.game.board[p.r]?.[p.c]&&!Number(state.game.frozen?.[E.key(p.r,p.c)])&&Number(state.game.dynamite?.[E.key(p.r,p.c)])>0);
    const specialEventKeys=new Set();
    for(const p of removed)if(p.special||p.type==='rainbow')specialEventKeys.add(E.key(p.r,p.c));
    for(const a of activations)specialEventKeys.add(E.key(a.r,a.c));
    const specialEvents=specialEventKeys.size;
    if(specialEvents)state.game.specials=(Number(state.game.specials)||0)+specialEvents;
    const points=removed.length*60*Math.min(cascade+1,5)+analysis.specials.length*120+(analysis.autoBonus||0)+defusing.length*100;
    state.game.score+=points;trackLevelQuest('score',points);state.stats.score=Math.max(state.stats.score,state.game.score);state.stats.matches+=analysis.groups.length||1;state.stats.candies+=removed.length;Q.track(state,'candies',removed.length);Q.track(state,'score',points);
    for(const p of removed){if(E.TYPES.includes(p.type))state.game.collected[p.type]=(state.game.collected[p.type]||0)+1;if(p.type==='red')Q.track(state,'red');const jellyKey=E.key(p.r,p.c);if(state.game.jelly?.[jellyKey]){delete state.game.jelly[jellyKey];Q.track(state,'jelly');}}
    trackLevelQuest('candies',removed.length);if(auto){combo=true;feedback(`Авто-финиш! +${format(analysis.autoBonus)}`);sound('auto');haptic();}
    else if(cascade>0||analysis.specials.length){combo=true;feedback(cascade>0?`Комбо ×${cascade+1}!`:'Сладко!');sound('combo');}
    else{sound('match');if(removed.length>=4)feedback('Вкусно!');}
    renderHUD();renderBoard({clearing:unique,auto:!!auto,activations});particles(unique,auto||activations.length?10:5);if(activations.length)blastEffects(activations);
    const revealTime=auto?620+Math.min(540,Math.max(0,auto.activations.length-1)*90):activations.length?420+Math.min(540,Math.max(0,activations.length-1)*90):240;
    await wait(state.settings.motion?revealTime:30);if(generation!==uiGeneration)return;
    for(const s of analysis.specials){state.game.board[s.r][s.c]=E.candy(s.special==='rainbow'?'rainbow':s.type,s.special==='rainbow'?null:s.special);state.stats.specials=(state.stats.specials||0)+1;Q.track(state,'specials');}
    const result=E.clear(state.game.board,unique,Math.random,state.game,{noSpecials:auto||(turn&&E.won(level(),state.game))}),defused=result.defusedDynamite||[];trackLevelQuest('frozen',result.brokenFrozen.length);trackLevelQuest('crates',result.brokenCrates.length);trackLevelQuest('dynamite',defused.length);Q.trackChallenge(state,'frozen',result.brokenFrozen.length);Q.trackChallenge(state,'crates',result.brokenCrates.length);Q.trackChallenge(state,'dynamite',defused.length);if(defused.length)feedback('Динамит обезврежен! +100');state.game.board=result.board;renderBoard({drops:result.drops,auto:!!auto});
    await wait(state.settings.motion?(auto?380:320):30);if(generation!==uiGeneration)return;
    positions=null;preferred=null;suppress=[];cascade++;
  }
  if(combo){state.game.combo++;state.stats.combos++;Q.track(state,'combos');trackLevelQuest('combos',1);}
  await recoverBoard(false,true,generation);
  if(generation!==uiGeneration)return;
  busy=false;selected=null;hinted=[];checkAchievements();renderAll();save();if(turn)finishTurn();resetHint();
}
async function finishTurn(){
  const terminal=terminalModalType();if(terminal){ensureTerminalModal();return;}if(state.game.status!=='playing')return;
  const tick=E.tickDynamite(state.game);
  if(tick.exploded.length){
    trackLevelQuest('dynamite',tick.exploded.length);Q.trackChallenge(state,'dynamite',tick.exploded.length);busy=true;feedback('Динамит!');sound('combo');haptic();renderBoard();save();
    await wait(state.settings.motion?420:30);
    await resolve(tick.positions,null,true);return;
  }
  if(tick.changed){save();renderHUD();}
  // Reaching the objective is not enough while moves remain. The last move
  // decides the result: success only when the objective is complete then.
  if(state.game.moves<=0){
    if(E.won(level(),state.game)){win();return;}
    state.game.status='lost';state.levelAttempts=state.levelAttempts||{};const lostLevel=state.game.level;state.levelAttempts[lostLevel]=Math.min(3,(Number(state.levelAttempts[lostLevel])||0)+1);if(state.lives===5)state.lastLifeAt=Date.now();state.lives=Math.max(0,state.lives-1);save();renderAll();ensureTerminalModal();
  }
}
function advanceNetworkAfterWin(){if(!networkActive||state.game.status!=='won')return false;const completed=state.game.level;if(completed>=MAX_LEVEL){toast(`Финиш! Все ${MAX_LEVEL} уровней пройдены`,'trophy');return false;}return startNetworkLevel(completed+1,false);}
function win(){
  if(state.game.status==='won'){if(!advanceNetworkAfterWin())ensureTerminalModal();return;}
  const completedLevel=state.game.level;if(state.levelAttempts)state.levelAttempts[completedLevel]=0;
  state.game.status='won';const networkResult=networkActive?recordNetworkWin():null;
  const stars=Math.max(1,E.stars(level(),state.game.score));
  state.completed[completedLevel]=Math.max(state.completed[completedLevel]||0,stars);state.unlocked=Math.min(MAX_LEVEL,Math.max(state.unlocked,completedLevel+1));state.stats.wins++;if(stars===3)state.stats.perfect++;Q.track(state,'wins');state.lastReward=50+stars*10;state.lastQuestReward=null;state.coins+=state.lastReward;
  const levelQuest=claimLevelQuest();checkAchievements();save();renderAll();sound('victory');haptic();confetti('victory');if(networkResult)announceNetworkWin(networkResult);
  const levelWheel=completedLevel%10===0&&Q.wheelStatus(state,new Date()).level>0;
  const advanced=advanceNetworkAfterWin();
  if(!advanced)ensureTerminalModal();
  // Keep the existing automatic network progression, but do not lose the
  // user's wheel reward when a ten-level or quest spin was just earned.
  if(levelWheel)scheduleWheelAutoOpen('level',650);else if(levelQuest)scheduleWheelAutoOpen('quest',650);
}
function trackLevelQuest(stat,amount=1){
  const quest=level().quest;if(!quest||quest.stat!==stat||amount<=0)return;
  const id=String(level().id),entry=state.levelQuests[id]||{progress:0,claimed:false};if(entry.claimed)return;
  entry.progress=Math.min(quest.target,(Number(entry.progress)||0)+amount);state.levelQuests[id]=entry;
}
function claimLevelQuest(){
  const quest=level().quest;if(!quest)return null;
  const id=String(level().id),entry=state.levelQuests[id]||{progress:0,claimed:false};if(entry.claimed||entry.progress<quest.target)return null;
  entry.claimed=true;state.levelQuests[id]=entry;state.coins+=quest.reward;state.lastQuestReward=quest.reward;
  if(quest.item)state.inventory[quest.item.id]=(state.inventory[quest.item.id]||0)+quest.item.amount;
  Q.grantWheelSpin(state,'quest');return quest;
}
function mostCommonType(piece){
  if(piece&&piece.type!=='rainbow')return piece.type;
  const counts={};
  for(const row of state.game.board)for(const candy of row)if(candy&&candy.type!=='rainbow')counts[candy.type]=(counts[candy.type]||0)+1;
  return Object.keys(counts).sort((a,b)=>counts[b]-counts[a])[0]||E.TYPES[0];
}
async function useTargetBooster(id,p){
  if(ensureTerminalModal())return;
  if(busy||state.game.status!=='playing'||!state.inventory[id]||!['hammer','rainbow','blast','storm'].includes(id))return;
  activeBooster=null;
  let positions=[];
  if(id==='hammer'){
    const piece=state.game.board[p.r][p.c],crate=Number(state.game.crates?.[E.key(p.r,p.c)])>0;
    positions=crate?[p]:piece?.type==='rainbow'?E.activate(state.game.board,p,{type:mostCommonType(piece)}):E.activate(state.game.board,p);
  }else if(id==='rainbow'){
    const target=state.game.board[p.r][p.c];
    if(E.isRainbow(target)){
      // A purchased rainbow used on a rainbow clears the entire field.
      positions=E.activate(state.game.board,p,{type:'rainbow'});
    }else{
      const type=mostCommonType(target);
      for(let r=0;r<8;r++)for(let c=0;c<8;c++){const piece=state.game.board[r][c];if(piece&&(piece.type===type||E.isRainbow(piece)))positions.push({r,c});}
    }
  }else if(id==='blast'){
    for(let r=p.r-1;r<=p.r+1;r++)for(let c=p.c-1;c<=p.c+1;c++)if(E.inBounds(r,c)&&(state.game.board[r][c]||Number(state.game.crates?.[E.key(r,c)])>0||Number(state.game.dynamite?.[E.key(r,c)])>0))positions.push({r,c});
  }else if(id==='storm'){
    const type=mostCommonType(state.game.board[p.r][p.c]);
    for(let r=0;r<8;r++)for(let c=0;c<8;c++){const piece=state.game.board[r][c];if(piece&&(piece.type===type||piece.type==='rainbow'||piece.special))positions.push({r,c});}
  }
  if(!positions.length){toast('Выбери конфету на поле','sparkles');renderAll();return;}
  busy=true;state.inventory[id]--;state.stats.boosters++;Q.track(state,'boosters');
  renderBoosters();haptic();sound('combo');
  await resolve(positions);
  const messages={hammer:'Молоток использован!',rainbow:'Радужный взрыв!',blast:'Супер-взрыв: область 3×3 очищена!',storm:'Супер-радуга: цвет и специальные конфеты очищены!'};
  toast(messages[id],'sparkles');
}
async function shuffleBoard(free=false){
  if(ensureTerminalModal())return;
  if(busy||state.game.status!=='playing')return;
  const generation=uiGeneration;
  if(!free){if(state.inventory.shuffle<=0){showModal('shop');return;}state.inventory.shuffle--;state.stats.boosters++;Q.track(state,'boosters');}
  busy=true;hinted=[];selected=null;renderBoard();renderBoosters();
  await recoverBoard(true,false,generation);
  if(generation!==uiGeneration)return;
  busy=false;checkAchievements();save();renderAll();if(!free)toast('Новое поле — новые возможности!','shuffle');
}
function useSuperMoves(){
  if(ensureTerminalModal())return;
  if(busy||state.game.status!=='playing'||state.inventory.superMoves<=0)return;
  state.inventory.superMoves--;state.game.moves+=5;state.stats.boosters++;Q.track(state,'boosters');
  save();renderAll();haptic();sound('gift');toast('Супер-ходы: +5 ходов!','refresh');
}
function booster(id){
  if(ensureTerminalModal())return;
  if(!BOOSTER_INFO[id]||busy||state.game.status!=='playing')return;
  if(state.inventory[id]<=0){showModal('shop');toast('Бонусы можно получить за игровые монеты','gift');return;}
  if(id==='superMoves'){useSuperMoves();return;}
  if(id==='shuffle'){shuffleBoard();return;}
  activeBooster=activeBooster===id?null:id;selected=null;hinted=[];renderBoosters();renderHUD();renderBoard();
  const hints={hammer:'Выбери конфету для молотка',rainbow:'Выбери цвет для радуги',blast:'Выбери центр взрыва 3×3',storm:'Выбери цвет для супер-радуги'};
  if(activeBooster)toast(hints[id],id);
}
function startLevel(id){if(busy)return;cancelWheelSpin();clearTimeout(wheelAutoTimer);wheelAutoTimer=null;closeMusicTrackMenu();state.lastQuestReward=null;const l=E.levelFor(id);if(!l||id>state.unlocked){toast('Сначала пройди предыдущие уровни','lock');return;}if(networkActive){if(id===MAX_LEVEL&&state.game.level===MAX_LEVEL&&state.game.status==='won'){toast('Финиш! Соревнование завершено','trophy');return;}if(id===state.game.level)startNetworkLevel(id,false);else toast('В онлайн-соревновании уровни идут автоматически','flag');return;}uiGeneration++;const attempts=networkActive?0:Math.max(0,Math.floor(Number(state.levelAttempts?.[id])||0));state.game=E.newGame(l,2026+id+attempts*1009,{attempt:attempts,failures:attempts});selected=null;activeBooster=null;hinted=[];focus={r:0,c:0};busy=false;closeModal();save();renderAll();resetHint();if(id>1)toast(`Уровень ${id}: ${l.name}`,'flag');}
function setNetworkActive(value){networkActive=!!value;if(networkActive)networkData();}
function startNetworkLevel(id,resetProgress=false){const l=E.levelFor(Number(id));if(!l||busy)return false;networkActive=true;const previous=state.game.network?normalizeNetworkData(state.game.network):null,identity=previous?{name:previous.name,avatar:previous.avatar}:{},data=resetProgress||!previous?freshNetworkData():previous;data.name=identity.name||data.name;data.avatar=identity.avatar||data.avatar;data.finished=false;data.finishedAt=null;data.levelStartedAt=Date.now();uiGeneration++;state.game=E.newGame(l,2026+l.id,{attempt:0,failures:0});state.game.network=data;let networkId=0;for(const row of state.game.board)for(const piece of row)if(piece)piece.id=++networkId;selected=null;activeBooster=null;hinted=[];focus={r:0,c:0};busy=false;closeModal();save();renderAll();resetHint();return true;}
function restart(){if(busy)return;if(state.lives===0)state.lives=5;startLevel(state.game.level);}
function claimQuest(id){
  const category=Q.categoryFor(id),q=category?Q.findQuest(category,id):null;
  if(!category||!q||!Q.claim(state,category,q))return;
  state.coins+=q.reward;
  if(q.item)state.inventory[q.item.id]=(state.inventory[q.item.id]||0)+q.item.amount;if(q.spin)Q.grantWheelSpin(state,'quest');
  clearTimeout(wheelAutoTimer);wheelAutoTimer=null;save();refreshQuestAfterClaim(category,id);sound('gift');
  toast(`Квест выполнен! +${q.reward} монет${q.item?' и бонус':''}`,'trophy');
  if(q.spin)scheduleWheelAutoOpen('quest',700);
}
function dailyGift(){if(state.giftDate===today())return;state.giftDate=today();state.coins+=50;state.inventory.hammer++;save();renderAll();sound('gift');confetti();toast('Подарок: 50 монет и молоток!','gift');scheduleWheelAutoOpen('daily',500);}
function wheelAvailable(source){const status=Q.wheelStatus(state,new Date());return source==='daily'?status.daily:source==='level'?status.level>0:source==='paid'?status.paid:status.quest>0;}
function scheduleWheelAutoOpen(source,delay=500){
  if(!wheelAvailable(source))return;
  clearTimeout(wheelAutoTimer);
  wheelAutoTimer=setTimeout(()=>{
    wheelAutoTimer=null;if(wheelSpinning||!wheelAvailable(source))return;
    if(['settings','haptics','reset-confirm','pause','help','shop','lives'].includes(modalType))return;
    if(!$('#modal').hidden&&!['wheel','quests','win'].includes(modalType))return;
    showModal('wheel');
  },delay);
}
function WHEEL_REWARD_PREVIEW(id,index=null){const reward=Number.isInteger(index)&&Q.WHEEL_REWARDS[index]?Q.WHEEL_REWARDS[index]:Q.WHEEL_REWARDS.find(x=>x.id===id);return reward?reward.label:'';}
function wheelRewardIcon(reward){
  if(['hammer','shuffle','rainbow','blast','superMoves'].includes(reward.id))return A.booster(reward.id);
  return icon(reward.icon);
}
function wheelSegmentLabel(reward){
  if(reward.id==='coins')return `${reward.amount}`;
  if(reward.id==='superMoves')return '+5 ходов';
  if(reward.id==='lives')return '+1 жизнь';
  if(reward.id==='rainbow')return 'Радуга';
  if(reward.id==='blast')return 'Взрыв';
  if(reward.id==='shuffle')return 'Перемешивание';
  return reward.label;
}
function wheelMarkup(status){
  const wheel=status.wheel,lastIndex=Number.isInteger(wheel.lastRewardIndex)?wheel.lastRewardIndex:null;
  const lastReward=lastIndex==null?WHEEL_REWARD_PREVIEW(wheel.lastReward):Q.WHEEL_REWARDS[lastIndex]?.label||'';
  const labels=Q.WHEEL_REWARDS.map((reward,index)=>`<span class="wheel-segment-label" data-reward-index="${index}" data-prize="${reward.id}" style="--wheel-angle:${index*45+22.5}deg" title="${reward.label}"><span class="wheel-prize-icon">${wheelRewardIcon(reward)}</span><span class="wheel-prize-name">${wheelSegmentLabel(reward)}</span></span>`).join('');
  const message=wheelSpinning?'Колесо крутится…':lastReward?`Последний приз: ${lastReward}`:'Выберите доступный поворот';
  return `<div class="wheel-visual" role="img" aria-label="Колесо фортуны: иконки всех призов"><span class="wheel-pointer" aria-hidden="true"></span><div class="wheel-rotor" id="wheelRotor" data-spinning="${wheelSpinning}" style="transform:rotate(${wheelRotation}deg)"><span class="wheel-face" aria-hidden="true"></span>${labels}</div><span class="wheel-hub" aria-hidden="true">✦</span></div><p class="wheel-spin-status wheel-last" role="status" aria-live="polite">${message}</p>`;
}
function setWheelControlsDisabled(disabled){
  const content=$('#modalContent');if(!content)return;
  $$('[data-action="wheel"][data-source]',content).forEach(el=>{el.disabled=disabled||!wheelAvailable(el.dataset.source);});
  const close=$('.modal-close',content);if(close)close.disabled=disabled;
  $('#modal')?.setAttribute('aria-busy',String(disabled));
}
function cancelWheelSpin(){
  wheelSpinGeneration++;wheelSpinning=false;
  if(wheelAnimationFrame)cancelAnimationFrame(wheelAnimationFrame);
  wheelAnimationFrame=0;
  const rotor=$('#wheelRotor');if(rotor)rotor.dataset.spinning='false';
  if(modalType==='wheel')setWheelControlsDisabled(false);
}
function finishWheelSpin(source,index,generation){
  if(generation!==wheelSpinGeneration)return;
  wheelSpinning=false;wheelAnimationFrame=0;
  const result=Q.spinWheel(state,source,new Date(),Math.random,index);
  if(!result){setWheelControlsDisabled(false);showModal('wheel');toast(source==='paid'?`Для платного поворота нужно ${Q.PAID_WHEEL_PRICE} монет`:'Эта награда ещё недоступна','lock');return;}
  save();renderAll();if(modalType==='wheel')showModal('wheel');
  sound('gift');confetti();const r=result.reward;
  toast(`Колесо фортуны: ${r.label}${r.amount>1?` ×${r.amount}`:''}${r.bonusCoins?` +${r.bonusCoins} монет`:''}!`,'gift');
}
function spinWheelAction(source){
  clearTimeout(wheelAutoTimer);wheelAutoTimer=null;
  if(wheelSpinning)return;
  const now=Date.now();
  // Reduced motion can finish synchronously. Keep a paid-only click lock so a
  // double-click cannot charge twice after that immediate completion.
  if(source==='paid'&&now<paidSpinLockUntil)return;
  if(!wheelAvailable(source)){toast(source==='paid'?`Для платного поворота нужно ${Q.PAID_WHEEL_PRICE} монет`:'Эта награда ещё недоступна','lock');return;}
  if(source==='paid')paidSpinLockUntil=now+750;
  if(modalType!=='wheel')showModal('wheel');
  const index=Q.pickWheelIndex(),from=wheelRotation,center=index*45+22.5;
  const desired=(360-center)%360,delta=((desired-(from%360))%360+360)%360,target=from+delta+360*5;
  const reduced=!state.settings.motion||matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration=reduced?0:3200,start=performance.now(),generation=++wheelSpinGeneration;
  wheelSpinning=true;setWheelControlsDisabled(true);
  const paint=angle=>{wheelRotation=angle;const rotor=$('#wheelRotor');if(rotor){rotor.style.transform=`rotate(${angle}deg)`;rotor.dataset.spinning='true';}};
  const step=now=>{
    if(generation!==wheelSpinGeneration)return;
    const progress=duration?Math.min(1,Math.max(0,(now-start)/duration)):1,eased=1-Math.pow(1-progress,4);
    paint(from+(target-from)*eased);
    if(progress<1){wheelAnimationFrame=requestAnimationFrame(step);return;}
    paint(target);finishWheelSpin(source,index,generation);
  };
  paint(from);if(duration)wheelAnimationFrame=requestAnimationFrame(step);else step(start);
}
function buy(id){const info=BOOSTER_INFO[id];if(!info)return;if(state.coins<info.price){toast('Не хватает монет. Получи их за уровни и квесты!','coin');return;}state.coins-=info.price;state.inventory[id]=(state.inventory[id]||0)+1;save();renderAll();showModal('shop');sound('gift');toast(`${info.name} добавлен в коллекцию`,'gift');}
function updateSettingControl(id){
  $$(`[data-setting="${id}"]`).forEach(el=>{el.classList.toggle('on',!!state.settings[id]);el.setAttribute('aria-checked',String(!!state.settings[id]));});
}
function updateHapticControls(){
  const disabled=!state.settings.haptics;
  $$('[data-action="haptic-duration"],[data-action="haptic-strength"],[data-action="haptic-test"]').forEach(el=>el.disabled=disabled);
}
function setSetting(id){
  if(id==='fullscreen'){toggleFullscreen();return;}
  state.settings[id]=!state.settings[id];document.body.classList.toggle('reduce-motion',!state.settings.motion);save();renderHeader();updateSettingControl(id);
  if(id==='music')music();
  if(id==='haptics'){
    updateHapticControls();
    clearTimeout(hapticPreviewTimer);
    // A sample makes the toggle and both sliders verifiable on a real device.
    if(state.settings.haptics)haptic();
  }
}
function updateHapticSetting(input,commit=false){
  const isDuration=input.dataset.action==='haptic-duration';
  const value=Math.max(isDuration?30:10,Math.min(isDuration?500:100,Number(input.value)|| (isDuration?45:60)));
  if(isDuration)state.settings.hapticDuration=value;else state.settings.hapticStrength=value;
  $$(`[data-haptic-value="${isDuration?'duration':'strength'}"]`).forEach(output=>output.textContent=`${value}${isDuration?' мс':'%'}`);
  save();clearTimeout(hapticPreviewTimer);
  if(!state.settings.haptics)return;
  if(commit)haptic();else hapticPreviewTimer=setTimeout(()=>haptic(),140);
}
async function toggleFullscreen(){const next=!fullscreen;if(window.AndroidGame){try{window.AndroidGame.setFullscreen(next);fullscreen=next&&(!window.AndroidGame.isMultiWindow||!window.AndroidGame.isMultiWindow());if(window.AndroidGame.isMultiWindow?.())toast('Оконный режим Android: системные панели видимы','window');}catch{fullscreen=next;}document.body.classList.toggle('focus-mode',fullscreen);}else{try{if(next){if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else throw Error('unsupported');fullscreen=true;}else{if(document.fullscreenElement)await document.exitFullscreen();fullscreen=false;}}catch{fullscreen=next;document.body.classList.toggle('focus-mode',fullscreen);toast(fullscreen?'Режим фокуса включён':'Оконный режим включён',fullscreen?'fullscreen':'window');}}document.body.classList.toggle('focus-mode',fullscreen);renderHeader();const settingsFullscreen=$('#modalContent [data-action="fullscreen"]');if(settingsFullscreen)settingsFullscreen.textContent=fullscreen?'В окно':'На весь экран';}
function prepareModalScroll(root){
  if(!root)return;
  const children=[...root.children];
  const fixedSelector='.modal-header,.modal-close,.modal-actions,.wheel-actions,.online-actions,.danger-button,.text-button,#onlineModalTitle';
  const fixed=new Set(children.filter(el=>el.matches(fixedSelector)));
  let scroller=children.find(el=>el.classList.contains('modal-list')&&!fixed.has(el));
  if(!scroller){
    scroller=document.createElement('div');scroller.className='modal-list';
    const footer=children.find(el=>fixed.has(el)&&!el.classList.contains('modal-header')&&!el.classList.contains('modal-close')&&!el.matches('#onlineModalTitle'));
    root.insertBefore(scroller,footer||null);
  }
  const ordered=[];
  for(const el of children){
    if(fixed.has(el))continue;
    if(el===scroller)ordered.push(...scroller.children);
    else ordered.push(el);
  }
  scroller.replaceChildren(...ordered);
  // Quest sections and other templates already contain lists. Keep their
  // contents, but make only the outer list a scroll container.
  for(const el of root.querySelectorAll('.modal-list'))if(el!==scroller){el.classList.remove('modal-list');el.classList.add('modal-list-content');}
}
function modalHeader(title,subtitle='',emblem='sparkles',dismissible=true){return `${dismissible?`<button class="modal-close" data-action="close" aria-label="Закрыть">${icon('close')}</button>`:''}<div class="modal-header"><div class="modal-emblem">${icon(emblem)}</div><h2 id="modalTitle">${title}</h2>${subtitle?`<p>${subtitle}</p>`:''}</div>`;}
function showModal(type){if(wheelSpinning&&type!=='wheel')return;closeMusicTrackMenu();if(!modalType)lastFocus=document.activeElement;modalType=type;const modal=$('#modal'),content=$('#modalContent');content.classList.toggle('wide',['map','achievements','quests'].includes(type));content.classList.toggle('wheel-modal',type==='wheel');content.classList.toggle('haptics-modal',type==='haptics');let html='';if(type==='map'){
  const expanded=[];for(let id=61;id<=120;id++)expanded.push(id);
  const current=state.game.level,unlocked=state.unlocked;
  if(current>120||unlocked>120){const center=Math.max(121,current);for(let id=Math.max(121,center-5);id<=center+5;id++)if(!expanded.includes(id))expanded.push(id);}
  for(const id of [600,1000])if(unlocked>=id&&!expanded.includes(id))expanded.push(id);
  const node=id=>{const l=E.levelFor(id),locked=id>unlocked,stars=state.completed[id]||0;return `<button class="level-node-expanded ${id===current?'current':stars?'complete':''}" data-action="level" data-level="${id}" ${locked?'disabled':''} aria-label="Уровень ${id}${locked?', закрыт':''}">${locked?icon('lock'):id}${stars?`<span class="node-stars">${'★'.repeat(stars)}</span>`:''}</button>`;};
  html=modalHeader('Карта приключения',`${unlocked} открыт • уровни не заканчиваются`,'map')+E.WORLDS.map(w=>`<section class="map-world" id="map-world-${w.id}"><div class="map-world-title">${icon(w.icon)}${w.name}<small>Уровни ${w.range}</small></div><div class="level-grid">${E.LEVELS.filter(l=>l.world===w.id).map(l=>`<button class="level-node ${l.id===state.game.level?'current':state.completed[l.id]?'complete':''}" data-action="level" data-level="${l.id}" ${l.id>state.unlocked?'disabled':''} aria-label="Уровень ${l.id}${l.id>state.unlocked?', закрыт':''}">${l.id>state.unlocked?icon('lock'):l.id}${state.completed[l.id]?`<span class="node-stars">${'★'.repeat(state.completed[l.id])}</span>`:''}</button>`).join('')}</div></section>`).join('')+`<section class="map-world expanded-map" id="map-expanded"><div class="map-world-title">${icon('sparkles')}Бесконечный режим<small>61–120 и дальше</small></div><div class="level-grid">${expanded.map(node).join('')}</div></section>`;
}
else if(type==='quests'){
  html=modalHeader('Квесты','Ежедневные цели, еженедельная цепочка и долгий путь','quests')
    +questSection('Ежедневные квесты','Новые цели каждый день',QUESTS,'daily')
    +questSection('Еженедельная цепочка','Завершай пункты по порядку — награды растут',WEEKLY_QUESTS,'weekly')
    +questSection('Долгие квесты','Прогресс сохраняется между днями',PATH_QUESTS,'path')
    +questSection('Квесты усложнений','Открываются после 60 уровня и дают бустеры и колесо',CHALLENGE_QUESTS,'challenge')
    +`<div class="modal-actions"><button class="secondary-button" data-action="wheel">Колесо фортуны ${icon('gift')}</button></div>`
    +`<div class="modal-actions"><button class="secondary-button" data-action="close">Продолжить игру ${icon('arrow')}</button></div>`;
}
else if(type==='wheel'){
  const status=Q.wheelStatus(state,new Date());
  html=modalHeader('Колесо фортуны','Иконки показывают, что можно выиграть','gift')+wheelMarkup(status)+`<p class="muted wheel-description">Бесплатные повороты доступны по расписанию. «Крутить за 150 монет» можно в любой момент.</p><div class="wheel-actions"><button class="primary-button wheel-paid-button" data-action="wheel" data-source="paid" ${!status.paid?'disabled':''}>Крутить за ${Q.PAID_WHEEL_PRICE} монет</button><button class="secondary-button" data-action="wheel" data-source="daily" ${!status.daily?'disabled':''}>Ежедневное колесо</button><button class="secondary-button" data-action="wheel" data-source="level" ${!status.level?'disabled':''}>За 10 уровней ${status.level?`(${status.level})`:''}</button><button class="secondary-button" data-action="wheel" data-source="quest" ${!status.quest?'disabled':''}>За квест ${status.quest?`(${status.quest})`:''}</button></div><div class="modal-actions"><button class="secondary-button" data-action="close">Продолжить</button></div>`;
}
else if(type==='achievements'){
  html=modalHeader('Твоя коллекция','Каждая победа заслуживает награды','trophy')+`<div class="achievement-grid">${ACHIEVEMENTS.map(a=>{const v=Math.min(a.target,a.value()),earned=!!state.achievements[a.id],reward=achievementReward(a);return `<div class="achievement-card" data-achievement-id="${a.id}"><span class="badge ${earned?'':'locked'}">${A.badge(a.badge||a.id)}</span><h3>${a.title}</h3><p>${a.description}</p><div class="progress-track"><i style="width:${v/a.target*100}%"></i></div><span class="earned-label">${earned?'Получено!':`${v} / ${a.target}`}</span><span class="achievement-reward">${icon('gift')} Награда: ${achievementRewardLabel(reward)}</span></div>`;}).join('')}</div>`;
}
else if(type==='settings'){
  const fontSizeLevel=normalizeFontSize(state.settings.fontSize),fontSizeLabel=UI_FONT_LEVELS[fontSizeLevel-1].label;
  const rows=[['sound','Звуки','Сладкие звуки комбо','sound'],['music','Музыка',MUSIC_TRACKS[state.settings.musicTrack]?.name||'Три варианта','music'],['haptics','Вибрация','Отдельная настройка отклика','vibrate'],['motion','Анимации','Каскады, искры и конфетти','motion']];
  const themes=[['light','Светлая','sun'],['dark','Тёмная','moon'],['system','Как в системе','monitor']];
  const switchButton=id=>`<button class="switch ${state.settings[id]?'on':''}" data-action="setting" data-setting="${id}" role="switch" aria-checked="${state.settings[id]}" aria-label="${rows.find(row=>row[0]===id)?.[1]||id}"></button>`;
  html=modalHeader('Настройки','Настрой игру под себя','settings')+`<div class="theme-picker" aria-label="Тема оформления">${themes.map(([id,title,ic])=>`<button class="theme-choice ${state.settings.theme===id?'active':''}" data-action="theme" data-theme="${id}" aria-pressed="${state.settings.theme===id}">${icon(ic)}<span>${title}</span></button>`).join('')}</div><div class="settings-list modal-list">${rows.map(([id,title,desc,ic])=>`<div class="setting-row"><span data-icon="${ic}"></span><div class="setting-copy"><strong>${title}</strong><small>${desc}</small></div>${id==='haptics'?`<div class="setting-row-actions"><button class="setting-link" data-action="haptics-settings">Настроить</button>${switchButton(id)}</div>`:switchButton(id)}</div>`).join('')}<div class="setting-row font-size-row"><span data-icon="settings"></span><div class="setting-copy"><strong>Размер интерфейса</strong><small>Пять уровней для текста и элементов управления</small></div><div class="font-size-control"><input id="fontSizeRange" type="range" min="1" max="5" step="1" value="${fontSizeLevel}" data-action="font-size" aria-label="Размер интерфейса" aria-valuetext="${fontSizeLabel}"><output for="fontSizeRange" data-font-size-value aria-live="polite">${fontSizeLabel}</output><div class="font-size-scale" aria-hidden="true"><span title="Очень маленький">XS</span><span title="Маленький">S</span><span title="Средний">M</span><span title="Большой">L</span><span title="Очень большой">XL</span></div></div></div><div class="setting-row music-track-row"><span data-icon="music"></span><div class="setting-copy"><strong>Выбор мелодии</strong><small data-music-track-description>${MUSIC_TRACKS[state.settings.musicTrack]?.description||'Три варианта'}</small></div><div class="music-track-picker"><button type="button" class="music-track-trigger" data-action="music-track-toggle" aria-haspopup="listbox" aria-expanded="${musicMenuOpen}" aria-controls="musicTrackList"><span data-music-track-label>${MUSIC_TRACKS[state.settings.musicTrack]?.name||'Выбрать'}</span>${icon('chevron')}</button><div id="musicTrackList" class="music-track-menu" role="listbox" aria-label="Выбор музыки" ${musicMenuOpen?'':'hidden'}>${Object.entries(MUSIC_TRACKS).map(([id,track])=>`<button type="button" class="music-track-option ${state.settings.musicTrack===id?'selected':''}" role="option" aria-selected="${state.settings.musicTrack===id}" data-action="music-track" data-track="${id}"><span>${track.name}</span><small>${track.description}</small></button>`).join('')}</div></div></div><div class="setting-row volume-row"><span data-icon="music"></span><div class="setting-copy"><strong>Громкость музыки</strong><small>Фоновая мелодия</small></div><input type="range" min="0" max="100" value="${Math.round(state.settings.musicVolume*100)}" data-action="music-volume" aria-label="Громкость музыки"></div><div class="setting-row"><span data-icon="${fullscreen?'fullscreen':'window'}"></span><div class="setting-copy"><strong>${fullscreen?'Полный экран':'Оконный режим'}</strong><small>Адаптируется к размеру окна</small></div><button class="claim-button" data-action="fullscreen">${fullscreen?'В окно':'На весь экран'}</button></div></div><button class="secondary-button online-qr-button pwa-reload-button" data-action="reload" title="Жёсткое обновление с сервера" aria-label="Обновить страницу с сервера">Обновить</button><button class="danger-button" data-action="reset-confirm">Сбросить прогресс</button>`;
  $$('[data-icon]',content).forEach(el=>el.innerHTML=icon(el.dataset.icon));
}
else if(type==='haptics'){
  html=modalHeader('Вибрация','Отдельные настройки тактильного отклика','vibrate')+`<div class="settings-list haptic-settings"><div class="setting-row"><span data-icon="vibrate"></span><div class="setting-copy"><strong>Включить вибрацию</strong><small>Отклик при ходе и комбо</small></div><button class="switch ${state.settings.haptics?'on':''}" data-action="setting" data-setting="haptics" role="switch" aria-checked="${state.settings.haptics}" aria-label="Включить вибрацию"></button></div><div class="setting-row haptic-control-row"><span data-icon="vibrate"></span><div class="setting-copy"><strong>Длительность</strong><small>30–500 мс</small></div><input type="range" min="30" max="500" step="5" value="${state.settings.hapticDuration}" data-action="haptic-duration" aria-label="Длительность вибрации"><output data-haptic-value="duration">${state.settings.hapticDuration} мс</output></div><div class="setting-row haptic-control-row"><span data-icon="vibrate"></span><div class="setting-copy"><strong>Сила</strong><small>Сила отклика на Android</small></div><input type="range" min="10" max="100" step="5" value="${state.settings.hapticStrength}" data-action="haptic-strength" aria-label="Сила вибрации"><output data-haptic-value="strength">${state.settings.hapticStrength}%</output></div><p class="haptic-note">Эти параметры не связаны с пунктом «Анимации». Тестовый импульс проигрывается при включении и изменении.</p><button class="secondary-button" data-action="haptic-test">Проверить вибрацию</button></div><div class="modal-actions"><button class="secondary-button" data-action="settings">Назад к настройкам</button><button class="primary-button" data-action="close">Готово</button></div>`;
  $$('[data-icon]',content).forEach(el=>el.innerHTML=icon(el.dataset.icon));
}
else if(type==='help'){html=modalHeader('Как играть','Просто, сладко и без спешки','help')+`<div class="help-candies">${['red','orange','yellow','green','blue','purple'].map(t=>candy(t)).join('')}</div><div class="help-steps"><div class="help-step"><span class="step-number">1</span><p><b>Меняй соседние конфеты</b> свайпом или двумя касаниями. Три одинаковые в ряд исчезают.</p></div><div class="help-step"><span class="step-number">2</span><p><b>Играй до конца ходов</b> даже после цели. Победа определяется в конце; собирай конфеты, очки или очищай желе.</p></div><div class="help-step"><span class="step-number">3</span><p><b>4 в ряд</b> — полосатая конфета. <b>5 в ряд</b> — радуга. <b>Т или Г</b> — взрыв вокруг. <b>Комбо:</b> два специальных дают кресты; радуга с полосатой — её цвет плюс два ряда и два столбца; две радуги — всё поле. <b>Специальная в новых 4:</b> сначала её взрыв, затем новая специальная.</p></div><div class="help-step"><span class="step-number">4</span><p><b>Лёд:</b> замороженную конфету нельзя обменять; совпадение на её клетке или взрыв снимает один слой льда, а конфету можно собрать следующим ударом. Обычные конфеты падают через лёд и ящики. <b>Ящики:</b> два попадания соседними совпадениями, специальным взрывом или молотком открывают ящик. Пустоты ниже льда или ящика заполняются уже находящимися на поле конфетами сверху, а не отдельным случайным refill. <b>Динамит:</b> он стоит на клетке и не обменивается; совпадение или взрыв прямо на нём обезвреживает фитиль и даёт 100 очков. Если число ходов дошло до нуля, динамит взрывается сам и очищает область 3×3. Бонусы не тратят ходы.</p></div></div><div class="modal-actions"><button class="primary-button" data-action="close">Всё понятно! ${icon('play')}</button></div>`;}
else if(type==='shop'){
  const items=BOOSTER_IDS.map(id=>[id,BOOSTER_INFO[id].name,BOOSTER_INFO[id].description,BOOSTER_INFO[id].price]);
  html=modalHeader('Сладкие бонусы',`У тебя ${format(state.coins)} монет. Только игровые награды!`,'gift')+`<div class="modal-list">${items.map(([id,title,desc,price])=>`<div class="modal-card shop-card"><div class="booster-art">${A.booster(id)}</div><div class="quest-copy"><strong>${title} <small>• ${state.inventory[id]||0} в запасе</small></strong><p>${desc}</p></div><button class="claim-button" data-action="buy" data-id="${id}" ${state.coins<price?'disabled':''}>${price} монет</button></div>`).join('')}</div>`;
}
else if(type==='lives'){
  const lives=Math.max(0,Math.min(Q.MAX_LIVES,Number(state.lives)||0)),hearts=Math.min(5,lives),extra=Math.max(0,lives-5),canRefill=lives<5;
  const lifeText=canRefill?'Одна жизнь восстанавливается за 10 минут. Пополнить бесплатно можно при менее 5 жизней.':lives===5?'Все базовые жизни на месте! Пополнение доступно только при менее 5.':`У вас ${lives} жизней. Пополнение доступно только при менее 5.`;
  html=modalHeader('Жизни','Подаренные жизни можно копить до 100','heart')+`<div class="victory-reward">${Array.from({length:5},(_,i)=>`<span style="opacity:${i<hearts?1:.25}">${icon('heart')}</span>`).join('')}${extra?`<span>+${extra}</span>`:''}</div><p class="muted" style="text-align:center;margin-top:15px">${lifeText}</p><div class="modal-actions"><button class="primary-button" data-action="refill" ${!canRefill?'disabled':''}>${canRefill?'Пополнить бесплатно':lives===5?'Жизни полные':'Пополнение недоступно'}</button></div>`;
}
else if(type==='pause'){html=modalHeader('Маленькая пауза','Конфеты никуда не убегут','pause')+`<div class="modal-actions"><button class="primary-button" data-action="close">${icon('play')} Продолжить</button><button class="secondary-button" data-action="restart">${icon('refresh')} Заново</button></div><button class="text-button" data-action="settings">${icon('settings')} Настройки</button>`;}
else if(type==='win'){const stars=state.completed[state.game.level]||1;html=modalHeader('Сладкая победа!',`Уровень ${state.game.level} пройден • ${level().name}`,'trophy',false)+`<div class="victory-stars">${[1,2,3].map(i=>`<span class="${i<=stars?'earned':''}">★</span>`).join('')}</div><div class="victory-reward"><span>${icon('star')} ${format(state.game.score)} очков</span><span>${icon('coin')} +${state.lastReward||50}</span></div><div class="modal-actions"><button class="secondary-button" data-action="restart">${icon('refresh')} Ещё раз</button><button class="primary-button" data-action="${state.game.level<MAX_LEVEL?'next':'map'}">${state.game.level<MAX_LEVEL?'Дальше':'Карта мира'} ${icon('arrow')}</button></div>`;}
else if(type==='lose'){html=modalHeader('Почти получилось!','Ходы закончились, но сладкое приключение продолжается','heart',false)+`<p class="muted" style="text-align:center">Попробуй снова бесплатно или добавь 5 ходов за 60 монет.</p><div class="modal-actions"><button class="secondary-button" data-action="restart">${icon('refresh')} Ещё раз</button><button class="primary-button" data-action="extra-moves" ${state.coins<60?'disabled':''}>+5 ходов • 60</button></div>`;}
else if(type==='reset-confirm'){html=modalHeader('Начать заново?','Все уровни, монеты и достижения будут сброшены.','refresh')+`<div class="modal-actions"><button class="secondary-button" data-action="settings">Отмена</button><button class="primary-button" data-action="reset">Сбросить</button></div>`;}
content.innerHTML=html;prepareModalScroll(content);if(type==='settings')applyFontSize();updateHapticControls();if(wheelSpinning)setWheelControlsDisabled(true);modal.hidden=false;document.body.style.overflow='hidden';$$('.nav-item').forEach(el=>el.classList.toggle('active',el.dataset.action===type));setTimeout(()=>$('.modal-close',content)?.focus(),0);}
function closeModal(){
  if(wheelSpinning)return;
  if(ensureTerminalModal())return;
  const modal=$('#modal');
  closeMusicTrackMenu();
  if(!modalType&&modal.hidden)return;
  modalType=null;modal.hidden=true;document.body.style.overflow='';$$('.nav-item').forEach(el=>el.classList.toggle('active',el.dataset.action==='home'));lastFocus?.focus?.();lastFocus=null;resetHint();
}
function handleBack(){
  if(ensureTerminalModal())return;
  if(!$('#modal').hidden){closeModal();return;}
  showModal('pause');
}
function reloadFromServer(){
  const button=$('[data-action="reload"]');if(button)button.disabled=true;
  if(!window.CandyPWA?.hardReload){location.reload();return;}
  window.CandyPWA.hardReload().catch(()=>{if(button)button.disabled=false;toast('Не удалось обновить с сервера. Проверьте подключение.','refresh');});
}
function resetProgress(){cancelWheelSpin();clearTimeout(wheelAutoTimer);wheelAutoTimer=null;closeMusicTrackMenu();window.OnlineBloom?.resetOptIn?.();if(networkActive){toast('Сброс недоступен во время онлайн-соревнования','lock');return;}uiGeneration++;state=defaultState();selected=null;activeBooster=null;busy=false;hinted=[];save();applyTheme();applyFontSize();window.CandyAudio?.setVolume(state.settings.musicVolume);music();closeModal();renderAll();toast('Новое сладкое приключение начинается!','sparkles');}
function action(name,el){switch(name){case'home':if(ensureTerminalModal())break;closeModal();break;case'map':showModal('map');if(el?.dataset.world)setTimeout(()=>$(`#map-world-${el.dataset.world}`)?.scrollIntoView({block:'nearest'}),50);break;case'quests':case'achievements':case'settings':case'help':case'shop':case'lives':case'reset-confirm':showModal(name);break;case'close':if(ensureTerminalModal())break;closeModal();break;case'pause':if(ensureTerminalModal())break;if(busy)return;showModal('pause');break;case'level':startLevel(Number(el.dataset.level));break;case'restart':restart();break;case'next':if(state.game.status==='won')startLevel(state.game.level+1);break;case'booster':booster(el.dataset.booster);break;case'hint':hint();break;case'daily':dailyGift();break;case'wheel':if(wheelSpinning)return;clearTimeout(wheelAutoTimer);wheelAutoTimer=null;if(el?.dataset.source)spinWheelAction(el.dataset.source);else showModal('wheel');break;case'claim-quest':case'claim-challenge':claimQuest(el.dataset.id);break;case'buy':buy(el.dataset.id);break;case'setting':setSetting(el.dataset.setting);break;case'music-track-toggle':toggleMusicTrackMenu();break;case'music-track':setMusicTrack(el.dataset.track);break;case'haptics-settings':showModal('haptics');break;case'haptic-test':clearTimeout(hapticPreviewTimer);haptic();toast('Тестовый импульс отправлен','vibrate');break;case'theme':setTheme(el.dataset.theme);break;case'sound':setSetting('sound');sound('select');break;case'fullscreen':toggleFullscreen();break;case'refill':if(state.lives>=5)return;state.lives=5;state.lastLifeAt=Date.now();save();renderHeader();closeModal();toast('Жизни восстановлены!','heart');break;case'extra-moves':if(state.game.status!=='lost'||state.coins<60)return;state.coins-=60;state.game.moves+=5;state.game.status='playing';save();closeModal();renderAll();toast('Ещё 5 сладких ходов!','refresh');break;case'reset':resetProgress();break;case'reload':reloadFromServer();break;}}
function init(){if(state.wheel?.lastRewardIndex!=null)wheelRotation=(360-(state.wheel.lastRewardIndex*45+22.5))%360;document.documentElement.classList.toggle('native-android',!!window.AndroidGame);resetDaily();lifeTick();window.CandyAudio?.init({sound:state.settings.sound,music:state.settings.music,track:state.settings.musicTrack,volume:state.settings.musicVolume});applyTheme();applyFontSize();window.addEventListener('native-theme',()=>{if(state.settings.theme==='system')applyTheme();});const themeMedia=matchMedia('(prefers-color-scheme: dark)');const themeChanged=()=>{if(state.settings.theme==='system')applyTheme();};if(themeMedia.addEventListener)themeMedia.addEventListener('change',themeChanged);else themeMedia.addListener(themeChanged);$('#art-defs').innerHTML=A.defs;$('#giftArt').innerHTML=A.gift;$('#worldIllustration').innerHTML=A.world();$$('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));$$('[data-booster-art]').forEach(el=>el.innerHTML=A.booster(el.dataset.boosterArt));renderAll();resetHint();music();if(window.AndroidGame){try{fullscreen=window.AndroidGame.isFullscreen();renderHeader();}catch{}}document.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(b&&!b.disabled)action(b.dataset.action,b);});$('#board').addEventListener('click',e=>{if(suppressClick){suppressClick=false;return;}const cell=e.target.closest('.cell');if(cell)selectCell(Number(cell.dataset.r),Number(cell.dataset.c));});$('#board').addEventListener('pointerdown',e=>{
  if(!e.isPrimary||(e.pointerType==='mouse'&&e.button!==0))return;
  if(ensureTerminalModal())return;
  const cell=e.target.closest('.cell');if(!cell)return;
  pointerStart={x:e.clientX,y:e.clientY,r:Number(cell.dataset.r),c:Number(cell.dataset.c),id:e.pointerId};
  resetHint();
});
$('#board').addEventListener('pointermove',e=>{
  if(!pointerStart||pointerStart.id!==e.pointerId)return;
  const dx=e.clientX-pointerStart.x,dy=e.clientY-pointerStart.y;
  if(Math.max(Math.abs(dx),Math.abs(dy))<12)return;
  if(!dragState)beginDrag(pointerStart,e);else updateDrag(e);
});
$('#board').addEventListener('pointerup',e=>finishDrag(e));
$('#board').addEventListener('pointercancel',e=>finishDrag(e,true));
$('#board').addEventListener('keydown',e=>{if(ensureTerminalModal())return;const moves={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};if(moves[e.key]){e.preventDefault();const [dr,dc]=moves[e.key];focus={r:Math.max(0,Math.min(7,focus.r+dr)),c:Math.max(0,Math.min(7,focus.c+dc))};renderBoard();$(`[data-r="${focus.r}"][data-c="${focus.c}"]`).focus();}if(e.key==='Escape'){if(ensureTerminalModal())return;selected=null;activeBooster=null;renderAll();}});$('#modal').addEventListener('click',e=>{if(e.target===$('#modal'))closeModal();});document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(ensureTerminalModal())return;if(!$('#modal').hidden)closeModal();else{selected=null;activeBooster=null;renderAll();}}if(e.key==='Tab'&&modalType){const focusable=modalFocusableElements();if(!focusable.length)return;const current=focusable.indexOf(document.activeElement);e.preventDefault();const next=current<0?(e.shiftKey?focusable.length-1:0):(current+(e.shiftKey?-1:1)+focusable.length)%focusable.length;focusable[next].focus();}});document.addEventListener('click',e=>{if(!musicMenuOpen)return;if(e.target.closest?.('.music-track-picker,#musicTrackList'))return;closeMusicTrackMenu();});document.addEventListener('keydown',e=>{
  if(!musicMenuOpen)return;
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeMusicTrackMenu(true);return;}
  if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
  const menu=$('#musicTrackList'),options=menu?$$('[data-action="music-track"]',menu):[];if(!options.length)return;
  e.preventDefault();const current=options.indexOf(document.activeElement);let next=e.key==='Home'?0:e.key==='End'?options.length-1:current<0?0:(current+(e.key==='ArrowDown'?1:-1)+options.length)%options.length;options[next].focus();
 },true);document.addEventListener('fullscreenchange',()=>{fullscreen=!!document.fullscreenElement;document.body.classList.toggle('focus-mode',fullscreen);renderHeader();});window.addEventListener('native-window',e=>{fullscreen=!!e.detail?.fullscreen;document.body.classList.toggle('focus-mode',fullscreen);renderHeader();});document.addEventListener('visibilitychange',()=>{document.body.classList.toggle('page-hidden',document.hidden);if(document.hidden){clearTimeout(hintTimer);window.CandyAudio?.setVisible(false);}else{resetDaily();lifeTick();resetHint();window.CandyAudio?.setVisible(true);music();}});document.addEventListener('change',e=>{if(e.target.matches('[data-action="font-size"]'))setFontSize(e.target.value);if(e.target.matches('[data-action="haptic-duration"],[data-action="haptic-strength"]'))updateHapticSetting(e.target,true);});document.addEventListener('input',e=>{if(e.target.matches('[data-action="font-size"]'))setFontSize(e.target.value);if(e.target.matches('[data-action="music-volume"]')){state.settings.musicVolume=Number(e.target.value)/100;window.CandyAudio?.setVolume(state.settings.musicVolume);save();}if(e.target.matches('[data-action="haptic-duration"],[data-action="haptic-strength"]'))updateHapticSetting(e.target,false);});window.addEventListener('beforeunload',save);setInterval(lifeTick,30000);save();ensureTerminalModal();}
init();
function loadNetworkGame(snapshot){
  if(!snapshot||typeof snapshot!=='object'||!Number.isSafeInteger(Number(snapshot.level)))return false;
  const id=Number(snapshot.level),l=E.levelFor(id);
  if(!l||!Array.isArray(snapshot.board)||snapshot.board.length!==8||!snapshot.board.every(row=>Array.isArray(row)&&row.length===8))return false;
  let incoming;
  try{incoming=copy(snapshot);}catch{return false;}
  const mechanics=l.mechanics||{},obstacleTypes=['frozen','crates','dynamite'];
  const seed=Number.isFinite(Number(incoming.spawnSeed))?Number(incoming.spawnSeed):2026+id;
  const attempt=Math.max(0,Math.floor(Number(incoming.attempt)||0)),failures=Math.max(0,Math.floor(Number(incoming.failures)||0));
  // Build the target level first. A network snapshot is a complete state, not
  // a patch: missing obstacle fields must never be filled from the level that
  // happened to be open on this device.
  const fresh=E.newGame(l,seed,{attempt,failures});
  let replaceLayout=false;
  const incomingRecipe=typeof incoming.recipe==='string'?incoming.recipe:null;
  if(incomingRecipe&&incomingRecipe!==l.recipe&&incoming.status==='playing'){
    // A recipe change is a new level definition, not a patch to the old board.
    // Reset only an active snapshot; terminal snapshots retain their result.
    incoming=copy(fresh);replaceLayout=true;
  }
  for(const type of obstacleTypes){
    const value=incoming[type];
    if(value==null){
      // Legacy clients did not serialize every obstacle map. Migrate such a
      // snapshot to a fresh, playable version of its own level instead of
      // rejecting the match or retaining the previous level's maps.
      incoming[type]=copy(fresh[type]||{});
      if(Number(mechanics[type])>0)replaceLayout=true;
      continue;
    }
    if(typeof value!=='object'||Array.isArray(value))return false;
    for(const [k,raw] of Object.entries(value)){
      const key=Number(k),number=Number(raw);
      if(!Number.isInteger(key)||key<0||key>=64||!Number.isFinite(number)||number<=0)return false;
    }
  }
  // Overlapping obstacle ownership is corrupt even when the maps happen to be
  // disjoint after JSON coercion; reject it before changing the current game.
  for(let i=0;i<obstacleTypes.length;i++)for(let j=i+1;j<obstacleTypes.length;j++){
    const a=obstacleTypes[i],b=obstacleTypes[j];
    if(Object.keys(incoming[a]).some(k=>Number(incoming[b][k])>0))return false;
  }
  // A played game may have fewer obstacles than its initial layout, but it can
  // never gain a cell/layer that the target level did not start with. If an
  // older snapshot contains maps from another level, migrate to the fresh
  // layout rather than rendering a mixture of two levels.
  for(const type of obstacleTypes){
    const expected=fresh[type]||{},actual=incoming[type];
    const required=Number(mechanics[type])>0;
    const incompatible=Object.keys(actual).some(k=>!expected[k]||Number(actual[k])>Number(expected[k]));
    const emptyInitialLayout=required&&Object.keys(actual).length===0&&Number(incoming.turn||0)===0&&Number(incoming.score||0)===0;
    if((!required&&Object.keys(actual).length>0)||incompatible||emptyInitialLayout){
      incoming[type]=copy(expected);
      replaceLayout=true;
    }
  }
  if(incoming.jelly!=null&&(typeof incoming.jelly!=='object'||Array.isArray(incoming.jelly)))return false;
  if(replaceLayout){
    // Crate cells must be empty and frozen/dynamite pieces must belong to the
    // same fresh layout. Keep score, moves and collected progress from the
    // snapshot, but not its board or obstacle metadata.
    for(const type of obstacleTypes)incoming[type]=copy(fresh[type]||{});
    incoming.board=copy(fresh.board);
    incoming.jelly=copy(fresh.jelly||{});
    if(fresh.emergencyLayout)incoming.emergencyLayout=true;else delete incoming.emergencyLayout;
  }else if(incoming.jelly==null){
    incoming.jelly=Object.fromEntries(Object.entries(incoming.frozen).map(([k,value])=>[k,value]));
  }else if(!(Number(mechanics.frozen)>0)&&Object.keys(incoming.jelly).length){
    // Jelly is derived from ice in the current engine. Do not carry a stale
    // jelly map into a level which has no ice objective.
    incoming.jelly={};
  }
  if(incoming.collected!=null&&(typeof incoming.collected!=='object'||Array.isArray(incoming.collected)))return false;
  cancelWheelSpin();
  const previousNetwork=state.game.network?normalizeNetworkData(state.game.network):null;
  uiGeneration++;state.game={...fresh,...incoming,level:id,collected:{...fresh.collected,...(incoming.collected||{})}};
  state.game.network=snapshot.network?normalizeNetworkData(snapshot.network):previousNetwork||freshNetworkData();
  selected=null;activeBooster=null;busy=false;hinted=[];pointerStart=null;dragState=null;
  save();renderAll();
  if(networkActive&&state.game.status==='won'){
    const data=networkData(),last=data.lastResult,score=Math.max(0,Math.round(state.game.score||0));
    if(!last||Number(last.level)!==state.game.level||Number(last.score)!==score||data.levelScores[state.game.level]==null){const result=recordNetworkWin();announceNetworkWin(result);}
  }
  if(networkActive&&state.game.status==='won'&&state.game.level<MAX_LEVEL){startNetworkLevel(state.game.level+1);return true;}
  if(state.game.status==='won'||state.game.status==='lost')ensureTerminalModal();else closeModal();
  resetHint();return true;
}
// Public diagnostics and network recovery controls for the online shell and tests.
window.CandyBloom={getState:()=>copy(state),getMoves:()=>E.findMoves(state.game.board,state.game),isBusy:()=>busy,isNetworkActive:()=>networkActive,getTheme:()=>resolvedTheme(),getFontSize:()=>normalizeFontSize(state.settings.fontSize),getFontScale:()=>UI_FONT_LEVELS[normalizeFontSize(state.settings.fontSize)-1].scale,getSystemDark:systemDark,getAudioState:()=>window.CandyAudio?.getState(),showModal,closeModal,handleBack,prepareModalScroll,render:renderAll,startLevel,setNetworkActive,setNetworkProfile,startNetworkLevel,loadNetworkGame};
})();
