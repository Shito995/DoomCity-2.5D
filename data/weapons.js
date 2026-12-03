// Оружие. range — дальность в клетках поля боя (по Чебышёву: диагональ = 1).
// attacks — виды атак: n — название, ap — цена в ОД, dmg — [мин, макс], ammo — расход патронов.
export const WEAPONS = {
  fist: {
    id: 'fist', name: 'Кулаки', icon: '👊', range: 1,
    attacks: [
      { n: 'Удар', ap: 20, dmg: [3, 6] },
      { n: 'Серия ударов', ap: 35, dmg: [6, 10] }
    ]
  },
  pipe: {
    id: 'pipe', name: 'Ржавая труба', icon: '🔧', range: 1,
    attacks: [
      { n: 'Удар трубой', ap: 25, dmg: [6, 10] },
      { n: 'Сильный размах', ap: 40, dmg: [10, 16] }
    ]
  },
  machete: {
    id: 'machete', name: 'Мачете', icon: '🔪', range: 1,
    attacks: [
      { n: 'Рубящий удар', ap: 25, dmg: [8, 13] },
      { n: 'Выпад', ap: 40, dmg: [13, 20] }
    ]
  },
  shotgun: {
    id: 'shotgun', name: 'Обрез', icon: '🔫', range: 4, clip: 2,
    attacks: [
      { n: 'Выстрел', ap: 30, dmg: [12, 20], ammo: 1 },
      { n: 'Дуплет', ap: 50, dmg: [22, 34], ammo: 2 }
    ]
  }
};
