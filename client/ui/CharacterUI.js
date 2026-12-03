import { button, esc } from './Modal.js';
import { portraitHtml } from '../engine/textures.js';
import { PLAYER_VISUAL, heroLook, itemIcon } from '../characters/visuals.js';
import { cardLink } from './ItemCard.js';

// Персонаж (stat_and_skill.tmpl), Инвентарь (item_list.tmpl) и Умения (perk_info.tmpl) — вкладки одного окна.
// Действия с вещами — как в оригинале: «Взять в руки», «Одеть», «Снять», «Зарядить», «Разрядить», «Выкинуть», «Поднять».
const TABS = [['sheet', '🧍 Персонаж'], ['inv', '🎒 Инвентарь'], ['perks', '✨ Умения']];
const kg = (g) => (g / 1000).toFixed(1);
// Подписи слотов на кукле (только интерфейс; слоты — game.slot)
const SLOT_LABEL = { 1: 'Голова', 2: 'Шея', 3: 'Броник', 4: 'Ноги', 5: 'Обувь', 6: 'Перчатки', 7: 'Очки', 8: 'Кольцо', 9: 'Браслет', 1000: 'Сумка', main: 'Правая рука', left: 'Левая рука' };

export class CharacterUI {
  constructor({ api, modal, toast, look }) { Object.assign(this, { api, modal, toast, look }); this.tab = 'inv'; }

  async open(tab = this.tab, message = '') {
    this.tab = tab;
    const head = `<div class="tabs">${TABS.map(([k, l]) => `<button class="btn tab ${k === tab ? 'on' : ''}" data-act="tab" data-arg="${k}">${l}</button>`).join('')}</div>${message ? `<div class="okmsg">${esc(message)}</div>` : ''}`;
    let body = '';
    if (tab === 'sheet') body = await this.sheet();
    if (tab === 'inv') body = await this.inventory();
    if (tab === 'perks') body = await this.perks();
    if (body === null) return;
    this.modal.show(head + body + button('close', 'Закрыть'), (act, arg) => this.act(act, arg));
  }

  async sheet() {
    const res = await this.api.getCharacterSheet();
    if (!res.ok) { this.toast(res.error.message); return null; }
    const s = res.data.sheet;
    let h = `<div class="npc"><div class="pt">${portraitHtml(heroLook(this.look?.())?.portrait || PLAYER_VISUAL.art, PLAYER_VISUAL.emoji)}</div><div class="say">Боец Города. Всё, что о вас известно, — ниже.</div></div>`;
    h += s.rows.map(([a, b]) => `<div class="stat"><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join('');
    if (s.quest) h += `<div class="quest">📜 ${esc(s.quest.title)}: ${esc(String(s.quest.goal || '').replace(/<[^>]+>/g, ''))}</div>`;
    return h + button('reset', '🗑 Начать заново (сброс)');
  }

  async inventory() {
    const res = await this.api.getInventory();
    if (!res.ok) { this.toast(res.error.message); return null; }
    const v = res.data.inventory;
    let h = `<div class="invtop"><span>💰 ${v.money}</span><span class="${v.overweight ? 'bad' : ''}">⚖ ${kg(v.weight)} / ${kg(v.maxWeight)} кг${v.overweight ? ' — ПЕРЕГРУЗ' : ''}</span><span>🛡 ${v.armor}</span><span class="${v.bagUsed >= v.bagCapacity ? 'bad' : ''}">🎒 ${v.bagUsed}/${v.bagCapacity} мест</span></div>`;
    h += `<div class="doll">${v.slots.map(s => {
      const it = s.item;
      const worn = it ? (it.state != null && it.max ? Math.round(it.state / it.max * 100) : null) : null;
      return `<div class="slot ${it ? '' : 'empty'} ${it && !it.works ? 'off' : ''}"><div class="sname">${esc(SLOT_LABEL[s.slot] || s.slotName)}</div>${it ? `${cardLink(it.id, itemIcon(it.id, 'iimg'), it.state)}
        <div class="iname">${cardLink(it.id, esc(it.name), it.state)}${it.n ? ' ×' + it.n : ''}</div>${worn != null ? `<div class="wear"><i style="width:${worn}%"></i></div>` : ''}
        <button class="btn sm" data-act="unequip" data-arg="${s.slot}">Снять</button>` : '<div class="iname">—</div>'}</div>`;
    }).join('')}</div>`;
    const w = v.weapon;
    if (w.clipMax) h += `<div class="ammo">🔫 Заряжено ${w.clip}/${w.clipMax}${w.clipAmmo ? ' (' + esc(w.clipAmmo) + ')' : ''} · патронов в рюкзаке: ${w.ammo}
      ${button('load', 'Зарядить', { disabled: !w.ammo || w.clip >= w.clipMax })}${button('unload', 'Разрядить', { disabled: !w.clip })}</div>`;
    h += `<h3>Сумка <small>(${v.bagUsed} из ${v.bagCapacity} мест)</small></h3>` + (v.bag.length ? v.bag.map(b => `<div class="bagrow">${cardLink(b.id, itemIcon(b.id))}<div class="bi">${cardLink(b.id, `<b>${esc(b.name)}</b>`, b.state)}
        <small>${b.n > 1 ? b.n + ' шт. · ' : ''}${kg(b.weight)} кг${b.state != null && b.max ? ` · прочн. ${b.state}/${b.max}` : ''}</small></div>
        <div class="bbtn">${b.canEquip ? `<button class="btn sm" data-act="equip" data-arg="${b.id}">${b.hands ? 'Взять в руки' : 'Одеть'}</button>` : ''}
        <button class="btn sm" data-act="discard" data-arg="${b.id}:1">Выкинуть${b.n > 1 ? ' 1' : ''}</button>${b.n > 1 ? `<button class="btn sm" data-act="discard" data-arg="${b.id}:${b.n}">Выкинуть все</button>` : ''}</div></div>`).join('') : '<p>В сумке у вас шаром покати...</p>');
    if (v.ground.length) h += `<h3>Рядом валяется</h3>` + v.ground.map(g => `<div class="bagrow">${itemIcon(g.id)}<div class="bi"><b>${esc(g.name)}</b>${g.n > 1 ? ' ×' + g.n : ''}</div>
        <div class="bbtn"><button class="btn sm" data-act="pickup" data-arg="${g.uid}">Поднять</button></div></div>`).join('');
    return h;
  }

  async perks() {
    const res = await this.api.getPerks();
    if (!res.ok) { this.toast(res.error.message); return null; }
    const { points, perks } = res.data;
    let h = `<div class="invtop"><span>Свободных очков умений: <b>${points.free}</b> (1 за уровень, на изучение — 10)</span></div>`;
    const group = [['Изучены', perks.filter(p => p.learned)], ['Можно выучить', perks.filter(p => !p.learned && p.canLearn)], ['Недоступны', perks.filter(p => !p.learned && !p.canLearn)]];
    for (const [title, list] of group) {
      if (!list.length) continue;
      h += `<h3>${title} (${list.length})</h3>` + list.map(p => `<details class="perk ${p.learned ? 'got' : p.canLearn ? 'can' : 'no'}"><summary>${p.active ? '⚡' : '✨'} <b>${esc(p.name)}</b> <small>${p.active ? 'активное' : 'пассивное'}</small></summary>
        ${p.about ? `<p class="about">${esc(p.about)}</p>` : ''}
        <div class="icsec">Бонусы умения</div>${p.bonus.map(b => `<div class="icrow"><span>${esc(b.label)}</span><b>${b.value > 0 ? '+' : ''}${b.value}</b></div>`).join('') || '<div class="icnote">—</div>'}
        ${p.active ? `<div class="icnote">Действует ${p.rounds} р., повтор через ${p.coolDown} р.</div>` : '<div class="icnote">Эффективно всегда, если выполнены условия применения.</div>'}
        ${p.use.length ? `<div class="icsec">Условия применения</div>${p.use.map(u => `<div class="icnote">${esc(u)}</div>`).join('')}` : ''}
        <div class="icsec">Условия изучения</div>${p.requirements.map(r => `<div class="req ${r.ok ? 'ok' : 'bad'}">${r.ok ? '✔' : '✖'} ${esc(r.text)}${r.online ? ' <small>(Online)</small>' : ''}</div>`).join('')}
        <div class="icsec">Где учат</div><div class="icnote">${p.taught.map(t => `${esc(t.name)} [${esc(t.cell)}]${t.here ? '' : ' — ещё не перенесено'}`).join('; ') || '—'}</div></details>`).join('');
    }
    return h;
  }

  async act(act, arg) {
    if (act === 'tab') return this.open(arg);
    let r = null;
    if (act === 'equip') r = await this.api.equipItem(Number(arg));
    else if (act === 'unequip') r = await this.api.unequipItem(isNaN(+arg) ? arg : Number(arg));
    else if (act === 'load') r = await this.api.loadWeapon();
    else if (act === 'unload') r = await this.api.unloadWeapon();
    else if (act === 'pickup') r = await this.api.pickUpItem(arg);
    else if (act === 'discard') { const [id, n] = arg.split(':').map(Number); r = await this.api.discardItem(id, n); } else if (act === 'reset') { const x = await this.api.resetProgress(); if (x.ok) location.reload(); return; }
    if (!r) return;
    if (!r.ok) { this.toast(r.error.message); return; }
    this.open(this.tab);
  }
}
