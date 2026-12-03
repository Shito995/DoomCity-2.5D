import { CombatView } from './CombatView.js';
import { CombatUI } from './CombatUI.js';
import { eventText } from './eventText.js';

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
    const s = res.data.combat;
    const meshes = new Map([['player', this.player.mesh]]);
    for (const u of s.units) {
      if (u.kind !== 'monster') continue;
      const it = this.monsters.get(u.id);
      if (it) { it.inCombat = true; meshes.set(u.id, it.mesh); }
    }
    this.snapshot = s;
    this.player.enabled = false;
    this.view.enter(s, meshes);
    this.render.setFocus(this.view.center);
    this.render.setZoomOverride(() => this.view.zoomToFit());
    this.render.setViewShift(true);
    this.ui.setExploreUi(false);
    this.panel.show();
    for (const ev of res.events) this.panel.log(eventText(ev, this.nameOf));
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
        this.panel.log(eventText(ev, this.nameOf));
        if (ev.type === 'defeat') this.lastDefeat = ev;
        if (ev.type === 'levelUp') this.ui.toast(`⬆ Новый уровень ${ev.lvl}! +${ev.gains.maxHp} ❤ макс, +${ev.gains.str} к силе`);
      }
    });
    this.snapshot = res.data.combat;
    this.timer = this.snapshot.secondsLeft;
    this.busy = false;
    this.refresh();
    return res;
  }

  action(a) {
    if (this.busy || !this.snapshot) return;
    const api = this.api;
    switch (a.id) {
      case 'attack': return this.run(api.combatAttack(a.index, this.snapshot.targetId));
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
    const cell = this.view.pickCell(x, y);
    if (!cell) return;
    const u = s.units.find(u => !u.dead && u.kind === 'monster' && u.i === cell.i && u.j === cell.j);
    if (u) return this.run(this.api.combatSelectTarget(u.id));
    return this.run(this.api.combatMove(cell.i, cell.j));
  }

  update(dt) {
    this.view.tick(dt);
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
    for (const u of s.units) {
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
    const loc = res.data.location;
    this.player.mesh.rotation.z = 0;
    if (res.data.result === 'lose') {
      this.player.teleport(loc.x, loc.z);
      this.render.setFocus(this.player.position, true);
    }
    this.player.enabled = true;
    this.render.setFocus(this.player.position);
    this.ui.setExploreUi(true);
    this.onEnd?.(res.data.result, { snapshot: s, defeat: this.lastDefeat });
    this.lastDefeat = null;
  }
}
