// Данные, импортированные из БД оригинала (tools/import/import-db.mjs перезаписывает этот файл).
// Пока дампа нет — пусто. Ключи — те же оригинальные ID, что в data/original/*.js.
export const DB = {
  importedAt: null,
  items: {},      // game.item + game.attack_type + game.bonus → { [id]: { range, attacks, clip, price, ... } }
  monsters: {},   // таблица мобов (имя таблицы уточнить) → { [id]: { hp, ap, attack, stats, xp, money } }
  locations: {}   // game.map → { [info_id]: { locX, locY, ... } }
};
