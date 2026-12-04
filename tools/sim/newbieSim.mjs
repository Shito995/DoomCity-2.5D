// Симуляция прохождения новичка с 1 до 15 уровня — ТОЛЬКО через GameAPI (как клиент), без отладочных методов.
// Бот: охотится там, где твари ему по силам, берёт и сдаёт задания в постройках, продаёт трофеи,
// покупает бутылки и снаряжение, лечится (ждёт восстановления или идёт в госпиталь), ходит по туннелю в Пустоши,
// зачищает руины по заданиям. Время — управляемые часы (ожидание = перевод часов).
//   node tools/sim/newbieSim.mjs [seed] [maxFights]
import { GameAPI } from '../../core/GameAPI.js';
import { LocalGameAdapter } from '../../adapters/local/LocalGameAdapter.js';
import { MAP, BUILDINGS, MONSTERS, CATALOG } from '../../data/registry.js';
import { chunkOrigin } from '../../core/world/ChunkCoords.js';

const cellChunk = (k) => { const [x, y] = k.split(':').map(Number); return { cx: x, cy: -y }; };
const ISLAND = (() => {   // клетки, связанные с лагерем по суше (без туннеля)
  const seen = new Set(['53:2']), q = ['53:2'];
  while (q.length) { const [x, y] = q.shift().split(':').map(Number);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${x + dx}:${y + dy}`; if (!seen.has(k) && MAP[k]?.walkable) { seen.add(k); q.push(k); } } }
  return seen;
})();
const CAMP = [490, 492, 493, 494, 495, 497, 518, 498, 505];   // постройки лагеря: задания, лечение, торговля
const WASTE = [513, 514, 515, 511, 512, 509, 508, 506, 500, 499, 503, 520, 507];

export async function simulateNewbie({ seed = 7, maxFights = 3000, log = () => {} } = {}) {
  const clock = { t: Date.UTC(2026, 0, 5, 12) };
  const adapter = new LocalGameAdapter({ seed, now: () => clock.t });
  const api = new GameAPI(adapter);
  const wait = (s) => { clock.t += s * 1000; };
  const P = () => api.player;
  const rep = { seed, fights: 0, wins: 0, losses: 0, fled: 0, deaths: 0, quests: 0, questTitles: [], ruins: 0, tunnel: 0, levels: {}, simHours: 0, money: 0, errors: [] };
  const t0 = clock.t;
  await api.init();
  const where = () => { const l = P().location; return `${l.cx}:${-l.cy}`; };
  const onIsland = () => ISLAND.has(where());
  const ev = (res) => { for (const e of res.events || []) { if (e.type === 'questDone') { rep.quests++; rep.questTitles.push(e.title); log(`✅ ${e.title}`); } if (e.type === 'ruinCleared') rep.ruins++; } return res; };
  const goTo = async (cell, local = { x: 0, z: 4 }) => { const { cx, cy } = cellChunk(cell), o = chunkOrigin(cx, cy); ev(await api.reportPosition(o.x + local.x, o.z + local.z)); wait(30); };
  const tunnel = async (toWaste) => {
    if (P().mustChooseFaction) return false;
    const from = toWaste ? 502 : 501, to = toWaste ? 501 : 502;
    await goTo(`${BUILDINGS[from].x}:${BUILDINGS[from].y}`);
    ev(await api.enterBuilding(from));
    const r = ev(await api.buildingAction(from, 'go', to));
    if (r.ok) rep.tunnel++; else rep.errors.push('tunnel: ' + r.error.message);
    return r.ok;
  };

  // Бой до конца: подойти на дальность, бить, пить бутылку при малом здоровье, перезаряжаться.
  async function fight(first) {
    let res = first;
    for (let round = 0; round < 80 && res.ok && !res.data.combat.result; round++) {
      let s = res.data.combat;
      for (let k = 0; k < 12; k++) {
        const me = s.units.find(u => u.id === 'player'), tgt = s.units.find(u => u.id === s.targetId && !u.dead);
        const atk = s.actions.find(a => a.id === 'attack' && a.enabled && !a.far && !a.healing);
        const heal = s.actions.find(a => a.id === 'attack' && a.healing && a.enabled);
        const reload = s.actions.find(a => a.id === 'reload' && a.enabled);
        let r = null;
        if (me.hp < me.maxHp * 0.35 && heal) r = await api.combatAttack(heal.attackSlot, null, heal.hand);
        else if (me.hp < me.maxHp * 0.35 && s.turn.medkit?.enabled !== false && P().medkits > 0 && !heal && s.apUsed === 0) r = await api.combatUseMedkit();
        else if (atk) r = await api.combatAttack(atk.attackSlot, s.targetId, atk.hand);
        else if (reload && s.weapon.clipMax && s.weapon.clip === 0) r = await api.combatReload();
        else if (tgt && tgt.canApproach) r = await api.combatApproach(tgt.id);
        if (!r || !r.ok) break;
        s = r.data.combat;
      }
      wait(20);
      res = ev(await api.combatEndTurn());
    }
    const result = res.data?.combat?.result;
    const fin = ev(await api.finishCombat());
    rep.fights++;
    if (result === 'win') rep.wins++; else if (result === 'lose') { rep.losses++; rep.deaths++; } else rep.fled++;
    return { result, fin };
  }

  // Восстановление: ждать регенерации (раз в 10 с), если долго — госпиталь в лагере.
  async function rest(share = 0.9) {
    for (let k = 0; k < 2000 && P().hp < P().maxHp * share; k++) { wait(10); await api.getPlayer(); }
  }

  async function campVisit() {
    if (P().mustChooseFaction) return;
    if (!onIsland()) await tunnel(false);
    for (const b of CAMP) {
      if (P().mustChooseFaction) return;
      const B = BUILDINGS[b]; await goTo(`${B.x}:${B.y}`);
      let r = ev(await api.enterBuilding(b));
      for (let guard = 0; r.ok && guard < 20; guard++) {
        const v = r.data.view;
        const a = v.actions.find(x => x.enabled && x.id === 'quest_give') || v.actions.find(x => x.enabled && x.id === 'quest_take')
          || (B.type === 1 && (v.pawn?.items || []).filter(x => x.enabled && !keep(x.itemId)).map(x => ({ id: 'sell', arg: String(x.itemId) }))[0])
          || (B.type === 3 && P().hp < P().maxHp * 0.8 && v.actions.find(x => x.enabled && x.id === 'heal'))
          || (B.type === 4 && v.actions.find(x => x.enabled && x.id === 'repair' && /\((\d+)\/(\d+)\)/.test(x.label) && (() => { const [, a, b2] = x.label.match(/\((\d+)\/(\d+)\)/); return +a < +b2 * 0.6; })()))
          || (b === 518 && P().medkits < 4 && P().money > 60 && (v.shop?.items || []).filter(x => x.enabled).map(x => ({ id: 'buy', arg: `${x.itemId}:${Math.max(1, Math.min(2, Math.floor(P().money / Math.max(1, x.unitPrice))))}` }))[0])
          || (B.type === 9 && freeSlots() < 1 && P().money > 50 && (() => { const it = P().bag.find(x => !keep(x.id) && !['weapon', 'armor'].includes(x.kind)); return null; })())
          || (B.type === 0 && b !== 518 && upgrade(v));
        if (!a || P().mustChooseFaction) break;
        r = ev(await api.buildingAction(b, a.id, a.arg));
        if (!r.ok) { rep.errors.push(`${b}/${a.id}(${a.arg}): ${r.error.message}`); break; }
        if (r.data.combat) { await fight(r); r = ev(await api.enterBuilding(b)); }
      }
      // надеть купленное
      for (const it of P().bag) if (['weapon', 'armor', 'bag'].includes(it.kind) && better(it.id)) ev(await api.equipItem(it.id));
      if (P().weapon.id === 24 && B.type === 0) { const r2 = ev(await api.enterBuilding(b)); const knife = (r2.data.view.shop?.items || []).find(x => x.enabled && x.kind === 'weapon' && !CATALOG[x.itemId].needAmmoType); if (knife) { ev(await api.buildingAction(b, 'buy', String(knife.itemId))); } }
    }
  }
  const keep = (id) => ['drink', 'ammo', 'weapon'].includes(CATALOG[id]?.kind) || questNeeds().includes(id);
  const questNeeds = () => P().quest?.targets?.items || [];
  const better = (id) => {
    const it = CATALOG[id], p = P();
    if (!it || it.minLevel > p.lvl) return false;
    if (it.kind === 'weapon') { const cur = CATALOG[p.weapon.id]; return !it.needAmmoType && it.dam > (cur?.dam || 0); }
    if (it.kind === 'armor') return true;
    if (it.kind === 'bag') return (it.slotAdd || 0) > p.bagCapacity - 5;
    return false;
  };
  const freeSlots = () => P().bagCapacity - P().bagUsed;
  const upgrade = (v) => (v.shop?.items || []).map(x => ({ ...x, id: 'buy', arg: String(x.itemId) })).find(x => x.enabled && freeSlots() > 1 && (() => { const it = CATALOG[x.itemId]; if (!it || it.minLevel > P().lvl) return false;
    if (it.kind === 'bag') return (it.slotAdd || 0) > P().bagCapacity - 5 && P().money - x.unitPrice >= 60;   // сумка побольше — первым делом
    const price = x.unitPrice; if (P().money - price < 150) return false;
    if (it.kind === 'weapon') return !it.needAmmoType && it.dam > (CATALOG[P().weapon.id]?.dam || 0) * 1.15;
    if (it.kind === 'armor') { const worn = (P().clothes?.names || []); return !worn.includes(it.name) && it.def > 0 && !P().bag.some(b => b.id === it.id); }
    return false; })());

  // Охотничья клетка: твари не сильнее уровень+1 (в начале — до 3), задания с конкретной тварью — в приоритете.
  let this_relax = 0;   // если по силам никого нет — берём тварей посильнее
  async function pickHunt() {
    const lvl = P().lvl, cap = Math.max(2, lvl) + (this_relax || 0), wanted = P().quest?.targets?.mobs || [];
    let best = null;
    for (const [k, c] of Object.entries(MAP)) {
      if (!c.walkable || !c.popId) continue;
      const { cx, cy } = cellChunk(k);
      const r = await api.getChunkMonsters(cx, cy);
      if (!r.ok || !r.data.monsters.length) continue;
      const ms = r.data.monsters, top = Math.max(...ms.map(m => m.lvl));
      if (top > cap) continue;
      const score = (ms.some(m => wanted.includes(m.type)) ? 100 : 0) + top * 3 + (ISLAND.has(k) === onIsland() ? 2 : 0);
      if (!best || score > best.score) best = { k, ms, score };
    }
    return best;
  }

  async function ruinQuests() {   // шаг «победить в руине» — идём и зачищаем
    for (const b of P().quest?.targets?.buildings || []) {
      const B = BUILDINGS[b]; if (!B || B.type !== 8) continue;
      if (ISLAND.has(`${B.x}:${B.y}`) !== onIsland()) await tunnel(!onIsland());
      await goTo(`${B.x}:${B.y}`);
      await rest(0.95);
      let r = ev(await api.buildingAction(b, 'ruin_enter'));
      for (let k = 0; k < 8 && r.ok && r.data.combat; k++) {
        const f = await fight(r);
        if (f.result !== 'win') break;
        await rest(0.9);
        const v = ev(await api.enterBuilding(b)).data.view;
        if (!v.actions.some(a => a.id === 'ruin_go')) break;
        r = ev(await api.buildingAction(b, 'ruin_go'));
      }
    }
  }

  await campVisit();
  let lastLvl = 0, sinceCamp = 0, idle = 0;
  while (rep.fights < maxFights && P().lvl < 15) {
    if (P().lvl !== lastLvl) { lastLvl = P().lvl; rep.levels[lastLvl] = { fight: rep.fights, hours: +((clock.t - t0) / 3600e3).toFixed(1) }; log(`⬆ уровень ${lastLvl} (боёв ${rep.fights})`); }
    if (P().hp <= 0 || P().hp < P().maxHp * 0.6) await rest(0.9);
    const ws = P().weapon; if (ws.maxState && ws.state != null && ws.state < ws.maxState * 0.25) sinceCamp = 99;   // нож тупится — в мастерскую
    if (P().mustChooseFaction) break;
    if (sinceCamp >= 15 || P().bagUsed >= P().bagCapacity) { await campVisit(); sinceCamp = 0; await ruinQuests(); }
    const h = await pickHunt();
    if (!h) { if (++idle > 200) { rep.errors.push('нет подходящих тварей'); break; } this_relax = Math.min(3, this_relax + 1); wait(30); continue; }
    this_relax = 0; idle = 0;
    if (ISLAND.has(h.k) !== onIsland()) await tunnel(!onIsland());
    const m = h.ms[0];
    const { cx, cy } = cellChunk(h.k), o = chunkOrigin(cx, cy);
    ev(await api.reportPosition(m.x, m.z + 1.2));
    const r = ev(await api.startCombat({ monsterId: m.id, playerPos: { x: m.x, z: m.z + 1.2 }, monsters: [] }));
    if (!r.ok) { wait(10); continue; }
    await fight(r);
    sinceCamp++;
  }
  if (P().lvl !== lastLvl) rep.levels[P().lvl] = { fight: rep.fights, hours: +((clock.t - t0) / 3600e3).toFixed(1) };
  rep.level = P().lvl; rep.money = P().money; rep.simHours = +((clock.t - t0) / 3600e3).toFixed(1);
  rep.mustChooseFaction = P().mustChooseFaction; rep.weapon = P().weapon.name; rep.clothes = P().clothes?.names || [];
  rep.activeQuests = (await api.getQuests()).data.quests.map(q => `${q.title}: ${q.goal}`);
  rep.debugCalls = api.log.filter(e => e.method.startsWith('debug')).length;
  return rep;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const rep = await simulateNewbie({ seed: +(process.argv[2] || 7), maxFights: +(process.argv[3] || 3000), log: (s) => console.log(s) });
  console.log(JSON.stringify(rep, null, 1));
}
