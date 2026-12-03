// Каталог товаров. kind: weapon | armor | ammo | medkit. ref — ссылка на WEAPONS/ARMOR.
export const ITEMS = {
  pipe: { kind: 'weapon', ref: 'pipe', price: 25 },
  machete: { kind: 'weapon', ref: 'machete', price: 60 },
  shotgun: { kind: 'weapon', ref: 'shotgun', price: 150 },
  ammo10: { kind: 'ammo', name: 'Патроны ×10', icon: '🧨', amount: 10, price: 15 },
  jacket: { kind: 'armor', ref: 'jacket', price: 30 },
  vest: { kind: 'armor', ref: 'vest', price: 120 },
  medkit: { kind: 'medkit', name: 'Аптечка (+30 ❤)', icon: '💊', price: 12 }
};

// Ассортимент магазинов (ключ = shopId из data/buildings.js)
export const SHOPS = {
  baryga: { stock: ['pipe', 'machete', 'shotgun', 'ammo10', 'jacket', 'vest', 'medkit'] }
};
