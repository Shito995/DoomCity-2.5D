// Контент оригинала, импортированный из дампа БД (tools/import/import-dump.mjs, схема game).
// game.json — пакет для игры (зона новичка); content.json — полный импорт (в сборку не входит).
// Не редактировать вручную: перезапустите импорт.
import GAME from './game.json' with { type: 'json' };   // атрибут type — для Node (игровой сервер 2.5D)
export const DB = GAME;
