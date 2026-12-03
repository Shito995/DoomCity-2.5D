import { ITEMS, SHOPS } from '../../data/items.js';
import { GameError } from '../errors.js';

// Экономика: цены, оплата, покупки.
export class EconomySystem {
  constructor({ inventory }) { this.inv = inventory; }

  canAfford(c, price) { return c.money >= price; }

  pay(c, price) {
    if (!this.canAfford(c, price)) throw new GameError('NOT_ENOUGH_MONEY', 'Не хватает денег');
    c.money -= price;
  }

  earn(c, amount) { c.money += amount; }

  shopStock(shopId, c) {
    const shop = SHOPS[shopId];
    if (!shop) throw new GameError('NO_SHOP', 'Магазин не найден');
    return shop.stock.map(itemId => {
      itemId = Number(itemId);
      const item = ITEMS[itemId];
      const info = this.inv.itemInfo(item);
      const owned = this.inv.owns(c, item);
      return { itemId, ...info, price: item.price, owned, enabled: !owned && this.canAfford(c, item.price) };
    });
  }

  buy(c, shopId, itemId) {
    itemId = Number(itemId);
    const shop = SHOPS[shopId];
    if (!shop || !shop.stock.includes(itemId)) throw new GameError('NOT_IN_STOCK', 'Такого товара нет');
    const item = ITEMS[itemId];
    if (this.inv.owns(c, item)) throw new GameError('ALREADY_OWNED', 'Уже есть');
    this.pay(c, item.price);
    this.inv.give(c, item);
    return { item: this.inv.itemInfo(item), price: item.price };
  }
}
