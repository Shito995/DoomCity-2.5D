import { describe, it, expect } from 'vitest';
import { GameAPI, API_METHODS } from '../core/GameAPI.js';
import { LocalGameAdapter } from '../adapters/local/LocalGameAdapter.js';
import { PHPGameAdapter, PHP_ACTIONS } from '../adapters/php/PHPGameAdapter.js';
import { memoryStorage } from './helpers.js';

const local = (o = {}) => new GameAPI(new LocalGameAdapter({ seed: 77, ...o }));

describe('GameAPI + LocalGameAdapter', () => {
  it('все методы асинхронные и возвращают конверт { ok, data, events, player, debug }', async () => {
    const api = local();
    const res = await api.init();
    expect(res.ok).toBe(true);
    expect(res).toHaveProperty('data');
    expect(res).toHaveProperty('events');
    expect(res.player).toMatchObject({ lvl: 2, hp: 241, money: 500 });
    expect(res.debug.formulas).toBeInstanceOf(Array);
  });

  it('у локального адаптера есть обработчик на каждый метод API', () => {
    const a = new LocalGameAdapter({ seed: 1 });
    for (const m of API_METHODS) expect(a.handlers[m], m).toBeTypeOf('function');
  });

  it('ошибки приходят как { ok:false, error:{code,message} }, а не исключением', async () => {
    const api = local();
    const res = await api.combatWait();
    expect(res).toMatchObject({ ok: false, error: { code: 'NO_COMBAT' } });
    const bad = await api.call('noSuchMethod');
    expect(bad.error.code).toBe('UNKNOWN_METHOD');
  });

  it('клиент не может изменить состояние, правя полученные данные', async () => {
    const api = local();
    const r1 = await api.getPlayer();
    r1.player.money = 99999;
    r1.player.hp = 0;
    const r2 = await api.getPlayer();
    expect(r2.player.money).toBe(500);
    expect(r2.player.hp).toBe(241);
  });

  it('планирование через API: [+], отмена, ОД', async () => {
    const api = local();
    const m = (await api.getChunk(54, -3)).data.monsters[0];
    const st = await api.startCombat({ monsterId: m.id, playerPos: { x: m.x, z: m.z + 4 }, monsters: [] });
    const t = st.data.combat.targetId;
    const tu = st.data.combat.units.find(u => u.id === t);
    // вплотную подходить некуда (зазор 2.5D) -- тогда шаг назад, цена та же
    const a = tu.distance > 1.8 ? await api.combatApproach(t) : await api.combatRetreat(t);
    expect(a.data.combat.apUsed).toBe(30);
    const c = await api.combatCancelLast();
    expect(c.data.combat.plan).toEqual([]);
    expect((await api.combatRandomTarget()).ok).toBe(true);
  });

  it('полный сценарий: чанк → бой → ход → завершение', async () => {
    const api = local();
    const ch = await api.getChunk(54, -3);
    expect(ch.data.chunk.name).toBe('Остров Северный');
    const m = ch.data.monsters[0];
    const st = await api.startCombat({ monsterId: m.id, playerPos: { x: m.x, z: m.z + 3 }, monsters: [] });
    expect(st.ok).toBe(true);
    expect(st.data.combat.units[0].id).toBe('player');
    const end = await api.combatEndTurn();
    expect(end.ok).toBe(true);
    expect(end.events[0].type).toBe('turnEnd');
    let s = end.data.combat;
    if (!s.result) {
      expect(s.turn.flee.enabled).toBe(true);
      s = (await api.combatFlee()).data.combat;
      for (let k = 0; k < 5 && !s.result; k++) s = (await api.combatEndTurn()).data.combat; // побег длится 3 раунда
    }
    expect(s.result).toBeTruthy();
    const fin = await api.finishCombat();
    expect(fin.ok).toBe(true);
    expect((await api.getCombat()).data.combat).toBe(null);
  });

  it('прогресс сохраняется в хранилище и загружается обратно', async () => {
    const storage = memoryStorage();
    const a = local({ storage });
    await a.buildingAction(518, 'buy', 94);              // Кабак «У Лари»: Самогон на молоке
    const b = local({ storage });
    const r = await b.getPlayer();
    expect(r.player.money).toBe(500 - 19);
    expect(r.player.medkits).toBe(1);
  });

  it('режим Local: выбор Семьи через API, блокировка остальных действий до выбора', async () => {
    const api = local();
    await api.call('debugAddSkill', { skillId: 1, amount: 128 });
    expect(api.player.mustChooseFaction).toBe(true);
    expect((await api.enterBuilding(493)).error.code).toBe('FACTION_REQUIRED');
    const st = await api.getFactionStatus();
    expect(st.data.status.families.map(f => f.name)).toEqual(['Танталья', 'Ляо-Хань', 'Мамбато', 'Мирошники', 'Полиция']);
    const j = await api.chooseFaction(2);
    expect(j.ok).toBe(true);
    expect(api.player.faction.name).toBe('Ляо-Хань');
  });

  it('журнал вызовов для отладки', async () => {
    const api = local();
    await api.init();
    await api.getChunk(53, -2);
    expect(api.log[0]).toMatchObject({ method: 'getChunk', params: { cx: 53, cy: -2 } });
    expect(api.log).toHaveLength(2);
  });
});

describe('PHPGameAdapter', () => {
  const okFetch = (body, status = 200) => async (url, init) => ({ ok: status < 400, status, json: async () => (typeof body === 'function' ? body(url, init) : body) });

  it('есть действие сервера для каждого метода API', () => {
    for (const m of API_METHODS) expect(PHP_ACTIONS[m], m).toBeTruthy();
  });

  it('формирует POST JSON-запрос с именем действия', async () => {
    let seen;
    const a = new PHPGameAdapter({ baseUrl: 'https://x.test/api.php', fetchImpl: async (url, init) => { seen = { url, init }; return { ok: true, status: 200, json: async () => ({ ok: true, data: { a: 1 } }) }; } });
    const r = await a.request('combatMove', { i: 2, j: 3 });
    expect(seen.url).toBe('https://x.test/api.php?action=combat.move');
    expect(seen.init.method).toBe('POST');
    expect(seen.init.credentials).toBe('include');
    expect(JSON.parse(seen.init.body)).toMatchObject({ action: 'combat.move', params: { i: 2, j: 3 } });
    expect(r).toEqual({ ok: true, data: { a: 1 }, events: [] });
  });

  it('ошибки сети и сервера превращаются в конверт ошибки', async () => {
    const http = new PHPGameAdapter({ baseUrl: 'u', fetchImpl: okFetch({}, 500) });
    expect((await http.request('init')).error.code).toBe('HTTP_500');
    const bad = new PHPGameAdapter({ baseUrl: 'u', fetchImpl: okFetch({ hello: 1 }) });
    expect((await bad.request('init')).error.code).toBe('BAD_RESPONSE');
    const down = new PHPGameAdapter({ baseUrl: 'u', fetchImpl: async () => { throw new Error('offline'); } });
    expect((await down.request('init')).error.code).toBe('NETWORK');
  });

  it('GameAPI работает с PHP-адаптером так же, как с локальным', async () => {
    const api = new GameAPI(new PHPGameAdapter({ baseUrl: 'u', fetchImpl: okFetch({ ok: true, data: {}, events: [], player: { lvl: 7 } }) }));
    const r = await api.getPlayer();
    expect(r.ok).toBe(true);
    expect(api.player.lvl).toBe(7);
  });
});
