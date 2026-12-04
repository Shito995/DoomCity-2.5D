import { button, esc } from './Modal.js';
import { SKILL_NAMES } from '../../data/registry.js';

// Экран выбора Семьи — как join_faction.tmpl оригинала: блокирующий, без меню и кнопки «закрыть».
// Список Семей, тексты и бонусы приходят из API (getFactionStatus); клиент только показывает и отправляет выбор.
const BONUS_NAMES = { b_max_hp: 'здоровье', b_ap: 'ОД', b_armor: 'броня', b_weapon_acc: 'меткость', b_weapon_crit: 'крит', b_weapon_evan: 'уворот' };
const bonusText = (vals) => Object.entries(vals || {}).map(([k, v]) => {
  const m = k.match(/^b_skill(\d+)$/);
  return `+${v} ${m ? SKILL_NAMES[m[1]] || 'навык ' + m[1] : BONUS_NAMES[k] || k}`;
}).join(', ');

export class FactionUI {
  constructor({ api, modal, toast, onJoined }) { Object.assign(this, { api, modal, toast, onJoined }); this.active = false; }

  async open() {
    const r = await this.api.getFactionStatus();
    if (!r.ok || !r.data.status.required) return;
    this.active = true;
    this.status = r.data.status;
    this.renderList();
  }

  // 0.14: нажатие на Семью в шапке — сведения о своей Семье (тексты и бонусы из оригинала, через API)
  async info() {
    const r = await this.api.getFactionStatus();
    if (!r.ok) { this.toast(r.error.message); return; }
    const s = r.data.status, f = s.families.find(x => x.id === s.factionId);
    if (s.required) return this.open();
    if (!f) {
      this.modal.show(`<h2>Новичок</h2><p class="about">Вы ещё не состоите в Семье. Семью выбирают один раз, когда персонаж достигнет нужного уровня (сейчас ${esc(s.level)}).</p>` +
        `<p><b>Семьи Города:</b></p>` + s.families.map(x => `<div><i class="fbox" style="background:${esc(x.color)}"></i><b style="color:${esc(x.color)}">${esc(x.name)}</b> — <small>${esc(bonusText(x.bonusValues))}</small></div>`).join('') + button('close', '↩ Назад'), () => {});
      return;
    }
    this.modal.show(`<h2><i class="fbox" style="background:${esc(f.color)}"></i><span style="color:${esc(f.color)}">${esc(f.name)}</span></h2>
      <div class="say" style="max-height:44vh;overflow:auto">${esc(f.text || '')}</div>
      <p><b>Бонус Семьи:</b> ${esc(bonusText(f.bonusValues))}</p>
      <p class="about">Столица — клетка [${esc(f.capital)}].</p>` + button('close', '↩ Назад'), () => {});
  }

  renderList() {
    const s = this.status;
    let h = `<h2>👥 Выбор Семьи</h2><p class="about">Вы достигли ${s.level} уровня. Новичкам здесь больше не место — пора выбрать Семью. Выбор делается один раз.</p>
      <p><b>Выбери Семью, к которой хочешь присоединиться:</b></p>`;
    h += s.families.map(f => button('pick', `<span style="color:${esc(f.color)}">●</span> <b>${esc(f.name)}</b><br><small>${esc(bonusText(f.bonusValues))}</small>`, { arg: f.id })).join('');
    if (s.blockedReason) h += `<div class="quest">${esc(s.blockedReason)}</div>`;
    this.modal.show(h, (act, arg) => { if (act === 'pick') this.renderFamily(Number(arg)); }, { locked: true });   // выбор обязателен (COM_END_KMB)
  }

  renderFamily(id) {
    const f = this.status.families.find(x => x.id === id);
    const h = `<h2><span style="color:${esc(f.color)}">●</span> ${esc(f.name)}</h2>
      <div class="say" style="max-height:44vh;overflow:auto">${esc(f.text || '')}</div>
      <p><b>Бонус Семьи:</b> ${esc(bonusText(f.bonusValues))}</p>
      <p class="about">Столица — клетка [${esc(f.capital)}]. После вступления вас перевезут туда.</p>` +
      button('join', `✅ Вступить в Семью «${esc(f.name)}»`, { arg: id }) + button('back', '↩ Назад к списку');
    this.modal.show(h, async (act, arg) => {
      if (act === 'back') return this.renderList();
      if (act !== 'join') return;
      const r = await this.api.chooseFaction(Number(arg));
      if (!r.ok) { this.toast(r.error.message); return; }
      this.active = false;
      this.modal.close();
      this.toast(`Вы вступили в Семью «${f.name}»`);
      this.onJoined?.(r.data.location);
    }, { locked: true });
  }
}
