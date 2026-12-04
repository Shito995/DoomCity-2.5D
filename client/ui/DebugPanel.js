import { esc } from './Modal.js';
import { HERO_LOOKS } from '../characters/visuals.js';
import { FAMILIES } from '../../data/registry.js';

// Режим отладки: журнал вызовов API, входные параметры и результаты формул.
// Включается кнопкой 🐞 или параметром ?debug=1 в адресе.
export class DebugPanel {
  constructor(api, { enabled = false, look = null } = {}) {
    this.api = api;
    this.look = look;
    this.root = document.getElementById('debug');
    this.btn = document.getElementById('bDebug');
    this.open = enabled;
    this.btn.onclick = () => { this.open = !this.open; this.render(); };   // кнопка в меню «Разработчик»
    document.getElementById('debugClose').onclick = () => { this.open = false; this.render(); };
    if (look) {
      const sel = document.createElement('select');
      sel.id = 'debugLook';
      sel.title = 'Облик героя (только графика, Семья в игре не меняется)';
      sel.innerHTML = '<option value="">облик: новичок</option>' + Object.keys(HERO_LOOKS).map(id => `<option value="${id}">облик: ${esc(FAMILIES.find(f => f.factionId === Number(id))?.name || id)}</option>`).join('');
      sel.value = look.get() ?? '';
      sel.onchange = () => look.set(sel.value ? Number(sel.value) : null);
      document.getElementById('debugInfo').after(sel);
    }
    if (api.adapterName !== 'php') {
      // ⚠ только Local: быстро поднять уровень, чтобы проверить выбор Семьи на 15 уровне
      const up = document.createElement('button');
      up.id = 'debugSkill'; up.textContent = '+10 навык';
      up.title = 'Тест: +10 к навыку «Контактное» (только локальный режим)';
      up.onclick = () => api.call('debugAddSkill', { skillId: 1, amount: 10 });
      document.getElementById('debugInfo').after(up);
    }
    api.on('call', () => { if (this.open) this.render(); });
    this.render();
  }

  render() {
    this.root.style.display = this.open ? 'flex' : 'none';
    if (!this.open) return;
    document.getElementById('debugInfo').textContent = `адаптер: ${this.api.adapterName} · вызовов: ${this.api.seq}`;
    document.getElementById('debugLog').innerHTML = this.api.log.slice(0, 25).map(e => {
      const r = e.response, f = r.debug?.formulas || [];
      const status = r.ok ? '<span class="ok">OK</span>' : `<span class="err">${esc(r.error?.code)}</span>`;
      const formulas = f.length ? `<table>${f.map(t => `<tr><td>${esc(t.formula)}</td><td>${esc(JSON.stringify(t.inputs))}</td><td>→ ${esc(JSON.stringify(t.result))}</td></tr>`).join('')}</table>` : '';
      const events = r.events?.length ? `<div class="dev">события: ${esc(r.events.map(ev => ev.type).join(', '))}</div>` : '';
      return `<details ${e === this.api.log[0] ? 'open' : ''}><summary>#${e.id} ${esc(e.method)} ${status} <i>${e.ms} мс</i></summary>
        <div class="dev">параметры: ${esc(JSON.stringify(e.params))}</div>${r.ok ? '' : `<div class="err">${esc(r.error?.message)}</div>`}${events}${formulas}</details>`;
    }).join('');
  }
}
