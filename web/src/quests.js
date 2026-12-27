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
    {id:'jelly', title:'Очисти 4 желе', description:'Уровни с желе дают больше шансов', stat:'jelly', target:4, reward:60, icon:'sparkles'}
  ];

  // These are deliberately sequential: a later link becomes claimable only
  // after the previous link has been collected. Progress still accumulates,
  // so a player never loses a good week by trying to claim out of order.
  const WEEKLY = [
    {id:'week-wins', title:'Пройди 5 уровней', description:'Неделя 1 • побеждай и открывай новые миры', stat:'wins', target:5, reward:120, icon:'flag'},
    {id:'week-combos', title:'Сделай 10 комбо', description:'Неделя 2 • объединяй каскады', stat:'combos', target:10, reward:150, icon:'bolt'},
    {id:'week-specials', title:'Создай 6 специальных', description:'Неделя 3 • используй полосатые и радужные конфеты', stat:'specials', target:6, reward:180, icon:'sparkles'},
    {id:'week-boosters', title:'Используй 4 бонуса', description:'Неделя 4 • финальная награда и радуга в запас', stat:'boosters', target:4, reward:250, icon:'gift', item:{id:'rainbow', amount:1}}
  ];

  // Long-term quests read lifetime stats, so old saves keep their progress.
  const PATH = [
    {id:'path-wins', title:'Покоритель мира', description:'Пройди 10 уровней за всё время', stat:'wins', target:10, reward:200, icon:'map'},
    {id:'path-combos', title:'Мастер каскадов', description:'Сделай 20 комбо за всё время', stat:'combos', target:20, reward:180, icon:'bolt'},
    {id:'path-specials', title:'Коллекционер конфет', description:'Создай 12 специальных за всё время', stat:'specials', target:12, reward:220, icon:'sparkles'},
    {id:'path-boosters', title:'Стратег', description:'Используй 8 бонусов за всё время', stat:'boosters', target:8, reward:160, icon:'gift'}
  ];

  const DAILY_STATS = [...new Set(DAILY.map(q => q.stat))];
  const WEEKLY_STATS = [...new Set(WEEKLY.map(q => q.stat))];
  const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const number = value => {
    const result = Number(value);
    return Number.isFinite(result) && result >= 0 ? result : 0;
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
    const progress = {date:dateKey(value)};
    for (const stat of DAILY_STATS) progress[stat] = 0;
    progress.claimed = [];
    return progress;
  }

  function freshWeekly(value) {
    const progress = {week:weekKey(value)};
    for (const stat of WEEKLY_STATS) progress[stat] = 0;
    progress.claimed = [];
    return progress;
  }

  function freshPath() { return {claimed:[]}; }
  const claimedList = value => Array.isArray(value) ? value.filter(id => typeof id === 'string') : [];

  function normalizeDaily(value, date) {
    const fresh = freshDaily(date), source = value && typeof value === 'object' ? value : {};
    // A different day starts a clean daily set, while claimed rewards from an
    // old daily set must never be carried into the new one.
    if (source.date !== fresh.date) return fresh;
    const result = {...fresh, ...source, date:fresh.date};
    for (const stat of DAILY_STATS) result[stat] = number(source[stat]);
    result.claimed = claimedList(source.claimed);
    return result;
  }

  function normalizeWeekly(value, date) {
    const fresh = freshWeekly(date), source = value && typeof value === 'object' ? value : {};
    if (source.week !== fresh.week) return fresh;
    const result = {...fresh, ...source, week:fresh.week};
    for (const stat of WEEKLY_STATS) result[stat] = number(source[stat]);
    result.claimed = claimedList(source.claimed);
    return result;
  }

  function normalizePath(value) {
    const source = value && typeof value === 'object' ? value : {};
    return {...freshPath(), ...source, claimed:claimedList(source.claimed)};
  }

  function bucket(state, category) {
    if (category === 'daily') return state.daily;
    if (category === 'weekly') return state.weekly;
    if (category === 'path') return state.path;
    return null;
  }

  function questsFor(category) {
    return category === 'daily' ? DAILY : category === 'weekly' ? WEEKLY : category === 'path' ? PATH : [];
  }

  function findQuest(category, id) {
    return questsFor(category).find(quest => quest.id === id) || null;
  }

  function categoryFor(id) {
    return DAILY.some(q => q.id === id) ? 'daily' : WEEKLY.some(q => q.id === id) ? 'weekly' : PATH.some(q => q.id === id) ? 'path' : null;
  }

  function value(state, category, quest) {
    if (!quest) return 0;
    if (category === 'path') return number(state.stats && state.stats[quest.stat]);
    return number(bucket(state, category) && bucket(state, category)[quest.stat]);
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
    const daily = normalizeDaily(state.daily, date), weekly = normalizeWeekly(state.weekly, date);
    if (has(daily, stat)) daily[stat] = number(daily[stat]) + delta;
    if (has(weekly, stat)) weekly[stat] = number(weekly[stat]) + delta;
    state.daily = daily;
    state.weekly = weekly;
  }

  return {DAILY,WEEKLY,PATH,dateKey,weekKey,freshDaily,freshWeekly,freshPath,normalizeDaily,normalizeWeekly,normalizePath,findQuest,categoryFor,value,isClaimed,weeklyLocked,canClaim,claim,track};
});
