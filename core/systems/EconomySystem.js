import { CATALOG, SHOPS } from '../../data/registry.js';
import { GameError } from '../errors.js';

// Экономика: магазины (game.building_shop_item) и скупка (ломбард). Цены — формулы оригинала (FormulaEngine).
const SUPPORTED = ['weapon', 'armor', 'ammo', 'drink'];
const PACK = { ammo: 10 }; // ⚠ патроны продаются пачкой по 10 (в оригинале — любое количество)

export class EconomySystem {
  constructor({ inventory, formulas }) { this.inv = inventory; this.F = formulas; }

  canAfford(c, price) { return c.money >= price; }
  pay(c, price) {
    if (!this.canAfford(c, price)) throw new GameError('NOT_ENOUGH_MONEY', 'Не хватает денег');
    c.money -= price;
  }
  earn(c, amount) { c.money += amount; }

  _row(shopId, itemId) {
    const shop = SHOPS[shopId];
    if (!shop) throw new GameError('NO_SHOP', 'Магазин не найден');
    const row = shop.stock.find(s => s.itemId === Number(itemId));
    if (!row) throw new GameError('NOT_IN_STOCK', 'Такого товара нет');
    return row;
  }

  price(c, row, quiet = true) {
    const item = CATALOG[row.itemId], qty = PACK[item.kind] || 1;
    return { qty, price: this.F.shopPrice({ cost: row.cost, costType: row.costType, tradeSkill: c.skills[9] || 0, level: c.lvl, quantity: qty }, quiet) };
  }

  shopStock(shopId, c) {
    const shop = SHOPS[shopId];
    if (!shop) throw new GameError('NO_SHOP', 'Магазин не найден');
    return shop.stock.map(row => {
      const item = CATALOG[row.itemId];
      if (!item) return null;
      const { qty, price } = this.price(c, row);
      const owned = this.inv.owns(c, item), supported = SUPPORTED.includes(item.kind);
      const tooHigh = item.minLevel > c.lvl;
      return { itemId: item.id, ...this.inv.itemInfo(item), qty, price, owned, supported, minLevel: item.minLevel,
        enabled: supported && !owned && !tooHigh && this.canAfford(c, price),
        reason: !supported ? 'пока нельзя' : owned ? 'надето' : tooHigh ? `с ${item.minLevel} ур.` : null };
    }).filter(Boolean);
  }

  buy(c, shopId, itemId) {
    const row = this._row(shopId, itemId), item = CATALOG[row.itemId];
    if (!SUPPORTED.includes(item.kind)) throw new GameError('NOT_SUPPORTED', 'Этот товар пока нельзя купить');
    if (this.inv.owns(c, item)) throw new GameError('ALREADY_OWNED', 'Уже надето');
    if (item.minLevel > c.lvl) throw new GameError('LEVEL_TOO_LOW', `Нужен ${item.minLevel} уровень`);
    const { qty, price } = this.price(c, row, false);
    this.pay(c, price);
    this.inv.give(c, item, qty);
    return { item: this.inv.itemInfo(item), price, qty };
  }

  // Скупка: всё из рюкзака (кроме бутылок и патронов к текущему оружию — их можно продать тоже).
  pawnList(c) {
    return this.inv.bagList(c).map(({ item, n }) => {
      const qty = item.heap ? n : 1;
      return { itemId: item.id, name: item.name, kind: item.kind, n, qty, price: this.F.pawnPrice({ cost: item.cost, heap: item.heap, tradeSkill: c.skills[9] || 0, quantity: qty }, true) };
    });
  }

  sell(c, itemId) {
    const item = CATALOG[itemId];
    const n = c.bag[itemId] || 0;
    if (!item || !n) throw new GameError('NO_ITEM', 'Нечего продавать');
    const qty = item.heap ? n : 1;
    const price = this.F.pawnPrice({ cost: item.cost, heap: item.heap, tradeSkill: c.skills[9] || 0, quantity: qty });
    this.inv.takeFromBag(c, item.id, qty);
    this.earn(c, price);
    return { item: { id: item.id, name: item.name }, qty, price };
  }
}
