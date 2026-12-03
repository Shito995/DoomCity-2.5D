import { CATALOG, FIST_ID, RULES } from '../../data/registry.js';
import { GameError } from '../errors.js';

// Инвентарь и экипировка по модели оригинала (item_id из game.item, слоты из game.slot):
//   c.weapon      — правая рука (слот 301) или обе руки (310); null — кулак (24);
//   c.left        — левая рука (слот 300: бутылки, метательное, щиты…);
//   c.wear        — одежда/броня { slot_id: item_id } (1 голова, 3 броник, 4 брюки, 5 обувь, 6 перчатки…);
//   c.bag         — рюкзак { item_id: количество } (патроны, бутылки, трофеи, снятые вещи);
//   c.clip/c.clipAmmo — сколько и каких патронов заряжено в оружие;
//   c.weaponState, c.wearState { slot: прочность }, c.bagState { item_id: прочность } — износ (count_use).
// Предметы в руках, которые идут кучей (heap: бутылки, камни), берутся из стопки в рюкзаке.
// Только операции с предметами, без расчёта цен и шансов.
const R = RULES.combat;

export class InventorySystem {
  item(id) { return CATALOG[id] || null; }
  weaponOf(c) { return CATALOG[c.weapon] || CATALOG[FIST_ID]; }
  leftOf(c) { return c.left ? CATALOG[c.left] || null : null; }
  clipMax(w) { return w.needAmmoType ? w.needAmmoNum || 0 : 0; }
  ammoItemsFor(w) { return w.needAmmoType ? Object.values(CATALOG).filter(i => i.kind === 'ammo' && i.ammoType === w.needAmmoType) : []; }
  ammoItemFor(w) { return this.ammoItemsFor(w)[0] || null; }
  ammoCount(c, w = this.weaponOf(c)) { return this.ammoItemsFor(w).reduce((s, a) => s + (c.bag[a.id] || 0), 0); }
  armorItems(c) { return Object.values(c.wear || {}).map(id => CATALOG[id]).filter(Boolean); }

  // Всё надетое (одежда + руки) — как EquipmentCalculator: броня = сумма def всех надетых вещей.
  equipped(c) {
    const list = Object.entries(c.wear || {}).map(([slot, id]) => ({ slot: Number(slot), item: CATALOG[id] })).filter(x => x.item);
    if (c.weapon && CATALOG[c.weapon]) list.push({ slot: CATALOG[c.weapon].slot, item: CATALOG[c.weapon] });
    if (c.left && CATALOG[c.left]) list.push({ slot: 300, item: CATALOG[c.left] });
    return list;
  }
  // Действующие вещи: вещь выше уровня (если уровень > 10) или чужой Семьи не работает.
  validEquipped(c, level = c.lvl) {
    return this.equipped(c).filter(({ item }) => !((item.minLevel > level && level > 10) || (item.factionId > 0 && item.factionId !== c.factionId)) && !item.ammoType);
  }
  equipment(c, level = c.lvl) {
    const valid = this.validEquipped(c, level);
    let armor = 0, armorLevel = 0, armorCount = 0, weaponLevel = 0, weight = 0;
    const bonusIds = [];
    for (const { slot, item } of valid) {
      armor += item.def || 0;
      if (item.bonusDef) bonusIds.push(item.bonusDef);
      if (item.bonusRating) bonusIds.push(item.bonusRating);
      if ([1, 3, 4, 5, 6, 300, 333].includes(slot)) { armorLevel += item.minLevel || 0; armorCount++; }
      if ([301, 310, 333].includes(slot)) weaponLevel = item.minLevel || 0;
    }
    for (const { item } of this.equipped(c)) weight += item.weight || 0;
    for (const [id, n] of Object.entries(c.bag)) weight += (CATALOG[id]?.weight || 0) * n;
    return { armor: Math.trunc(armor), armorLevel: armorCount ? Math.trunc(armorLevel / armorCount) : 0, weaponLevel, weight: Math.trunc(weight), bonusIds };
  }
  armorBase(c) { return this.equipment(c).armor; }

  drinks(c) {
    return Object.entries(c.bag).map(([id, n]) => ({ item: CATALOG[id], n })).filter(x => x.item?.kind === 'drink' && x.n > 0).sort((a, b) => b.item.dam - a.item.dam);
  }
  drinkCount(c) { return this.drinks(c).reduce((s, x) => s + x.n, 0); }
  bagList(c) { return Object.entries(c.bag).filter(([, n]) => n > 0).map(([id, n]) => ({ item: CATALOG[id], n, state: c.bagState?.[id] })).filter(x => x.item); }
  // Вещи, которые можно взять в руки в бою (слот руки и есть атака).
  handCandidates(c) {
    return this.bagList(c).filter(({ item }) => R.handSlots.includes(item.slot) && item.attacks.length && item.id !== c.weapon && item.id !== c.left);
  }

  owns(c, item) {
    if (item.kind === 'weapon') return c.weapon === item.id || c.left === item.id;
    if (item.kind === 'armor') return c.wear[item.slot] === item.id;
    return false;
  }

  addToBag(c, id, n = 1, state = null) {
    c.bag[id] = (c.bag[id] || 0) + n;
    const it = CATALOG[id];
    if (it && !it.heap) { c.bagState ||= {}; c.bagState[id] = state ?? c.bagState[id] ?? it.durability; }
  }
  takeFromBag(c, id, n = 1) {
    if ((c.bag[id] || 0) < n) throw new GameError('NO_ITEM', 'Нет такого предмета');
    c.bag[id] -= n;
    if (!c.bag[id]) { delete c.bag[id]; if (c.bagState) delete c.bagState[id]; if (c.left === Number(id)) c.left = null; if (c.weapon === Number(id) && CATALOG[id]?.heap) c.weapon = null; }
  }

  // Положить вещь в руку или надеть. Снятое уходит в рюкзак (со своей прочностью).
  _toHand(c, item, state) {
    if (item.slot === 300) {
      if (c.weapon && CATALOG[c.weapon]?.slot === 310) this._unequipMain(c);
      if (c.left && !CATALOG[c.left]?.heap) this.addToBag(c, c.left, 1, c.leftState);
      c.left = item.id; c.leftState = item.heap ? null : state;
    } else {
      this._unequipMain(c);
      if (item.slot === 310 && c.left) { if (!CATALOG[c.left]?.heap) this.addToBag(c, c.left, 1, c.leftState); c.left = null; }
      c.weapon = item.id; c.weaponState = item.heap ? null : state; c.clip = 0; c.clipAmmo = null;
    }
  }
  _unequipMain(c) {
    if (!c.weapon) return;
    this._unloadClip(c);
    if (!CATALOG[c.weapon]?.heap) this.addToBag(c, c.weapon, 1, c.weaponState);
    c.weapon = null; c.weaponState = null;
  }

  give(c, item, n = 1, state = item.durability) {
    if (item.kind === 'weapon' && !item.heap) this._toHand(c, item, state);
    else if (item.kind === 'armor') {
      if (c.wear[item.slot]) this.addToBag(c, c.wear[item.slot], 1, c.wearState?.[item.slot]);
      c.wear[item.slot] = item.id; c.wearState ||= {}; c.wearState[item.slot] = state;
    } else this.addToBag(c, item.id, n, state);
  }

  // Надеть / взять в руку вещь из рюкзака.
  equipFromBag(c, id) {
    const item = CATALOG[id];
    if (!item || !(item.kind === 'armor' || (R.handSlots.includes(item.slot) && item.attacks.length))) throw new GameError('CANT_EQUIP', 'Это не надеть');
    if (!c.bag[id]) throw new GameError('NO_ITEM', 'Нет такого предмета');
    if (item.heap) { this._toHand(c, item, null); return; }           // стопка остаётся в рюкзаке, рука берёт из неё
    const state = c.bagState?.[id] ?? item.durability;
    this.takeFromBag(c, id);
    if (item.kind === 'armor') this.give(c, item, 1, state); else this._toHand(c, item, state);
  }

  _unloadClip(c) {
    if (!c.clip) return 0;
    const n = c.clip, a = c.clipAmmo || this.ammoItemFor(this.weaponOf(c))?.id;
    if (a) this.addToBag(c, a, n);
    c.clip = 0; c.clipAmmo = null;
    return n;
  }
  unload(c) { return this._unloadClip(c); }

  // Зарядка (com_item.pm): те же патроны, что уже заряжены, иначе любые подходящие (старые выгружаются).
  reload(c) {
    const w = this.weaponOf(c), list = this.ammoItemsFor(w).filter(a => c.bag[a.id] > 0);
    if (!list.length) return { loaded: 0, unloaded: 0 };
    const same = list.find(a => a.id === c.clipAmmo), chosen = same || list[0];
    let unloaded = 0;
    if (c.clip > 0 && c.clipAmmo && c.clipAmmo !== chosen.id) unloaded = this._unloadClip(c);
    const n = Math.min(this.clipMax(w) - c.clip, c.bag[chosen.id] || 0);
    if (n > 0) { this.takeFromBag(c, chosen.id, n); c.clip += n; c.clipAmmo = chosen.id; }
    return { loaded: Math.max(0, n), unloaded, ammoId: chosen.id };
  }

  isBroken(state, max) { return state < max * R.minItemStatePercent && state < R.minItemState; }

  itemInfo(item) {
    let detail = '';
    if (item.kind === 'weapon') detail = `урон ${item.dam}, дальн. ${item.range}`;
    else if (item.kind === 'armor') detail = `броня ${item.def}`;
    else if (item.kind === 'drink') detail = `лечит до ${item.dam} ❤`;
    return { id: item.id, name: item.name, kind: item.kind, detail };
  }
}
