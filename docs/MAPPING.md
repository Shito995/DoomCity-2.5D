# Таблица соответствия: оригинал (Perl/PHP) → новая версия

Статусы: ✅ перенесено · 🟡 частично или с тестовыми числами · ⬜ ещё нет · ❓ в оригинале неизвестно.

## Источники
- **Дамп БД оригинала** `site_dump` (PostgreSQL, схема `game`) → `tools/import/import-dump.mjs` → `data/original/db/content.json` (полный импорт контента) и `data/original/db/game.json` (пакет зоны новичка для игры).
- **Код сервера** (Perl: `battle.pm`, `GAME/Init.pm`, `TestGame.pm`, `code.pm`, `com_building_*.pm`) и проверенный перенос в `php_game` (Stage3/6/7Rules, калькуляторы) → `data/original/rules.js` и `core/formulas/FormulaEngine.js`.
- **Тексты** (CSV `TheLastCity_text2translate.csv` = та же таблица `info_text0`) → `data/original/generated/`.

## Данные
| Оригинал | Новая версия | Статус |
|---|---|---|
| `game.info_text0` (lang 0 ru, 1 en, 2 pl, 5 zh) | названия/описания в `content.json`, CSV-каталоги в `generated/` | ✅ |
| `game.item` (item_id, dam, def, range, slot, skill, attack_1/2_type, need_ammo_*, cost, min_level, heap) | `CATALOG` по **item_id** (`data/registry.js`) | ✅ |
| `game.attack_type` (ap_cost, ammo_cost, bonus_acc/dam/crit/range, эффекты) | `ATTACKS`, атаки оружия в бою | ✅ (эффекты drunk/stun/bleed/blind — ⬜) |
| `game.mob_stat` (hp, armor, armor_b, weapon_id, skill_1..8, stat_1..4, level) | `MONSTERS` по **mob_id** | ✅ |
| `game.mob_group`, `mob_group_info`, `mob_pop`, `mob_pop_info` | спавн групп по весам (`GameEngine._spawnGroup`) | ✅ (сколько групп на клетке — ⚠ тест) |
| `game.mob_drop_item` (p, min_c, max_c) | добыча в рюкзак (`CombatEngine._kill`) | ✅ |
| `game.map` (loc_x, loc_y, move_cost, pop_id, info_id) | чанки (`data/chunks/zone.js`), клетка [x:y] = чанк (x, −y) | ✅ весь город: 971 клетка (490 проходимых), 0.13 |
| `game.building` (b_id, type, status, loc) + `building_type` | постройки в чанках, поведение по типу (`BuildingSystem`) | 🟡 магазин, ломбард, госпиталь, Штаб; остальное ⬜ |
| `game.building_shop_item` (cost, cost_type) | ассортимент и цены магазинов | ✅ |
| `game.faction` (1–5, 10 «Новичок») + цвета `.fraction_N` | `FACTIONS` | ✅ |
| `game.respawn`, `start_item` (partner 0), `reg_defined_params` | старт и возрождение | ✅ старт [53:2] — подтверждён владельцем |
| `game.quest_list`, `quest_turn`, `quest_turn_type`, `quest_building`, `quest_regular` | `QuestSystem` (движок шагов), задания в постройках | ✅ (шаги PvP/групп/банд — Online) |
| `game.building_ruin`, `ruin_desc`, `ruin_drop_item` | руины: бой с популяцией, комнаты, босс, добыча | ✅ (порядок комнат — восстановлен) |
| `game.building_portal_way` | туннели и метро (`go`): 39 станций, 60 маршрутов, задержка после прибытия; карта Города | ✅ 0.13 |
| `game.bank_place_cost` | хранилище Штаба | ✅ (вместимость места — одна стопка ⚠) |
| `game.tmpl_text` | тексты экранов построек | ✅ |
| `game.perk`, `perk_need` | `PERKS` (все 89), условия в `perkConditions` | ✅ |
| `game.level_delta`, `skill`, `slot`, `stat` | справочники | ✅ |

## Правила (код сервера)
| Оригинал | Новая версия | Статус |
|---|---|---|
| Уровень и характеристики из навыков (`LevelStatCalculator`, ALTERNATIVE_LEVEL) | `FormulaEngine.levelAndStats` | ✅ |
| Макс. здоровье, ОД (`DerivedStatsCalculator`) | `maxHp`, `maxAp` | ✅ (бонусы вещей `game.bonus` — ⬜) |
| Регенерация (`hpPerTick`, раз в 10 с) | `GameEngine.regen` | ✅ |
| `CombatFormulaCalculator.php` (все формулы боя) | `core/formulas/combatMath.js` (те же имена) | ✅ сверено с PHP, `tests/parity.test.js` |
| Защита новичка: моб < 10 ур. против бойца < 10 боёв (`battle.pm:629`) | `accuracyFromRaw(100·hp/maxHp)` в `_execAttack` | ✅ |
| `CombatService::resolveRound/resolveAttack` (порядок действий, выстрелы, взрыв) | `CombatEngine._resolve`, `_execAttack`, `_blast` | ✅ |
| Состояния: опьянение, оглушение, кровотечение, слепота | `effects`, `_effects`, конец раунда | ✅ |
| Износ оружия и брони, поломка (`weaponStateCost`, `armorStateCost`) | `_weaponUse`, `_armorWear` | ✅ |
| Бонусы вещей и перков (`EquipmentCalculator`, `BattlePerks`) | `CharacterSystem.bonusSources`, `perk` | ✅ |
| ИИ мобов (`com_battle.pm`) | `CombatEngine._mobPlans` | ✅ |
| Рост навыков (оружие, броня, уворот), пирамида, NOOB_EXP_HALAVA ×5 до 15 ур. | `skillGain`, `armorSkillGain`, `evasionSkillGain`, `pyramid`, `noobMultiplier` | ✅ (где именно умножается ×5 — ⚠ допущение) |
| Бутылки лечат (навык 6, атака на себя) + опьянение `consumableDrunkAdd` | `useMedkit`, `maximumHealing` | ✅ |
| Смерть в PvE: навыки не теряются (`DeathSkillPenaltyPolicy`), hp 0, шок, дроп с 15 ур. | `GameEngine._onDeath`, `deathShockSeconds` | ✅ |
| Смерть в PvP: −0.05 к боевым навыкам | `deathPenalty`, `CharacterSystem.applyDeathPenalty` | ✅ (PvP — 0.15) |
| Цены магазина и скупки (`Shop/PawnPriceCalculator`) | `shopPrice`, `pawnPrice` | ✅ до 15 ур. (запасы магазина — ⬜) |
| Госпиталь (`hospitalHealCost`) | `hospitalCost` | ✅ |
| Выбор Семьи на 15 ур. (`TestGame.pm:3874`, `COM_END_KMB`, `FactionChoiceService`) | `GameEngine.chooseFaction`, `gate()`, `FactionUI` | ✅ |
| Бонус Семьи (`game.bonus`, bonus_id = faction_id) | `CharacterSystem.bonuses` → формулы боя | ✅ (бонусы званий по рейтингу — ⬜) |
| Столица Семьи (`game.respawn`, city 0), квартал (`map.faction_owner`) | чанки кварталов, `_homeChunk` | ✅ |
| ОД моба: max(10, 10 + ловкость) | `_mobUnit` | ✅ |
| Поле боя 10×7, непрерывные координаты | `CombatEngine` (x, y дробные) | ✅ |
| Метро: цена маршрута (`com_building_portal.pm:145-195`), задержка после прибытия (`com_map_action.pm:110-119`, PORTAL_MOVE_TIME_COEFF 0.5, ENERGY_MAP_TIMEOUT_COEFF 0.3) | `BuildingSystem.portalGo/portalSeconds/portalWait` | ✅ (move_price клану — 0 в Local) |
| — (нет в оригинале) зазор между бойцами 0.7 | `BALANCE.combat.minSeparation`, `_separate` | ⚠ правило 2.5D; для Online добавить в `php_game` |
| Ремонт (`RepairCalculator::normal`) | `BuildingSystem.repairCost` | ✅ сверено с PHP, `tests/parity010.test.js` |
| Хранилище (`BankPlaceRules`, `bank_place_cost`) | `bank`, `bank_buy`: 10 + 2 за аренду, до 40 | ✅ |
| Сумка (`Stage5Rules::BASE_BAG_CAPACITY`, `slot_add`, слот 1000) | `InventorySystem.bagCapacity/canFit/assertFit` | ✅ |
| Добыча без места теряется (`CombatService::claimDrops`, `com_mob.pm:3147`) | `CombatEngine._kill` → `loot.lost` | ✅ |
| Награда-предмет задания без проверки места (`QuestEngine::grantItem`) | `QuestSystem._giveItem` | ✅ |
| Популяция клетки (`mob_attack_FULL`, `MobPopulationCalculator`) | `GameEngine._popState/_regenPop/_spawnGroup` | ✅ |
| Сила мобов (`mob_load`, `mob_force`) | `CombatEngine._mobUnit` | ✅ |
| Лабиринт (`LabyrinthLayout`, `com_building_ruin.pm`) | `RuinSystem` | ✅ сверено с PHP |
| Рыбалка (`FishingCalculator`, `BuildingService`) | `FishingSystem` | ✅ формулы сверены с PHP; подписи кнопок — ⚠ наши |
| Умения: очки, изучение, `perk_building` | `PerkSystem` | ✅ |
| Бонусы Семьи и звания по рейтингу (`game.bonus`, `game.rank`) | `familyBonuses`, `rankOf` | ✅ |

## Функции и экраны

| Оригинал (шаблон / действие) | Новая версия (API / модуль) | Статус |
|---|---|---|
| Шапка `main.tmpl` (php_game `views/game.php`): Имя [уровень] → `snapshot.name/lvl`; звание → `game.rank` (наибольший `rating` ≤ рейтинга, m1/m2 по полу) → `snapshot.rank`; значок `rank/<sex>/<faction>_<rank>.gif` → `assets/ranks/<sex>_<faction>_<rank>.gif`; цвет Семьи `.fraction_N` (css4.tmpl); «У вас N фер.» + `status_ferr_coin.gif`; «Здоровье» + `status_hp.gif`; «Локация: ■ имя [x:y]» | `client/ui/Hud.js`, `CharacterSystem.snapshot` (0.14) | ✅ (картинки — после импорта) |
| Окно персонажа: `stat_and_skill.tmpl`, `item_list.tmpl` (12 слотов game.slot, «Использовать» у слота 300 при skill 6 — строки 179-196), `perk_info.tmpl` | `client/ui/char/*` (DossierTab, InventoryTab, SkillsTab), `useItem` → `item.use`, `getCharacterSheet().groups/skillDetails`, `getInventory().bagMax` (0.14.4) | ✅ |
| `battle/battle.tmpl` раунд, таймер, «Затрачено ОД» | `CombatEngine` (планирование + выполнение), `CombatUI` | ✅ |
| ba=1 отменить последнее | `combatCancelLast` | ✅ |
| ba=2 закончить ход | `combatEndTurn` | ✅ |
| ba=3/4 выйти из боя | `finishCombat` | ✅ |
| ba=5 сбежать (только при 0 ОД) | `combatFlee` | ✅ |
| ba=8 случайный противник | `combatRandomTarget` | ✅ |
| ba=11/12/13 взять в руку / снять в бою | `combatEquip` / `combatRemove` | ✅ |
| ba=14/15 зарядить/разрядить | `combatReload` / `combatUnload` | ✅ |
| ba=30 ждать 10 ОД (премиум) | `combatWait` (без премиума) | 🟡 |
| ba=50/51 [+]/[−] дистанция | `combatApproach` / `combatRetreat` | ✅ |
| ba=52 шаг по карте боя (угол) | `combatMove(angle)` | ✅ |
| ba=100/101 атака 1/2 | `combatAttack(attackSlot, targetId, hand)` | ✅ |
| ba=200 перк | `combatPerk` | ✅ |
| — (нет в оригинале) режим тестирования боя | `labInfo`, `labStartCombat`, `labSimulate`, `LabUI` | ✅ только для разработки |
| Меткость, уворот, шанс, дистанция | `combatMath.js` | ✅ по `CombatFormulaCalculator.php` |
| `building/hospital` | лечение, амнезия умений; прочее — Online | ✅ |
| `building/auct` (аукцион) | свои лоты с 10 ур.; покупка — Online | 🟡 |
| `building/workshop` (ремонт) | ремонт по `RepairCalculator` | ✅ |
| `building/training` | Online (респекты) | 🟡 |
| Магазины, ломбарды | `EconomySystem`, `TradeUI` (количество, категории, поиск, сортировка) | ✅ |
| `item_list`, `item_info2`, `loc_item_list` | `CharacterUI` (кукла, сумка, земля), `ItemCard` | ✅ (разделение стопки — нет в оригинале, см. OPEN_QUESTIONS) |
| `game/image/item`, `game/image/wall/char/av_3_*` | `assets/items`, `assets/mobs`, `assets/mobs-big` | ✅ 450 предметов, 57 мобов |
| `building/ruin` (лабиринт), `building/fishing` | `RuinSystem`, `FishingSystem` | ✅ |

| `quest/*` (задания) | `QuestSystem`, `QuestUI` | ✅; вендетта и наёмники — Online |
| `auth/join_faction.tmpl` (выбор Семьи) | `FactionUI` (`getFactionStatus`, `chooseFaction`) | ✅ |
| `perk/*` (`perk_info`, `perk_building`) | `PerkSystem`, вкладка «Умения» | ✅ |
| `main/stat_and_skill.tmpl` характеристики | `CharacterSystem` (ловкость, сообр., навык, маскировка) | 🟡 часть, тестовые числа |
| Чат, почта, торговля, кланы, казино | — | ⬜ нужен сервер |
| Регистрация и вход (`auth/*`) | — | ⬜ на стороне PHP |

Обновляйте таблицу при каждом переносе.

## Графика клетки: модели наборов (0.16–0.17)
Только внешний вид, на правила не влияет. Пока всё расставляется автоматически (`data/chunks/zone.js`),
позже — вручную через админку в том же формате:
- `props[]` с `type: 'tree'` — дерево; вид из `assets/models/trees.glb` выбирается по району (`client/world/TreeKit.js`).
- `roads[]` — `{ kit, x, z, rot?, sx?, sz?, tex, w, d }`: модель из `assets/models/streets.glb` (`client/world/StreetKit.js`);
  если набор не загрузился — плоскость `tex` размером `w×d`. Улица: перекрёсток `Street_4WayIntersection` в центре,
  `Street_4Lane` к краям клетки; плитка под домом не кладётся.
- `decor[]` с `type: 'kit'` — `{ kit, x, z, rot?, s? }`: люки, водостоки, столбики (`Prop_*`), без столкновений.
