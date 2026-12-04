import { BUILDINGS, SHOPS, FAMILIES, familyById, PREHISTORY, RULES, CATALOG, MAP, MONSTERS, MOB_POPS, MOB_GROUPS, RUINS, RUIN_DESC, RUIN_DROPS,
  PORTALS, FISHING, PERK_BUILDINGS, PERKS, UI_TEXTS, BANK_PLACE_COST } from '../../data/registry.js';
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
  constructor({ formulas, characters, economy, inventory, quests, perks = null, ruins = null, fishing = null, rng, now = () => Date.now() }) {
    Object.assign(this, { F: formulas, chars: characters, econ: economy, inv: inventory, quests, perks, ruins, fishing, rng, now });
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
    // умения, которым учат здесь (perk_building.tmpl)
    const taught = (PERK_BUILDINGS[b.id]?.perks || []).map(id => PERKS[id]).filter(Boolean);
    if (taught.length && this.perks) {
      v.perks = taught.map(p => this.perks.info(c, p));
      for (const p of v.perks) if (!p.learned) add({ id: 'perk_learn', arg: p.perkId, label: `${U('perk_building', 'perk_to_learn', 'Выучить умение')}: «${p.name}»`, enabled: p.canLearn,
        reason: p.canLearn ? null : p.requirements.filter(r => !r.ok).map(r => r.text).join(', ') });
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
    // витрина для интерфейса (картинка, название, цена за штуку, категория, стопка/штучно); покупка — действие buy с arg «item_id:кол-во»
    v.shop = { money: c.money, items: this.econ.shopStock(b.id, c).map(it => ({ itemId: it.itemId, name: it.name, detail: it.detail, kind: it.kind, category: it.category, unitPrice: it.unitPrice,
      minLevel: it.minLevel, weight: it.weight, stack: it.stack, enabled: it.enabled, reason: it.reason, costType: it.costType })) };
  }

  // ---------- 1 ломбард ----------
  _pawn(b, c, v, add) {
    v.info.push(`У вас: ${c.money} 💰`);
    const list = this.econ.pawnList(c);
    if (!list.length) v.info.push('Рюкзак пуст — продать нечего.');
    v.pawn = { money: c.money, items: list.map(it => ({ itemId: it.itemId, name: it.name, kind: it.kind, category: it.category, n: it.n, unitPrice: it.unitPrice, state: it.state, enabled: it.unitPrice > 0 })) };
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
  // Ремонт — php_game RepairCalculator::normal: (макс − прочность) × цена × 1.2 / макс; с рейтинга 1000 — скидка
  // 1 − 0.05·(рейтинг/1000)^0.8 (не меньше 0.5). Редкой вещи (is_rar) — ещё монеты заданий 1 + цена/25001.
  _workshop(b, c, v, add, off) {
    v.info.push(U('workshop', 'repare_item', 'Починка вещей'));
    const list = this.repairList(c);
    for (const r of list) add({ id: 'repair', arg: r.key, label: `${U('workshop', 'repare', 'Починить')}: ${r.name} (${r.state}/${r.max}) — ${r.cost} 💰${r.quest ? ` + ${r.quest} монет заданий` : ''}${r.discount < 1 ? ` (${U('workshop', 'discount', 'скидка')} ${Math.round((1 - r.discount) * 100)}%)` : ''}`,
      enabled: c.money >= r.cost && (c.questCoins || 0) >= r.quest });
    if (!list.length) v.info.push('Чинить нечего.');
    off(U('workshop', 'item_ad', 'Подгонка вещей'), GOLD);
    off(U('workshop', 'manufact', 'Производство'), 'рецепты (game.recipe_info) — следующий этап');
  }

  repairCost(c, it, state) {
    const R = RULES.repair, max = it.durability;
    let cost = (max - state) * it.cost * R.multiplier / max;
    let discount = 1;
    if ((c.rating || 0) >= R.ratingDiscountFrom) discount = Math.max(R.ratingDiscountMinimum, 1 - R.ratingDiscountCoefficient * ((c.rating / R.ratingDiscountFrom) ** R.ratingDiscountPower));
    return { cost: Math.trunc(cost * discount), quest: (it.isRare & 1) === 1 ? Math.trunc(1 + it.cost / R.rareDivisor) : 0, discount };
  }

  repairList(c) {
    const rows = [];
    const add = (key, id, state) => { const it = CATALOG[id]; if (!it || !it.durability || state == null || state >= it.durability || it.heap) return;
      rows.push({ key, name: it.name, state, max: it.durability, ...this.repairCost(c, it, state) }); };
    if (c.weapon) add('weapon', c.weapon, c.weaponState);
    if (c.left) add('left', c.left, c.leftState);
    for (const [slot, id] of Object.entries(c.wear || {})) add('wear:' + slot, id, c.wearState?.[slot]);
    for (const [id, n] of Object.entries(c.bag || {})) if (n === 1) add('bag:' + id, Number(id), c.bagState?.[id]);
    return rows;
  }

  // ---------- 7 туннель / метро (portal.tmpl) ----------
  _portal(b, c, v, add) {
    const ways = PORTALS.filter(p => p.from === b.id && p.active);
    // portal.tmpl:34-71 -- пока идёт задержка после прибытия, вместо списка путей отсчёт
    const wait = this.portalWait(c);
    if (wait > 0) { v.info.push(`${U('portal', 'move_wait', 'Можно продолжить движение через')} ${wait} с`); v.portalWait = wait; return; }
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
    if (this.portalWait(c) > 0) throw new GameError('MOVE_WAIT', `${U('portal', 'move_wait', 'Можно продолжить движение через')} ${this.portalWait(c)} с`);
    // плата за проход клану-владельцу клетки (move_price) -- в Local кланов нет, она 0; цена маршрута -- cost
    this.econ.pay(c, p.cost);
    const t = BUILDINGS[p.to];
    c.moveUntil = this.now() + Math.round(this.portalSeconds(t) * 1000);
    return t;
  }

  /** com_map_action.pm:110-119: (move_cost клетки назначения · 0.5 + 1) · 0.3 секунды. Энергия не тратится (решение владельца в php_game). */
  portalSeconds(t) {
    const cell = MAP[`${t.x}:${t.y}`], R = RULES.portal;
    return ((cell?.moveCost || 0) * R.moveTimeCoeff + 1) * R.mapTimeoutCoeff;
  }

  portalWait(c) {
    return Math.max(0, Math.ceil(((c.moveUntil || 0) - this.now()) / 1000));
  }

  // ---------- 8 руины (ruin.tmpl, game.building_ruin) — RuinSystem ----------
  _ruin(b, c, v, add) {
    const sc = this.ruins.screen(c, b.id);
    if (!sc) { v.info.push('Развалины пусты.'); return; }
    v.ruin = sc;
    if (sc.population) v.info.push(`Здесь водятся: ${sc.population}`);
    if (sc.leveled) v.info.push(`${U('ruin', 'ruin_max_lvl', 'Максимальный уровень развалин:')} ${sc.maxLevel}`);
    if (sc.inside) {
      v.info.push(`${U('ruin', 'youre_on_lvl', 'Вы находитесь на уровне:')} ${sc.level}`);
      if (sc.room) v.text = sc.room;
      v.info.push(sc.prize ? U('ruin', 'prise_ok') : U('ruin', 'prise_fail', 'Награды за прохождение не будет: вы слишком опытны для этих развалин.'));
      for (const t of sc.transitions) {
        if (t.kind === 'exit') add({ id: 'ruin_exit', label: `🚪 ${t.text} — ${U('ruin', 'do_exit', 'выйти?')}` });
        else add({ id: 'ruin_go', arg: t.ordinal, label: `➡ ${t.text} — ${U('ruin', 'do_go', 'дальше?')}` });
      }
    } else if (c.ruin && c.ruin.bId !== b.id) {
      v.info.push('Сначала закончите прохождение других развалин.');
    } else add({ id: 'ruin_enter', label: `${U('ruin', 'do_u_want', 'Хотите ли')} ${U('ruin', 'do_enter', 'войти?')}` });
  }

  ruinAfterFight(c, result, maxLevel = 0) {
    const r = this.ruins.afterFight(c, result);
    if (!r) return [];
    if (r.cleared) return [{ type: 'ruinCleared', bId: r.bId, items: r.items, boss: !!r.boss, prize: r.prize ?? true }, ...this.quests.check(c, { ruinWin: { bId: r.bId, level: maxLevel } })];
    if (r.level) return [{ type: 'ruinRoom', level: r.level }];
    return [];
  }

  // ---------- 9 Штаб (cityhall.tmpl): хранилище, рассказы ----------
  _hq(b, c, v, add, off) {
    v.info.push(U('cityhall', 'hi_brother', 'Привет, брат! Чем мы можем помочь тебе?'));
    add({ id: 'bank', label: U('cityhall', 'use_bank', 'Воспользоваться хранилищем') });
    if (c.factionId !== RULES.factions.newbieFactionId) off(U('cityhall', 'make_band', 'Основать банду'), 'банды — ' + ONLINE);
    add({ id: 'lore_history', label: 'Что тут было? (предыстория)' });
    add({ id: 'lore_families', label: 'Расспросить о Семьях' });
  }

  bankView(b, c, message) {
    const v = this.view(b.id, c, message);
    v.actions = [];
    const B = RULES.bank, bought = c.bankPlaces || 0, places = B.defaultSize + bought * B.slotsPerPurchase;   // BankPlaceRules: 10 + 2 за аренду
    const used = Object.keys(c.storage || {}).length;
    v.info = [`Хранилище: занято ${used} из ${places} мест.`];
    const next = bought < B.maxPurchases ? BANK_PLACE_COST.find(p => p.place === bought) : null;
    if (next) v.actions.push({ id: 'bank_buy', label: `Купить ещё место — ${next.coin ? next.coin + ' фер.' : next.gold + ' респ.'}`, enabled: !!next.coin && c.money >= next.coin, reason: next.coin ? null : GOLD });
    for (const x of this.inv.bagList(c)) v.actions.push({ id: 'bank_put', arg: x.item.id, label: `Положить: ${x.item.name}${x.n > 1 ? ' ×' + x.n : ''}`, enabled: !!c.storage?.[x.item.id] || used < places, reason: used < places ? null : 'Нет мест' });
    // 0.15.3: у «Забрать» не было enabled — кнопка рисовалась неактивной, вещи нельзя было вернуть
    for (const [id, s] of Object.entries(c.storage || {})) {
      const fit = this.inv.canFit(c, Number(id), s.n);
      v.actions.push({ id: 'bank_take', arg: id, label: `Забрать: ${CATALOG[id]?.name || id}${s.n > 1 ? ' ×' + s.n : ''}`, enabled: fit, reason: fit ? null : 'Нет места в сумке' });
    }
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
    const f = this.fishing.view(c, b.id), add = (a) => v.actions.push({ enabled: true, ...a });
    v.fishing = f;
    v.info.push(`Место для рыбалки: уровень ${f.level}, рыба — ${f.fish || 'мелочь'}.`);
    if (f.last) v.info.push(f.last);
    if (f.state === 0) { add({ id: 'fish_start', label: '🎣 Забросить удочку', enabled: !!f.rod, reason: f.rod ? null : 'нужна удочка в руках и наживка' }); return; }
    if (f.state === 1) [1, 2, 3].forEach(k => add({ id: 'fish_range', arg: k, label: `Дальность заброса: ${['близко', 'средне', 'далеко'][k - 1]}` }));
    if (f.state === 2) [1, 2, 3].forEach(k => add({ id: 'fish_tease', arg: k, label: `Приманка: ${['у дна', 'в толще', 'у поверхности'][k - 1]}` }));
    if (f.state === 3) v.info.push(`Ждём поклёвки… (~${f.waitSeconds} с)`);
    if (f.state === 4) { add({ id: 'fish_jerk', label: '⚡ Дёрнуть' }); add({ id: 'fish_reel', label: `🌀 Подтянуть (до рыбы ${f.distance})` }); add({ id: 'fish_release', label: 'Отпустить' }); }
    add({ id: 'fish_cancel', label: '✖ Прекратить рыбалку' });
  }

  // ---------- действия ----------
  action(id, c, action, arg) {
    const b = this.def(id);
    const events = [];
    let message, combat = null, moveTo = null;
    if (action === 'perk_learn') {
      const r = this.perks.learn(c, b.id, Number(arg));
      message = `${U('perk_building', 'perk_learn_ok', 'Умение успешно выучено!')} «${r.name}»`;
      events.push({ type: 'perkLearned', perkId: r.perkId, name: r.name });
    } else if (action === 'buy' && b.type === 0) {
      const [itemId, n] = String(arg).split(':');
      const r = this.econ.buy(c, b.id, Number(itemId), n === undefined ? 1 : Number(n));
      this.chars.recalc(c);
      message = `${U('shop', 'status_ok', 'Куплено')}: ${r.item.name}${r.qty > 1 ? ' ×' + r.qty : ''} за ${r.price} 💰`;
      events.push({ type: 'purchase', itemId: Number(arg), price: r.price, qty: r.qty });
    } else if (action === 'sell' && b.type === 1) {
      const [itemId, n] = String(arg).split(':');
      const r = this.econ.sell(c, Number(itemId), n === undefined ? null : Number(n));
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
      if ((c.questCoins || 0) < r.quest) throw new GameError('NOT_ENOUGH_QUEST_COINS', 'Не хватает монет заданий');
      this.econ.pay(c, r.cost);
      c.questCoins = (c.questCoins || 0) - r.quest;
      const [k, x] = arg.split(':');
      if (k === 'weapon') c.weaponState = r.max; else if (k === 'left') c.leftState = r.max; else if (k === 'bag') c.bagState[x] = r.max; else c.wearState[x] = r.max;
      message = U('workshop', 'action_rep_ok', 'Починено.');
    } else if (action === 'go' && b.type === 7) {
      const t = this.portalGo(c, b.id, arg);
      moveTo = t;
      message = `${U('portal', 'go_ok', 'Вы отправились')} ${U('portal', 'to_travel', 'в путь')}: ${t.name}`;
    } else if ((action === 'ruin_enter' || action === 'ruin_go') && b.type === 8) {
      if (c.hp <= 0) throw new GameError('KO', 'Вы без сознания');
      const r = action === 'ruin_enter' ? this.ruins.enter(c, b.id) : (c.ruin?.bId === b.id ? this.ruins.go(c, arg) : (() => { throw new GameError('NOT_IN_RUIN', 'Вы не в этих развалинах'); })());
      if (!r.mobs.length) { if (c.ruin?.simple || action === 'ruin_enter' && !c.ruin?.level) c.ruin = null; else if (c.ruin) c.ruin.inside = true; message = U('ruin', 'ruin_enter_fail', 'Но тут пусто, вероятно сейчас все убежали.'); }
      else { message = `${U('ruin', 'youre_entered', 'Вы аккуратно заходите в развалины')}… ${U('ruin', 'ruin_enter_ok', 'А вот и обитатели!')}`; combat = { kind: 'ruin', bId: b.id, mobs: r.mobs }; }
    } else if (action === 'ruin_exit' && b.type === 8) {
      this.ruins.exit(c); message = 'Вы выбрались из развалин.';
    } else if (action.startsWith('fish_') && b.type === 16) {
      const act = action.slice(5);
      if (act === 'start') message = this.fishing.start(c, b.id);
      else { const r = this.fishing.action(c, b.id, act, arg); message = r.message; events.push(...(r.events || [])); if (r.caught) events.push({ type: 'fishCaught', items: r.caught }); }
    } else if (action === 'bank' && b.type === 9) {
      return { view: this.bankView(b, c), events };
    } else if (action === 'bank_buy' && b.type === 9) {
      const bought = c.bankPlaces || 0;
      const next = bought < RULES.bank.maxPurchases ? BANK_PLACE_COST.find(p => p.place === bought) : null;
      if (!next?.coin) throw new GameError('NO_PLACE', next ? GOLD : 'Больше мест не арендовать');
      this.econ.pay(c, next.coin);
      c.bankPlaces = (c.bankPlaces || 0) + 1;
      return { view: this.bankView(b, c, 'Место куплено.'), events };
    } else if (action === 'bank_put' && b.type === 9) {
      const id = Number(arg), n = c.bag[id] || 0;
      c.storage ||= {};
      if (!n) throw new GameError('NO_ITEM', 'Нет такой вещи');
      if (!c.storage[id] && Object.keys(c.storage).length >= RULES.bank.defaultSize + (c.bankPlaces || 0) * RULES.bank.slotsPerPurchase) throw new GameError('NO_PLACE', 'Нет свободных мест');
      const state = c.bagState?.[id];
      this.inv.takeFromBag(c, id, n);
      c.storage[id] = { n: (c.storage[id]?.n || 0) + n, state: state ?? c.storage[id]?.state ?? null };
      this.chars.recalc(c);
      return { view: this.bankView(b, c, 'Положено в хранилище.'), events };
    } else if (action === 'bank_take' && b.type === 9) {
      const s = c.storage?.[arg];
      if (!s) throw new GameError('NO_ITEM', 'Нет такой вещи');
      this.inv.assertFit(c, Number(arg), s.n);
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
      this.inv.assertFit(c, l.itemId, l.n);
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
