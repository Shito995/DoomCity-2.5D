import * as THREE from 'three';
import { makeHuman, animModel, attachWeapon, weaponMesh, weaponKind } from './models.js';
import { HeroAvatar } from './HeroAvatar.js';
import { gearColors } from './itemColor.js';
import { PLAYER_VISUAL, heroLook } from './visuals.js';
import { attachHeroSprite, removeHeroSprite, hasHeroSprite } from './heroSprite.js';
import { CLIENT_CONFIG } from '../config.js';
import { worldToChunk, chunkKey } from '../../core/world/ChunkCoords.js';

const turn = (cur, target, k) => { let d = target - cur; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return cur + d * Math.min(1, k); };

// Свободная ходьба по чанку (как в браузерной версии — переход между клетками карты).
// Позиция внутри чанка — визуальная; при смене чанка клиент сообщает серверу (reportPosition).
export class PlayerController {
  constructor({ render, world, api, input }) {
    Object.assign(this, { render, world, api, input });
    this.mesh = makeHuman(PLAYER_VISUAL.colors);
    this.mesh.rotation.y = Math.PI;
    render.scene.add(this.mesh);
    // 0.15.0: 3D-герой поверх простой модели; пока грузится — видна простая
    this.avatar = this.mesh.userData.avatar = new HeroAvatar(this.mesh);
    this.target = null;
    this.pendingDoor = null;
    this.nearDoor = null;
    this.enabled = true;
    this.stuckT = 0;
    this.ph = 0;
    this.chunk = null;
    this.onArriveDoor = null;
    this.onChunkChange = null;
  }

  get position() { return this.mesh.position; }

  teleport(x, z) {
    this.mesh.position.set(x, 0, z);
    this.target = null;
    this.pendingDoor = null;
  }

  // Облик по Семье (только графика). Нет спрайта — остаётся low-poly модель.
  // Внешность из снимка игрока (пол, кожа, причёска) и надетая одежда
  setAppearance(p) {
    if (!p) return;
    this.avatar.build(p.sexId || 1, p.look || {}).then(() => {
      for (const ch of this.mesh.children) if (ch !== this.avatar.model) ch.visible = false;   // прячем простую модель
      removeHeroSprite(this.mesh); this.lookId = undefined;
      this.setWeapon(this._wpn, true);
      if (this._wear) this.setGear(this._wear, true);
    }).catch(e => console.warn('3D-герой не загрузился', e));
  }
  setGear(wear, force = false) {
    const key = JSON.stringify(wear || {});
    if (!force && key === this._wearKey) return;
    this._wear = wear; this._wearKey = key;
    gearColors(wear || {}).then(g => this.avatar.setGear(g));
  }

  setLook(familyId) {
    if (this.avatar.ready) return;   // свой 3D-герой важнее рисованного облика Семьи
    if (this.lookId === familyId) return;
    this.lookId = familyId;
    const look = heroLook(familyId);
    if (look && hasHeroSprite(look.key)) attachHeroSprite(this.mesh, look); else removeHeroSprite(this.mesh);
  }

  setWeapon(id, force = false) {
    if (!force && this.mesh.userData.wpnId === id && this._wpn === id) return;
    this._wpn = id;
    attachWeapon(this.mesh, id);
    this.avatar.setWeapon(id != null ? weaponMesh(id) : null, id != null ? weaponKind(id) : null);
  }

  // 0.14.11: боец оказался внутри постройки или предмета (поле боя оригинала не знает стен — бой мог идти «сквозь» дом).
  // Ищем ближайшее свободное место кольцами вокруг и ставим туда. Только графика: место в игре (клетка) не меняется.
  unstick() {
    const p = this.mesh.position, r = CLIENT_CONFIG.playerRadius, w = this.world;
    if (!w.collision?.exists(p.x, p.z) || !w.collision.inObstacle(p.x, p.z, r * 0.5)) return false;
    for (let d = 0.5; d <= 60; d += 0.5) {
      const n = Math.max(12, Math.round(d * 8));
      for (let i = 0; i < n; i++) {
        const a = i / n * Math.PI * 2, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
        if (!w.isBlocked(x, z, r + 0.1)) { this.teleport(x, z); return true; }
      }
    }
    return false;
  }

  goTo(p, door = null) { this.target = new THREE.Vector3(p.x, 0, p.z); this.pendingDoor = door; }

  update(dt) {
    const m = this.mesh;
    if (!this.enabled) { this.target = null; return; }
    if (!this._unstickT || (this._unstickT -= dt) <= 0) { this._unstickT = 0.5; this.unstick(); }   // раз в полсекунды: не застрял ли
    let mv = null;
    const kd = this.input.keyDirection();
    if (kd) { mv = kd; this.target = null; this.pendingDoor = null; }
    else if (this.target) {
      const dx = this.target.x - m.position.x, dz = this.target.z - m.position.z, d = Math.hypot(dx, dz);
      if (d < 0.2) this.target = null; else mv = { x: dx / d, z: dz / d };
    }
    if (mv) {
      const sp = CLIENT_CONFIG.playerSpeed * dt, r = CLIENT_CONFIG.playerRadius, p = m.position, ox = p.x, oz = p.z;
      if (!this.world.isBlocked(p.x + mv.x * sp, p.z, r)) p.x += mv.x * sp;
      if (!this.world.isBlocked(p.x, p.z + mv.z * sp, r)) p.z += mv.z * sp;
      const moved = Math.hypot(p.x - ox, p.z - oz);
      if (this.target && moved < sp * 0.25) { this.stuckT += dt; if (this.stuckT > 0.3) { this.target = null; this.stuckT = 0; } } else this.stuckT = 0;
      m.rotation.y = turn(m.rotation.y, Math.atan2(mv.x, mv.z), dt * 12);
      this.ph += dt * 11;
    }
    animModel(m, !!mv, this.ph);

    // двери рядом
    // ближайшая постройка: у двери или вплотную к любой её стене
    const P = m.position, R = CLIENT_CONFIG.doorRadius;
    const gap = (d) => d.rect ? Math.hypot(Math.max(d.rect.minX - P.x, 0, P.x - d.rect.maxX), Math.max(d.rect.minZ - P.z, 0, P.z - d.rect.maxZ)) : Infinity;
    let best = null, bestD = Infinity;
    for (const d of this.world.doors) { const k = Math.min(Math.hypot(P.x - d.x, P.z - d.z), gap(d) + 0.2); if (k < R && k < bestD) { best = d; bestD = k; } }
    this.nearDoor = best;
    if (this.nearDoor && this.pendingDoor && this.nearDoor.buildingId === this.pendingDoor.buildingId && !this.target) {
      const d = this.pendingDoor; this.pendingDoor = null; this.onArriveDoor?.(d);
    }

    // смена чанка → догрузить соседей и сообщить серверу
    const c = worldToChunk(m.position.x, m.position.z), key = chunkKey(c.cx, c.cy);
    if (key !== this.chunk) { this.chunk = key; this.onChunkChange?.(c); }
  }
}
