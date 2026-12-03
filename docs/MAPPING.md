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
| `game.map` (loc_x, loc_y, move_cost, pop_id, info_id) | чанки (`data/chunks/zone.js`), клетка [x:y] = чанк (x, −y) | ✅ зона новичка (11 клеток) |
| `game.building` (b_id, type, status, loc) + `building_type` | постройки в чанках, поведение по типу (`BuildingSystem`) | 🟡 магазин, ломбард, госпиталь, Штаб; остальное ⬜ |
| `game.building_shop_item` (cost, cost_type) | ассортимент и цены магазинов | ✅ |
| `game.faction` (1–5, 10 «Новичок») + цвета `.fraction_N` | `FACTIONS` | ✅ |
| `game.respawn`, `start_item` (partner 0), `reg_defined_params` | старт и возрождение | ✅ старт [53:2] — подтверждён владельцем |
| `game.quest_list`, `quest_building` | список заданий Штаба (показ) | 🟡 шаги `quest_turn` — ⬜, задания в игре — ⚠ тест |
| `game.perk`, `perk_need` | импортированы в `content.json` | ⬜ |
| `game.level_delta`, `skill`, `slot`, `stat` | справочники | ✅ |

## Правила (код сервера)
| Оригинал | Новая версия | Статус |
|---|---|---|
| Уровень и характеристики из навыков (`LevelStatCalculator`, ALTERNATIVE_LEVEL) | `FormulaEngine.levelAndStats` | ✅ |
| Макс. здоровье, ОД (`DerivedStatsCalculator`) | `maxHp`, `maxAp` | ✅ (бонусы вещей `game.bonus` — ⬜) |
| Регенерация (`hpPerTick`, раз в 10 с) | `GameEngine.regen` | ✅ |
| Меткость, уворот, дальность, шанс, крит (`battle.pm:592-688`) | `accuracy`, `evasion`, `rangeCoefficient`, `hitChance`, `critChance` | ✅ |
| Защита новичка: моб < 10 ур. против бойца < 10 боёв (`battle.pm:629`) | `accuracy({ newbieShield })` | ✅ |
| Урон min/max, броня процентом и безусловная, крит (`battle.pm:645-760`) | `damageRange`, `mitigate` | ✅ |
| Рост навыков (оружие, броня, уворот), пирамида, NOOB_EXP_HALAVA ×5 до 15 ур. | `skillGain`, `armorSkillGain`, `evasionSkillGain`, `pyramid`, `noobMultiplier` | ✅ (где именно умножается ×5 — ⚠ допущение) |
| Бутылки лечат («Бухнуть», атака 200) | `drinkHeal` | ✅ (опьянение — ⬜) |
| Смерть: −0.05 к боевым навыкам > 15 (`applyDeathPenalty`) | `deathPenalty`, `CharacterSystem.applyDeath` | ✅ (шок смерти — ⬜; здоровье после смерти — ⚠ тест) |
| Цены магазина и скупки (`Shop/PawnPriceCalculator`) | `shopPrice`, `pawnPrice` | ✅ до 15 ур. (запасы магазина — ⬜) |
| Госпиталь (`hospitalHealCost`) | `hospitalCost` | ✅ |
| Выбор Семьи на 15 ур. (`TestGame.pm:3874`, `COM_END_KMB`, `FactionChoiceService`) | `GameEngine.chooseFaction`, `gate()`, `FactionUI` | ✅ |
| Бонус Семьи (`game.bonus`, bonus_id = faction_id) | `CharacterSystem.bonuses` → формулы боя | ✅ (бонусы званий по рейтингу — ⬜) |
| Столица Семьи (`game.respawn`, city 0), квартал (`map.faction_owner`) | чанки кварталов, `_homeChunk` | ✅ |
| ОД моба | формула игрока | ⚠ допущение |
| Поле боя 10×7, непрерывные координаты | поле 7×7 клеток, расстояние − 0.5 клетки | ⚠ адаптация |

## Функции и экраны
| Оригинал (шаблон / действие) | Новая версия (API / модуль) | Статус |
|---|---|---|
| `battle/battle.tmpl` раунд, таймер, «Затрачено ОД» | `CombatEngine` (планирование + выполнение), `CombatUI` | ✅ |
| ba=1 отменить последнее | `combatCancelLast` | ✅ |
| ba=2 закончить ход | `combatEndTurn` | ✅ |
| ba=3/4 выйти из боя | `finishCombat` | ✅ |
| ba=5 сбежать (только при 0 ОД) | `combatFlee` | ✅ |
| ba=8 случайный противник | `combatRandomTarget` | ✅ (кнопки в интерфейсе пока нет) |
| ba=11/12/13 надеть/снять в бою | — | ⬜ |
| ba=14/15 зарядить/разрядить | `combatReload` / — | 🟡 |
| ba=30 ждать 10 ОД (премиум) | `combatWait` (без премиума) | 🟡 |
| ba=50/51 [+]/[−] дистанция | `combatApproach` / `combatRetreat` | ✅ |
| ba=52 шаг по карте боя | `combatMove` (клетка) | ✅ |
| ba=100/101 атака 1/2 | `combatAttack(index)` | ✅ |
| ba=200 перк | — | ⬜ |
| Меткость, уворот, шанс, дистанция (`test.pl`, `accuracy.pl`) | `FormulaEngine.accuracy/evasion/hitChance/rangeFactor` | 🟡 черновики оригинала |
| `building/hospital` | — | ⬜ (пункт 4) |
| `building/auct` (аукцион) | — | ⬜ |
| `building/workshop` (ремонт) | — | ⬜ |
| `building/training` | — | ⬜ |
| Магазины, ломбарды | `BuildingSystem` (shop 1000437) | 🟡 ассортимент тестовый |
| Паб «Hunter's Pub» 1000452 | `BuildingSystem` (bar): выпивка, ночлег, слухи, предыстория, Семьи, задания | 🟡 услуги тестовые |
| `quest/*` (задания, вендетта, наёмники) | `QuestSystem` | 🟡 задания тестовые |
| `auth/join_faction.tmpl` (выбор Семьи) | `FactionUI` (`getFactionStatus`, `chooseFaction`) | ✅ |
| `perk/*` | — | ⬜ (пункт 5) |
| `main/stat_and_skill.tmpl` характеристики | `CharacterSystem` (ловкость, сообр., навык, маскировка) | 🟡 часть, тестовые числа |
| Чат, почта, торговля, кланы, казино | — | ⬜ нужен сервер |
| Регистрация и вход (`auth/*`) | — | ⬜ на стороне PHP |

Обновляйте таблицу при каждом переносе.
