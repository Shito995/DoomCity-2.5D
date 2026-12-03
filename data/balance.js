// ⚠ ВРЕМЕННЫЕ ТЕСТОВЫЕ ЗНАЧЕНИЯ.
// Это не формулы оригинала. Когда появятся PHP-исходники «Города без надежд»,
// правила будут считаться на сервере, а этот файл останется только для LocalGameAdapter.
export const BALANCE = {
  version: 'test-0.1',
  player: {
    startLevel: 1,
    startHp: 50,
    startMoney: 20,
    startMedkits: 1,
    hpPerLevel: 12,
    strPerLevel: 1,
    xpPerLevel: 50
  },
  ap: {
    base: 100,
    perLevel: 5,
    moveCost: 10,   // ОД за одну клетку
    waitCost: 10,
    reloadCost: 20,
    medkitCost: 20
  },
  combat: {
    gridSize: 7,       // поле боя N×N клеток
    cellSize: 1.4,     // размер клетки в единицах мира (только для привязки к карте)
    roundSeconds: 90,
    maxPack: 3,        // сколько тварей может напасть вместе
    packRadius: 7,
    critChance: 0.1,
    critMult: 1.6,
    hit: {
      playerMelee: 0.88,
      playerRangedBase: 0.95,
      playerRangedMin: 0.45,
      monsterMelee: 0.78,
      monsterRangedBase: 0.85,
      monsterRangedMin: 0.4,
      rangedFalloff: 0.08 // минус к шансу за каждую клетку дистанции
    }
  },
  medkit: { heal: 30 },
  loot: { medkitDropChance: 0.2 },
  defeat: { moneyLossShare: 0.3, respawnHpShare: 0.5 },
  monsters: {
    respawnMs: 25000,
    aggroRadius: 7.5,          // косметика клиента: с какого расстояния тварь бежит к игроку
    combatTriggerRadius: 4.5   // с какого расстояния клиент запрашивает начало боя
  }
};
