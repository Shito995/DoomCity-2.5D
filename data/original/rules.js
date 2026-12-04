// ПОДТВЕРЖДЁННЫЕ ПРАВИЛА ОРИГИНАЛА — константы из кода сервера.
// Источники: game/code.pm, GAME/Init.pm, battle.pm, TestGame.pm (Perl) и проверенный перенос
// в php_game (Stage3Rules, Stage6Rules, Stage7Rules). Ссылки — в поле src у каждой группы.
// Числа здесь не меняются ради графики или баланса.
export const RULES = {
  start: {
    src: 'GAME/Init.pm:2489-2582 (create_login), TestGame.pm:1544-1568; клетка [53:2] — подтверждена владельцем (docs/NEWBIE_FLOW_REPORT.md)',
    factionId: 10,                 // «Новичок»
    cell: '53:2',                  // Лагерь беженцев
    money: 500,
    hp: 500,                       // при создании; дальше ограничено максимумом
    stats: [35, 55, 35, 35],       // сила, ловкость, выносливость, мозг
    skills: { 1: 23, 2: 5, 3: 5, 4: 5, 5: 5, 6: 5, 7: 11, 8: 5 }, // остальные (9–18) — 5
    otherSkill: 5,
    sexId: 1
  },
  character: {
    src: 'php_game Stage3Rules + LevelStatCalculator + DerivedStatsCalculator + HealthCalculator',
    combatSkills: [1, 2, 3, 4, 5, 6, 7, 8, 13],
    appliedSkills: [9, 10, 11, 12, 14, 15, 16, 17, 18],
    alternativeLevel: true,
    hpTickSeconds: 10,
    hpRegenCoefficient: 0.25,
    deathSkillCostBase: 0.05,
    deathSkillCostLessFrom: 70,
    deathSkillCostLessCoefficient: 0.04,
    noobLevelExclusive: 15,        // до 15 уровня — новичок
    forceJoinFactionFrom: 15,      // на 15 уровне — выбор Семьи
    noobExperienceMultiplier: 5,   // NOOB_EXP_HALAVA (code.pm:206)
    maxSkill: 120,
    skillRankMultipliers: [1.0, 0.8, 0.65, 0.55, 0.45, 0.35, 0.30, 0.25, 0.20, 0.15]
  },
  combat: {
    src: 'battle.pm + php_game Stage7Rules / CombatFormulaCalculator',
    roundSecondsPve: 120,
    minAp: 10, moveAp: 30, waitAp: 10, equipAp: 30,
    levelDelta: 5,
    maxRounds: 50, maxLazyRounds: 10,
    contactHitCoefficient: 1.2, distantHitCoefficient: 1.5,
    contactSkills: [1, 14, 15, 16],
    fistItemId: 24,
    drinkAttackType: 200,          // «Бухнуть»
    expSlowdownLevel: 45, expSlowdownBase: 1.085,
    mapWidth: 10, mapHeight: 7,
    removeAp: 10, perkAp: 10, moveStep: 1, mobDoubleStepChance: 0.8,
    escapeRounds: 3, closeSpawnLevel: 5, clearedRoundHeal: 10,
    maxSkill: 120, maxEnemiesForAi: 20,
    armorBreakCoefficient: 0.25, damagePerArmorBreak: 100, minArmorDamagePerStrike: 0.3, maxItemBreak: 20,
    minItemStatePercent: 0.02, minItemState: 21,      // Stage5Rules: вещь «сломана»
    handSlots: [300, 301, 310, 333],
    combatSkills: [1, 2, 3, 4, 5, 6, 7, 8, 13],
    nightMultiplierHours: [0, 5],                     // ночью (0–5 ч) рост боевых навыков ×2
    drunkDeath: 450,                                  // опьянение > 450 — смерть
    deathShockCoefficient: 0.5,
    dropOnMobKill: 2.57, dropMinVictimLevel: 15, safeZoneBit: 128
  },
  economy: {
    src: 'com_building_shop.pm / com_building_lombard.pm, php_game Stage6Rules',
    shopPriceMultiplier: 1.9, shopSkillNumerator: 110, shopSkillCap: 100,
    pawnPriceMultiplier: 0.5, lowLevelExclusive: 15
  },
  hospital: {
    src: 'php_game HealthCalculator::hospitalHealCost; шаблон building/hospital (tmpl_text: «локальная амнезия умений» — 1000 фер)',
    forgetPerksCost: 1000
  },
  quests: {
    src: 'game.quest_list / quest_turn / quest_turn_type; обучение — quest 101 «Обучение-Детсад» (у последних регистраций в game.user_quest)',
    tutorialQuestId: 101
  },
  perks: {
    src: 'quest 101 шаг 18 (info_text0): «ты получаешь по 1 очку за каждый свой уровень… для изучения требуется иметь 10 свободных очков умений, соответствовать требованиям и заплатить»; perk_need, perk_building',
    pointsPerLevel: 1,
    learnPoints: 10
  },
  inventory: {
    src: 'шаблоны main/item_list.tmpl, item_info.tmpl, loc_item_list.tmpl (tmpl_text); php_game Stage5Rules (BASE_BAG_CAPACITY), EquipmentCalculator (5 + slot_add сумки); CombatService::claimDrops — без места вещь теряется',
    bagBase: 5,          // мест в сумке без сумки (стопка = 1 место, вещь = 1 место)
    bagSlot: 1000
  },
  bank: {
    src: 'php_game BankPlaceRules: code.pm:238-240 (10 мест, +2 за аренду), bank_place_cost 0..39 → 40 аренд',
    defaultSize: 10, slotsPerPurchase: 2, maxPurchases: 40
  },
  repair: {
    src: 'php_game RepairCalculator::normal + Stage6Rules (REPAIR_MULTIPLIER 1.2, скидка за рейтинг с 1000)',
    multiplier: 1.2, craftedLevel: 0.05, rareDivisor: 25001,
    ratingDiscountFrom: 1000, ratingDiscountCoefficient: 0.05, ratingDiscountPower: 0.8, ratingDiscountMinimum: 0.5
  },
  population: {
    src: 'com_mob.pm::mob_attack_FULL (2779-2912), php_game MobPopulationCalculator: старт 30, +max/120 каждые 10 с, < 10 — «пустая» группа 5; число мобов int((min + rand·(max−min))·(1 + ур./5)), больше лимита типа — 0',
    initialMobs: 30, emptyThreshold: 10, emptyGroupId: 5, tickSeconds: 10, regenDivisor: 120
  },
  mobForce: {
    src: 'com_mob.pm::mob_load (90-100) — «озлобление» (mob_force)',
    weaponSkill: 30, skill8: 20, stat4: 20, stat3: 50, stat2: 20, armor: 5, armorCap: 95, armorFlat: 2.5, armorFlatCap: 90
  },
  labyrinth: {
    src: 'com_building_ruin.pm:98-178, 285-299, 314-462; php_game LabyrinthLayout, LabyrinthEnterRequest/TurnRequest',
    prizeLevelMargin: 5, enterGroupLevel: 1, enterMaxPerType: 100, bossMaxPerType: 100, descInfoBase: 900000
  },
  fishing: {
    src: 'com_building_fish.pm; php_game BuildingService::fishing*, FishingCalculator, AppliedSkillMultiplierCalculator',
    skill: 18, rodSlot: 310, sessionSeconds: 300, maxSkill: 120,
    appliedSkills: [9, 10, 11, 12, 14, 15, 16, 17, 18], appliedRank: [1.0, 0.8, 0.65, 0.55, 0.45, 0.35, 0.30, 0.25, 0.20, 0.15]
  },
  buildings: {
    src: 'game.tmpl_text: auct.not_enough_level «Аукцион доступен персонажам с 10 уровня», portal.low_level «Пока Вы не достигните 2-го уровня…»',
    auctionMinLevel: 10,
    portalMinLevel: 2
  },
  portal: {
    src: 'com_building_portal.pm:145-195 (цена cost из building_portal_way), com_map_action.pm:110-119 (задержка после прибытия), code.pm: PORTAL_MOVE_TIME_COEFF 0.5, ENERGY_MAP_TIMEOUT_COEFF 0.3; php_game MovementCostCalculator',
    moveTimeCoeff: 0.5,
    mapTimeoutCoeff: 0.3
  },
  factions: {
    src: 'com_map_action.pm::do_command_COM_END_KMB (638–670), php_game FactionChoiceService; бонус Семьи — game.bonus с bonus_id = faction_id (рейтинг 0)',
    newbieFactionId: 10,
    choosable: [1, 2, 3, 4, 5],
    capitalCity: 0               // столица = game.respawn(faction, city 0)
  }
};
