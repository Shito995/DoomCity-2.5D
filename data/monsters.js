// Монстры. lvl и stats (ловкость, сообразительность, навык, маскировка) нужны формулам попадания.
// ap — очки действий на ход, range — дальность атаки в клетках,
// attack — их атака, money — [мин, макс] денег за убийство, speed — косметика (скорость бродилки на клиенте).
export const MONSTERS = {
  rat: {
    id: 'rat', name: 'Крыса-мутант', lvl: 1, hp: 22, stats: { dex: 15, vit: 5, skill: 20, mask: 10 }, xp: 12, money: [3, 7],
    ap: 60, range: 1, attack: { n: 'Укус', ap: 20, dmg: [2, 5] },
    speed: 2.3
  },
  dog: {
    id: 'dog', name: 'Бешеный пёс', lvl: 2, hp: 32, stats: { dex: 25, vit: 8, skill: 25, mask: 12 }, xp: 20, money: [5, 10],
    ap: 80, range: 1, attack: { n: 'Укус', ap: 25, dmg: [3, 7] },
    speed: 3.4
  },
  raider: {
    id: 'raider', name: 'Мародёр', lvl: 3, hp: 46, stats: { dex: 25, vit: 20, skill: 35, mask: 25 }, xp: 36, money: [12, 25],
    ap: 90, range: 3, attack: { n: 'Выстрел из обреза', ap: 35, dmg: [4, 8] },
    ammoDrop: { chance: 0.6, amount: [2, 5] },
    speed: 2.7
  }
};
