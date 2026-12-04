import { esc } from './Modal.js';
import notes from '../../release-notes.json';

// Окна обновления (0.14.9):
//  • «Доступно обновление!» — игра раз в 5 минут читает version.json на сайте; есть новее — предлагает обновиться
//    («Обновить игру» перезагружает страницу, прогресс сохранён; «Позже» — напомнит при следующей проверке через 30 мин).
//  • «Игра обновлена» — один раз после запуска новой версии, со списком «Что нового» с прошлого запуска.
// Во время боя и открытых окон не показывается — ждёт, пока игрок освободится.
//  • 0.19, игра внутри APK: файлы игры лежат в самом приложении, поэтому новая версия — новый APK.
//    Игра читает последний выпуск своего канала на GitHub (номер сборки в описании выпуска), предлагает
//    «Скачать обновление», показывает ход скачивания и открывает установщик Android (данные и вход сохраняются).
const REPO = 'Shito995/DoomCity-2.5D';
// мост приложения (MainActivity.Bridge); в браузере и в старых APK его нет
const app = () => { try { const a = window.DoomCityApp; return a && typeof a.versionCode === 'function' && a.channel() ? a : null; } catch { return null; } };
// разбор описания выпуска: <!-- doomcity-apk code=100123 version=0.19.0 --> и строки «- ...» (что нового)
export const parseApkRelease = (rel) => {
  const m = /doomcity-apk\s+code=(\d+)\s+version=([\d.]+)/.exec(rel?.body || '');
  if (!m) return null;
  const apk = (rel.assets || []).find(a => /\.apk$/i.test(a.name));
  if (!apk) return null;
  const notes = (rel.body || '').split('\n').filter(l => /^\s*-\s+/.test(l)).map(l => l.replace(/^\s*-\s+/, '').trim()).filter(Boolean);
  return { code: Number(m[1]), version: m[2], url: apk.browser_download_url, notes };
};
const CURRENT = typeof __APP_VERSION__ === 'undefined' ? '0.0.0' : __APP_VERSION__;
const SEEN = 'doomcity.version', SNOOZE = 'doomcity.updateSnooze';
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* нет хранилища */ } } };
export const cmpVersion = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
// Заметки версий из (from, to]
export const notesBetween = (list, from, to) => list.filter(v => cmpVersion(v.version, from) > 0 && cmpVersion(v.version, to) <= 0);

export class UpdateNotice {
  constructor({ isBusy = () => false, intervalMs = 5 * 60 * 1000 } = {}) {
    this.isBusy = isBusy;
    this.el = document.createElement('div');
    this.el.id = 'updNotice'; this.el.hidden = true;
    document.body.appendChild(this.el);
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-u]'); if (!b) return;
      if (b.dataset.u === 'reload') this.reload();
      if (b.dataset.u === 'apk') this.downloadApk();
      if (b.dataset.u === 'install') this.installApk();
      if (b.dataset.u === 'later') { ls.set(SNOOZE, String(Date.now() + 30 * 60 * 1000)); this.hide(); }
      if (b.dataset.u === 'ok') this.hide();
    });
    this.pending = null;
    this._afterUpdate();
    this.apk = app();
    if (this.apk) { setTimeout(() => this.checkApk(), 8000); setInterval(() => this.checkApk(), 30 * 60 * 1000); }
    else if (location.protocol.startsWith('http')) { setTimeout(() => this.check(), 20000); setInterval(() => this.check(), intervalMs); }
    setInterval(() => this._flush(), 3000);
  }

  // один раз после обновления: что нового с прошлого запуска
  _afterUpdate() {
    const seen = ls.get(SEEN);
    ls.set(SEEN, CURRENT);
    if (!seen || cmpVersion(CURRENT, seen) <= 0) return;   // первая установка или та же версия — молчим
    const list = notesBetween(notes.versions, seen, CURRENT);
    if (list.length) this._queue(this._html('Игра обновлена!', seen, CURRENT, list, false));
  }

  async check() {
    if (Number(ls.get(SNOOZE) || 0) > Date.now()) return;
    try {
      const r = await fetch('./version.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return;
      const v = await r.json();
      if (!v?.version || cmpVersion(v.version, CURRENT) <= 0) return;
      const list = notesBetween(v.versions || [], CURRENT, v.version);
      this._queue(this._html('Доступно обновление!', CURRENT, v.version, list, true));
    } catch { /* нет сети — проверим позже */ }
  }

  // игра внутри APK: есть ли сборка новее
  async checkApk() {
    if (Number(ls.get(SNOOZE) || 0) > Date.now() || this.downloading) return;
    try {
      const r = await fetch(`https://api.github.com/repos/${REPO}/releases/tags/${encodeURIComponent(this.apk.channel())}`, { cache: 'no-store', headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) return;
      const rel = parseApkRelease(await r.json());
      if (!rel || rel.code <= this.apk.versionCode()) return;
      this.rel = rel;
      const from = String(this.apk.versionName()).replace(/-app$/, '');
      this._queue(this._html('Доступно обновление!', `${from} (сборка ${this.apk.versionCode() % 100000})`, `${rel.version} (сборка ${rel.code % 100000})`, [{ notes: rel.notes }], 'apk'));
    } catch { /* нет сети — проверим позже */ }
  }

  downloadApk() {
    if (!this.rel || this.downloading) return;
    if (!this.apk.download(this.rel.url)) { this._status('Не удалось начать скачивание. Попробуй позже.'); return; }
    this.downloading = true;
    this._status('Скачивание… 0%');
    const t = setInterval(() => {
      const p = this.apk.progress();
      if (p === 101) { clearInterval(t); this.downloading = false; this._status('Скачано. Нажми «Установить» и подтверди обновление.', true); this.installApk(); }
      else if (p < 0) { clearInterval(t); this.downloading = false; this._status('Скачивание прервалось. Проверь интернет и нажми «Скачать обновление» ещё раз.'); }
      else this._status(`Скачивание… ${p}%`);
    }, 600);
  }

  installApk() {
    const r = this.apk.install();
    if (r === 'perm') this._status('Разреши «Установку неизвестных приложений» для игры и вернись — установка продолжится.', true);
    else if (r === 'nofile') this._status('Файл обновления не найден. Нажми «Скачать обновление» ещё раз.');
  }

  // строка состояния в окне обновления (ход скачивания, подсказки)
  _status(text, canInstall = false) {
    const box = this.el.querySelector('.updbox'); if (!box) return;
    let st = box.querySelector('.updstatus');
    if (!st) { st = document.createElement('div'); st.className = 'updnote updstatus'; box.appendChild(st); }
    st.textContent = text;
    const dl = box.querySelector('[data-u=apk]');
    if (dl) { dl.disabled = !!this.downloading; if (canInstall) { dl.dataset.u = 'install'; dl.textContent = 'Установить'; dl.disabled = false; } }
  }

  _html(title, from, to, list, offer) {
    const items = list.flatMap(v => v.notes);
    return `<div class="updbox mframe"><div class="updlogo"><b>ГОРОД БЕЗ НАДЕЖД</b><small>DOOMCITY 2.5D</small></div>
      <h3>${esc(title)}</h3>
      <div class="updrow"><span>${offer ? 'Текущая версия' : 'Было'}</span><b>${esc(from)}</b></div>
      <div class="updrow"><span>${offer ? 'Новая версия' : 'Стало'}</span><b class="new">${esc(to)}</b></div>
      ${items.length ? `<div class="updsec">Что нового</div><ul>${items.slice(0, 8).map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
      ${offer === 'apk' ? `<button class="btn main wide" data-u="apk">Скачать обновление</button><button class="btn wide" data-u="later">Позже</button><div class="updnote">Вход и персонаж сохранятся: они на сервере.</div>`
        : offer ? `<button class="btn main wide" data-u="reload">Обновить игру</button><button class="btn wide" data-u="later">Позже</button><div class="updnote">Прогресс сохранится.</div>`
        : '<button class="btn main wide" data-u="ok">Играть</button>'}</div>`;
  }

  _queue(html) { this.pending = html; this._flush(); }
  _flush() {
    if (!this.pending || !this.el.hidden || this.isBusy()) return;
    this.el.innerHTML = this.pending; this.pending = null;
    this.el.hidden = false;
  }
  hide() { if (this.downloading) return; this.el.hidden = true; this._flush(); }
  // новая страница с меткой времени — браузер (и APK) не возьмёт старую из кэша
  reload() {
    const u = new URL(location.href);
    u.searchParams.set('t', Date.now());
    location.replace(u.toString());
  }
}
