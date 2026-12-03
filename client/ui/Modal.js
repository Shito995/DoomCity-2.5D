const $ = (id) => document.getElementById(id);

export const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const button = (act, label, { disabled = false, arg = '' } = {}) =>
  `<button class="btn" data-act="${esc(act)}" data-arg="${esc(arg)}" ${disabled ? 'disabled' : ''}>${label}</button>`;

// Модальное окно. Обработчик нажатий задаёт тот, кто окно открыл.
export class Modal {
  constructor() {
    this.isOpen = false;
    this.handler = null;
    $('panel').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-act]');
      if (!b || b.disabled) return;
      if (b.dataset.act === 'close') { this.close(); return; }
      this.handler?.(b.dataset.act, b.dataset.arg);
    });
  }
  show(html, handler = null) {
    $('panel').innerHTML = html;
    $('modal').style.display = 'flex';
    this.isOpen = true;
    this.handler = handler;
  }
  close() {
    $('modal').style.display = 'none';
    this.isOpen = false;
    this.handler = null;
    this.onClose?.();
  }
}
