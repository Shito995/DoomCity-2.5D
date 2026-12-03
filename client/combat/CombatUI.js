import { portraitHtml } from '../engine/textures.js';
import { monsterVisual, itemIcon } from '../characters/visuals.js';
import { eventText, calcText, effectsText } from './eventText.js';
import { esc } from '../ui/Modal.js';

const $ = (id) => document.getElementById(id);

// Нижняя панель боя (как страница боя оригинала): раунд и таймер, здоровье и ОД,
// противники с дистанцией и [+]/[−], план действий, атаки по рукам, «взять в руку», перки, журнал.
// Все цифры и доступность кнопок приходят из снимка боя (API).
export class CombatUI {
  constructor({ onAction, onSelectTarget, onNext }) {
    this.root = $('battle');
    this.logLines = [];
    this.full = [];
    this.root.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-b]');
      if (b) {
        if (b.disabled) return;
        if (b.dataset.b === 'next') { onNext(); return; }
        if (b.dataset.b === 'log') { this.openLog(); return; }
        onAction({ id: b.dataset.b, hand: b.dataset.h, slot: b.dataset.s !== undefined ? +b.dataset.s : undefined, targetId: b.dataset.t, itemId: b.dataset.item ? +b.dataset.item : undefined, perkId: b.dataset.perk ? +b.dataset.perk : undefined });
        return;
      }
      const u = ev.target.closest('[data-u]');
      if (u) onSelectTarget(u.dataset.u);
    });
    $('bLogClose').onclick = () => { $('bLogFull').style.display = 'none'; };
  }

  show() { this.root.style.display = 'block'; this.logLines = []; this.full = []; $('blog').innerHTML = ''; }
  hide() { this.root.style.display = 'none'; $('bLogFull').style.display = 'none'; }

  // Короткая строка — в ленту под панелью; всё (с расчётами) — в полный журнал.
  event(ev, nameOf) {
    if (ev.type === 'roundStart') { this.full.push({ round: ev.round, ap: ev.ap }); return; }
    const text = eventText(ev, nameOf);
    const calc = calcText(ev, nameOf);
    if (text || calc) this.full.push({ text: text || ({ skillGain: '📈 рост навыка', itemWear: '🔧 износ', move: `👣 ${nameOf(ev.unitId)} перемещается`, wait: `⏳ ${nameOf(ev.unitId)} ждёт` }[ev.type] || ev.type), calc });
    if (text) this.log(text);
  }
  log(text) {
    if (!text) return;
    this.logLines.unshift(text);
    this.logLines = this.logLines.slice(0, 4);
    $('blog').innerHTML = this.logLines.map(x => `<div>${esc(x)}</div>`).join('');
  }
  openLog() {
    $('bLogBody').innerHTML = this.full.map(e => e.round ? `<div class="r">Раунд ${e.round}${e.ap ? ` · ОД бойца ${e.ap}` : ''}</div>` :
      e.calc ? `<details><summary>${esc(e.text)}</summary><div class="calc">${esc(e.calc)}</div></details>` : `<div>${esc(e.text)}</div>`).join('') || 'Пока пусто';
    $('bLogFull').style.display = 'flex';
    const b = $('bLogBody'); b.scrollTop = b.scrollHeight;
  }

  setTimer(s, snapshot, busy) {
    $('bTimer').textContent = snapshot.result ? 'Бой окончен' : snapshot.escapeRounds != null ? `🏃 Побег: ${snapshot.escapeRounds} р.` : busy && snapshot.phase === 'player' ? '⏳ Ход сделан, ждите…' : `⏱ ${Math.ceil(s)} сек`;
  }

  render(s, { busy = false, timer = s.secondsLeft } = {}) {
    const me = s.units.find(u => u.id === 'player');
    $('bRound').textContent = 'Идёт раунд ' + s.round;
    this.setTimer(timer, s, busy);
    const fx = effectsText(me.effects);
    $('bHp').textContent = `❤ ${me.hp} / ${me.maxHp}${fx ? ' ' + fx : ''}`;
    $('bHpBar').style.width = Math.max(0, me.hp / me.maxHp * 100) + '%';
    $('bAp').textContent = `ОД осталось ${s.ap} / ${s.maxAp}`;
    $('bApBar').style.width = (s.maxAp ? s.ap / s.maxAp * 100 : 0) + '%';
    $('bEnemies').innerHTML = s.units.filter(u => u.kind === 'monster').map(u => {
      const v = monsterVisual(u.type), efx = effectsText(u.effects);
      const mv = u.dead ? '' : `<span class="ed"><button class="mv" data-b="approach" data-t="${u.id}" ${busy || !u.canApproach ? 'disabled' : ''}>+</button>
        ${u.distance?.toFixed(1)}<button class="mv" data-b="retreat" data-t="${u.id}" ${busy || !u.canRetreat ? 'disabled' : ''}>−</button></span>`;
      return `<div class="eu ${u.id === s.targetId && !u.dead ? 'sel' : ''} ${u.dead ? 'dead' : ''}" data-u="${u.id}">
        <span class="ep">${portraitHtml(v.art, v.emoji)}</span><span class="en">${esc(u.name)} [${u.lvl}]${efx ? ` <span class="fx">${efx}</span>` : ''}</span>
        <span class="eh">${u.dead ? '☠ убит' : `❤ ${u.hp}/${u.maxHp}`}</span>${mv}</div>`;
    }).join('');
    const tgt = s.units.find(u => u.id === s.targetId && !u.dead);
    $('bDesc').textContent = tgt ? `${tgt.desc || ''} Оружие: ${tgt.weaponName}.` : '';
    const w = s.weapon;
    const state = w.maxState && w.state != null ? ` · прочность ${w.state}/${w.maxState}` : '';
    $('bWpn').innerHTML = `${itemIcon(w.id)} <b>${esc(w.name)}</b> · дальность ${w.range}` + (w.clipMax ? ` · заряжено ${w.clip}/${w.clipMax} · в рюкзаке ${w.ammo}` : '') + state +
      (s.left ? ` · левая: ${esc(s.left.name)}${s.left.n > 1 ? ' ×' + s.left.n : ''}` : '');
    $('bPlan').innerHTML = `Затрачено ОД: <b>${s.apUsed}</b> / <b>${s.maxAp}</b>` +
      (s.plan.length ? '<br>' + s.plan.map(a => `<span class="pi">${esc(a.label)} (${a.ap})</span>`).join('') : ' — действий пока нет');
    $('bAtks').innerHTML = s.actions.map(a => {
      const dis = busy || !a.enabled;
      const hint = a.reason && ['Нет патронов', 'Нет ОД', 'Пусто'].includes(a.reason) ? `<em>${a.reason}</em> ` : a.far ? '<em>далеко</em> ' : '';
      const cls = a.id === 'attack' ? 'btn atk' : 'btn';
      const hand = a.id === 'attack' && a.hand === 'left' ? '✋ ' : '';
      return `<button class="${cls}" data-b="${a.id}" ${a.hand ? `data-h="${a.hand}"` : ''} ${a.attackSlot ? `data-s="${a.attackSlot}"` : ''} ${dis ? 'disabled' : ''} title="${esc(a.reason || '')}">${hint}${hand}${esc(a.label)} (${a.ap} ОД)</button>`;
    }).join('');
    $('bExtra').innerHTML = [
      ...(s.equipOptions || []).map(o => `<button class="btn" data-b="equip" data-item="${o.itemId}" ${busy || !o.enabled ? 'disabled' : ''}>${itemIcon(o.itemId)} Взять: ${esc(o.name)}${o.n > 1 ? ' ×' + o.n : ''} (${o.ap})</button>`),
      ...(s.perks || []).map(p => `<button class="btn" data-b="perk" data-perk="${p.perkId}" ${busy || !p.enabled ? 'disabled' : ''} title="${esc(p.reason || '')}">✨ ${esc(p.name)}${p.active ? ' (действует)' : ''} (${p.ap})</button>`)
    ].join('');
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
