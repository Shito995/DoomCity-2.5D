import { BUILDINGS, SHOPS, FAMILIES, familyById, PREHISTORY, RULES, CATALOG, MAP, MONSTERS, MOB_POPS, MOB_GROUPS, RUINS, RUIN_DESC, RUIN_DROPS,
  PORTALS, FISHING, PERK_BUILDINGS, PERKS, UI_TEXTS, BANK_PLACE_COST } from '../../data/registry.js';
import { TEST_BUILDING_PARAMS } from '../../data/test/params.js';
import { GameError } from '../errors.js';

// Постройки оригинала (game.building) — поведение по ТИПУ постройки (game.building_type).
// Возвращает «вид» (view): текст, сведения и готовый список действий; клиент только рисует его.
// Тексты экранов — из game.tmpl_text (UI_TEXTS), задания — game.quest_building, руины — game.building_ruin,
// переходы — game.building_portal_way, места в хранилище — game.bank_place_cost.
// Что требует валюты оригинала, которой в Local нет (респекты/золото), или других игроков — показано и выключено с причиной.
const U = (tmpl, key, fallback = '') => UI_TEXTS[tmpl]?.[key] || fallback;
const ONLINE = 'только в режиме Online (нужен сервер)';
const GOLD = 'оплата респектами — только в режиме Online';

export class BuildingSystem {
  constructor({ formulas, characters, economy, inventory, quests, rng, now = () => Date.now() }) {
    Object.assign(this, { F: formulas, chars: characters, econ: economy, inv: inventory, quests, rng, now });
  }

  def(id) {
    const b = BUILDINGS[id];
    if (!b || b.status !== 1) throw new GameError('NO_BUILDING', 'Здание не найдено');
    return b;
  }

  ownCell(b, c) { return MAP[`${b.x}:${b.y}`]?.factionOwner === c.factionId; }

  view(id, c, message) {
    const b = this.def(id);
    const v = { id: b.id, type: b.type, typeName: b.typeName, title: b.name, npc: b.npc || null, about: b.long || b.short || null,
      text: message || '', actions: [], info: [] };
    const add = (a) => v.actions.push({ enabled: true, ...a });
    const off = (label, reason) => v.actions.push({ id: 'none', label, enabled: false, reason });
    switch (b.type) {
      case 0: this._shop(b, c, v, add); break;
      case 1: this._pawn(b, c, v, add); break;
      case 2: this._temple(b, c, v, off); break;
      case 3: this._hospital(b, c, v, add, off); break;
      case 4: this._workshop(b, c, v, add, off); break;
      case 6: v.info.push(b.long || b.short || 'На табличке ничего не разобрать.'); break;
      case 7: this._portal(b, c, v, add); break;
      case 8: this._ruin(b, c, v, add); break;
      case 9: this._hq(b, c, v, add, off); break;
      case 10: this._auction(b, c, v, add, off); break;
      case 11: v.info.push(U('casino', 'welcome', 'Казино')); if (c.lvl < 10) v.info.push(U('casino', 'not_enough_level')); off(U('casino', 'go_inside', 'Войти в игровой зал'), ONLINE); break;
      case 14: v.info.push('Тренировки навыков оплачиваются респектами (золотом оригинала).'); off('Тренировать навык', GOLD); break;
      case 15: v.info.push(U('mercenary', 'cl_no_contracts', 'Для вас нет работёнки')); off(U('mercenary', 'contract_add', 'Добавить контракт'), 'заказы на других бойцов — ' + ONLINE); break;
      case 16: this._fishing(b, c, v, off); break;
      default: v.info.push(b.typeName ? `${b.typeName}: в оригинале здесь ничего не делали.` : '');
    }
    // задания постройки и «отдать» для текущих шагов
    for (const g of this.quests.giveOptions(c, b.id).filter(g => g.questId)) {
      add({ id: 'quest_give', arg: g.questId, label: `Отдать для «${g.title}»: ${g.what}`, enabled: g.enabled, reason: g.enabled ? null : 'Не хватает' });
    }
    const offers = this.quests.offers(c, b.id);
    if (offers.length) {
      v.quests = offers;
      for (const o of offers) {
        if (o.active) continue;
        add({ id: 'quest_take', arg: o.questId, label: `${U('quest_building', 'do_get_quest', 'Взять задание')}: «${o.title}» (${o.level}–${o.levelMax} ур.)`, enabled: !o.reason, reason: o.reason, quest: true });
      }
    }
    return v;
  }

  // ---------- 0 магазин ----------
  _shop(b, c, v, add) {
    if (!SHOPS[b.id]) { v.info.push('Прилавок пуст.'); return; }
    v.info.push(`${U('shop', 'you_have', 'У вас')}: ${c.money} 💰`);
    for (const it of this.econ.shopStock(b.id, c)) {
      const detail = it.detail ? ` (${it.detail})` : '', qty = it.qty > 1 ? ` ×${it.qty}` : '';
      add({ id: 'buy', arg: it.itemId, label: `${it.name}${qty}${detail} — ${it.reason || it.price + ' 💰'}`, enabled: it.enabled });
    }
  }

  // ---------- 1 ломбард ----------
  _pawn(b, c, v, add) {
    v.info.push(`У вас: ${c.money} 💰`);
    const list = this.econ.pawnList(c);
    if (!list.length) v.info.push('Рюкзак пуст — продать нечего.');
    for (const it of list) add({ id: 'sell', arg: it.itemId, label: `${U('lombard', 'sell_for', 'Продать за')} ${it.price} 💰: ${it.name}${it.qty > 1 ? ' ×' + it.qty : ''}`, enabled: it.price > 0 });
  }

  // ---------- 2 храм (altar.tmpl) ----------
  _temple(b, c, v, off) {
    v.info.push(`${U('altar', 'premium_desc', 'Благословение даёт:')} ${['premium_desc_drop', 'premium_desc_cure', 'premium_desc_death_item', 'premium_desc_timeout', 'premium_desc_bank'].map(k => U('altar', k)).filter(Boolean).join('; ')}.`);
    v.info.push(U('altar', 'premium_desc_cost1', ''));
    off(`${U('altar', 'do_you_whant', 'Хотите ли')} ${U('altar', 'to_donate', 'внести пожертвование')}?`, GOLD);
    off(`${U('altar', 'do_you_whant', 'Хотите ли')} ${U('altar', 'to_prey', 'помолиться')}?`, ONLINE);
    off(U('altar', 'propose_wedding_to', 'Свадьба'), 'нужен второй игрок — ' + ONLINE);
  }

  // ---------- 3 госпиталь (hospital.tmpl) ----------
  _hospital(b, c, v, add, off) {
    const cost = this.F.hospitalCost({ maxHp: c.maxHp, hp: c.hp, level: c.lvl }, true);
    add({ id: 'heal', label: c.hp >= c.maxHp ? 'Вы здоровы' : `${U('hospital', 'do_u_want', 'Хотите ли')} ${U('hospital', 'do_heal', 'подлечиться')}? ${U('hospital', 'heal_cost', 'Это стоит всего')} ${cost} 💰`,
      enabled: c.hp < c.maxHp && this.econ.canAfford(c, cost) });
    const fc = RULES.hospital.forgetPerksCost;
    add({ id: 'forget_perks', label: `${U('hospital', 'do_forget', 'Операция: амнезия умений')} — ${fc} 💰`, enabled: c.perks.length > 0 && c.money >= fc, reason: c.perks.length ? null : 'Умений нет' });
    off(U('hospital', 'do_delevel', 'Амнезия навыков'), GOLD);
    off(U('hospital', 'set_respawn', 'Возрождаться в этом госпитале'), GOLD);
    off(U('hospital', 'do_plastic', 'Сменить образ'), GOLD);
  }

  // ---------- 4 мастерская (workshop.tmpl) ----------
  // ⚠ Цена ремонта в коде сервера (php_game) — до сверки взята тестовая (data/test/params.js).
  _workshop(b, c, v, add, off) {
    v.info.push(`${U('workshop', 'repare_item', 'Починка вещей')} — ⚠ цена ремонта тестовая, до сверки с php_game.`);
    for (const r of this.repairList(c)) add({ id: 'repair', arg: r.key, label: `${U('workshop', 'repare', 'Починить')}: ${r.name} (${r.state}/${r.max}) — ${r.cost} 💰`, enabled: c.money >= r.cost });
    if (!this.repairList(c).length) v.info.push('Чинить нечего.');
    off(U('workshop', 'item_ad', 'Подгонка вещей'), GOLD);
    off(U('workshop', 'manufact', 'Производство'), 'рецепты (game.recipe_info) — перенос в 0.10');
  }

  repairList(c) {
    const T = TEST_BUILDING_PARAMS.repair;
    const rows = [];
    const add = (key, id, state) => { const it = CATALOG[id]; if (!it || !it.durability || state == null || state >= it.durability) return;
      rows.push({ key, name: it.name, state, max: it.durability, cost: Math.max(1, Math.ceil(it.cost * (1 - state / it.durability) * T.costShare)) }); };
    if (c.weapon) add('weapon', c.weapon, c.weaponState);
    if (c.left) add('left', c.left, c.leftState);
    for (const [slot, id] of Object.entries(c.wear || {})) add('wear:' + slot, id, c.wearState?.[slot]);
    return rows;
  }

  // ---------- 7 туннель / метро (portal.tmpl) ----------
  _portal(b, c, v, add) {
    const ways = PORTALS.filter(p => p.from === b.id && p.active);
    if (!ways.length) { v.info.push('Отсюда пути пока нет — за этим переходом место, которое ещё не перенесено.'); return; }
    v.info.push(U('portal', 'portal_list', 'Отсюда можно попасть в'));
    const low = c.lvl < RULES.buildings.portalMinLevel;
    if (low) v.info.push(U('portal', 'low_level'));
    for (const p of ways) {
      const t = BUILDINGS[p.to];
      add({ id: 'go', arg: p.to, label: `${t.name} [${t.x}:${t.y}] — ${p.cost} 💰`, enabled: !low && c.money >= p.cost, reason: low ? 'Мал уровень' : c.money < p.cost ? U('portal', 'no_money', 'Денег у вас нет') : null });
    }
  }

  portalGo(c, fromId, toId) {
    const p = PORTALS.find(x => x.from === fromId && x.to === Number(toId) && x.active);
    if (!p) throw new GameError('NO_WAY', 'Туда отсюда не пройти');
    if (c.lvl < RULES.buildings.portalMinLevel) throw new GameError('LEVEL_TOO_LOW', U('portal', 'low_level', 'Мал уровень'));
    this.econ.pay(c, p.cost);
    return BUILDINGS[p.to];
  }

  // ---------- 8 руины (ruin.tmpl, game.building_ruin) ----------
  // Простые руины (max_turns 0): войти → «А вот и обитатели!» → бой с группой популяции руины.
  // Многоэтажные (leveled_flag): несколько комнат (min..max_turns), в последней — босс (boss_id). ⚠ число комнат — по таблице, порядок — восстановлен.
  _ruin(b, c, v, add) {
    const r = RUINS[b.id];
    if (!r) { v.info.push('Развалины пусты.'); return; }
    const pop = MOB_POPS[r.popId];
    if (pop?.name) v.info.push(`Здесь водятся: ${pop.name}`);
    const run = c.ruin?.bId === b.id ? c.ruin : null;
    if (run) {
      v.info.push(`${U('ruin', 'youre_on_lvl', 'Вы находитесь на уровне:')} ${run.room} / ${run.rooms}`);
      if (r.bossId) v.info.push(U('ruin', 'prise_ok'));
      add({ id: 'ruin_go', label: `${U('ruin', 'do_go', 'дальше?')} — ${U('ruin', 'do_go_battle', 'В бой!')}` });
      add({ id: 'ruin_exit', label: U('ruin', 'do_exit', 'выйти?') });
    } else add({ id: 'ruin_enter', label: `${U('ruin', 'do_u_want', 'Хотите ли')} ${U('ruin', 'do_enter', 'войти?')}` });
  }

  // Состав боя в руине: группа из популяции руины (вес групп), число тварей — num_min..num_max, не больше max_mob_count.
  ruinMobs(r, boss) {
    if (boss && MONSTERS[r.bossId]) return [{ type: r.bossId }];
    const pop = MOB_POPS[r.popId];
    if (!pop?.groups.length) return [];
    const total = pop.groups.reduce((a, g) => a + g.weight, 0);
    let x = this.rng.next() * total, grp = null;
    for (const g of pop.groups) { x -= g.weight; if (x <= 0) { grp = MOB_GROUPS[g.groupId]; break; } }
    grp ||= MOB_GROUPS[pop.groups.at(-1).groupId];
    const out = [];
    for (const m of grp?.members || []) for (let k = this.rng.int(m.min, m.max); k > 0; k--) if (MONSTERS[m.mobId]) out.push({ type: m.mobId });
    return r.maxMobCount ? out.slice(0, r.maxMobCount) : out;
  }

  ruinEnter(c, b) {
    const r = RUINS[b.id];
    const rooms = r.leveled ? this.rng.int(Math.max(1, r.minTurns), Math.max(1, r.maxTurns)) + (r.bossId ? 1 : 0) : 1;
    c.ruin = { bId: b.id, room: 1, rooms };
    return this.ruinFight(c, b);
  }

  ruinFight(c, b) {
    const r = RUINS[b.id], run = c.ruin;
    const desc = RUIN_DESC[r.turnsDescId]?.length ? RUIN_DESC[r.turnsDescId][this.rng.int(0, RUIN_DESC[r.turnsDescId].length - 1)] : null;
    const mobs = this.ruinMobs(r, !!r.bossId && r.leveled && run.room === run.rooms);
    if (!mobs.length) { c.ruin = null; return { message: U('ruin', 'ruin_enter_fail', 'Тут пусто') }; }
    return { message: `${desc ? desc + '. ' : ''}${U('ruin', 'youre_entered', 'Вы аккуратно заходите в развалины')}… ${U('ruin', 'ruin_enter_ok', 'А вот и обитатели!')}`, combat: { kind: 'ruin', bId: b.id, mobs } };
  }

  // Итог боя в руине: победа в последней комнате — руина зачищена (шаги заданий 9 и 29), добыча game.ruin_drop_item.
  ruinAfterFight(c, result, maxMobLevel) {
    const run = c.ruin;
    if (!run) return [];
    if (result !== 'win') { c.ruin = null; return []; }
    if (run.room < run.rooms) { run.room++; return [{ type: 'ruinRoom', bId: run.bId, room: run.room, rooms: run.rooms }]; }
    c.ruin = null;
    const items = [];
    for (const d of RUIN_DROPS[run.bId] || []) {
      if (!this.F.rollDrop(d.itemId, d.p)) continue;
      const n = this.F.dropCount([d.min || 1, d.max || 1]);
      this.inv.addToBag(c, d.itemId, n);
      items.push({ id: d.itemId, name: CATALOG[d.itemId]?.name || String(d.itemId), amount: n });
    }
    return [{ type: 'ruinCleared', bId: run.bId, items }, ...this.quests.check(c, { ruinWin: { bId: run.bId, level: maxMobLevel } })];
  }

  // ---------- 9 Штаб (cityhall.tmpl): хранилище, рассказы ----------
  _hq(b, c, v, add, off) {
    v.info.push(U('cityhall', 'hi_brother', 'Привет, брат! Чем мы можем помочь тебе?'));
    add({ id: 'bank', label: U('cityhall', 'use_bank', 'Воспользоваться хранилищем') });
    if (c.factionId !== RULES.factions.newbieFactionId) off(U('cityhall', 'make_band', 'Основать банду'), 'банды — ' + ONLINE);
    add({ id: 'lore_history', label: 'Что тут было? (предыстория)' });
    add({ id: 'lore_families', label: 'Расспросить о Семьях' });
    const perks = (PERK_BUILDINGS[b.id] || []).map(id => PERKS[id]).filter(Boolean);
    if (perks.length) v.info.push(`Здесь учат умениям (${perks.length}): изучение — в 0.10.`);
  }

  bankView(b, c, message) {
    const v = this.view(b.id, c, message);
    v.actions = [];
    const places = c.bankPlaces || 0, used = Object.keys(c.storage || {}).length;
    v.info = [`Хранилище: занято ${used} из ${places} мест.`];
    const next = BANK_PLACE_COST.find(p => p.place === places);
    if (next) v.actions.push({ id: 'bank_buy', label: `Купить ещё место — ${next.coin ? next.coin + ' 💰' : next.gold + ' респ.'}`, enabled: !!next.coin && c.money >= next.coin, reason: next.coin ? null : GOLD });
    for (const x of this.inv.bagList(c)) v.actions.push({ id: 'bank_put', arg: x.item.id, label: `Положить: ${x.item.name}${x.n > 1 ? ' ×' + x.n : ''}`, enabled: !!c.storage?.[x.item.id] || used < places, reason: used < places ? null : 'Нет мест' });
    for (const [id, s] of Object.entries(c.storage || {})) v.actions.push({ id: 'bank_take', arg: id, label: `Забрать: ${CATALOG[id]?.name || id}${s.n > 1 ? ' ×' + s.n : ''}` });
    v.actions.push({ id: 'back', label: '← Назад' });
    return v;
  }

  // ---------- 10 аукцион (auct.tmpl) ----------
  _auction(b, c, v, add, off) {
    v.info.push(U('auct', 'auct_desc', 'Здесь вы можете купить и продать всё что угодно!'));
    if (c.lvl < RULES.buildings.auctionMinLevel) { v.info.push(U('auct', 'not_enough_level', 'Аукцион доступен с 10 уровня.')); return; }
    const lots = c.auctLots || [];
    v.info.push(`${U('auct', 'auct_lots_placed', 'Выставлено')} ${lots.length}. Покупатели — другие бойцы: торговля между игроками ${ONLINE}.`);
    for (const x of this.inv.bagList(c)) add({ id: 'auct_place', arg: x.item.id, label: `${U('auct', 'auct_place_lot', 'Выставить лот')}: ${x.item.name} (цена магазина ${x.item.cost} 💰)` });
    for (const [i, l] of lots.entries()) add({ id: 'auct_cancel', arg: i, label: `${U('auct', 'auct_my_lots', 'Мои лоты')}: снять ${CATALOG[l.itemId]?.name} ×${l.n}` });
    off(U('auct', 'auct_buy_lots', 'Прибарахлиться'), ONLINE);
  }

  // ---------- 16 рыбалка (game.building_fishing) ----------
  _fishing(b, c, v, off) {
    const f = FISHING[b.id];
    if (f) v.info.push(`Место для рыбалки: уровень ${f.level}, активность рыбы ${f.activity}, рыба — ${MONSTERS[f.mobId]?.name || 'мелочь'}.`);
    off('Забросить удочку', 'правила рыбалки в коде сервера (php_game) — перенос после сверки');
  }

  // ---------- действия ----------
  action(id, c, action, arg) {
    const b = this.def(id);
    const events = [];
    let message, combat = null, moveTo = null;
    if (action === 'buy' && b.type === 0) {
      const r = this.econ.buy(c, b.id, arg);
      this.chars.recalc(c);
      message = `${U('shop', 'status_ok', 'Куплено')}: ${r.item.name}${r.qty > 1 ? ' ×' + r.qty : ''} за ${r.price} 💰`;
      events.push({ type: 'purchase', itemId: Number(arg), price: r.price, qty: r.qty });
    } else if (action === 'sell' && b.type === 1) {
      const r = this.econ.sell(c, Number(arg));
      message = `Продано: ${r.item.name}${r.qty > 1 ? ' ×' + r.qty : ''} — +${r.price} 💰`;
      events.push({ type: 'sale', itemId: Number(arg), price: r.price, qty: r.qty });
    } else if (action === 'heal' && b.type === 3) {
      if (c.hp >= c.maxHp) throw new GameError('FULL_HP', 'Вы здоровы');
      const cost = this.F.hospitalCost({ maxHp: c.maxHp, hp: c.hp, level: c.lvl });
      this.econ.pay(c, cost);
      const healed = this.chars.heal(c, c.maxHp - c.hp);
      events.push({ type: 'heal', unitId: 'player', amount: healed });
      message = `${U('hospital', 'you_cured', 'Вы вылечены!')} (+${healed} ❤, ${cost} 💰)`;
    } else if (action === 'forget_perks' && b.type === 3) {
      if (!c.perks.length) throw new GameError('NO_PERKS', 'Умений нет');
      this.econ.pay(c, RULES.hospital.forgetPerksCost);
      c.perks = []; c.perkState = {};
      this.chars.recalc(c);
      message = 'Операция прошла успешно: умения забыты.';
    } else if (action === 'repair' && b.type === 4) {
      const r = this.repairList(c).find(x => x.key === arg);
      if (!r) throw new GameError('NOTHING_TO_REPAIR', 'Чинить нечего');
      this.econ.pay(c, r.cost);
      if (arg === 'weapon') c.weaponState = r.max; else if (arg === 'left') c.leftState = r.max; else c.wearState[arg.split(':')[1]] = r.max;
      message = U('workshop', 'action_rep_ok', 'Починено.');
    } else if (action === 'go' && b.type === 7) {
      const t = this.portalGo(c, b.id, arg);
      moveTo = t;
      message = `${U('portal', 'go_ok', 'Вы отправились')} ${U('portal', 'to_travel', 'в путь')}: ${t.name}`;
    } else if (action === 'ruin_enter' && b.type === 8) {
      if (c.hp <= 0) throw new GameError('KO', 'Вы без сознания');
      const r = this.ruinEnter(c, b); message = r.message; combat = r.combat;
    } else if (action === 'ruin_go' && b.type === 8 && c.ruin?.bId === b.id) {
      if (c.hp <= 0) throw new GameError('KO', 'Вы без сознания');
      const r = this.ruinFight(c, b); message = r.message; combat = r.combat;
    } else if (action === 'ruin_exit' && b.type === 8) {
      c.ruin = null; message = 'Вы выбрались из развалин.';
    } else if (action === 'bank' && b.type === 9) {
      return { view: this.bankView(b, c), events };
    } else if (action === 'bank_buy' && b.type === 9) {
      const next = BANK_PLACE_COST.find(p => p.place === (c.bankPlaces || 0));
      if (!next?.coin) throw new GameError('NO_PLACE', GOLD);
      this.econ.pay(c, next.coin);
      c.bankPlaces = (c.bankPlaces || 0) + 1;
      return { view: this.bankView(b, c, 'Место куплено.'), events };
    } else if (action === 'bank_put' && b.type === 9) {
      const id = Number(arg), n = c.bag[id] || 0;
      c.storage ||= {};
      if (!n) throw new GameError('NO_ITEM', 'Нет такой вещи');
      if (!c.storage[id] && Object.keys(c.storage).length >= (c.bankPlaces || 0)) throw new GameError('NO_PLACE', 'Нет свободных мест');
      const state = c.bagState?.[id];
      this.inv.takeFromBag(c, id, n);
      c.storage[id] = { n: (c.storage[id]?.n || 0) + n, state: state ?? c.storage[id]?.state ?? null };
      this.chars.recalc(c);
      return { view: this.bankView(b, c, 'Положено в хранилище.'), events };
    } else if (action === 'bank_take' && b.type === 9) {
      const s = c.storage?.[arg];
      if (!s) throw new GameError('NO_ITEM', 'Нет такой вещи');
      this.inv.addToBag(c, Number(arg), s.n, s.state);
      delete c.storage[arg];
      this.chars.recalc(c);
      return { view: this.bankView(b, c, 'Забрано из хранилища.'), events };
    } else if (action === 'back') {
      message = '';
    } else if (action === 'auct_place' && b.type === 10) {
      if (c.lvl < RULES.buildings.auctionMinLevel) throw new GameError('LEVEL_TOO_LOW', U('auct', 'not_enough_level'));
      const id = Number(arg), n = c.bag[id] || 0;
      if (!n) throw new GameError('NO_ITEM', 'Нет такой вещи');
      const state = c.bagState?.[id] ?? null;
      this.inv.takeFromBag(c, id, n);
      (c.auctLots ||= []).push({ itemId: id, n, state, cost: CATALOG[id]?.cost || 0, at: this.now() });
      message = U('auct', 'new_lot_ok', 'Лот выставлен.');
    } else if (action === 'auct_cancel' && b.type === 10) {
      const l = (c.auctLots || [])[Number(arg)];
      if (!l) throw new GameError('NO_LOT', 'Нет такого лота');
      c.auctLots.splice(Number(arg), 1);
      this.inv.addToBag(c, l.itemId, l.n, l.state);
      message = 'Лот снят, вещь вернулась в рюкзак.';
    } else if (action === 'quest_take') {
      events.push(...this.quests.take(c, Number(arg)));
      message = this._lastDialog(events);
    } else if (action === 'quest_give') {
      events.push(...this.quests.give(c, Number(arg), b.id));
      message = this._lastDialog(events);
    } else if (b.type === 9 && action === 'lore_history') {
      message = PREHISTORY.text;
    } else if (b.type === 9 && action === 'lore_families') {
      const v = this.view(id, c, '«Семей в Городе четыре, да ещё Полиция. О ком рассказать?»');
      v.actions = FAMILIES.map(f => ({ id: 'lore_family', arg: f.factionId, label: f.name, color: f.color, enabled: true }));
      return { view: v, events };
    } else if (b.type === 9 && action === 'lore_family') {
      const f = familyById(Number(arg));
      if (!f || !FAMILIES.includes(f)) throw new GameError('BAD_ACTION', 'Нет такой Семьи');
      message = `${f.name}. ${f.text}${f.bonus ? ` (бонус: ${f.bonus})` : ''}`;
    } else throw new GameError('BAD_ACTION', 'Неизвестное действие');
    return { view: this.view(id, c, message), events, combat, moveTo };
  }

  _lastDialog(events) {
    const d = events.filter(e => e.type === 'questStep' && (e.text || e.title)).at(-1);
    return d ? `${d.title ? d.title + '\n' : ''}${d.text || ''}` : '';
  }
}
