import { button, esc } from './Modal.js';

// Журнал заданий: текущий шаг каждого задания (цель — m1, реплика — m2 из info_text0), «Отдать», «Отказаться».
// Всё приходит из API (getQuests); клиент ничего не решает сам.
// Тексты оригинала содержат разметку сайта (<b>, <br/>, ссылки <a href="/doom/...">): оставляем жирный и переносы, ссылки — только текстом.
const para = (t) => esc(String(t || '').replace(/<a\b[^>]*>/gi, '').replace(/<\/a>/gi, ''))
  .replace(/&lt;br\s*\/?&gt;/gi, '<br>').replace(/&lt;(\/?)(b|strong)&gt;/gi, '<$1b>').replace(/\n/g, '<br>');
export { para };

export class QuestUI {
  constructor({ api, modal, toast }) { Object.assign(this, { api, modal, toast }); }

  async open(message = '') {
    const res = await this.api.getQuests();
    if (!res.ok) { this.toast(res.error.message); return; }
    const list = res.data.quests;
    let h = `<h2>📜 Задания</h2>${message ? `<p class="say">${para(message)}</p>` : ''}`;
    if (!list.length) h += '<p>Заданий нет. Их дают в постройках — заходите и спрашивайте работу.</p>';
    for (const q of list) {
      h += `<div class="qcard"><b>${esc(q.title)}</b>${q.about ? `<div class="qabout">${para(q.about)}</div>` : ''}
        <div class="qgoal">🎯 ${para(q.goal || '…')}</div>${q.text ? `<details><summary>Что сказали</summary><div class="qtext">${para(q.text)}</div></details>` : ''}
        ${q.blocked ? `<div class="qblock">⚠ ${esc(q.blocked)}</div>` : ''}
        ${q.give.map(g => button('give', `📦 Отдать: ${esc(g.what)}`, { disabled: !g.enabled, arg: q.questId })).join('')}
        ${q.canCancel ? button('cancel', '✖ Отказаться', { arg: q.questId }) : ''}</div>`;
    }
    if (res.data.done) h += `<p class="qdone">Выполнено заданий: ${res.data.done}</p>`;
    h += button('close', 'Закрыть');
    this.modal.show(h, async (act, arg) => {
      const r = act === 'give' ? await this.api.questGive(Number(arg)) : act === 'cancel' ? await this.api.questCancel(Number(arg)) : null;
      if (!r) return;
      if (!r.ok) { this.toast(r.error.message); return; }
      const d = r.events.filter(e => e.type === 'questStep').at(-1);
      this.open(d ? `${d.title}\n${d.text}` : '');
    });
  }
}
