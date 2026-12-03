import { portraitHtml } from '../engine/textures.js';
import { monsterVisual, itemIcon } from '../characters/visuals.js';

const $ = (id) => document.getElementById(id);

// Нижняя панель боя (как страница боя оригинала): раунд и таймер, здоровье и ОД,
// противники с дистанцией и [+]/[−], список запланированных действий, атаки выбранной цели.
// Все цифры и доступность кнопок приходят из снимка боя (API).
export class CombatUI {
  constructor({ onAction, onSelectTarget, onNext }) {
    this.root = $('battle');
    this.logLines = [];
    this.root.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-b]');
      if (b) {
        if (b.disabled) return;
        if (b.dataset.b === 'next') { onNext(); return; }
        onAction({ id: b.dataset.b, index: b.dataset.i !== undefined ? +b.dataset.i : undefined, targetId: b.dataset.t });
        return;
      }
      const u = ev.target.closest('[data-u]');
      if (u) onSelectTarget(u.dataset.u);
    });
  }

  show() { this.root.style.display = 'block'; this.logLines = []; $('blog').innerHTML = ''; }
  hide() { this.root.style.display = 'none'; }

  log(text) {
    if (!text) return;
    this.logLines.unshift(text);
    this.logLines = this.logLines.slice(0, 4);
    $('blog').innerHTML = this.logLines.map(x => `<div>${x}</div>`).join('');
  }

  setTimer(s, snapshot, busy) {
    $('bTimer').textContent = snapshot.result ? 'Бой окончен' : busy && snapshot.phase === 'player' ? '⏳ Ход сделан, ждите…' : `⏱ ${Math.ceil(s)} сек`;
  }

  render(s, { busy = false, timer = s.secondsLeft } = {}) {
    const me = s.units.find(u => u.id === 'player');
    $('bRound').textContent = 'Идёт раунд ' + s.round;
    this.setTimer(timer, s, busy);
    $('bHp').textContent = `❤ ${me.hp} / ${me.maxHp}`;
    $('bHpBar').style.width = Math.max(0, me.hp / me.maxHp * 100) + '%';
    $('bAp').textContent = `ОД осталось ${s.ap} / ${s.maxAp}`;
    $('bApBar').style.width = (s.ap / s.maxAp * 100) + '%';
    $('bEnemies').innerHTML = s.units.filter(u => u.kind === 'monster').map(u => {
      const v = monsterVisual(u.type);
      const mv = u.dead ? '' : `<span class="ed"><button class="mv" data-b="approach" data-t="${u.id}" ${busy || !u.canApproach ? 'disabled' : ''}>+</button>
        ${u.distance}<button class="mv" data-b="retreat" data-t="${u.id}" ${busy || !u.canRetreat ? 'disabled' : ''}>−</button></span>`;
      return `<div class="eu ${u.id === s.targetId && !u.dead ? 'sel' : ''} ${u.dead ? 'dead' : ''}" data-u="${u.id}">
        <span class="ep">${portraitHtml(v.art, v.emoji)}</span><span class="en">${u.name} [${u.lvl}]</span>
        <span class="eh">${u.dead ? '☠ убит' : `❤ ${u.hp}/${u.maxHp}`}</span>${mv}</div>`;
    }).join('');
    const tgt = s.units.find(u => u.id === s.targetId && !u.dead);
    $('bDesc').textContent = tgt ? `${tgt.desc} Оружие: ${tgt.weaponName}.` : '';
    const w = s.weapon;
    $('bWpn').innerHTML = `${itemIcon(w.id)} <b>${w.name}</b> · дальность ${w.range}` + (w.clipMax ? ` · заряжено ${w.clip}/${w.clipMax} · патроны ${w.ammo}` : '');
    $('bPlan').innerHTML = `Затрачено ОД: <b>${s.apUsed}</b> / <b>${s.maxAp}</b>` +
      (s.plan.length ? '<br>' + s.plan.map(a => `<span class="pi">${a.label} (${a.ap})</span>`).join('') : ' — действий пока нет');
    $('bAtks').innerHTML = s.actions.map(a => {
      const dis = busy || !a.enabled;
      const warn = a.reason && ['Слишком далеко', 'Нет патронов', 'Нет ОД'].includes(a.reason) ? `<em>${a.reason}</em> ` : '';
      const cls = a.id === 'attack' ? 'btn atk' : 'btn';
      return `<button class="${cls}" data-b="${a.id}" ${a.index !== undefined ? `data-i="${a.index}"` : ''} ${dis ? 'disabled' : ''} title="${a.reason || ''}">${warn}${a.label} (${a.ap} ОД)</button>`;
    }).join('');
    $('bCancel').disabled = busy || !s.turn.cancel.enabled;
    $('bWait').textContent = `Ждать (${s.turn.wait.ap})`;
    $('bWait').disabled = busy || !s.turn.wait.enabled;
    $('bEnd').disabled = busy || !s.turn.endTurn.enabled;
    $('bRun').disabled = busy || !s.turn.flee.enabled;
    $('bRun').title = s.turn.flee.reason || '';
    $('bControls').style.display = s.result ? 'none' : 'block';
    $('bResult').style.display = s.result ? 'block' : 'none';
  }
}
