import { CATALOG, FIST_ID } from '../../data/registry.js';
import { GameError } from '../errors.js';

// Инвентарь и экипировка. Предметы — по оригинальным item_id (data/registry.js).
//   c.weapon — оружие в руке (item_id или null = кулак 24);
//   c.wear   — надетая броня { slot_id: item_id } (слоты оригинала: 1 голова, 3 броник, 4 брюки, 5 обувь, 6 перчатки…);
//   c.bag    — рюкзак { item_id: количество } (патроны, бутылки, трофеи, снятые вещи);
//   c.clip   — патронов в оружии.
// Только операции с предметами, без расчёта цен и шансов.
export class InventorySystem {
  item(id) { return CATALOG[id] || null; }
  weaponOf(c) { return CATALOG[c.weapon] || CATALOG[FIST_ID]; }
  clipMax(w) { return w.needAmmoType ? w.needAmmoNum || 0 : 0; }
  ammoItemFor(w) { return w.needAmmoType ? Object.values(CATALOG).find(i => i.kind === 'ammo' && i.ammoType === w.needAmmoType) || null : null; }
  ammoCount(c, w = this.weaponOf(c)) { const a = this.ammoItemFor(w); return a ? c.bag[a.id] || 0 : 0; }
  armorItems(c) { return Object.values(c.wear || {}).map(id => CATALOG[id]).filter(Boolean); }
  armorBase(c) { return this.armorItems(c).reduce((s, i) => s + (i.def || 0), 0); }
  drinks(c) {
    return Object.entries(c.bag).map(([id, n]) => ({ item: CATALOG[id], n })).filter(x => x.item?.kind === 'drink' && x.n > 0).sort((a, b) => b.item.dam - a.item.dam);
  }
  drinkCount(c) { return this.drinks(c).reduce((s, x) => s + x.n, 0); }
  bagList(c) { return Object.entries(c.bag).filter(([, n]) => n > 0).map(([id, n]) => ({ item: CATALOG[id], n })).filter(x => x.item); }

  owns(c, item) {
    if (item.kind === 'weapon') return c.weapon === item.id;
    if (item.kind === 'armor') return c.wear[item.slot] === item.id;
    return false;
  }

  addToBag(c, id, n = 1) { c.bag[id] = (c.bag[id] || 0) + n; }
  takeFromBag(c, id, n = 1) {
    if ((c.bag[id] || 0) < n) throw new GameError('NO_ITEM', 'Нет такого предмета');
    c.bag[id] -= n;
    if (!c.bag[id]) delete c.bag[id];
  }

  // Получить предмет: оружие и броня сразу надеваются (снятое уходит в рюкзак), остальное — в рюкзак.
  give(c, item, n = 1) {
    if (item.kind === 'weapon') {
      if (c.weapon) this.addToBag(c, c.weapon);
      this._unloadClip(c);
      c.weapon = item.id;
    } else if (item.kind === 'armor') {
      if (c.wear[item.slot]) this.addToBag(c, c.wear[item.slot]);
      c.wear[item.slot] = item.id;
    } else this.addToBag(c, item.id, n);
  }

  // Надеть вещь из рюкзака.
  equipFromBag(c, id) {
    const item = CATALOG[id];
    if (!item || !['weapon', 'armor'].includes(item.kind)) throw new GameError('CANT_EQUIP', 'Это не надеть');
    this.takeFromBag(c, id);
    this.give(c, item);
  }

  _unloadClip(c) {
    if (!c.clip) return;
    const a = this.ammoItemFor(this.weaponOf(c));
    if (a) this.addToBag(c, a.id, c.clip);
    c.clip = 0;
  }

  // Перезарядка: переносит патроны из рюкзака в оружие. Возвращает число патронов.
  reload(c) {
    const w = this.weaponOf(c), a = this.ammoItemFor(w);
    if (!a) return 0;
    const n = Math.min(this.clipMax(w) - c.clip, c.bag[a.id] || 0);
    if (n > 0) { this.takeFromBag(c, a.id, n); c.clip += n; }
    return Math.max(0, n);
  }

  itemInfo(item) {
    let detail = '';
    if (item.kind === 'weapon') detail = `урон ${item.dam}, дальн. ${item.range}`;
    else if (item.kind === 'armor') detail = `броня ${item.def}`;
    else if (item.kind === 'drink') detail = `лечит до ${item.dam} ❤`;
    return { id: item.id, name: item.name, kind: item.kind, detail };
  }
}
