/* Candy Bloom — shared daily, weekly and long-term quest rules. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CandyQuests = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Daily quests use the existing counters wherever possible. The two new
  // counters make scoring and jelly objectives visible without changing saves.
  const DAILY = [
    {id:'red', title:'Собери 30 красных', description:'Красные конфеты с поля', stat:'red', target:30, reward:30, icon:'red'},
    {id:'combos', title:'Сделай 3 комбо', description:'Каскады и специальные бонусы', stat:'combos', target:3, reward:40, icon:'bolt'},
    {id:'wins', title:'Пройди 2 уровня', description:'Маленькие победы', stat:'wins', target:2, reward:50, icon:'flag'},
    {id:'candies', title:'Собери 60 конфет', description:'Любые конфеты с поля', stat:'candies', target:60, reward:35, icon:'candy'},
    {id:'specials', title:'Создай 2 специальных', description:'Полосатые, радужные или взрывные', stat:'specials', target:2, reward:45, icon:'sparkles'},
    {id:'boosters', title:'Используй 2 бонуса', description:'Любые бустеры', stat:'boosters', target:2, reward:40, icon:'gift'},
    {id:'score', title:'Набери 1 000 очков', description:'Очки за все ходы сегодня', stat:'score', target:1000, reward:55, icon:'star'},
    {id:'jelly', title:'Очисти 4 желе', description:'Уровни с желе дают больше шансов', stat:'jelly', target:4, reward:60, icon:'sparkles'},
    {id:'red-more',progress:true, title:'Собери 60 красных', description:'Большой улов красных конфет', stat:'red', target:60, reward:45, icon:'red'},
    {id:'candies-more',progress:true, title:'Собери 120 конфет', description:'Ещё больше конфет за день', stat:'candies', target:120, reward:70, icon:'candy', item:{id:'hammer',amount:1}},
    {id:'specials-more',progress:true, title:'Создай 4 специальных', description:'Полосатые и радужные конфеты', stat:'specials', target:4, reward:75, icon:'sparkles', item:{id:'rainbow',amount:1}},
    {id:'score-more',progress:true, title:'Набери 2 500 очков', description:'Высокий результат за день', stat:'score', target:2500, reward:100, icon:'star'}
  ];

  // These are deliberately sequential: a later link becomes claimable only
  // after the previous link has been collected. Progress still accumulates,
  // so a player never loses a good week by trying to claim out of order.
  const WEEKLY = [
    {id:'week-wins', title:'Пройди 5 уровней', description:'Неделя 1 • побеждай и открывай новые миры', stat:'wins', target:5, reward:120, icon:'flag'},
    {id:'week-combos', title:'Сделай 10 комбо', description:'Неделя 2 • объединяй каскады', stat:'combos', target:10, reward:150, icon:'bolt'},
    {id:'week-specials', title:'Создай 6 специальных', description:'Неделя 3 • используй полосатые и радужные конфеты', stat:'specials', target:6, reward:180, icon:'sparkles'},
    {id:'week-boosters', title:'Используй 4 бонуса', description:'Неделя 4 • финальная награда и радуга в запас', stat:'boosters', target:4, reward:250, icon:'gift', item:{id:'rainbow', amount:1}},
    {id:'week-candies',progress:true, title:'Собери 300 конфет', description:'Неделя 5 • большой улов за неделю', stat:'candies', target:300, reward:180, icon:'candy', item:{id:'hammer',amount:1}},
    {id:'week-specials-more',progress:true, title:'Создай 10 специальных', description:'Неделя 6 • разнообразие специальных конфет', stat:'specials', target:10, reward:220, icon:'sparkles', item:{id:'rainbow',amount:1}},
    {id:'week-score',progress:true, title:'Набери 5 000 очков', description:'Неделя 7 • высокий недельный результат', stat:'score', target:5000, reward:250, icon:'star'},
    {id:'week-jelly',progress:true, title:'Очисти 12 желе', description:'Неделя 8 • заверши недельную цепочку', stat:'jelly', target:12, reward:200, icon:'sparkles', item:{id:'shuffle',amount:1}}
  ];

  // Long-term quests read lifetime stats, so old saves keep their progress.
  const PATH = [
    {id:'path-wins', title:'Покоритель мира', description:'Пройди 10 уровней за всё время', stat:'wins', target:10, reward:200, icon:'map'},
    {id:'path-combos', title:'Мастер каскадов', description:'Сделай 20 комбо за всё время', stat:'combos', target:20, reward:180, icon:'bolt'},
    {id:'path-specials', title:'Коллекционер конфет', description:'Создай 12 специальных за всё время', stat:'specials', target:12, reward:220, icon:'sparkles'},
    {id:'path-boosters', title:'Стратег', description:'Используй 8 бонусов за всё время', stat:'boosters', target:8, reward:160, icon:'gift'},
    {id:'path-candies', title:'Тысяча конфет', description:'Собери 1 000 конфет за всё время', stat:'candies', target:1000, reward:300, icon:'candy', item:{id:'blast',amount:1}},
    {id:'path-score', title:'Рекордный результат', description:'Получи 5 000 очков в одном уровне', stat:'score', target:5000, reward:320, icon:'star', item:{id:'storm',amount:1}},
    {id:'path-matches', title:'Серия совпадений', description:'Сделай 100 совпадений за всё время', stat:'matches', target:100, reward:280, icon:'bolt'},
    {id:'path-perfect', title:'Идеальная коллекция', description:'Получи 10 трёхзвёздных уровней', stat:'perfect', target:10, reward:400, icon:'trophy', item:{id:'superMoves',amount:2}}
  ];

  // Separate, harder quests appear after the original sixty-level journey.
  // They use lifetime counters, but have their own claim list and level gate.
  const CHALLENGES = [
    {id:'challenge-ice',minLevel:61,title:'Ледяной вызов',description:'Разбей 8 ледяных ячеек после уровня 60',stat:'frozen',target:8,reward:180,icon:'sparkles',item:{id:'blast',amount:1},spin:true},
    {id:'challenge-crates',minLevel:70,title:'Разбор ящиков',description:'Разбей 6 заколоченных ячеек',stat:'crates',target:6,reward:220,icon:'gift',item:{id:'hammer',amount:2},spin:true},
    {id:'challenge-dynamite',minLevel:80,title:'Динамитный каскад',description:'Взорвите 3 динамита',stat:'dynamite',target:3,reward:260,icon:'bolt',item:{id:'rainbow',amount:1},spin:true},
    {id:'challenge-combo',minLevel:100,title:'Мастер усложнений',description:'Сделай 15 комбо на новых уровнях',stat:'combos',target:15,reward:300,icon:'star',item:{id:'storm',amount:1},spin:true},
    {id:'challenge-600',minLevel:600,title:'Бесконечный путь',description:'Пройди 20 уровней после открытия 600-го чекпоинта',stat:'wins',target:20,reward:500,icon:'trophy',item:{id:'superMoves',amount:2},spin:true},
    {id:'challenge-ice-more',progress:true,minLevel:120,title:'Глубокий лёд',description:'Разбей 20 ледяных ячеек на новых уровнях',stat:'frozen',target:20,reward:300,icon:'sparkles',item:{id:'blast',amount:2},spin:true},
    {id:'challenge-crates-more',progress:true,minLevel:150,title:'Большой разбор',description:'Разбей 15 заколоченных ячеек',stat:'crates',target:15,reward:340,icon:'gift',item:{id:'hammer',amount:3},spin:true},
    {id:'challenge-dynamite-more',progress:true,minLevel:200,title:'Динамитная буря',description:'Обезвреди 8 динамитов на новых уровнях',stat:'dynamite',target:8,reward:400,icon:'bolt',item:{id:'rainbow',amount:2},spin:true}
  ];
  const WHEEL_REWARDS = [
    {id:'coins',label:'Игровые монеты',amount:100,icon:'coin'},
    {id:'hammer',label:'Молоток',amount:1,icon:'gift'},
    {id:'rainbow',label:'Радужный бустер',amount:1,icon:'sparkles'},
    {id:'blast',label:'Супер-взрыв',amount:1,icon:'bolt'},
    {id:'lives',label:'Жизнь',amount:1,icon:'heart'},
    {id:'shuffle',label:'Перемешивание',amount:1,icon:'refresh'},
    {id:'superMoves',label:'Пять дополнительных ходов',amount:1,icon:'refresh'},
    {id:'coins',label:'Большой приз: монеты',amount:250,icon:'coin'}
  ];
  const MAX_LIVES = 100;
  const PAID_WHEEL_PRICE = 150;
  const CHALLENGE_STATS = [...new Set(CHALLENGES.map(q => q.stat))];
  const DAILY_STATS = [...new Set(DAILY.map(q => q.stat))];
  const WEEKLY_STATS = [...new Set(WEEKLY.map(q => q.stat))];
  const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const number = value => {
    const result = Number(value);
    return Number.isFinite(result) && result >= 0 ? result : 0;
  };
  const questProgress = (source,quests) => {
    const input=source&&source.progress&&typeof source.progress==='object'?source.progress:{};
    const result={};
    for(const quest of quests)if(quest.progress)result[quest.id]=number(input[quest.id]);
    return result;
  };
  const asDate = value => value instanceof Date ? value : value == null ? new Date() : new Date(value);
  const localKey = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;

  function dateKey(value) {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    return localKey(asDate(value));
  }

  // Monday-based local week. It stays consistent across daylight-saving changes
  // and does not depend on the server's timezone.
  function weekKey(value) {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [year, month, day] = value.split('-').map(Number);
      value = new Date(year, month-1, day);
    } else value = asDate(value);
    const date = new Date(value.getFullYear(), value.getMonth(), value.getDate());
    date.setDate(date.getDate() - ((date.getDay()+6)%7));
    return localKey(date);
  }

  function freshDaily(value) {
    const progress = {date:dateKey(value),progress:{}};
    for (const stat of DAILY_STATS) progress[stat] = 0;
    progress.claimed = [];
    return progress;
  }

  function freshWeekly(value) {
    const progress = {week:weekKey(value),progress:{}};
    for (const stat of WEEKLY_STATS) progress[stat] = 0;
    progress.claimed = [];
    return progress;
  }

  function freshPath() { return {claimed:[]}; }
  function freshChallenges() {
    const progress={claimed:[],progress:{}};
    for(const stat of CHALLENGE_STATS) progress[stat]=0;
    return progress;
  }
  function freshWheel() { return {dailyDate:null,levelSpins:0,questSpins:0,questSpinsUsed:0,spins:0,lastReward:null,lastRewardIndex:null}; }
  const claimedList = value => Array.isArray(value) ? value.filter(id => typeof id === 'string') : [];
  const nonNegative = value => Number.isFinite(Number(value)) && Number(value)>=0 ? Number(value) : 0;

  function normalizeDaily(value, date) {
    const fresh = freshDaily(date), source = value && typeof value === 'object' ? value : {};
    // A different day starts a clean daily set, while claimed rewards from an
    // old daily set must never be carried into the new one.
    if (source.date !== fresh.date) return fresh;
    const result = {...fresh, ...source, date:fresh.date};
    for (const stat of DAILY_STATS) result[stat] = number(source[stat]);
    result.progress = questProgress(source,DAILY);
    result.claimed = claimedList(source.claimed);
    return result;
  }

  function normalizeWeekly(value, date) {
    const fresh = freshWeekly(date), source = value && typeof value === 'object' ? value : {};
    if (source.week !== fresh.week) return fresh;
    const result = {...fresh, ...source, week:fresh.week};
    for (const stat of WEEKLY_STATS) result[stat] = number(source[stat]);
    result.progress = questProgress(source,WEEKLY);
    result.claimed = claimedList(source.claimed);
    return result;
  }

  function normalizePath(value) {
    const source = value && typeof value === 'object' ? value : {};
    return {...freshPath(), ...source, claimed:claimedList(source.claimed)};
  }
  function normalizeChallenges(value) {
    const source=value&&typeof value==='object'?value:{},fresh=freshChallenges(),result={...fresh,...source,claimed:claimedList(source.claimed)};
    for(const stat of CHALLENGE_STATS) result[stat]=nonNegative(source[stat]);
    result.progress=questProgress(source,CHALLENGES);
    return result;
  }
  function normalizeWheel(value) {
    const source=value&&typeof value==='object'?value:{},result={...freshWheel(),...source};
    result.dailyDate=typeof source.dailyDate==='string'?source.dailyDate:null;
    for(const key of ['levelSpins','questSpins','questSpinsUsed','spins']) result[key]=nonNegative(source[key]);
    result.lastReward=typeof source.lastReward==='string'?source.lastReward:null;
    result.lastRewardIndex=source.lastRewardIndex!=null&&Number.isInteger(Number(source.lastRewardIndex))&&Number(source.lastRewardIndex)>=0&&Number(source.lastRewardIndex)<WHEEL_REWARDS.length?Number(source.lastRewardIndex):null;
    return result;
  }

  function bucket(state, category) {
    if (category === 'daily') return state.daily;
    if (category === 'weekly') return state.weekly;
    if (category === 'path') return state.path;
    if (category === 'challenge') return state.challenges;
    return null;
  }

  function questsFor(category) {
    return category === 'daily' ? DAILY : category === 'weekly' ? WEEKLY : category === 'path' ? PATH : category === 'challenge' ? CHALLENGES : [];
  }

  function findQuest(category, id) {
    return questsFor(category).find(quest => quest.id === id) || null;
  }

  function categoryFor(id) {
    return DAILY.some(q => q.id === id) ? 'daily' : WEEKLY.some(q => q.id === id) ? 'weekly' : PATH.some(q => q.id === id) ? 'path' : CHALLENGES.some(q => q.id === id) ? 'challenge' : null;
  }

  function value(state, category, quest) {
    if (!quest) return 0;
    if (category === 'path') return number(state.stats && state.stats[quest.stat]);
    const group=bucket(state,category);
    if(quest.progress)return number(group&&group.progress&&group.progress[quest.id]);
    return number(group&&group[quest.stat]);
  }
  function questLocked(state, quest) {
    return !!(quest&&quest.minLevel&&Number(state&&state.unlocked||1)<quest.minLevel);
  }

  function isClaimed(state, category, quest) {
    const group = bucket(state, category);
    return !!group && Array.isArray(group.claimed) && group.claimed.includes(quest.id);
  }

  function weeklyLocked(state, quest) {
    const index = WEEKLY.indexOf(quest);
    if (index <= 0 || isClaimed(state, 'weekly', quest)) return false;
    return !isClaimed(state, 'weekly', WEEKLY[index-1]);
  }

  function canClaim(state, category, quest) {
    if (!state || !quest || isClaimed(state, category, quest)) return false;
    if (questLocked(state,quest)) return false;
    if (value(state, category, quest) < quest.target) return false;
    if (category === 'weekly' && weeklyLocked(state, quest)) return false;
    return true;
  }

  function claim(state, category, quest) {
    if (!canClaim(state, category, quest)) return false;
    const group = bucket(state, category);
    if (!group) return false;
    if (!Array.isArray(group.claimed)) group.claimed = [];
    group.claimed.push(quest.id);
    return true;
  }

  // Track one event in every applicable time window. Lifetime stats remain in
  // state.stats and are intentionally updated by the gameplay code, since
  // score has a different meaning there (best score, not points earned).
  function track(state, stat, amount=1, date) {
    const delta = number(amount);
    if (!state || !stat || delta <= 0) return;
    const daily = normalizeDaily(state.daily, date), weekly = normalizeWeekly(state.weekly, date), challenges=normalizeChallenges(state.challenges);
    const levelNumber=Number(state.game&&state.game.level)||1;
    const apply=(quests,bucket,challenge=false)=>{
      let legacy=false;
      for(const quest of quests){
        if(quest.stat!==stat||(challenge&&levelNumber<quest.minLevel))continue;
        if(quest.progress)bucket.progress[quest.id]=number(bucket.progress[quest.id])+delta;
        else legacy=true;
      }
      // Legacy quests share their original stat counter. New quests opt into
      // independent progress so two variants never double-count one event.
      if(legacy)bucket[stat]=number(bucket[stat])+delta;
    };
    apply(DAILY,daily);apply(WEEKLY,weekly);apply(CHALLENGES,challenges,true);
    state.daily = daily;
    state.weekly = weekly;
    state.challenges = challenges;
  }
  function trackChallenge(state, stat, amount=1) {
    const delta=number(amount);if(!state||!stat||delta<=0||!CHALLENGE_STATS.includes(stat))return;
    const challenges=normalizeChallenges(state.challenges),levelNumber=Number(state.game&&state.game.level)||1;
    let legacy=false;
    for(const quest of CHALLENGES){
      if(quest.stat!==stat||levelNumber<quest.minLevel)continue;
      if(quest.progress)challenges.progress[quest.id]=number(challenges.progress[quest.id])+delta;
      else legacy=true;
    }
    if(legacy)challenges[stat]=number(challenges[stat])+delta;
    state.challenges=challenges;
  }

  function completedLevelSpins(state) {
    return Object.keys(state&&state.completed||{}).filter(id=>Number(id)%10===0&&Number(state.completed[id])>0).length;
  }
  function wheelStatus(state,date) {
    const wheel=normalizeWheel(state&&state.wheel),day=dateKey(date),coins=number(state&&state.coins);
    return {
      daily:wheel.dailyDate!==day,
      level:Math.max(0,completedLevelSpins(state)-wheel.levelSpins),
      quest:Math.max(0,wheel.questSpins-wheel.questSpinsUsed),
      paid:coins>=PAID_WHEEL_PRICE,
      wheel
    };
  }
  function grantWheelSpin(state,source='quest',amount=1) {
    if(!state)return 0;
    const wheel=normalizeWheel(state.wheel),delta=Math.max(1,Math.floor(number(amount)));
    if(source==='quest')wheel.questSpins+=delta;
    else if(source==='level')wheel.levelSpins=Math.max(0,wheel.levelSpins-delta);
    state.wheel=wheel;return delta;
  }
  function pickWheelIndex(rng=Math.random) {
    const value=number(rng());
    return Math.min(WHEEL_REWARDS.length-1,Math.max(0,Math.floor(value*WHEEL_REWARDS.length)));
  }
  function spinWheel(state,source,date,rng=Math.random,rewardIndex=null) {
    if(!state)return null;
    const status=wheelStatus(state,date);
    if(source==='daily'&&!status.daily)return null;
    if(source==='level'&&status.level<=0)return null;
    if(source==='quest'&&status.quest<=0)return null;
    if(source==='paid'&&!status.paid)return null;
    if(!['daily','level','quest','paid'].includes(source))return null;
    const wheel=normalizeWheel(state.wheel),price=source==='paid'?PAID_WHEEL_PRICE:0;state.wheel=wheel;
    const requestedIndex=Number(rewardIndex);
    const index=rewardIndex==null||!Number.isFinite(requestedIndex)?pickWheelIndex(rng):Math.max(0,Math.min(WHEEL_REWARDS.length-1,Math.floor(requestedIndex)));
    const reward={...WHEEL_REWARDS[index]},beforeCoins=number(state.coins),beforeLives=Math.min(MAX_LIVES,Math.floor(number(state.lives)));
    state.coins=beforeCoins-price;state.lives=beforeLives;state.inventory=state.inventory&&typeof state.inventory==='object'?state.inventory:{};
    let actual=reward.amount;
    if(reward.id==='coins')state.coins+=reward.amount;
    else if(reward.id==='lives') {
      state.lives=Math.min(MAX_LIVES,beforeLives+reward.amount);actual=state.lives-beforeLives;
      if(actual<=0){state.coins+=50;reward.bonusCoins=50;}
    } else state.inventory[reward.id]=(Number(state.inventory[reward.id])||0)+reward.amount;
    if(source==='daily')wheel.dailyDate=dateKey(date);
    else if(source==='level')wheel.levelSpins++;
    else if(source==='quest')wheel.questSpinsUsed++;
    wheel.spins++;wheel.lastReward=reward.id;wheel.lastRewardIndex=index;
    return {source,index,reward:{...reward,amount:actual},coins:state.coins-beforeCoins,lives:state.lives-beforeLives,price,wheel:normalizeWheel(wheel)};
  }


  return {DAILY,WEEKLY,PATH,CHALLENGES,WHEEL_REWARDS,MAX_LIVES,PAID_WHEEL_PRICE,dateKey,weekKey,freshDaily,freshWeekly,freshPath,freshChallenges,freshWheel,normalizeDaily,normalizeWeekly,normalizePath,normalizeChallenges,normalizeWheel,findQuest,categoryFor,value,questLocked,isClaimed,weeklyLocked,canClaim,claim,track,trackChallenge,completedLevelSpins,wheelStatus,grantWheelSpin,pickWheelIndex,spinWheel};
});
