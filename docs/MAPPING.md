# Таблица соответствия: оригинал (Perl/PHP) → новая версия

Статусы: ✅ перенесено · 🟡 частично или с тестовыми числами · ⬜ ещё нет · ❓ в оригинале неизвестно.

## Данные
| Оригинал | Новая версия | Статус |
|---|---|---|
| Тексты `game.info_text0` / CSV `TheLastCity_text2translate.csv` | `data/original/generated/texts.ru.json` (импорт) | ✅ тексты |
| Предметы 2000024, 2000139, 2000031, 2000041, 2000185, 2000172, 2000300, 2000086 (имя, описание) | `data/original/items.js` | ✅ |
| `game.item` (dam, range, need_ammo_num, slot_id, attack_1/2_type) | `data/test/items.js` → потом `data/original/db` | 🟡 тестовые числа |
| `game.attack_type` (bonus_acc, bonus_dam, ammo_cost, bonus_crit, ap_cost) | атаки в `data/test/items.js` (acc, dmg, ammo, crit, ap) | 🟡 |
| `game.bonus` (b_weapon_acc, b_attack_od, …) | — | ⬜ |
| Мобы 600141, 600142, 600144, 600145, 600147, 600148 (имя, уровень, оружие, описание) | `data/original/monsters.js` | ✅ |
| Параметры мобов (HP, урон, ОД, опыт, деньги) | `data/test/monsters.js` | 🟡 ❓ таблица неизвестна |
| Семьи faction_id 1…5, тексты 600101…600105, цвета `.fraction_N` | `data/original/families.js` | ✅ (номер Полиции 5 — 🟡) |
| Клетки карты 3001017, 3000908; здания 1000452, 1000437; норы 1000461, 1000394 | `data/original/locations.js`, `data/chunks/*.js` | 🟡 тексты есть, координаты loc_x/loc_y из БД — нет |
| `game.map` (loc_x, loc_y, info_id, картинки) | чанк = клетка (`core/world/ChunkCoords.js`) | 🟡 |
| Предыстория 600014 | `data/original/texts.js` | ✅ |
| Перки, состояния (опьянение, оглушение, кровотечение, слепота) | — | ⬜ |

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
| `faction/*`, выбор Семьи `auth/reg4.tmpl` | — | ⬜ (пункт 2) |
| `perk/*` | — | ⬜ (пункт 5) |
| `main/stat_and_skill.tmpl` характеристики | `CharacterSystem` (ловкость, сообр., навык, маскировка) | 🟡 часть, тестовые числа |
| Чат, почта, торговля, кланы, казино | — | ⬜ нужен сервер |
| Регистрация и вход (`auth/*`) | — | ⬜ на стороне PHP |

Обновляйте таблицу при каждом переносе.
