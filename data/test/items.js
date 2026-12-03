// ⚠ ВРЕМЕННЫЕ ТЕСТОВЫЕ ПАРАМЕТРЫ предметов. Ключ — оригинальный ID (из data/original/items.js).
// Характеристики, атаки и цены оригинала лежат в БД (game.item, game.attack_type, game.bonus) —
// после импорта (tools/import/import-db.mjs) значения из data/original/db/ перекроют эти.
// Названия атак — тестовые (в оригинале это attack_1_name / attack_2_name из game.attack_type).
export const TEST_ITEM_PARAMS = {
  2000024: { kind: 'weapon', range: 1, slot: 301, attacks: [{ n: 'Удар', ap: 20, dmg: [3, 6] }, { n: 'Серия ударов', ap: 35, dmg: [6, 10], acc: 0.9 }] },
  2000139: { kind: 'weapon', range: 1, slot: 301, price: 25, attacks: [{ n: 'Удар', ap: 25, dmg: [6, 10] }, { n: 'Сильный удар', ap: 40, dmg: [10, 16], acc: 0.9, crit: 0.05 }] },
  2000031: { kind: 'weapon', range: 1, slot: 301, price: 60, attacks: [{ n: 'Рубящий удар', ap: 25, dmg: [8, 13] }, { n: 'Выпад', ap: 40, dmg: [13, 20], acc: 1.1, crit: 0.05 }] },
  2000041: { kind: 'weapon', range: 4, slot: 310, clip: 2, ammoItemId: 2000086, price: 150, attacks: [{ n: 'Выстрел', ap: 30, dmg: [12, 20], ammo: 1 }, { n: 'Дуплет', ap: 50, dmg: [22, 34], ammo: 2, acc: 0.85, crit: 0.05 }] },
  2000185: { kind: 'armor', def: 2, price: 30 },
  2000172: { kind: 'armor', def: 5, price: 120 },
  2000300: { kind: 'medkit', heal: 30, price: 12 },
  2000086: { kind: 'ammo', amount: 10, price: 15 } // какой патрон у обреза — предположение (12мм)
};
