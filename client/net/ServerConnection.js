// Связь с сервером игры 2.5D (0.18.0): вход, регистрация, персонаж (php_game /api/v1, docs/API_25D.md сервера).
// Ключ входа хранится только на этом телефоне (localStorage), пароль — нигде: он уходит на сервер один раз при входе.
// Адрес сервера: из заметки GitHub Gist (Server Manager пишет туда свежий адрес туннеля) или введённый вручную.
const LS = { server: 'dc25d.server', token: 'dc25d.token' };
const store = {
  get: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* недоступно */ } },
};

export class ServerError extends Error {
  constructor(message, code = 'error', status = 0) { super(message); this.code = code; this.status = status; }
}

export class ServerConnection {
  constructor({ gistId = '', gistOwner = '' } = {}) {
    this.gistId = gistId; this.gistOwner = gistOwner;
    this.base = store.get(LS.server);
    this.token = store.get(LS.token);
    this.me = null;
  }

  static clean(url) {
    let u = String(url || '').trim();
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = (/^(127\.|localhost|192\.168\.|10\.)/.test(u) ? 'http://' : 'https://') + u;
    return u.replace(/[?#].*$/, '').replace(/\/+$/, '').replace(/\/api(\/v1)?$/, '');
  }

  setServer(url) { this.base = ServerConnection.clean(url); store.set(LS.server, this.base); }

  /** Свежий адрес сервера: заметка GitHub Gist «doomcity-server.json», которую при запуске пишет DoomCity Server Manager.
   *  Заметка ищется по id (gistId) или среди публичных заметок владельца (gistOwner). Не нашли — остаётся прежний адрес. */
  async discover() {
    try {
      let id = this.gistId;
      if (!id && this.gistOwner) {
        const list = await (await fetch(`https://api.github.com/users/${this.gistOwner}/gists?per_page=30`, { cache: 'no-store' })).json();
        id = (Array.isArray(list) ? list : []).find(g => g.files?.['doomcity-server.json'])?.id || '';
      }
      if (!id) return this.base;
      const g = await (await fetch(`https://api.github.com/gists/${id}`, { cache: 'no-store' })).json();
      const info = JSON.parse(g.files?.['doomcity-server.json']?.content || '{}');
      if (info.url) this.setServer(info.url);
      this.discovered = !!info.url;
    } catch { /* нет сети или GitHub недоступен — пробуем прежний адрес */ }
    return this.base;
  }

  async call(method, path, body, retried = false) {
    if (!this.base) await this.discover();
    if (!this.base) throw new ServerError('Сервер не найден. Запусти DoomCity Server Manager на компьютере и нажми «Запустить сервер».', 'no_server');
    const headers = { 'Content-Type': 'application/json' };
    if (this.token) headers.Authorization = 'Bearer ' + this.token;
    let res, data;
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 15000);
    try {
      res = await fetch(this.base + '/api/v1/' + path, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal, cache: 'no-store' });
    } catch {
      // адрес туннеля меняется при каждом запуске сервера: узнаём свежий и пробуем ещё раз
      clearTimeout(timer);
      if (!retried) { const old = this.base; await this.discover(); if (this.base && this.base !== old) return this.call(method, path, body, true); }
      throw new ServerError('Сервер сейчас не запущен. Запусти DoomCity Server Manager на компьютере и нажми «Запустить сервер».', 'offline');
    } finally { clearTimeout(timer); }
    try { data = await res.json(); } catch { throw new ServerError('Сервер ответил непонятно (это точно сервер игры?).', 'bad_reply', res.status); }
    if (!data.ok) {
      if (data.code === 'auth') this.forget();
      throw new ServerError(data.error || 'Ошибка сервера.', data.code, res.status);
    }
    return data;
  }

  _signed(d) { if (d.token) { this.token = d.token; store.set(LS.token, d.token); } this.me = { account: d.account, character: d.character }; return this.me; }
  forget() { this.token = ''; this.me = null; store.set(LS.token, ''); }

  status() { return this.call('GET', 'status'); }
  async login(login, password) { return this._signed(await this.call('POST', 'login', { login, password })); }
  async register(login, password) {
    const d = await this.call('POST', 'register', { login, password });
    if (d.pending) throw new ServerError(d.message, 'pending');
    return this._signed(d);
  }
  async restore() { if (!this.token || !this.base) return null; return this._signed(await this.call('GET', 'me')); }
  async createCharacter(sexId, look) { return this._signed(await this.call('POST', 'character', { sexId, look })); }
  async saveLook(look) { const d = await this.call('POST', 'look', { look }); if (this.me?.character) this.me.character.look = d.look; return d.look; }
  async logout() { try { await this.call('POST', 'logout'); } catch { /* всё равно забываем ключ */ } this.forget(); }
}
