import { CombatView } from './CombatView.js';
import { CombatUI } from './CombatUI.js';
import { eventText } from './eventText.js';
import { makeMonsterModel } from '../characters/models.js';

// CombatController — связывает API, графику боя и панель боя.
// Порядок всегда один: действие игрока → запрос в API → события → анимации → новый снимок.
export class CombatController {
  constructor({ api, render, monsters, player, ui }) {
    Object.assign(this, { api, render, monsters, player, ui });
    this.view = new CombatView({ render });
    this.panel = new CombatUI({
      onAction: (a) => this.action(a),
      onSelectTarget: (id) => this.run(this.api.combatSelectTarget(id)),
      onNext: () => this.finish()
    });
    this.snapshot = null;
    this.busy = false;
    this.timer = 0;
    this.starting = false;
    this.onEnd = null;
  }

  get active() { return !!this.snapshot || this.starting; }

  nameOf = (id) => this.snapshot?.units.find(u => u.id === id)?.name || id;

  async start(monsterId) {
    if (this.active) return;
    this.starting = true;
    const pos = this.player.position;
    const res = await this.api.startCombat({
      monsterId,
      playerPos: { x: +pos.x.toFixed(2), z: +pos.z.toFixed(2) },
      monsters: this.monsters.positionsNear(pos.x, pos.z)
    });
    this.starting = false;
    if (!res.ok) { this.monsters.stun(monsterId, 3); this.ui.toast(res.error.message); return; }
    const meshes = new Map([['player', this.player.mesh]]);
    for (const u of res.data.combat.units) {
      if (u.kind !== 'monster') continue;
      const it = this.monsters.get(u.id);
      if (it) { it.inCombat = true; meshes.set(u.id, it.mesh); }
    }
    this._begin(res, meshes);
  }

  // Режим тестирования: бой с любыми мобами оригинала прямо на месте игрока (модели временные).
  async startLab(setup) {
    if (this.active) return;
    this.starting = true;
    const pos = this.player.position;
    const res = await this.api.labStartCombat({ ...setup, anchor: { x: +pos.x.toFixed(2), z: +pos.z.toFixed(2) } });
    this.starting = false;
    if (!res.ok) { this.ui.toast(res.error.message); return; }
    this.startTemp(res);
  }

  // Бой с тварями, которых нет на карте (режим теста, руины): модели создаются на время боя.
  startTemp(res) {
    const pos = this.player.position;
    const meshes = new Map([['player', this.player.mesh]]);
    this.labMeshes = [];
    for (const u of res.data.combat.units) {
      if (u.kind !== 'monster') continue;
      const m = makeMonsterModel(u.type);
      this.render.scene.add(m);
      this.labMeshes.push(m);
      meshes.set(u.id, m);
    }
    this.labReturn = { x: pos.x, z: pos.z };
    this._begin(res, meshes);
  }

  _begin(res, meshes) {
    const s = res.data.combat;
    this.snapshot = s;
    this.player.enabled = false;
    this.view.enter(s, meshes);
    this.ui.setExploreUi(false);
    this.render.setViewShift(false);
    this.render.setViewportFraction(this.ui.sceneFraction?.() ?? 0.54);   // верх — сцена, низ — управление
    this.render.setBottomReserve(86);
   // свёрнутый журнал боя (74 px + отступы) — поле боя над ним
    this.player.avatar?.setCombat(true);   // боевая стойка по оружию
    this.render.setFocus(this.view.frame().center, true);
    this.render.setZoomOverride(() => this.view.zoomToFit());
    this.render.setOcclusionTargets([...meshes.values()]);
    // Отладка (?debug=1): кнопка 🧭 — координаты боя, клетки поля, препятствия карты под полем.
    const dbg = document.getElementById('bDbg');
    if (dbg) { dbg.hidden = !this.ui.debug?.(); dbg.onclick = () => this.view.setDebug(!this.view.debug, this.ui.obstaclesIn); }
    this.panel.show();
    for (const ev of res.events) this.panel.event(ev, this.nameOf);
    this.timer = s.secondsLeft;
    this.refresh();
  }

  refresh() {
    if (!this.snapshot) return;
    this.view.update(this.snapshot, this.busy);
    this.panel.render(this.snapshot, { busy: this.busy, timer: this.timer });
  }

  async run(promise) {
    this.busy = true;
    this.refresh();
    const res = await promise;
    if (!res.ok) {
      this.busy = false;
      this.panel.log('🚫 ' + res.error.message);
      if (res.error.code === 'TIME_UP') return this.run(this.api.combatEndTurn());
      this.refresh();
      return res;
    }
    await this.view.play(res.events, {
      onEvent: (ev) => {
        this.panel.event(ev, this.nameOf);
        if (ev.type === 'defeat') this.lastDefeat = ev;
        if (ev.type === 'levelUp') this.ui.toast(`⬆ Новый уровень ${ev.lvl}!`);
        if (ev.type === 'itemBroken') this.ui.toast(eventText(ev, this.nameOf));
      }
    });
    this.snapshot = res.data.combat;
    this.timer = this.snapshot.secondsLeft;
    this.busy = false;
    this.refresh();
    // убегающий не действует: раунды идут сами, пока не закончится побег
    if (this.snapshot.escapeRounds != null && !this.snapshot.result) setTimeout(() => this.run(this.api.combatEndTurn()), 500);
    return res;
  }

  action(a) {
    if (this.busy || !this.snapshot) return;
    const api = this.api;
    switch (a.id) {
      case 'attack': return this.run(api.combatAttack(a.slot, this.snapshot.targetId, a.hand));
      case 'equip': return this.run(api.combatEquip(a.itemId));
      case 'perk': return this.run(api.combatPerk(a.perkId));
      case 'unload': return this.run(api.combatUnload());
      case 'approach': return this.run(api.combatApproach(a.targetId));
      case 'retreat': return this.run(api.combatRetreat(a.targetId));
      case 'cancel': return this.run(api.combatCancelLast());
      case 'reload': return this.run(api.combatReload());
      case 'medkit': return this.run(api.combatUseMedkit());
      case 'wait': return this.run(api.combatWait());
      case 'end': return this.run(api.combatEndTurn());
      case 'run': return this.run(api.combatFlee());
    }
  }

  tap(x, y) {
    const s = this.snapshot;
    if (!s || this.busy || s.phase !== 'player' || s.result) return;
    const unitId = this.view.pickUnit(x, y);
    if (unitId) return this.run(this.api.combatSelectTarget(unitId));
    const p = this.view.pickPoint(x, y);
    if (!p) return;
    const near = s.units.find(u => !u.dead && u.kind === 'monster' && Math.hypot(u.x - p.x, u.y - p.y) < 0.6);
    if (near) return this.run(this.api.combatSelectTarget(near.id));
    // шаг (ba=52) в сторону нажатой точки от позиции «после плана»
    // зелёная клетка — дойти до неё сразу: нужное число шагов в её сторону
    const cell = this.view.stepsTo(s, Math.floor(p.x), Math.floor(p.y));
    if (cell) return this.walkSteps(cell.angle, cell.k);
    const angle = Math.atan2(p.y - s.planPos.y, p.x - s.planPos.x) * 180 / Math.PI;
    if (Math.hypot(p.y - s.planPos.y, p.x - s.planPos.x) < 0.2) return;
    return this.run(this.api.combatMove(+angle.toFixed(1)));
  }

  async walkSteps(angle, k) {
    for (let i = 0; i < k; i++) {
      const r = await this.run(this.api.combatMove(+angle.toFixed(1)));
      if (!r?.ok && r !== undefined) break;
    }
  }

  update(dt) {
    this.view.tick(dt);
    if (this.snapshot && this.view.snapshot) this.render.setFocus(this.view.frame().center);   // камера следует за участниками
    const s = this.snapshot;
    if (!s || this.busy || s.result || s.phase !== 'player') return;
    const before = Math.ceil(this.timer);
    this.timer -= dt;
    if (this.timer <= 0) { this.panel.log('⏱ Время вышло — ход переходит противнику'); this.run(this.api.combatEndTurn()); }
    else if (Math.ceil(this.timer) !== before) this.panel.setTimer(this.timer, s, this.busy);
  }

  async finish() {
    const s = this.snapshot;
    if (!s || this.busy) return;
    this.busy = true;
    const res = await this.api.finishCombat();
    this.busy = false;
    if (!res.ok) { this.panel.log('🚫 ' + res.error.message); return; }
    for (const m of this.labMeshes || []) this.render.scene.remove(m);
    this.labMeshes = null;
    for (const u of res.data.lab ? [] : s.units) {
      if (u.kind !== 'monster') continue;
      const it = this.monsters.get(u.id);
      if (!it) continue;
      it.inCombat = false;
      if (u.dead) { it.dead = true; setTimeout(() => this.monsters.remove(u.id), 1500); }
      else { it.home = { x: it.mesh.position.x, z: it.mesh.position.z }; it.stun = 6; }
    }
    this.snapshot = null;
    this.view.hide();
    this.panel.hide();
    this.render.setZoomOverride(null);
    this.render.setViewShift(false);
    this.render.setOcclusionTargets(null);
    this.view.setDebug(false);
    this.render.setViewportFraction(1);
    this.render.setBottomReserve(0);
    const loc = res.data.location;
    this.player.mesh.rotation.z = 0;
    this.player.avatar?.revive(); this.player.avatar?.setCombat(false);
    if (res.data.lab && this.labReturn) { this.player.teleport(this.labReturn.x, this.labReturn.z); this.labReturn = null; }
    else if (res.data.result === 'lose') {
      this.player.teleport(loc.x, loc.z);
      this.render.setFocus(this.player.position, true);
    }
    this.player.enabled = true;
    this.player.unstick();   // после боя внутри дома — выйти на ближайшее свободное место
    this.render.setFocus(this.player.position);
    this.ui.setExploreUi(true);
    this.onEnd?.(res.data.result, { snapshot: s, defeat: this.lastDefeat, lab: !!res.data.lab });
    this.lastDefeat = null;
  }
}
