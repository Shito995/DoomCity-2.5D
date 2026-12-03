import { makeMonsterModel, animModel } from './models.js';
import { monsterVisual } from './visuals.js';
import { CLIENT_CONFIG } from '../config.js';
import { chunkOrigin, CHUNK_W, CHUNK_D } from '../../core/world/ChunkCoords.js';

const turn = (cur, target, k) => { let d = target - cur; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return cur + d * Math.min(1, k); };
const rnd = (a, b) => a + Math.random() * (b - a);

// Отображение тварей и их «бродилка» (чисто визуальная).
// Сколько их, где они живут и сколько у них здоровья — решает сервер.
export class MonsterView {
  constructor({ render, world }) {
    this.render = render;
    this.world = world;
    this.items = new Map();
  }

  get(id) { return this.items.get(id) || null; }

  sync(cx, cy, list) {
    const ids = new Set(list.map(m => m.id));
    for (const m of list) {
      let it = this.items.get(m.id);
      if (!it) {
        const mesh = makeMonsterModel(m.type);
        mesh.position.set(m.x, 0, m.z);
        mesh.rotation.y = Math.random() * 6;
        this.render.scene.add(mesh);
        it = { id: m.id, type: m.type, name: m.name, cx, cy, mesh, home: { x: m.x, z: m.z }, speed: monsterVisual(m.type).speed, wander: null, wanderT: 0, ph: 0, stun: 0, inCombat: false };
        this.items.set(m.id, it);
      } else if (!it.inCombat) it.home = { x: m.x, z: m.z };
    }
    for (const it of [...this.items.values()]) {
      if (it.cx === cx && it.cy === cy && !ids.has(it.id) && !it.inCombat) this.remove(it.id);
    }
  }

  remove(id) {
    const it = this.items.get(id);
    if (!it) return;
    this.render.scene.remove(it.mesh);
    this.items.delete(id);
  }

  removeChunk(cx, cy) {
    for (const it of [...this.items.values()]) if (it.cx === cx && it.cy === cy && !it.inCombat) this.remove(it.id);
  }

  stun(id, sec) { const it = this.items.get(id); if (it) it.stun = sec; }

  // Позиции тварей рядом — отправляются серверу при начале боя.
  positionsNear(x, z, radius = 12) {
    return [...this.items.values()].filter(it => !it.dead && Math.hypot(it.mesh.position.x - x, it.mesh.position.z - z) < radius)
      .map(it => ({ id: it.id, x: +it.mesh.position.x.toFixed(2), z: +it.mesh.position.z.toFixed(2) }));
  }

  // canAggro — можно ли сейчас нападать (игрок не в безопасной зоне, не в бою и т.д.)
  // onTrigger(id) — тварь подошла вплотную: клиент просит сервер начать бой.
  update(dt, playerPos, canAggro, onTrigger) {
    for (const it of this.items.values()) {
      if (it.inCombat || it.dead) continue;
      it.stun = Math.max(0, it.stun - dt);
      const m = it.mesh, dx = playerPos.x - m.position.x, dz = playerPos.z - m.position.z, d = Math.hypot(dx, dz);
      let tx, tz, sp;
      if (canAggro && it.stun <= 0 && d < CLIENT_CONFIG.aggroRadius) {
        if (d < CLIENT_CONFIG.combatTriggerRadius) { onTrigger(it.id); return; }
        tx = playerPos.x; tz = playerPos.z; sp = it.speed;
      } else {
        it.wanderT -= dt;
        if (it.wanderT <= 0 || !it.wander) { it.wander = { x: it.home.x + rnd(-6, 6), z: it.home.z + rnd(-6, 6) }; it.wanderT = rnd(2.5, 6); }
        tx = it.wander.x; tz = it.wander.z; sp = it.speed * 0.4;
      }
      const ddx = tx - m.position.x, ddz = tz - m.position.z, dd = Math.hypot(ddx, ddz), moving = dd > 0.3;
      if (moving) {
        const p = m.position, step = sp * dt;
        if (!this.world.isBlocked(p.x + ddx / dd * step, p.z, 0.45)) p.x += ddx / dd * step;
        if (!this.world.isBlocked(p.x, p.z + ddz / dd * step, 0.45)) p.z += ddz / dd * step;
        // твари не покидают свой чанк
        const o = chunkOrigin(it.cx, it.cy);
        p.x = Math.min(o.x + CHUNK_W / 2 - 2.5, Math.max(o.x - CHUNK_W / 2 + 2.5, p.x));
        p.z = Math.min(o.z + CHUNK_D / 2 - 2.5, Math.max(o.z - CHUNK_D / 2 + 2.5, p.z));
        m.rotation.y = turn(m.rotation.y, Math.atan2(ddx, ddz), dt * 8);
        it.ph += dt * sp * 3.5;
      }
      animModel(m, moving, it.ph);
    }
  }
}
