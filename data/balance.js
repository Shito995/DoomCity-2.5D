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
    xpPerLevel: 50,
    // характеристики как в оригинале: ловкость, сообразительность, навык оружия, маскировка
    startStats: { dex: 20, vit: 20, skill: 30, mask: 20 },
    statsPerLevel: { dex: 2, vit: 2, skill: 3, mask: 2 }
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
    critBase: 0.05,     // базовый шанс крита; атака может добавлять свой бонус (crit)
    critMult: 1.6,
    // Формулы попадания взяты из черновиков оригинала (GamePHP/game_other/test.pl и scripts/accuracy.pl):
    //   меткость = min((навык^0.8 + ловкость^0.7 + сообр.^0.5 + уровень^0.8) * бонусАтаки * множитель / 2 + бонус^0.9, 500)
    //   уворот   = min(маскировка^0.8 + ловкость^0.7 + сообр.^0.5 + уровень^0.8 + бонус^0.9, 500)
    //   шанс     = clamp((0.5 - уровеньЦели/240) + (меткость - уворот)/150, 0, 0.9)
    //   дальний бой: меткость *= distantPeak * sin(1.5 * (π/50 + π*дистанция / (2*дальность)))
    hit: {
      meleeMult: 1.2,    // cont_b в test.pl
      rangedMult: 1.0,   // для дальнего боя множитель даёт функция дистанции
      distantPeak: 1.5,  // PG_DISTANT в accuracy.pl
      maxChance: 0.9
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
