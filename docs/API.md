# GameAPI — методы и форматы данных

Все методы асинхронные. Ответ всегда приходит конвертом:
```json
{ "ok": true, "data": { }, "events": [ ], "player": { }, "debug": { "formulas": [ ] } }
{ "ok": false, "error": { "code": "NOT_ENOUGH_AP", "message": "Не хватает ОД: нужно 30" }, "player": { } }
```
`player` (снимок игрока) лучше присылать в каждом ответе. `debug` необязателен.

## Методы
| Метод GameAPI | Действие PHP | Параметры | data |
|---|---|---|---|
| init() | init | — | `{version, location}` |
| getPlayer() | player.get | — | `{}` (смотреть `player`) |
| resetProgress() | player.reset | — | `{location}` |
| getChunk(cx, cy) | world.chunk | `{cx, cy}` | `{chunk: Chunk \| null, monsters: Monster[]}` |
| getChunkMonsters(cx, cy) | world.monsters | `{cx, cy}` | `{monsters}` |
| reportPosition(x, z) | world.position | `{x, z}` | `{location}` |
| enterBuilding(id) | building.enter | `{id}` | `{view: BuildingView}` |
| buildingAction(id, action, arg) | building.action | `{id, action, arg}` | `{view}` + events |
| getCharacterSheet() | player.sheet | — | `{sheet: {rows, quest}}` |
| startCombat(p) | combat.start | `{monsterId, playerPos:{x,z}, monsters:[{id,x,z}]}` | `{combat: Combat}` |
| getCombat() | combat.get | — | `{combat \| null}` |
| combatSelectTarget(id) | combat.target | `{targetId}` | `{combat}` |
| combatMove(angle) | combat.move | `{angle}` | `{combat}` — шаг на 1 под углом (0 восток, 90 юг) в план |
| combatApproach(id) | combat.approach | `{targetId}` | `{combat}` — [+] шаг к цели в план |
| combatRetreat(id) | combat.retreat | `{targetId}` | `{combat}` — [−] шаг от цели в план |
| combatCancelLast() | combat.cancel | — | `{combat}` — убрать последнее из плана |
| combatRandomTarget() | combat.random | — | `{combat}` |
| combatAttack(attackSlot, targetId, hand) | combat.attack | `{attackSlot, targetId, hand}` | `{combat}` — атака 1/2 оружием руки `main`/`left` |
| combatReload() | combat.reload | — | `{combat}` |
| combatUnload() | combat.unload | — | `{combat}` |
| combatEquip(itemId) | combat.equip | `{itemId}` | `{combat}` — взять из рюкзака в руку (30 ОД) |
| combatRemove(hand) | combat.remove | `{hand}` | `{combat}` — снять (10 ОД) |
| combatPerk(perkId) | combat.perk | `{perkId}` | `{combat}` |
| combatUseMedkit() | combat.medkit | — | `{combat}` + events |
| combatWait() | combat.wait | — | `{combat}` + events |
| combatEndTurn() | combat.endTurn | — | `{combat}` + events: выполнение всего плана и ходов тварей |
| combatFlee() | combat.flee | — | `{combat}` + events |
| finishCombat() | combat.finish | — | `{result, location, lab?}` |
| getQuests() | quest.list | — | `{quests: [{questId, title, goal, text, turn, stepType, blocked, give, canCancel}], done}` |
| questCancel(id) | quest.cancel | `{questId}` | `{quests}` + events |
| questGive(id) | quest.give | `{questId}` | `{quests}` + events — шаг «отдать» (тип 3) |
| questChoose(id, turn) | quest.choose | `{questId, turn}` | `{quests}` + events — шаг выбора (155) |

| getInventory() | item.list | — | `{inventory: {slots, bag, bagUsed, bagCapacity, ground, weight, maxWeight, money}}` |
| itemInfo(itemId, state) | item.info | `{itemId, state}` | `{card}` — описание, характеристики, требования, бонусы, атаки, сравнение с надетым |
| equipItem(itemId) | item.equip | `{itemId}` | `{inventory}` |
| unequipItem(slot) | item.remove | `{slot}` | `{inventory}` — ошибка, если в сумке нет места |
| loadWeapon() / unloadWeapon() | item.load / item.unload | — | `{inventory}` |
| setAppearance({name, sexId, look}) | player.appearance | имя по правилам логина php_game; look: {skin 0–4, hair, hairColor 0–9, beard} | `{appearance}` (0.15.0) |
| useItem() | item.use | — | `{inventory, used:{itemId, healed, hpBefore, hpAfter, portionsLeft, message}}` — «Использовать» предмет из левой руки вне боя (0.14.4) |
| discardItem(itemId, n) | item.discard | `{itemId, n}` | `{inventory}` — вещь ложится на землю клетки (`loc_item`) |
| pickUpItem(uid) | item.pickup | `{uid}` | `{inventory}` |
| getPerks() | perk.list | — | `{perks: [{perkId, name, kind, need, have, canLearn, why, taught}], points}` |
| getWorldMap() | world.map | — | `{map: {cells: [{cell, name, biome, walkable, factionOwner, danger, buildings}], routes: [{from, to, fromCell, toCell, cost}], starts, capitals}, here}` — карта Города (0.13) |

Действия построек (`buildingAction`): `buy`/`sell` (`arg: "itemId:n"`), `repair`, `bank`, `bank_put`, `bank_take`, `bank_buy`,
`perk_learn`, `ruin_enter`, `ruin_go` (номер прохода), `ruin_exit`, `fish_start`, `fish_range`, `fish_tease`, `fish_jerk`, `fish_reel`, `fish_release`, `fish_cancel`.
Ошибка `НЕТ СВОБОДНОГО МЕСТА` — когда вещь не помещается в сумку.

`enterBuilding` и `buildingAction` возвращают события заданий (`questTaken`, `questStep`, `questReward`, `questDone`).
`buildingAction` может вернуть `combat` (бой в руине) или `location` (переход по туннелю). Подробно — [QUESTS.md](QUESTS.md).
| labInfo() | lab.info | — | `{lab: {mobs, weapons, armor, ammo, drinks, perks, factions, attacks}}` — режим теста боя |
| labStartCombat(setup) | lab.start | `{mobs:[{mobId,count}], weapon, left, wear, bag, skills, factionId, perks, hp, distance, seed}` | `{combat}` |
| labSimulate(setup, n) | lab.simulate | `{setup, n}` | `{sim}` — N боёв, итоги и сверка с формулами |

В событии `attack` поле `calc` содержит весь расчёт удара (ОД, шкала, дистанция, меткость, уворот, шанс, крит,
урон, броня, бонусы, броски каждого выстрела) и точные аргументы формул для сверки (`calc.args`, `calc.exact`).
Подробно — [COMBAT.md](COMBAT.md).

## Как идёт раунд
Методы `combatMove/Approach/Retreat/Attack/Reload/Unload/Equip/Remove/Perk/UseMedkit/Wait` **только планируют** действие и тратят ОД из
запаса раунда. Ничего не выполняется, пока не вызван `combatEndTurn` или не кончилось время.
В ответе на `combatEndTurn` приходят события выполнения: `move`, `attack`, `fail`, `death`, …, затем `roundSummary` и `roundStart`.

## Player (снимок игрока)
```json
{ "lvl":1, "xp":12, "xpToNext":50, "hp":42, "maxHp":50, "str":0, "maxAp":100,
  "money":12, "medkits":3, "ammo":0, "clip":0, "kills":1,
  "weapon":{"id":"fist","name":"Кулаки","icon":"👊","range":1,"clipMax":0},
  "armor":null, "quest":{"id":"gate_vermin","title":"Твари у ворот","progress":1,"need":3,"done":false},
  "location":{"cx":0,"cy":1,"x":-13.3,"z":-32.9} }
```

## Chunk (чанк = клетка глобальной карты)
```json
{ "cx":0, "cy":1, "name":"Пустошь", "biome":"wasteland", "safe":false,
  "grounds":[{"tex":"tex_dirt","x":0,"z":0,"w":80,"d":56,"rx":16,"ry":11}],
  "roads":[...], "dashes":null,
  "buildings":[{"x":-20,"z":7,"w":6,"d":0.8,"h":2.5,"tex":"tex_concrete","ruined":false,
                "buildingId":"bar","name":"...","door":{"x":-9,"z":-8.6}}],
  "props":[{"type":"car|barrel|lamp|tree|rock","x":0,"z":0,"rot":0,"fire":false,"s":1}],
  "decor":[...], "signs":[{"text":"...","x":0,"y":5,"z":0,"w":5}],
  "spawns":{...} }
```
Координаты в чанке локальные, от центра. Проходимость считается по этим же данным (`core/world/WorldCollision.js`).

## Combat (снимок боя)
```json
{ "id":"combat1", "round":2, "phase":"player|enemy|over", "result":null|"win"|"lose"|"fled",
  "secondsLeft":87, "grid":{"n":7,"cell":1.4,"ox":-10.2,"oz":-35.1,"blocked":[false,...]},
  "ap":60, "apUsed":40, "maxAp":100, "moveCost":10,
  "plan":[{"type":"step","label":"Подойти к «Крыса-мутант»","ap":10,"i":3,"j":3},{"type":"attack","label":"Удар → Крыса-мутант","ap":20}],
  "planPos":{"i":3,"j":3},
  "units":[{"id":"player","kind":"player","name":"Вы","i":3,"j":4,"hp":42,"maxHp":50,"dead":false},
           {"id":"m5","kind":"monster","type":"rat","name":"Крыса-мутант","lvl":1,"group":2,"i":3,"j":2,"hp":22,"maxHp":22,"distance":1,"canApproach":true,"canRetreat":true}],
  "targetId":"m5",
  "reachable":[{"i":2,"j":4,"cost":10}],
  "actions":[{"id":"attack","index":0,"label":"Удар","ap":20,"enabled":false,"reason":"Далеко"},
             {"id":"medkit","label":"💊 Аптечка ×1","ap":20,"enabled":false,"reason":"Здоровье полное"}],
  "turn":{"wait":{"ap":10,"enabled":true},"cancel":{"enabled":true},"endTurn":{"enabled":true},"flee":{"enabled":false,"reason":"Только пока не потрачены ОД"}},
  "weapon":{"id":"fist","name":"Кулаки","icon":"👊","range":1,"clip":0,"clipMax":0,"ammo":0},
  "stats":{"dealt":0,"taken":0}, "loot":null }
```
Клиент только показывает `reachable`, `actions[].enabled` и `reason`: они рассчитываются на сервере.

## События (events)
| type | поля |
|---|---|
| combatStart | monsters:[{id,name}] |
| roundStart | round, ap |
| move | unitId, path:[{i,j}], ap |
| attack | attackerId, targetId, attack, ranged, ap, chance, hit, crit, damage, targetHp |
| fail | unitId, action, reason («Слишком далеко», «Нет патронов», «Путь занят», «Цель уже повержена») |
| planned / cancelled | action |
| death | unitId, reward:{xp,money,items:[{id,amount}]} |
| levelUp | lvl, gains:{maxHp,str} |
| heal | unitId, amount, ap? |
| reload | amount, ap |
| wait | ap |
| turnEnd | round |
| roundSummary | round, dealt, taken, healed |
| victory | loot |
| defeat | moneyLost, hp, respawn:{cx,cy,x,z} |
| fled | — |
| purchase | itemId, price |

## Коды ошибок
`NOT_ENOUGH_AP, OUT_OF_RANGE, TURN_DONE, NOTHING_TO_CANCEL, AP_ALREADY_USED, CANT_APPROACH, CANT_RETREAT, NO_AMMO, NO_PATH, NO_TARGET, NOT_YOUR_TURN, TIME_UP, COMBAT_OVER, NOT_ON_EDGE, NO_COMBAT, IN_COMBAT, SAFE_ZONE, NO_MONSTER, NOT_ENOUGH_MONEY, ALREADY_OWNED, FULL_HP, NO_MEDKIT, BAD_ACTION, UNKNOWN_METHOD, NETWORK, TIMEOUT, HTTP_<код>, BAD_JSON, BAD_RESPONSE`.
Если сервер получает `TIME_UP`, клиент сам вызывает `combatEndTurn`.
