# Архитектура

```
 ┌──────────── client/ (графика и интерфейс) ────────────┐
 │ RenderEngine · ChunkManager · Player/MonsterView       │
 │ CombatView · CombatUI · HUD · окна · DebugPanel        │
 └───────────────▲────────────────────────┬───────────────┘
        события, снимки                действия игрока
                 │      GameAPI (async)  ▼
 ┌───────────────┴────────────────────────────────────────┐
 │  LocalGameAdapter            │   PHPGameAdapter         │
 │  └ GameEngine (core/)        │   └ fetch → api.php      │
 │     FormulaEngine            │       (оригинал, MySQL)  │
 │     Character/Inventory/     │                          │
 │     Economy/Quest/Building/  │                          │
 │     CombatEngine             │                          │
 └──────────────────────────────┴──────────────────────────┘
                 data/ — оружие, монстры, баланс, чанки
```

## Главные правила
1. **Клиент ничего не считает.** Урон, ОД, попадания, награды, цены, здоровье и деньги приходят только в ответах GameAPI. Клиент рисует то, что получил.
2. **Сервер — единственный источник истины.** LocalGameAdapter отдаёт копии данных через JSON, поэтому правка объекта на клиенте ничего не меняет в логике (есть тест).
3. **Вся математика — в FormulaEngine.** Чтобы заменить формулы на оригинальные, правится один модуль, а в PHP-режиме — сервер.
4. **Правила не зависят от графики.** Бой работает в клетках (i, j) и ОД. Размер клетки в мире, модели, FPS и длительность анимаций на результат не влияют (есть тест).
5. **Всё асинхронно.** Любой вызов GameAPI возвращает Promise, поэтому переход на сервер не требует переписывать интерфейс.

## Модули
| Модуль | Файл | Отвечает за |
|---|---|---|
| GameEngine | core/GameEngine.js | состояние игры (локально), монстры, бой в мире, сохранение |
| CombatEngine | core/systems/CombatEngine.js | правила боя: поле, ОД, атаки, ход тварей, победа/поражение |
| FormulaEngine | core/formulas/FormulaEngine.js | все расчёты + журнал расчётов |
| InventorySystem | core/systems/InventorySystem.js | оружие, броня, патроны, перезарядка |
| CharacterSystem | core/systems/CharacterSystem.js | опыт, уровни, здоровье, снимок игрока |
| EconomySystem | core/systems/EconomySystem.js | цены, оплата, покупки |
| QuestSystem / BuildingSystem | core/systems/ | задания бармена; бар и лавка |
| ChunkCoords / WorldCollision | core/world/ | координаты чанков; проходимость по данным |
| ChunkManager | client/world/ChunkManager.js | загрузка/выгрузка чанков вокруг игрока |
| RenderEngine | client/engine/RenderEngine.js | сцена, камера, свет, анимации, эффекты |
| GameAPI | core/GameAPI.js | единый интерфейс + журнал вызовов |
| LocalGameAdapter | adapters/local/ | тестовый режим с ботами |
| PHPGameAdapter | adapters/php/ | HTTP-запросы к серверу оригинала |

## Система координат
Одна клетка глобальной карты оригинала `(cx, cy)` соответствует одному чанку 80×56 м. Север (`cy+1`) лежит в сторону −Z.
Внутри чанка используются локальные координаты `(lx, lz)` от его центра.
Перевод между системами: `localToWorld(cx, cy, lx, lz)` и `worldToChunk(x, z)`.

## Поток боя (как в оригинале, см. docs/ORIGINAL_COMBAT.md)
1. Тварь подходит к игроку → `api.startCombat({monsterId, playerPos, monsters})`.
2. Сервер возвращает снимок боя: поле, юниты, ОД, план, доступные клетки и действия.
3. **Планирование.** Клетка, [+]/[−] или кнопки атаки → `api.combatMove/Approach/Attack/…`. Действие попадает в план,
   ОД списываются из запаса раунда, на поле подсвечивается будущая позиция. «Отменить» → `combatCancelLast`.
4. **Выполнение.** «Закончить ход» или конец таймера → `api.combatEndTurn`. Приходят события
   (`move`, `attack`, `fail`, `death`, …), и CombatView проигрывает их по порядку.
5. Новый снимок: следующий раунд или результат боя.
