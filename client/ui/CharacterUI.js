import { CharScreen } from './char/CharScreen.js';

// Персонаж (stat_and_skill.tmpl), Инвентарь (item_list.tmpl) и Умения (perk_info.tmpl).
// С 0.14.4 — отдельное окно client/ui/char/ (каждая вкладка в своём файле). Этот класс оставлен как вход для GameClient.
export class CharacterUI {
  constructor({ api, modal, toast, look, devReset, onClose, openLook }) {
    this.screen = new CharScreen({ api, toast, devReset, openLook, onClose: () => { onClose?.(); modal?.onClose?.(); } });
  }
  get isOpen() { return this.screen.isOpen; }
  open(tab, message = '') { this.screen.open(tab); if (message) this.screen.toast(message); }
  close() { this.screen.close(); }
}
