import { esc } from './Modal.js';
import { SKILL_NAMES, SLOT_NAMES } from '../../data/registry.js';

// Режим тестирования боя: любой из 248 мобов оригинала, любое оружие и броня, навыки, Семья, перки,
// здоровье и начальная дистанция. «В бой» — обычный экран боя; «Прогнать» — N боёв с простым ИИ и
// сверкой каждого удара с формулами оригинала. Настоящий персонаж при этом не меняется.
const KEY = 'doomcity25d_lab';
const COMBAT_SKILLS = [1, 2, 3, 4, 5, 6, 7, 8];
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* хранилище недоступно */ } };

export class LabUI {
  constructor({ api, modal, toast, onFight }) {
    Object.assign(this, { api, modal, toast, onFight });
    this.state = load() || { mobs: [{ mobId: 4, count: 1 }], weapon: 31, left: null, wear: {}, ammo: 30, skills: {}, factionId: 0, perks: [], hp: '', distance: 3, seed: 1, battles: 20, n: 20 };
  }

  async open() {
    if (!this.info) {
      this.modal.show('<h2>⚔ Тест боя</h2><p>Загружаю базу оригинала…</p>');
      const r = await this.api.labInfo();
      if (!r.ok) { this.modal.show(`<h2>⚔ Тест боя</h2><p>${esc(r.error.message)}</p><button class="btn" data-act="close">Закрыть</button>`); return; }
      this.info = r.data.lab;
    }
    this.draw();
  }

  draw(result = '') {
    const I = this.info, S = this.state;
    const opt = (v, label, sel) => `<option value="${v}" ${String(sel) === String(v) ? 'selected' : ''}>${esc(label)}</option>`;
    const bySkill = (list) => COMBAT_SKILLS.map(sk => { const g = list.filter(w => w.skill === sk); return g.length ? `<optgroup label="${esc(SKILL_NAMES[sk])}">${g.map(w => opt(w.id, `${w.name} · ур ${w.minLevel} · урон ${w.dam} · дальн ${w.range}`, '')).join('')}</optgroup>` : ''; }).join('');
    const wsel = (v) => bySkill(I.weapons).replace(`value="${v}"`, `value="${v}" selected`);
    const slots = [...new Set(I.armor.map(a => a.slot))].sort((a, b) => a - b);
    const mobOpts = I.mobs.map(m => opt(m.id, `[${m.lvl}] ${m.name} · ❤${m.hp} · 🛡${m.armor}${m.weapon ? ' · ' + m.weapon : ''}`, '')).join('');
    this.modal.show(`<h2>⚔ Тест боя</h2>
      <p class="lab-note">База оригинала: мобов ${I.mobs.length}, оружия ${I.weapons.length}, брони ${I.armor.length}, перков ${I.perks.length}, типов атак ${I.attacks}. Настоящий персонаж не меняется.</p>
      <div class="lab">
        <label>Мобы <input id="labMobQ" placeholder="поиск по имени или уровню"></label>
        <div class="row"><select id="labMob">${mobOpts}</select><input id="labMobN" type="number" min="1" max="10" value="1"><button class="btn sm" data-act="addMob">＋</button></div>
        <div id="labMobs">${S.mobs.map((m, k) => { const d = I.mobs.find(x => x.id === m.mobId); return `<div class="chip">${esc(d?.name || m.mobId)} ×${m.count} <button data-act="delMob" data-arg="${k}">✕</button></div>`; }).join('') || '<em>никого</em>'}</div>
        <label>Правая рука <select id="labWeapon"><option value="">— без оружия —</option>${wsel(S.weapon)}</select></label>
        <label>Левая рука <select id="labLeft"><option value="">— пусто —</option>${I.drinks.map(d => opt(d.id, '🍶 ' + d.name, S.left)).join('')}${wsel(S.left)}</select></label>
        ${slots.map(sl => `<label>${esc(SLOT_NAMES[sl] || sl)} <select data-wear="${sl}"><option value="">—</option>${I.armor.filter(a => a.slot === sl).map(a => opt(a.id, `${a.name} · ур ${a.minLevel} · 🛡${a.def}`, S.wear[sl])).join('')}</select></label>`).join('')}
        <label>Патроны к оружию, шт. <input id="labAmmo" type="number" min="0" value="${S.ammo}"></label>
        <div class="grid">${COMBAT_SKILLS.map(sk => `<label>${esc(SKILL_NAMES[sk])} <input data-skill="${sk}" type="number" min="0" step="1" placeholder="старт" value="${S.skills[sk] ?? ''}"></label>`).join('')}</div>
        <label>Семья <select id="labFaction">${opt(0, '— без Семьи —', S.factionId)}${I.factions.map(f => opt(f.id, f.name, S.factionId)).join('')}</select></label>
        <label>Перки (можно несколько) <select id="labPerks" multiple size="4">${I.perks.map(p => `<option value="${p.id}" ${S.perks.includes(p.id) ? 'selected' : ''}>${esc(p.name)}${p.active ? ' (активный)' : ''}</option>`).join('')}</select></label>
        <div class="grid">
          <label>Здоровье <input id="labHp" type="number" min="1" placeholder="макс" value="${S.hp}"></label>
          <label>Дистанция <input id="labDist" type="number" min="0" max="11" step="0.1" placeholder="случайно" value="${S.distance ?? ''}"></label>
          <label>Seed <input id="labSeed" type="number" value="${S.seed}"></label>
          <label>Боёв за плечами <input id="labBattles" type="number" min="0" value="${S.battles}"></label>
        </div>
        <button class="btn" data-act="fight">⚔ В бой</button>
        <div class="row"><button class="btn" data-act="sim">📊 Прогнать боёв:</button><input id="labN" type="number" min="1" max="500" value="${S.n}"></div>
        <div id="labResult">${result}</div>
      </div>
      <button class="btn" data-act="close">Закрыть</button>`, (act, arg) => this.act(act, arg));
    const q = document.getElementById('labMobQ'), sel = document.getElementById('labMob');
    q.oninput = () => { const t = q.value.trim().toLowerCase(); sel.innerHTML = I.mobs.filter(m => !t || m.name.toLowerCase().includes(t) || String(m.lvl) === t).map(m => opt(m.id, `[${m.lvl}] ${m.name} · ❤${m.hp} · 🛡${m.armor}`, '')).join(''); };
  }

  read() {
    const S = this.state, v = (id) => document.getElementById(id).value;
    S.weapon = v('labWeapon') ? +v('labWeapon') : null;
    S.left = v('labLeft') ? +v('labLeft') : null;
    S.wear = {}; document.querySelectorAll('[data-wear]').forEach(e => { if (e.value) S.wear[e.dataset.wear] = +e.value; });
    S.skills = {}; document.querySelectorAll('[data-skill]').forEach(e => { if (e.value !== '') S.skills[e.dataset.skill] = +e.value; });
    S.ammo = +v('labAmmo') || 0; S.factionId = +v('labFaction');
    S.perks = [...document.getElementById('labPerks').selectedOptions].map(o => +o.value);
    S.hp = v('labHp'); S.distance = v('labDist') === '' ? null : +v('labDist'); S.seed = +v('labSeed') || 1; S.battles = +v('labBattles') || 0;
    S.n = +v('labN') || 20;
    save(S);
  }

  setup() {
    const S = this.state, I = this.info, bag = {};
    for (const id of [S.weapon, S.left]) {
      const w = I.weapons.find(x => x.id === id);
      if (w?.needAmmoType && S.ammo > 0) { const a = I.ammo.find(x => x.ammoType === w.needAmmoType); if (a) bag[a.id] = S.ammo; }
    }
    return { mobs: S.mobs, weapon: S.weapon, left: S.left, wear: S.wear, bag, skills: S.skills, factionId: S.factionId || null, perks: S.perks,
      hp: S.hp ? +S.hp : null, distance: S.distance, seed: S.seed, battles: S.battles };
  }

  async act(act, arg) {
    this.read();
    const S = this.state;
    if (act === 'addMob') { const id = +document.getElementById('labMob').value; if (id) S.mobs.push({ mobId: id, count: Math.max(1, Math.min(10, +document.getElementById('labMobN').value || 1)) }); save(S); return this.draw(); }
    if (act === 'delMob') { S.mobs.splice(+arg, 1); save(S); return this.draw(); }
    if (!S.mobs.length) return this.toast('Добавьте хотя бы одного моба');
    if (act === 'fight') { this.modal.close(); return this.onFight(this.setup()); }
    if (act === 'sim') {
      document.getElementById('labResult').innerHTML = '<p>Считаю…</p>';
      await new Promise(r => setTimeout(r, 30));
      const r = await this.api.labSimulate(this.setup(), S.n);
      if (!r.ok) return this.draw(`<p>🚫 ${esc(r.error.message)}</p>`);
      const s = r.data.sim, pct = (x) => Math.round(x * 100) + '%';
      this.draw(`<div class="lab-res"><b>Итог ${s.fights} боёв</b><br>
        Победы ${s.win} (${pct(s.winRate)}) · поражения ${s.lose} · ничьи (60 раундов) ${s.draw}<br>
        Атак бойца ${s.attacks}, попаданий ${pct(s.hitRate)}, критов ${s.crits}<br>
        Средне за бой: раундов ${s.avgRounds}, нанесено ${s.avgDealt}, получено ${s.avgTaken}<br>
        <b>Сверка с формулами оригинала:</b> проверено ударов ${s.checked} — ${s.ok ? '✅ расхождений нет' : '❌ расхождения:<br>' + s.problems.map(p => esc(`р.${p.round} ${p.attackerId} ${p.attack}: ${p.problem}`)).join('<br>')}</div>`);
    }
  }
}
