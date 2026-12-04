import { esc } from '../Modal.js';
import { uiIcon } from '../OrigIcons.js';

// Вкладка «Умения» (0.14.4): боевые навыки (значение, бонусы Семьи, вещей и перков — из getCharacterSheet().skillDetails)
// и умения-перки (perk_info.tmpl, getPerks). Нажатие раскрывает подробности. Новых механик прокачки нет.
const SRC = { 'Семья': 'Семья', 'рейтинг в Семье': 'рейтинг в Семье', 'вещь': 'вещь', 'перк': 'умение' };

export class SkillsTab {
  constructor(screen) { this.s = screen; this.api = screen.api; this.toast = screen.toast; }

  async render(body) {
    const [sr, pr] = await Promise.all([this.api.getCharacterSheet(), this.api.getPerks()]);
    if (!sr.ok) { this.toast(sr.error.message); return false; }
    if (!pr.ok) { this.toast(pr.error.message); return false; }
    const skills = sr.data.sheet.skillDetails || [];
    const { points, perks } = pr.data;
    let h = `<div class="sk"><h4 class="sktitle">Боевые навыки</h4>`;
    h += skills.map(k => `<details class="skrow"><summary>${uiIcon('skill_' + k.id, '', 'skico')}<span class="skn">${esc(k.name)}</span>
        ${k.bonuses.length ? `<span class="skb">+${+(k.total - k.value).toFixed(2)}</span>` : ''}<b class="skv">${k.total}</b></summary>
        <div class="skd"><div class="icrow"><span>Навык</span><b>${esc(k.title || k.name)}</b></div><div class="icrow"><span>Своё значение</span><b>${k.value}</b></div>
        ${k.bonuses.map(b => `<div class="icrow"><span>Бонус: ${esc(SRC[b.source] || b.source)}${b.name && b.name !== b.source ? ' — ' + esc(b.name) : ''}</span><b class="up">${b.value > 0 ? '+' : ''}${b.value}</b></div>`).join('') || '<div class="icnote">Бонусов от Семьи, вещей и умений нет.</div>'}
        <div class="icrow"><span>Итого</span><b>${k.total}</b></div><div class="icnote">Навык растёт от применения в бою.</div></div></details>`).join('');
    h += `<h4 class="sktitle">Умения <small>свободных очков: ${points.free} (1 за уровень, на изучение — 10)</small></h4>`;
    const group = [['Изучены', perks.filter(p => p.learned)], ['Можно выучить', perks.filter(p => !p.learned && p.canLearn)], ['Недоступны', perks.filter(p => !p.learned && !p.canLearn)]];
    for (const [title, list] of group) {
      if (!list.length) continue;
      h += `<div class="pkgroup">${title} (${list.length})</div>` + list.map(p => `<details class="perk ${p.learned ? 'got' : p.canLearn ? 'can' : 'no'}"><summary>${uiIcon(p.active ? 'perk_active' : 'perk_passive', '', 'skico')} <b>${esc(p.name)}</b> <small>${p.active ? 'активное' : 'пассивное'}</small></summary>
        ${p.about ? `<p class="about">${esc(p.about)}</p>` : ''}
        <div class="icsec">Бонусы умения</div>${p.bonus.map(b => `<div class="icrow"><span>${esc(b.label)}</span><b>${b.value > 0 ? '+' : ''}${b.value}</b></div>`).join('') || '<div class="icnote">—</div>'}
        ${p.active ? `<div class="icnote">Действует ${p.rounds} р., повтор через ${p.coolDown} р.</div>` : '<div class="icnote">Эффективно всегда, если выполнены условия применения.</div>'}
        ${p.use.length ? `<div class="icsec">Условия применения</div>${p.use.map(u => `<div class="icnote">${esc(u)}</div>`).join('')}` : ''}
        <div class="icsec">Условия изучения</div>${p.requirements.map(r => `<div class="req ${r.ok ? 'ok' : 'bad'}">${r.ok ? '✔' : '✖'} ${esc(r.text)}${r.online ? ' <small>(Online)</small>' : ''}</div>`).join('')}
        <div class="icsec">Где учат</div><div class="icnote">${p.taught.map(t => `${esc(t.name)} [${esc(t.cell)}]${t.here ? '' : ' — ещё не перенесено'}`).join('; ') || '—'}</div></details>`).join('');
    }
    body.innerHTML = h + '</div>';
    return true;
  }

  dispose() {}
}
