import { esc } from './Modal.js';
import { ServerConnection } from '../net/ServerConnection.js';

// Экран входа (0.18.0): «Вход» / «Регистрация» по нику и паролю (почта не нужна — её добавляют потом),
// адрес сервера, «Играть без сервера (с ботами)». Сохранённый ключ входа — экран пропускается.
// Результат: { mode: 'online', conn } или { mode: 'offline' }.
const NICK = /^[A-Za-z][A-Za-z0-9]{2,15}$/;

export function loginScreen({ conn, allowOffline = true }) {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.id = 'loginScreen';
    document.body.appendChild(el);
    const st = { tab: 'login', busy: false, err: '', serverOpen: !conn.base };
    const done = (r) => { el.remove(); resolve(r); };

    const draw = () => {
      const reg = st.tab === 'register';
      el.innerHTML = `<div class="lgwrap mframe">
        <h1>Город без надежд</h1>
        <div class="lgtabs"><button class="chip ${reg ? '' : 'on'}" data-l="tab" data-v="login">Вход</button><button class="chip ${reg ? 'on' : ''}" data-l="tab" data-v="register">Регистрация</button></div>
        <form class="lgform" autocomplete="on">
          <label>Ник<input id="lgNick" name="username" maxlength="16" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="Например: Hek"></label>
          <label>Пароль<input id="lgPass" name="password" type="password" maxlength="72" autocomplete="${reg ? 'new-password' : 'current-password'}"></label>
          ${reg ? '<label>Повтор пароля<input id="lgPass2" type="password" maxlength="72" autocomplete="new-password"></label><div class="lgnote">Ник — 3–16 латинских букв и цифр, первая — буква. Он же имя героя. Пароль — от 6 символов. Почта не нужна: её можно добавить потом для восстановления пароля.</div>' : ''}
          <div class="lgerr">${esc(st.err)}</div>
          <button class="btn main wide" type="submit" ${st.busy ? 'disabled' : ''}>${st.busy ? 'Подключение…' : reg ? 'Создать аккаунт' : 'Войти'}</button>
        </form>
        <div class="lgsrv">${st.serverOpen
          ? `<label>Адрес сервера<input id="lgSrv" value="${esc(conn.base)}" placeholder="https://….trycloudflare.com" autocapitalize="off" spellcheck="false"></label><div class="lgnote">Адрес показывает DoomCity Server Manager → «Адрес игры» (игра 2.5D).</div>`
          : `<button class="lnk" data-l="srv">Сервер: ${esc(conn.base.replace(/^https?:\/\//, ''))} ✎</button>`}</div>
        ${allowOffline ? '<button class="btn wide" data-l="offline">Играть без сервера (с ботами)</button>' : ''}
      </div>`;
      const nick = el.querySelector('#lgNick'); nick.value = st.nick || ''; (st.nick ? el.querySelector('#lgPass') : nick).focus();
    };

    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-l]'); if (!b || st.busy) return;
      if (b.dataset.l === 'tab') { st.nick = el.querySelector('#lgNick').value; st.tab = b.dataset.v; st.err = ''; draw(); }
      if (b.dataset.l === 'srv') { st.nick = el.querySelector('#lgNick').value; st.serverOpen = true; draw(); }
      if (b.dataset.l === 'offline') done({ mode: 'offline' });
    });
    el.addEventListener('submit', async (e) => {
      e.preventDefault(); if (st.busy) return;
      const nick = el.querySelector('#lgNick').value.trim(), pass = el.querySelector('#lgPass').value;
      const srv = el.querySelector('#lgSrv'); if (srv) conn.setServer(srv.value);
      st.nick = nick;
      const fail = (m) => { st.err = m; st.busy = false; draw(); };
      if (!conn.base) return fail('Укажите адрес сервера.');
      if (!NICK.test(nick) || nick.toLowerCase().startsWith('mob')) return fail('Ник: 3–16 латинских букв и цифр, первая — буква.');
      if (new TextEncoder().encode(pass).length < 6) return fail('Пароль — от 6 символов.');
      if (st.tab === 'register' && pass !== el.querySelector('#lgPass2').value) return fail('Пароли не совпадают.');
      st.busy = true; st.err = ''; draw();
      try {
        if (st.tab === 'register') await conn.register(nick, pass); else await conn.login(nick, pass);
        done({ mode: 'online', conn });
      } catch (err) {
        if (err.code === 'offline' || err.code === 'no_server' || err.code === 'bad_reply') st.serverOpen = true;
        fail(err.message);
      }
    });
    draw();
  });
}

/** Вход с сохранённым ключом (без экрана); null — нужен экран входа. */
export async function restoreSession(conn) {
  try { await conn.discover(); return await conn.restore(); } catch { return null; }
}

export { ServerConnection };
