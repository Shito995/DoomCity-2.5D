import { button, esc } from './Modal.js';
import { portraitHtml } from '../engine/textures.js';
import { PLAYER_VISUAL, heroLook } from '../characters/visuals.js';

export class CharacterUI {
  constructor({ api, modal, toast, look }) { Object.assign(this, { api, modal, toast, look }); }

  async open() {
    const res = await this.api.getCharacterSheet();
    if (!res.ok) { this.toast(res.error.message); return; }
    const s = res.data.sheet;
    let h = `<h2>🎒 Персонаж</h2><div class="npc"><div class="pt">${portraitHtml(heroLook(this.look?.())?.portrait || PLAYER_VISUAL.art, PLAYER_VISUAL.emoji)}</div><div class="say">Странник. Пришёл в город с пустыми карманами и без надежды. Как и все тут.</div></div>`;
    h += s.rows.map(([a, b]) => `<div class="stat"><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join('');
    if (s.quest) h += `<div class="quest">📜 ${esc(s.quest.title)}: ${s.quest.progress} / ${s.quest.need}</div>`;
    h += button('reset', '🗑 Начать заново (сброс)') + button('close', 'Закрыть');
    this.modal.show(h, async (act) => {
      if (act !== 'reset') return;
      const r = await this.api.resetProgress();
      if (r.ok) location.reload();
    });
  }
}
