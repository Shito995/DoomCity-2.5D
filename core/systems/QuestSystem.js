import { QUESTS_ORIGINAL, QUEST_TEXTS, QUEST_BUILDINGS, QUEST_REGULAR, BUILDINGS, MAP, CATALOG, MONSTERS, RULES } from '../../data/registry.js';
import { GameError } from '../errors.js';

// Задания оригинала: game.quest_list + game.quest_turn. Каждый шаг — тип из game.quest_turn_type
// (65 типов) с параметрами tt1..tt4 и текстом (info_text0: m1 — что сделать, m2 — реплика NPC).
// Движок идёт по шагам: «мгновенные» шаги (награды, переходы, проверки) выполняются сразу,
// «ожидающие» (убить, найти, зайти, отдать, достичь уровня…) ждут события или состояния.
// Шаг 10000 — ветка отказа от задания (есть у большинства заданий оригинала).
//
// Состояние бойца: c.quests = { [quest_id]: { turn, takenAt, p1, p2 } } — как game.user_quest (turn, unixtime, p1, p2);
// c.questsDone = { [quest_id]: { at, once } } — завершённые; c.questTimeout = { [quest_id]: until } — шаг 10 «таймаут».
//
// Что в Local-режиме выполнить нельзя (группы, PvP, банды, рефералы) — шаг ждёт и помечен в журнале.
export const CANCEL_TURN = 10000;
const WAIT_TYPES = new Set([1, 2, 3, 4, 5, 6, 7, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 50, 51, 52, 53, 155, 200, 300]);
// Шаги, которые в Local-режиме (без других игроков) не выполнить
const NEEDS_SERVER = { 14: 'убить бойца другой Семьи (PvP)', 16: 'ограбить игрока', 18: 'бой «последний выживший»', 19: 'бой «последний из десяти»', 25: 'вступить в группу',
  26: 'убить моба в группе', 30: 'уникальная вещь', 31: 'уникальная вещь', 32: 'уникальная вещь', 50: 'постройки банды', 51: 'общак банды', 52: 'общак банды', 53: 'общак банды', 200: 'нападение мобов', 300: 'рефералы' };

export class QuestSystem {
  constructor({ rng = null, now = () => Date.now() } = {}) {
    this.rng = rng;
    this.now = now;
    this.chars = null;   // CharacterSystem, inventory, economy — подключаются движком
    this.inv = null;
  }

  attach({ characters, inventory }) { this.chars = characters; this.inv = inventory; }

  quest(id) { return QUESTS_ORIGINAL[id] || null; }
  step(q, turn) { return q?.steps?.[turn] || null; }
  text(st) { const t = QUEST_TEXTS[st?.infoId]; return { title: t?.[0] || st?.comment || '', text: t?.[1] || '' }; }
  title(q) { return (q.name || q.comment || `Задание ${q.questId}`).trim(); }

  // ---------- состояние ----------
  init(c) {
    c.quests ||= {}; c.questsDone ||= {}; c.questTimeout ||= {};
    c.questCoins ||= 0; c.medals ||= [];
    return [];
  }

  // Обучение новичка: задание 101 «Обучение-Детсад» (оно у последних зарегистрированных игроков в game.user_quest).
  startTutorial(c) {
    this.init(c);
    if (c.quests[RULES.quests.tutorialQuestId] || c.questsDone[RULES.quests.tutorialQuestId]) return [];
    return this.take(c, RULES.quests.tutorialQuestId, { auto: true });
  }

  active(c) { this.init(c); return Object.keys(c.quests).map(Number); }

  // Задание можно выдать: статус, уровни, Семья, пол, предыдущее задание цепочки, не взято, не завершено одноразово, нет таймаута.
  canTake(c, qid) {
    const q = this.quest(qid);
    if (!q || q.status !== 1) return 'Задание недоступно';
    this.init(c);
    if (c.quests[qid]) return 'Задание уже взято';
    if (c.questsDone[qid]?.once) return 'Задание уже выполнено';
    if ((c.questTimeout[qid] || 0) > this.now()) return 'Работодатель пока не хочет вас видеть';
    if (c.lvl < q.level) return `Нужен ${q.level} уровень`;
    if (q.levelMax && c.lvl > q.levelMax) return 'Задание для бойцов послабее';
    if (q.factionId && q.factionId !== c.factionId) return 'Задание для другой Семьи';
    if (q.sexId && q.sexId !== c.sexId) return 'Задание не для вас';
    if (q.prevQuestId && !c.questsDone[q.prevQuestId]) return 'Сначала выполните предыдущее задание';
    const miss = this.unreachable(q);
    if (miss) return miss;
    return null;
  }

  // Места задания, которых ещё нет в перенесённом мире (клетки, постройки) — задание пока не выдаётся.
  unreachable(q) {
    for (const st of Object.values(q.steps || {})) {
      if (st.type === 1 && !MAP[`${st.tt[0]}:${st.tt[1]}`]?.walkable) return `Место задания (${st.tt[0]}:${st.tt[1]}) ещё не перенесено`;
      if ([4, 9, 32].includes(st.type) && st.tt[0] && !BUILDINGS[st.type === 32 ? st.tt[1] : st.tt[0]]) return 'Постройка задания ещё не перенесена';
      if (st.type === 5 && st.tt[2] && !BUILDINGS[st.tt[2]]) return 'Постройка задания ещё не перенесена';
      if (st.type === 27 && !MAP[`${st.tt[1]}:${st.tt[2]}`]?.walkable) return 'Место задания ещё не перенесено';
    }
    return null;
  }

  // Задания постройки (game.quest_building)
  offers(c, bId) {
    return (QUEST_BUILDINGS[bId] || []).map(qid => this.quest(qid)).filter(Boolean)
      .map(q => ({ questId: q.questId, title: this.title(q), about: (q.short || '').trim(), level: q.level, levelMax: q.levelMax, reason: this.canTake(c, q.questId), active: !!c.quests?.[q.questId] }))
      .filter(o => !o.reason || o.active || /уровень|предыдущее|ещё не перенесен|не хочет/.test(o.reason));
  }

  take(c, qid, { auto = false } = {}) {
    const why = this.canTake(c, qid);
    if (why) { if (auto) return []; throw new GameError('QUEST_UNAVAILABLE', why); }
    c.quests[qid] = { turn: 1, takenAt: this.now(), p1: 0, p2: 0 };
    const events = [{ type: 'questTaken', questId: qid, title: this.title(this.quest(qid)) }];
    this._run(c, qid, {}, events, true);
    return events;
  }

  // Отказ — ветка 10000 (если её нет — задание просто снимается).
  cancel(c, qid) {
    const q = this.quest(qid);
    if (!q || !c.quests?.[qid]) throw new GameError('NO_QUEST', 'Такого задания нет');
    if (qid === RULES.quests.tutorialQuestId) throw new GameError('QUEST_LOCKED', 'От обучения отказаться нельзя');
    const events = [{ type: 'questCancelled', questId: qid, title: this.title(q) }];
    if (this.step(q, CANCEL_TURN)) { c.quests[qid].turn = CANCEL_TURN; this._run(c, qid, {}, events, true); }
    else delete c.quests[qid];
    return events;
  }

  // ---------- события мира ----------
  // ctx: { enter: b_id } | { kill: { mobId, level, cell, attackType } } | { ruinWin: { bId, level } } | { give: { questId, bId } } | {} (проверка состояния)
  check(c, ctx = {}) {
    this.init(c);
    const events = [];
    for (const qid of Object.keys(c.quests).map(Number)) this._run(c, qid, ctx, events, false);
    return events;
  }

  onKill(c, mobId, extra = {}) { return this.check(c, { kill: { mobId: Number(mobId), level: MONSTERS[mobId]?.lvl || 0, ...extra } }); }

  // ---------- выполнение шагов ----------
  _run(c, qid, ctx, events, arrived) {
    const q = this.quest(qid), s = c.quests[qid];
    if (!q || !s) return;
    let ev = ctx;           // событие засчитывается только одному ожидающему шагу
    for (let guard = 0; guard < 200 && c.quests[qid]; guard++) {
      const st = this.step(q, s.turn);
      if (!st) { this._finish(c, qid, true, events); return; }
      if (arrived) { this._say(qid, st, events); arrived = false; }
      if (WAIT_TYPES.has(st.type)) {
        const r = this._wait(c, qid, st, ev);
        if (r === false) return;
        ev = {};
        s.turn = typeof r === 'number' ? r : s.turn + 1;
        arrived = true;
        continue;
      }
      const next = this._instant(c, qid, st, events);
      if (next === 'stop') return;
      s.turn = next ?? s.turn + 1;
      arrived = true;
    }
  }

  _say(qid, st, events) {
    const { title, text } = this.text(st);
    events.push({ type: 'questStep', questId: qid, turn: st.turn, stepType: st.type, title, text, waiting: WAIT_TYPES.has(st.type) });
  }

  _finish(c, qid, once, events, until = 0) {
    delete c.quests[qid];
    c.questsDone[qid] = { at: this.now(), once };
    if (until) c.questTimeout[qid] = until;
    events.push({ type: 'questDone', questId: qid, title: this.title(this.quest(qid)) });
  }

  // Мгновенные шаги. Возвращают номер следующего шага (или undefined — следующий по порядку, 'stop' — задание закончилось).
  _instant(c, qid, st, events) {
    const [t1, t2, t3, t4] = st.tt, s = c.quests[qid];
    const rnd = () => (this.rng ? this.rng.next() : Math.random());
    switch (st.type) {
      case 0: this._finish(c, qid, true, events); return 'stop';                                     // конец (одноразовое)
      case 10: this._finish(c, qid, false, events, this.now() + t1 * 3600 * 1000); return 'stop';    // таймаут tt1 часов
      case 100: return t1;
      case 101: return (c.skills[t1] ?? 0) > t2 ? t3 : undefined;                                    // навык tt1 > tt2 → tt3
      case 102: { const opts = st.tt.filter(Boolean); return opts[Math.min(opts.length - 1, Math.floor(rnd() * opts.length))]; }
      case 103: return (this.chars.derived(c).stats[['', 'str', 'dex', 'con', 'luck'][t1]] ?? 0) > t2 ? t3 : undefined;
      case 104: return rnd() * 100 < t2 ? t1 : t3;
      case 105: return this._have(c, t1) >= t2 ? undefined : t3;
      case 106: return c.factionId === t1 ? t2 : t3;
      case 150: s.p1 += t1; s.p2 += t2; return undefined;
      case 151: return s.p1 > t1 ? t2 : t3;
      case 152: return s.p2 > t1 ? t2 : t3;
      case 153: return s.p1 === t1 ? t2 : t3;
      case 154: return s.p2 === t2 ? t2 : t3;   // так в описании типа («Если ПАРАМ2 = тт2»)
      case 1000: c.money += t1; events.push({ type: 'questReward', questId: qid, money: t1 }); return undefined;
      case 1001: c.rating = (c.rating || 0) + t1; events.push({ type: 'questReward', questId: qid, rating: t1 }); return undefined;
      case 1002: { events.push({ type: 'questReward', questId: qid, item: this._giveItem(c, t1, t2, t3) }); return undefined; }
      case 1004: {                                                                                    // навык tt1 +tt2, но не выше tt3
        const cur = c.skills[t1] ?? 0, val = t3 ? Math.max(cur, Math.min(cur + t2, t3)) : cur + t2;
        const add = val - cur;
        if (add > 0) events.push(...this.chars.addSkill(c, t1, add));
        events.push({ type: 'questReward', questId: qid, skill: { id: t1, add } });
        return undefined;
      }
      case 1005: case 1006: { const r = st.type === 1005 ? t1 : Math.trunc(t1 / Math.max(1, c.lvl)); c.rating = (c.rating || 0) + r; events.push({ type: 'questReward', questId: qid, rating: r }); return undefined; }
      case 1007: c.questCoins += t1; events.push({ type: 'questReward', questId: qid, questCoins: t1 }); return undefined;
      case 1008: c.medals.push(t1); events.push({ type: 'questReward', questId: qid, medal: t1 }); return undefined;
      case 1009: {                                                                                    // выдать случайное задание из tt1..tt4
        const opts = st.tt.filter(id => id && !this.canTake(c, id));
        if (opts.length) { const id = opts[Math.min(opts.length - 1, Math.floor(rnd() * opts.length))]; events.push(...this.take(c, id, { auto: true })); }
        return undefined;
      }
      case 1011: c.factionId = t1; c.rating = 0; this.chars.recalc(c); events.push({ type: 'questReward', questId: qid, factionId: t1 }); return undefined;
      default:
        events.push({ type: 'questNote', questId: qid, note: `Шаг типа ${st.type} в Local-режиме пропущен` });
        return undefined;
    }
  }

  // Ожидающие шаги: false — ещё не выполнено; true — выполнено (следующий шаг); число — переход на шаг.
  _wait(c, qid, st, ev) {
    const [t1, t2, t3, t4] = st.tt;
    const enter = ev.enter ? BUILDINGS[ev.enter] : null;
    const own = (b) => b && (MAP[`${b.x}:${b.y}`]?.factionOwner === c.factionId);
    const here = () => { const l = c.location; return `${l.cx}:${-l.cy}`; };
    const kill = ev.kill;
    switch (st.type) {
      case 1: return here() === `${t1}:${t2}`;                       // дойти до клетки (группа tt3 — без групп в Local)
      case 2: return this._have(c, t1) >= t2;                        // найти вещь
      case 3: return ev.give?.questId === qid && this._take(c, t1, t2);              // отдать вещь (кнопка в журнале)
      case 4: return ev.enter === t1;                                // зайти в постройку b_id
      case 5: return ev.give?.questId === qid && ev.give.bId === (t3 || ev.give.bId) && this._take(c, t1, t2);
      case 6: return ev.give?.questId === qid && BUILDINGS[ev.give.bId]?.type === t3 && this._take(c, t1, t2);
      case 7: return ev.give?.questId === qid && BUILDINGS[ev.give.bId]?.type === t3 && own(BUILDINGS[ev.give.bId]) && this._take(c, t1, t2);
      case 9: return ev.ruinWin?.bId === t1;                         // победить в руине
      case 11: return !!enter && enter.type === t1;                  // зайти в тип постройки
      case 12: return !!enter && enter.type === t1 && own(enter);    // … принадлежащий своей Семье
      case 13: return this._equipped(c, t1, t2, t3);                 // надеть в слот вещь с навыком
      case 15: {                                                     // убить моба tt1 (атакой tt2/tt3; другой атакой — шаг tt4)
        if (!kill || kill.mobId !== t1) return false;
        if ((t2 || t3) && kill.attackType && ![t2, t3].includes(kill.attackType)) return t4 || false;
        return true;
      }
      case 17: return c.lvl >= t1;
      case 21: return (c.rating || 0) >= t1;
      case 22: return t2 === 1 ? c.money >= t1 : t2 === 3 ? (c.questCoins || 0) >= t1 : false;
      case 23: case 24: {                                            // отдать в постройку деньги (tt3 = 1 — ферры)
        if (ev.give?.questId !== qid || t3 !== 1) return false;
        const b = BUILDINGS[ev.give.bId];
        if (st.type === 23 ? b?.bId !== t1 : b?.type !== t1) return false;
        if (t4 === 1 && !own(b)) return false;
        if (c.money < t2) return false;
        c.money -= t2; return true;
      }
      case 27: return !!kill && kill.mobId === t1 && kill.cell === `${t2}:${t3}`;
      case 28: return !!kill && kill.level >= c.lvl && !t1;          // уровень не ниже своего (tt1 = 1 — в группе: нет в Local)
      case 29: return !!ev.ruinWin && ev.ruinWin.level >= c.lvl && !t1;
      case 155: return ev.choice?.questId === qid && st.tt.includes(ev.choice.turn) ? ev.choice.turn : false;
      default: return false;   // шаги, которым нужен сервер (группы, PvP, банды) — ждут
    }
  }

  // Сколько вещей у бойца: рюкзак + надетое. Стопки (heap: бутылки, гранаты) в руке — это та же стопка рюкзака.
  _have(c, itemId) {
    let n = c.bag?.[itemId] || 0;
    const heap = !!CATALOG[itemId]?.heap;
    if (!heap && c.weapon === itemId) n++;
    if (!heap && c.left === itemId) n++;
    for (const id of Object.values(c.wear || {})) if (id === itemId) n++;
    return n;
  }

  _take(c, itemId, n) {
    if ((c.bag?.[itemId] || 0) < n) return false;
    this.inv.takeFromBag(c, itemId, n);
    return true;
  }

  // Слот 301 — рука (основное оружие, в т.ч. двуручное 310); остальное — слоты одежды.
  _equipped(c, slot, skill, itemId) {
    const ids = slot === 301 ? [c.weapon] : slot === 300 ? [c.left] : [c.wear?.[slot]];
    return ids.some(id => id && CATALOG[id] && (!skill || CATALOG[id].skill === skill) && (!itemId || id === itemId));
  }

  // Награда вещью (тип 1002: tt1 — вещь, tt2 — «штук», tt3 — подгонка). Для стопок (патроны, бутылки, трофеи) tt2 — количество;
  // для оружия и брони в заданиях оригинала tt2 — прочность (900, 2000, 2400 — как у новых вещей), выдаётся одна вещь.
  _giveItem(c, itemId, n, fitted) {
    const it = CATALOG[itemId];
    if (!it) return { id: itemId, name: `вещь #${itemId}`, n: 0 };
    const stack = it.heap || ['ammo', 'drink', 'trophy', 'other'].includes(it.kind);
    if (stack) { this.inv.addToBag(c, it.id, Math.max(1, n)); return { id: it.id, name: it.name, n: Math.max(1, n) }; }
    const state = Math.min(it.durability || n, n || it.durability);
    this.inv.addToBag(c, it.id, 1, state);
    if (fitted) (c.fitted ||= {})[it.id] = true;
    return { id: it.id, name: it.name, n: 1, state, fitted: !!fitted };
  }

  // Действия «отдать» для текущих шагов: в постройке (5, 6, 7, 23, 24) или где угодно (3).
  giveOptions(c, bId = null) {
    this.init(c);
    const out = [];
    for (const qid of Object.keys(c.quests).map(Number)) {
      const q = this.quest(qid), st = this.step(q, c.quests[qid].turn);
      if (!st) continue;
      const [t1, t2, t3, t4] = st.tt, b = bId ? BUILDINGS[bId] : null;
      const own = b && MAP[`${b.x}:${b.y}`]?.factionOwner === c.factionId;
      let ok = false;
      if (st.type === 3) ok = true;
      if (b && st.type === 5) ok = !t3 || t3 === b.bId;
      if (b && st.type === 6) ok = b.type === t3;
      if (b && st.type === 7) ok = b.type === t3 && own;
      if (b && st.type === 23) ok = b.bId === t1 && t3 === 1 && (t4 !== 1 || own);
      if (b && st.type === 24) ok = b.type === t1 && t3 === 1 && (t4 !== 1 || own);
      if (!ok) continue;
      const money = st.type === 23 || st.type === 24;
      const have = money ? c.money : this._have(c, t1);
      const need = money ? t2 : t2;
      out.push({ questId: qid, title: this.title(q), what: money ? `${t2} 💰` : `${CATALOG[t1]?.name || 'вещь #' + t1} ×${t2}`, enabled: have >= need, have, need });
    }
    return out;
  }

  give(c, qid, bId = null) {
    if (!c.quests?.[qid]) throw new GameError('NO_QUEST', 'Такого задания нет');
    const before = c.quests[qid].turn;
    const events = [];
    this._run(c, qid, { give: { questId: qid, bId } }, events, false);
    if (c.quests[qid]?.turn === before) throw new GameError('QUEST_GIVE_FAIL', 'Не хватает того, что нужно отдать');
    return events;
  }

  choose(c, qid, turn) {
    const events = [];
    this._run(c, qid, { choice: { questId: qid, turn: Number(turn) } }, events, false);
    return events;
  }

  // ---------- для интерфейса ----------
  stepInfo(c, qid) {
    const q = this.quest(qid), s = c.quests?.[qid];
    if (!q || !s) return null;
    const st = this.step(q, s.turn), { title, text } = this.text(st);
    const blocked = st && NEEDS_SERVER[st.type] ? `нужен сервер: ${NEEDS_SERVER[st.type]}` : null;
    return { questId: qid, title: this.title(q), about: (q.short || '').trim(), turn: s.turn, stepType: st?.type, goal: title, text, blocked,
      canCancel: qid !== RULES.quests.tutorialQuestId, give: this.giveOptions(c).filter(g => g.questId === qid && st?.type === 3) };
  }

  journal(c) { return this.active(c).map(qid => this.stepInfo(c, qid)).filter(Boolean); }

  // Короткая строка для HUD: текущая цель обучения или первого задания.
  summary(c) {
    const list = this.journal(c);
    const j = list.find(x => x.questId === RULES.quests.tutorialQuestId) || list[0];
    return j ? { questId: j.questId, title: j.title, goal: j.goal, count: list.length, targets: this.targets(c) } : null;
  }

  // Куда идти по текущим шагам (для мини-карты): постройки по b_id и по типу, клетки.
  targets(c) {
    const t = { buildings: [], types: [], ownTypes: [], cells: [], mobs: [], items: [] };
    for (const qid of this.active(c)) {
      const st = this.step(this.quest(qid), c.quests[qid].turn);
      if (!st) continue;
      const [t1, t2, t3] = st.tt;
      if ([4, 9].includes(st.type)) t.buildings.push(t1);
      if (st.type === 5 && t3) t.buildings.push(t3);
      if (st.type === 23) t.buildings.push(t1);
      if (st.type === 11 || st.type === 24) t.types.push(t1);
      if (st.type === 12) t.ownTypes.push(t1);
      if (st.type === 6) t.types.push(t3);
      if (st.type === 7) t.ownTypes.push(t3);
      if (st.type === 1) t.cells.push(`${t1}:${t2}`);
      if (st.type === 15 || st.type === 27) t.mobs.push(t1);
      if ([2, 3, 5, 6, 7, 105].includes(st.type)) t.items.push(t1);
    }
    return t;
  }
}
