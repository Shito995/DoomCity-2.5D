// Параметры, которые нужны 3D-версии и не относятся к правилам оригинала (правила — в data/original/rules.js).
import { TEST_WORLD } from './test/params.js';

export const BALANCE = {
  version: 'original-rules 0.9',
  combat: {
    fieldScale: 1.4      // 1 единица поля боя 10×7 = 1.4 единицы мира (только привязка поля к карте; на правила не влияет)
  },
  monsters: {
    perCell: TEST_WORLD.perCell,          // ⚠ тест — см. data/test/params.js
    respawnMs: TEST_WORLD.respawnMs,      // ⚠ тест
    aggroRadius: 7.5,                     // косметика клиента: с какого расстояния тварь бежит к бойцу
    combatTriggerRadius: 4.5              // с какого расстояния клиент запрашивает начало боя
  }
};
