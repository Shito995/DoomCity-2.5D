import { CATALOG, SHOPS } from '../../data/registry.js';
import { GameError } from '../errors.js';

// Экономика: магазины (game.building_shop_item) и скупка (ломбард). Цены — формулы оригинала (FormulaEngine).
const UNSUPPORTED = [];
const MAX_QTY = 1000;
// Категории витрины — как в shop.tmpl оригинала (tmpl_text: w_contact, helmets, cartriges, drinks…).
const WEAPON_CAT = { 1: 'Контактное оружие', 2: 'Метательное оружие', 3: 'Ближнее огнестрельное', 4: 'Дальнее огнестрельное', 5: 'Тяжелое оружие' };
const ARMOR_CAT = { 1: 'Каски', 2: 'Ожерелья', 3: 'Броники', 4: 'Поножи', 5: 'Обувь', 6: 'Перчатки', 7: 'Очки', 8: 'Кольца', 9: 'Браслеты' };
export function shopCategory(item) {
  if (item.kind === 'weapon') return WEAPON_CAT[item.skill] || 'Оружие';
  if (item.kind === 'armor') return ARMOR_CAT[item.slot] || 'Броня';
  if (item.kind === 'ammo') return 'Патроны';
  if (item.kind === 'drink') return 'Выпивка';
  if (item.kind === 'bag') return 'Сумки';
  return 'Прочее';
}
const stackable = (item) => !!item.heap;   // кучкуется — только heap (item.heap оригинала)
const qtyOf = (n) => { n = Number(n ?? 1); if (!Number.isInteger(n) || n < 1 || n > MAX_QTY) throw new GameError('BAD_QTY', 'Неверное количество'); return n; };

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

  price(c, row, quiet = true, qty = 1) {
    return { qty, price: this.F.shopPrice({ cost: row.cost, costType: row.costType, tradeSkill: c.skills[9] || 0, level: c.lvl, quantity: qty }, quiet) };
  }

  shopStock(shopId, c) {
    const shop = SHOPS[shopId];
    if (!shop) throw new GameError('NO_SHOP', 'Магазин не найден');
    return shop.stock.map(row => {
      const item = CATALOG[row.itemId];
      if (!item) return null;
      const { price } = this.price(c, row);
      const owned = this.inv.owns(c, item), supported = !UNSUPPORTED.includes(item.kind);
      const tooHigh = item.minLevel > c.lvl;
      return { itemId: item.id, ...this.inv.itemInfo(item), qty: 1, price, unitPrice: price, owned, supported, minLevel: item.minLevel,
        category: shopCategory(item), stack: stackable(item), weight: item.weight || 0, costType: row.costType,
        enabled: supported && !tooHigh && this.canAfford(c, price) && this.inv.canFit(c, item.id, 1),
        reason: tooHigh ? `с ${item.minLevel} ур.` : !this.canAfford(c, price) ? 'не хватает денег' : !this.inv.canFit(c, item.id, 1) ? 'нет места в сумке' : null };
    }).filter(Boolean);
  }

  // Покупка n штук (shop.tmpl). Стопки (heap) — сколько угодно, остальное — по одной. Купленное кладётся в сумку
  // (надевают кнопкой «Одеть»). Проверки до списания денег: товар в этом магазине, уровень, место в сумке, деньги на ВСЮ покупку.
  buy(c, shopId, itemId, n = 1) {
    const row = this._row(shopId, itemId), item = CATALOG[row.itemId];
    const qty = qtyOf(n);
    if (UNSUPPORTED.includes(item.kind)) throw new GameError('NOT_SUPPORTED', 'Этот товар пока нельзя купить');
    if (!stackable(item) && qty !== 1) throw new GameError('BAD_QTY', 'Эту вещь покупают по одной');
    if (item.minLevel > c.lvl) throw new GameError('LEVEL_TOO_LOW', `Нужен ${item.minLevel} уровень`);
    this.inv.assertFit(c, item.id, stackable(item) ? qty : 1);
    const { price } = this.price(c, row, false, qty);
    this.pay(c, price);
    this.inv.addToBag(c, item.id, stackable(item) ? qty : 1, stackable(item) ? null : item.durability);
    return { item: this.inv.itemInfo(item), price, qty };
  }

  // Скупка: всё из рюкзака (кроме бутылок и патронов к текущему оружию — их можно продать тоже).
  // Скупка (lombard.tmpl: «Сколько штук», «Продать за»): всё из рюкзака, цена — за штуку по формуле оригинала.
  pawnList(c) {
    return this.inv.bagList(c).map(({ item, n, state }) => ({ itemId: item.id, name: item.name, kind: item.kind, category: shopCategory(item), n, max: n, state,
      unitPrice: this.F.pawnPrice({ cost: item.cost, heap: item.heap, tradeSkill: c.skills[9] || 0, quantity: 1 }, true),
      price: this.pawnTotal(c, item, n, true) }));
  }

  // Цена оригинала (PawnPriceCalculator) считает стопку целиком; не-стопочная вещь продаётся поштучно.
  pawnTotal(c, item, qty, quiet = false) {
    const one = (q) => this.F.pawnPrice({ cost: item.cost, heap: item.heap, tradeSkill: c.skills[9] || 0, quantity: q }, quiet);
    return item.heap ? one(qty) : one(1) * qty;
  }

  sell(c, itemId, n = null) {
    const item = CATALOG[itemId];
    const have = c.bag[itemId] || 0;
    if (!item || !have) throw new GameError('NO_ITEM', 'Нечего продавать');
    const qty = n == null ? have : qtyOf(n);
    if (qty > have) throw new GameError('NO_ITEM', 'Столько у вас нет');
    const price = this.pawnTotal(c, item, qty);
    this.inv.takeFromBag(c, item.id, qty);
    this.earn(c, price);
    return { item: { id: item.id, name: item.name }, qty, price };
  }
}
