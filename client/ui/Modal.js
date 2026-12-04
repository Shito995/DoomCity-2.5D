const $ = (id) => document.getElementById(id);

export const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const button = (act, label, { disabled = false, arg = '' } = {}) =>
  `<button class="btn" data-act="${esc(act)}" data-arg="${esc(arg)}" ${disabled ? 'disabled' : ''}>${label}</button>`;

// Модальное окно. Обработчик нажатий задаёт тот, кто окно открыл.
export class Modal {
  constructor() {
    this.isOpen = false;
    this.handler = null;
    // 0.14.12: нажатие на затемнённый фон вокруг окна закрывает его (кроме обязательных окон — locked)
    $('modal').addEventListener('click', (ev) => { if (ev.target === $('modal') && this.isOpen && !this.locked) this.close(); });
    $('panel').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-act]');
      if (!b || b.disabled) return;
      if (b.dataset.act === 'close') { this.close(); return; }
      this.handler?.(b.dataset.act, b.dataset.arg);
    });
  }
  // opts.locked — обязательное окно (выбор Семьи): без ✕ и без закрытия по фону
  show(html, handler = null, { locked = false } = {}) {
    this.locked = locked;
    $('panel').innerHTML = (locked ? '' : '<button class="mclose" data-act="close" title="Закрыть" aria-label="Закрыть">✕</button>') + html;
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
