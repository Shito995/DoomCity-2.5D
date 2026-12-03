import { button, esc } from './Modal.js';
import { portraitHtml } from '../engine/textures.js';

// Окно здания (бар, лавка). Список действий, цены и тексты приходят из API.
export class BuildingUI {
  constructor({ api, modal, toast }) { Object.assign(this, { api, modal, toast }); }

  async open(buildingId) {
    const res = await this.api.enterBuilding(buildingId);
    if (!res.ok) { this.toast(res.error.message); return; }
    this.render(res.data.view);
  }

  render(v) {
    let h = `<h2>${v.icon} ${esc(v.title)}</h2>${v.about ? `<p class="about">${esc(v.about)}</p>` : ''}<div class="npc"><div class="pt">${portraitHtml(v.npc?.art, v.npc?.emoji || '🙂')}</div><div class="say">${esc(v.text)}</div></div>`;
    h += v.info.filter(i => i.startsWith('У вас')).map(i => `<p>${esc(i)}</p>`).join('');
    h += v.actions.map(a => button(a.id, a.color ? `<span style="color:${esc(a.color)}">●</span> ${esc(a.label.replace(/^● /, ''))}` : esc(a.label), { disabled: !a.enabled, arg: a.arg || '' })).join('');
    h += v.info.filter(i => !i.startsWith('У вас')).map(i => `<div class="quest">${esc(i)}</div>`).join('');
    h += button('close', '🚪 Выйти на улицу');
    this.modal.show(h, async (act, arg) => {
      const res = await this.api.buildingAction(v.id, act, arg || undefined);
      if (!res.ok) { this.toast(res.error.message); return; }
      for (const ev of res.events) if (ev.type === 'levelUp') this.toast(`⬆ Новый уровень ${ev.lvl}!`);
      this.render(res.data.view);
    });
  }
}
