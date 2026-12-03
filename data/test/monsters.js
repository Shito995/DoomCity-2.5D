// ⚠ ВРЕМЕННЫЕ ТЕСТОВЫЕ ПАРАМЕТРЫ мобов. Ключ — оригинальный infoId (data/original/monsters.js).
// В найденных файлах есть только имя, уровень, описание и название оружия — всё остальное здесь
// выдумано для теста и будет заменено импортом из БД оригинала.
const stats = (lvl) => ({ dex: 12 + 3 * lvl, vit: 5 + lvl, skill: 18 + 3 * lvl, mask: 8 + 2 * lvl });

export const TEST_MONSTER_PARAMS = {
  600141: { hp: 18, ap: 60, range: 1, attack: { ap: 20, dmg: [2, 4] }, xp: 10, money: [3, 6], stats: stats(2) },
  600142: { hp: 30, ap: 70, range: 1, attack: { ap: 25, dmg: [3, 7] }, xp: 20, money: [6, 11], stats: stats(4) },
  600144: { hp: 26, ap: 80, range: 1, attack: { ap: 25, dmg: [3, 6] }, xp: 15, money: [4, 8], stats: stats(3) },
  600145: { hp: 40, ap: 90, range: 1, attack: { ap: 25, dmg: [4, 8] }, xp: 28, money: [8, 14], stats: stats(5) },
  600147: { hp: 34, ap: 80, range: 1, attack: { ap: 30, dmg: [4, 7], crit: 0.03 }, xp: 22, money: [7, 12], stats: stats(4) },
  600148: { hp: 44, ap: 90, range: 1, attack: { ap: 30, dmg: [5, 9], crit: 0.05 }, xp: 32, money: [10, 16], stats: stats(5) }
};
