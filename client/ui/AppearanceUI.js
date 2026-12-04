import { esc } from './Modal.js';
import { HeroPreview } from '../characters/HeroPreview.js';
import { SKIN_TONES, HAIRSTYLES, HAIR_COLORS, normLook } from '../characters/HeroAvatar.js';

// Окно «Внешность героя» (0.15.0): имя, пол, тон кожи, причёска, цвет волос, борода. 3D-превью вращается пальцем.
// Сохраняется через API (setAppearance): в Local — на телефоне вместе с игрой.
// Первый запуск — открывается само; потом — «Меню → Внешность» и кнопка в досье.
const hex = (c) => '#' + c.toString(16).padStart(6, '0');

export class AppearanceUI {
  constructor({ api, toast, onClose, lockedName = () => null, onSaved = null }) {
    Object.assign(this, { api, toast, onClose, lockedName, onSaved });
    this.isOpen = false;
    const el = this.el = document.createElement('div');
    el.id = 'lookScreen'; el.hidden = true;
    document.body.appendChild(el);
    el.addEventListener('click', (e) => this._click(e));
    el.addEventListener('input', (e) => { if (e.target.id === 'lkName') { this.st.name = e.target.value; this._err(); } });
  }

  open({ first = false, create = null } = {}) {
    const p = this.api.player || {};
    this.first = first; this.create = create;   // create — создать героя на сервере (вместо сохранения внешности)
    const locked = this.lockedName();   // сетевой аккаунт: имя героя = ник, поменять нельзя
    this.st = { name: locked || (p.name && p.name !== 'Странник' ? p.name : ''), sexId: p.sexId || 1, look: normLook(p.sexId || 1, p.look || {}), locked: !!locked };
    this.isOpen = true;
    document.body.classList.add('cs-open');
    this.el.hidden = false;
    this.el.innerHTML = `<div class="lkwrap mframe"><h2>${first ? 'Создание героя' : 'Внешность героя'}</h2>
      <div class="lkstage"><div class="eqhint">Поверни пальцем</div></div><div class="lkctl"></div>
      <div class="lkfoot">${first ? '' : '<button class="btn wide" data-lk="cancel">Отмена</button>'}<button class="btn main wide" data-lk="save">${first ? 'В Город!' : 'Сохранить'}</button></div></div>`;
    try { this.pv = new HeroPreview(this.el.querySelector('.lkstage'), { sexId: this.st.sexId, look: this.st.look }); } catch { this.pv = null; }
    this.api.getInventory().then(r => { if (r.ok && this.pv) this.pv.setEquipment(r.data.inventory.slots); });
    this._controls();
  }

  _controls() {
    const { sexId, look } = this.st;
    const row = (title, html) => `<div class="lkrow"><div class="lkt">${title}</div><div class="lkopts">${html}</div></div>`;
    let h = row('Имя', `<input id="lkName" maxlength="16" autocomplete="off" spellcheck="false" placeholder="Например: Hek" value="${esc(this.st.name)}" ${this.st.locked ? 'readonly' : ''}><div class="lkerr"></div>`);
    // на сервере пол выбирается один раз — при создании персонажа (как в оригинале)
    if (!this.st.locked || this.first) h += row('Пол', [[1, 'Мужской'], [2, 'Женский']].map(([v, l]) => `<button class="chip ${sexId === v ? 'on' : ''}" data-lk="sex" data-v="${v}">${l}</button>`).join(''));
    h += row('Кожа', SKIN_TONES.map(t => `<button class="sw ${look.skin === t.id ? 'on' : ''}" data-lk="skin" data-v="${t.id}" title="${t.name}" style="background:${hex(mulTone(t.tint))}"></button>`).join(''));
    h += row('Причёска', HAIRSTYLES[sexId].map(([id, l]) => `<button class="chip ${look.hair === id ? 'on' : ''}" data-lk="hair" data-v="${id}">${l}</button>`).join(''));
    h += row('Цвет волос', HAIR_COLORS.map((c, i) => `<button class="sw ${look.hairColor === i ? 'on' : ''}" data-lk="hc" data-v="${i}" style="background:${hex(c)}"></button>`).join(''));
    if (sexId === 1) h += row('Борода', `<button class="chip ${look.beard ? '' : 'on'}" data-lk="beard" data-v="0">Без бороды</button><button class="chip ${look.beard ? 'on' : ''}" data-lk="beard" data-v="1">С бородой</button>`);
    h += `<div class="lknote">Пол влияет на звание и на вещи «только для мужчин/женщин», как в оригинале.</div>`;
    this.el.querySelector('.lkctl').innerHTML = h;
    this._err();
  }

  _err(msg) {
    const n = (this.st.name || '').trim();
    const bad = msg || (n && (!/^[A-Za-z][A-Za-z0-9]{2,15}$/.test(n) || n.toLowerCase().startsWith('mob')) ? '3–16 латинских букв и цифр, первая — буква' : '');
    const e = this.el.querySelector('.lkerr'); if (e) e.textContent = bad;
  }

  async _click(e) {
    const b = e.target.closest('[data-lk]'); if (!b) return;
    const a = b.dataset.lk, v = b.dataset.v, st = this.st;
    if (a === 'sex') { st.sexId = Number(v); st.look = normLook(st.sexId, { ...st.look, hair: null }); }
    if (a === 'skin') st.look.skin = Number(v);
    if (a === 'hair') st.look.hair = v;
    if (a === 'hc') st.look.hairColor = Number(v);
    if (a === 'beard') st.look.beard = v === '1';
    if (['sex', 'skin', 'hair', 'hc', 'beard'].includes(a)) { this._controls(); this.pv?.setAppearance(st.sexId, st.look); return; }
    if (a === 'cancel') return this.close();
    if (a === 'save') {
      const name = (st.name || '').trim();
      if (!name) { this._err('Придумай имя героя'); this.el.querySelector('#lkName')?.focus(); return; }
      if (this.create) {
        try { await this.create({ name, sexId: st.sexId, look: st.look }); } catch (e) { this._err(e.message); return; }
      } else {
        const r = await this.api.setAppearance({ name, sexId: st.sexId, look: st.look });
        if (!r.ok) { this._err(r.error.message); return; }
        await this.onSaved?.({ name, sexId: st.sexId, look: st.look, first: this.first });
      }
      this.toast(this.first ? `Добро пожаловать в Город, ${name}!` : 'Внешность сохранена');
      this.close();
    }
  }

  close() {
    this.pv?.dispose(); this.pv = null;
    this.el.hidden = true; this.el.innerHTML = ''; this.isOpen = false;
    document.body.classList.remove('cs-open');
    this.onClose?.();
  }
}

// цвет образца: средний тон светлой кожи набора × оттенок
function mulTone(t) { const base = [0xe8, 0xb0, 0x90]; return ((base[0] * (t >> 16 & 255) / 255) << 16) | ((base[1] * (t >> 8 & 255) / 255) << 8) | (base[2] * (t & 255) / 255); }
