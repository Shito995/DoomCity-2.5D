// Монстры. ap — очки действий на ход, range — дальность атаки в клетках,
// attack — их атака, money — [мин, макс] денег за убийство, speed — косметика (скорость бродилки на клиенте).
export const MONSTERS = {
  rat: {
    id: 'rat', name: 'Крыса-мутант', hp: 22, xp: 12, money: [3, 7],
    ap: 60, range: 1, attack: { n: 'Укус', ap: 20, dmg: [2, 5] },
    speed: 2.3
  },
  dog: {
    id: 'dog', name: 'Бешеный пёс', hp: 32, xp: 20, money: [5, 10],
    ap: 80, range: 1, attack: { n: 'Укус', ap: 25, dmg: [3, 7] },
    speed: 3.4
  },
  raider: {
    id: 'raider', name: 'Мародёр', hp: 46, xp: 36, money: [12, 25],
    ap: 90, range: 3, attack: { n: 'Выстрел из обреза', ap: 35, dmg: [4, 8] },
    ammoDrop: { chance: 0.6, amount: [2, 5] },
    speed: 2.7
  }
};
