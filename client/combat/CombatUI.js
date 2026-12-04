import { portraitHtml } from '../engine/textures.js';
import { monsterVisual, itemIcon, mobIcon, MOB_PORTRAIT_URLS } from '../characters/visuals.js';
import { cardLink } from '../ui/ItemCard.js';
import { eventText, calcText, effectsText } from './eventText.js';
import { esc } from '../ui/Modal.js';
import { SKILL_NAMES } from '../../data/registry.js';

const $ = (id) => document.getElementById(id);

// Нижняя панель боя (как страница боя оригинала): раунд и таймер, здоровье и ОД,
// противники с дистанцией и [+]/[−], план действий, атаки по рукам, «взять в руку», перки, журнал.
// Все цифры и доступность кнопок приходят из снимка боя (API).
export class CombatUI {
  constructor({ onAction, onSelectTarget, onNext }) {
    this.root = $('battle');
    this.logLines = [];
    this.full = [];
    this.showAll = false;      // полный список противников свёрнут
    this.logOpen = false;      // лента событий свёрнута до одной строки
    this.root.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-card]')) return;      // карточка предмета открывается своим обработчиком
      const b = ev.target.closest('[data-b]');
      if (b) {
        if (b.disabled) return;
        if (b.dataset.b === 'next') { onNext(); return; }
        if (b.dataset.b === 'log') { this.openLog(); return; }
        if (b.dataset.b === 'logtoggle') { this.logOpen = !this.logOpen; this.drawLog(); return; }
        if (b.dataset.b === 'all') { this.showAll = !this.showAll; this.last && this.render(this.last.s, this.last.o); return; }
        if (b.dataset.b === 'info') { this.mobInfo(b.dataset.t); return; }
        onAction({ id: b.dataset.b, hand: b.dataset.h, slot: b.dataset.s !== undefined ? +b.dataset.s : undefined, targetId: b.dataset.t, itemId: b.dataset.item ? +b.dataset.item : undefined, perkId: b.dataset.perk ? +b.dataset.perk : undefined });
        return;
      }
      const u = ev.target.closest('[data-u]');
      if (u) onSelectTarget(u.dataset.u);
    });
    $('bLogClose').onclick = () => { $('bLogFull').style.display = 'none'; };
    // 0.15.4: одна кнопка «Журнал» — развернуть (все события с расчётами) / свернуть
    $('bLogBtn').onclick = () => { this.logOpen = !this.logOpen; this.drawLog(); };
    $('bLogMore').onclick = () => this.openLog();
    $('bMobInfo').addEventListener('click', () => { $('bMobInfo').style.display = 'none'; });
  }

  // Описание монстра — отдельным окном по кнопке ℹ (портрет оригинала, уровень, здоровье, броня, оружие, текст)
  mobInfo(id) {
    const u = this.last?.s.units.find(x => x.id === id);
    if (!u) return;
    const img = MOB_PORTRAIT_URLS[u.type] ? `<img class="mobbig" src="${MOB_PORTRAIT_URLS[u.type]}" alt="">` : `<div class="mobbig emo">${monsterVisual(u.type).emoji}</div>`;
    $('bMobInfo').innerHTML = `<div class="mibox">${img}<h3>${esc(u.name)} [${u.lvl}]</h3><div class="icrow"><span>Здоровье</span><b>${u.hp} / ${u.maxHp}</b></div>
      ${u.distance != null ? `<div class="icrow"><span>Дистанция</span><b>${u.distance.toFixed(1)}</b></div>` : ''}<div class="icrow"><span>Оружие</span><b>${esc(u.weaponName || '—')}</b></div>
      <p class="about">${esc(u.desc || '')}</p><button class="btn">Закрыть</button></div>`;
    $('bMobInfo').style.display = 'flex';
  }

  drawLog() {
    // журнал боя: новые строки внизу; свёрнут — 4 строки, развёрнут — 12 с прокруткой
    $('bLogBtn').classList.toggle('on', this.logOpen);
    $('bChat').classList.toggle('open', this.logOpen);

    const lines = this.logLines.slice(0, 40).reverse();   // свёрнут — видно сколько влезает в панель, выдвинут — больше с прокруткой
    $('blog').innerHTML = lines.map((x, i) => `<div class="${typeof x === 'object' ? x.cls : ''} ${i === lines.length - 1 ? 'new' : ''}">${esc(typeof x === 'object' ? x.text : x)}</div>`).join('');
    $('blog').scrollTop = $('blog').scrollHeight;
  }

  show() { this.root.style.display = 'flex'; $('bChat').style.display = 'block'; this.logOpen = false; this.logLines = []; this.full = []; this.showAll = false; $('blog').innerHTML = ''; document.body.classList.add('fighting'); }
  hide() { this.root.style.display = 'none'; $('bChat').style.display = 'none'; $('bLogFull').style.display = 'none'; $('bMobInfo').style.display = 'none'; document.body.classList.remove('fighting'); }

  // Короткая строка — в ленту под панелью; всё (с расчётами) — в полный журнал.
  event(ev, nameOf) {
    if (ev.type === 'roundStart') { this.full.push({ round: ev.round, ap: ev.ap }); return; }
    const text = eventText(ev, nameOf);
    const calc = calcText(ev, nameOf);
    if (text || calc) this.full.push({ text: text || ({ skillGain: '📈 рост навыка', itemWear: '🔧 износ', move: `👣 ${nameOf(ev.unitId)} перемещается`, wait: `⏳ ${nameOf(ev.unitId)} ждёт` }[ev.type] || ev.type), calc });
    if (ev.type === 'victory') { this.victory(ev); return; }
    if (text) this.log(text);
  }
  // Итог победы — отдельными строками: каждый навык и каждая находка (а не одна сумма)
  victory(ev) {
    const L = ev.loot || {}, sk = L.skillsAwarded || L.skills || {};
    const lines = [{ text: '🏆 ПОБЕДА!' + (L.night > 1 ? ' Ночью навыки растут ×2.' : ''), cls: 'win' }];
    for (const [id, v] of Object.entries(sk)) if (v > 0) lines.push({ text: `📈 ${SKILL_NAMES[id] || 'Навык ' + id} +${(+v).toFixed(3)}`, cls: 'gain' });
    const items = {};
    for (const it of L.items || []) items[it.name] = (items[it.name] || 0) + (it.amount || 1);
    for (const [n, k] of Object.entries(items)) lines.push({ text: `🎒 Найдено: ${n}${k > 1 ? ` (${k} шт.)` : ''}`, cls: 'loot' });
    for (const it of L.lost || []) lines.push({ text: `⚠ Не влезло в сумку: ${it.name}${it.amount > 1 ? ` (${it.amount} шт.)` : ''}`, cls: 'lost' });
    if (lines.length === 1) lines.push({ text: 'Навыки не выросли, добычи нет.', cls: '' });
    for (const l of lines) { this.full.push({ text: l.text }); this.logLines.unshift(l); }
    this.logLines = this.logLines.slice(0, 40);
    this.drawLog();
  }
  log(text) {
    if (!text) return;
    this.logLines.unshift(text);
    this.logLines = this.logLines.slice(0, 40);
    this.drawLog();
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
    this.last = { s, o: { busy, timer } };
    const mons = s.units.filter(u => u.kind === 'monster'), alive = mons.filter(u => !u.dead);
    const row = (u, compact) => {
      const efx = effectsText(u.effects), k = Math.max(0, u.hp / (u.maxHp || 1)) * 100;
      const mv = u.dead ? '' : `<span class="ed"><button class="mv" data-b="approach" data-t="${u.id}" ${busy || !u.canApproach ? 'disabled' : ''}>+</button>
        <b>${u.distance?.toFixed(1)}</b><button class="mv" data-b="retreat" data-t="${u.id}" ${busy || !u.canRetreat ? 'disabled' : ''}>−</button></span>`;
      return `<div class="eu ${u.id === s.targetId && !u.dead ? 'sel' : ''} ${u.dead ? 'dead' : ''} ${compact ? 'compact' : ''}" data-u="${u.id}">
        <span class="ep">${mobIcon(u.type, 'mobi')}</span><span class="en"><b>${esc(u.name)}</b> [${u.lvl}]${efx ? ` <span class="fx">${efx}</span>` : ''}
        <span class="ehb"><i style="width:${k}%"></i></span><small>${u.dead ? '☠ убит' : `❤ ${u.hp}/${u.maxHp}`}</small></span>${mv}
        <button class="mv info" data-b="info" data-t="${u.id}">ℹ</button></div>`;
    };
    const tgt = s.units.find(u => u.id === s.targetId && !u.dead) || alive[0];
    $('bTarget').innerHTML = (tgt ? row(tgt, false) : '<div class="eu">Противников нет</div>') +
      (mons.length > 1 ? `<button class="ball" data-b="all">${this.showAll ? '▴ свернуть' : `▾ все противники (${alive.length} из ${mons.length})`}</button>` : '');
    $('bEnemies').classList.toggle('collapsed', !this.showAll);
    $('bEnemies').innerHTML = this.showAll ? mons.filter(u => u !== tgt).map(u => row(u, true)).join('') : '';
    const w = s.weapon;
    const state = w.maxState && w.state != null ? ` · прочность ${w.state}/${w.maxState}` : '';
    $('bWpn').innerHTML = `${cardLink(w.id, itemIcon(w.id, 'wimg'), w.state)} ${cardLink(w.id, `<b>${esc(w.name)}</b>`, w.state)} · дальн. ${w.range}` + (w.clipMax ? ` · заряжено ${w.clip}/${w.clipMax} · в рюкзаке ${w.ammo}` : '') + state +
      (s.left ? ` · левая: ${esc(s.left.name)}${s.left.n > 1 ? ' ×' + s.left.n : ''}` : '');
    $('bPlan').innerHTML = `План: <b>${s.apUsed}</b>/<b>${s.maxAp}</b> ОД` +
      (s.plan.length ? ' ' + s.plan.map(a => `<span class="pi">${esc(a.label)} ${a.ap}</span>`).join('') : ' <small>— коснитесь поля, чтобы шагнуть; модели врага — выбрать цель</small>');
    $('bAtks').innerHTML = s.actions.map(a => {
      const dis = busy || !a.enabled;
      const hint = a.reason && ['Нет патронов', 'Нет ОД', 'Пусто'].includes(a.reason) ? `<em>${a.reason}</em> ` : a.far ? '<em>далеко</em> ' : '';
      const cls = a.id === 'attack' ? 'btn atk' : 'btn';
      const hand = a.id === 'attack' && a.hand === 'left' ? '✋ ' : '';
      return `<button class="${cls}" data-b="${a.id}" ${a.hand ? `data-h="${a.hand}"` : ''} ${a.attackSlot ? `data-s="${a.attackSlot}"` : ''} ${dis ? 'disabled' : ''} title="${esc(a.reason || '')}">${hint}${hand}${esc(a.label)} (${a.ap} ОД)</button>`;
    }).join('');
    $('bExtra').innerHTML = [
      ...(s.equipOptions || []).map(o => `<button class="btn" data-b="equip" data-item="${o.itemId}" ${busy || !o.enabled ? 'disabled' : ''}>${itemIcon(o.itemId, 'wimg')} Взять: ${esc(o.name)}${o.n > 1 ? ' ×' + o.n : ''} (${o.ap})</button>`),
      ...(s.perks || []).map(p => `<button class="btn" data-b="perk" data-perk="${p.perkId}" ${busy || !p.enabled ? 'disabled' : ''} title="${esc(p.reason || '')}">✨ ${esc(p.name)}${p.active ? ' (действует)' : ''} (${p.ap})</button>`)
    ].join('');
    $('bCancel').disabled = busy || !s.turn.cancel.enabled;
    $('bWait').textContent = `Ждать ${s.turn.wait.ap}`;
    $('bWait').disabled = busy || !s.turn.wait.enabled;
    $('bEnd').disabled = busy || !s.turn.endTurn.enabled;
    $('bRun').disabled = busy || !s.turn.flee.enabled;
    $('bRun').title = s.turn.flee.reason || '';
    $('bControls').style.display = s.result ? 'none' : 'block';
    $('bResult').style.display = s.result ? 'block' : 'none';
  }
}
