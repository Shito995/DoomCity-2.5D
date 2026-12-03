import { portraitHtml } from '../engine/textures.js';
import { monsterVisual } from '../characters/visuals.js';

const $ = (id) => document.getElementById(id);

// Нижняя панель боя. Рисует снимок боя, полученный от API, и передаёт нажатия контроллеру.
// Все цифры (ОД, здоровье, патроны, дистанции, доступность кнопок) приходят из снимка.
export class CombatUI {
  constructor({ onAction, onSelectTarget, onNext }) {
    this.root = $('battle');
    this.logLines = [];
    this.root.addEventListener('click', (ev) => {
      const el = ev.target.closest('[data-b],[data-u]');
      if (!el || el.disabled) return;
      if (el.dataset.u) { onSelectTarget(el.dataset.u); return; }
      if (el.dataset.b === 'next') { onNext(); return; }
      onAction({ id: el.dataset.b, index: el.dataset.i !== undefined ? +el.dataset.i : undefined });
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

  setTimer(s, snapshot) {
    $('bTimer').textContent = snapshot.result ? 'Бой окончен' : snapshot.phase === 'player' ? `⏱ ${Math.ceil(s)} сек` : '⏳ ход противника…';
  }

  render(s, { busy = false, timer = s.secondsLeft } = {}) {
    const me = s.units.find(u => u.id === 'player');
    $('bRound').textContent = 'Раунд ' + s.round;
    this.setTimer(timer, s);
    $('bHp').textContent = `❤ ${me.hp} / ${me.maxHp}`;
    $('bHpBar').style.width = Math.max(0, me.hp / me.maxHp * 100) + '%';
    $('bAp').textContent = `ОД ${s.ap} / ${s.maxAp}`;
    $('bApBar').style.width = (s.ap / s.maxAp * 100) + '%';
    $('bEnemies').innerHTML = s.units.filter(u => u.kind === 'monster').map(u => {
      const v = monsterVisual(u.type);
      return `<div class="eu ${u.id === s.targetId && !u.dead ? 'sel' : ''} ${u.dead ? 'dead' : ''}" data-u="${u.id}">
        <span class="ep">${portraitHtml(v.art, v.emoji)}</span><span class="en">${u.name}</span>
        <span class="eh">${u.dead ? '☠ убит' : `❤ ${u.hp}/${u.maxHp}`}</span><span class="ed">${u.dead ? '' : 'дист. ' + u.distance}</span></div>`;
    }).join('');
    const w = s.weapon;
    $('bWpn').innerHTML = `${w.icon} <b>${w.name}</b> · дальность ${w.range}` + (w.clipMax ? ` · заряжено ${w.clip}/${w.clipMax} · патроны ${w.ammo}` : '');
    $('bAtks').innerHTML = s.actions.map(a => {
      const dis = busy || !a.enabled;
      const warn = a.reason && a.reason !== 'Не ваш ход' && (a.reason === 'Далеко' || a.reason === 'Нет патронов') ? `<em>${a.reason}</em> ` : '';
      const cls = a.id === 'attack' ? 'btn atk' : 'btn';
      return `<button class="${cls}" data-b="${a.id}" ${a.index !== undefined ? `data-i="${a.index}"` : ''} ${dis ? 'disabled' : ''} title="${a.reason || ''}">${warn}${a.label} (${a.ap} ОД)</button>`;
    }).join('');
    $('bWait').textContent = `Ждать (${s.turn.wait.ap} ОД)`;
    $('bWait').disabled = busy || !s.turn.wait.enabled;
    $('bEnd').disabled = busy || !s.turn.endTurn.enabled;
    $('bRun').disabled = busy || !s.turn.flee.enabled;
    $('bRun').textContent = s.turn.flee.reason ? '🏃 Сбежать (с края)' : '🏃 Сбежать';
    $('bControls').style.display = s.result ? 'none' : 'block';
    $('bResult').style.display = s.result ? 'block' : 'none';
  }
}
