import { RenderEngine } from './engine/RenderEngine.js';
import { Input } from './engine/Input.js';
import { preloadTextures } from './engine/textures.js';
import { loadTrees } from './world/TreeKit.js';
import { loadStreets } from './world/StreetKit.js';
import { ChunkManager } from './world/ChunkManager.js';
import { Ambient } from './world/Ambient.js';
import { PlayerController } from './characters/PlayerController.js';
import { MonsterView } from './characters/MonsterView.js';
import { CombatController } from './combat/CombatController.js';
import { Hud } from './ui/Hud.js';
import { applyUiArt } from './ui/OrigIcons.js';
import { UpdateNotice } from './ui/UpdateNotice.js';
import { AppearanceUI } from './ui/AppearanceUI.js';
import { Modal, button, esc } from './ui/Modal.js';
import { LabUI } from './ui/LabUI.js';
import { QuestUI } from './ui/QuestUI.js';
import { Minimap } from './ui/Minimap.js';
import { CityMap } from './ui/CityMap.js';
import { bindItemCards } from './ui/ItemCard.js';
import { BuildingUI } from './ui/BuildingUI.js';
import { CharacterUI } from './ui/CharacterUI.js';
import { FactionUI } from './ui/FactionUI.js';
import { DebugPanel } from './ui/DebugPanel.js';
import { toast } from './ui/Toast.js';
import { CLIENT_CONFIG } from './config.js';

const $ = (id) => document.getElementById(id);

// GameClient — собирает графический клиент из модулей. Вся игровая логика — за GameAPI.
export class GameClient {
  constructor({ api, debug = false, lab = false, devTools = true, online = null }) {
    this.online = online;   // 0.18: ServerConnection сетевого аккаунта или null (игра без сервера)
    this.api = api;
    this.debugEnabled = debug;
    this.devTools = devTools;
    this.openLab = lab;
  }

  async start() {
    const api = this.api;
    await Promise.all([preloadTextures(), Promise.race([Promise.all([loadTrees(), loadStreets()]), new Promise(r => setTimeout(r, 8000))])]);   // деревья и дороги — до первой клетки (не дольше 8 с)
    const render = this.render = new RenderEngine(document.body);
    applyUiArt();   // рамки и текстуры из assets/ui-art, если нарисованы
    const hud = this.hud = new Hud({
      onName: () => { if (!this.combat?.active && !this.faction?.active) this.character.open('sheet'); },
      onFamily: () => { if (!this.combat?.active && !this.faction?.active) this.faction.info(); },
      onMinimapZoom: (f) => this.minimap?.zoomBy(f),
      onCity: () => { if (!this.combat?.active) this.cityMap.open(); }
    });
    const modal = this.modal = new Modal();
    modal.onClose = () => setTimeout(() => { if (this._onlinePending) { this._onlinePending = false; this._syncOnline(); } this.checkFaction(this.api.player); this._syncLook(this.api.player); }, 0); // после любого окна — не пора ли выбрать Семью
    // версия для тестировщиков: раздела «Разработчик» в меню нет
    if (!this.devTools) document.querySelectorAll('#gmenu .msep, #gmenu .dev, #debug').forEach(el => el.remove());
    else new DebugPanel(api, { enabled: this.debugEnabled, look: { get: () => this.lookOverride(), set: (id) => this.setLookOverride(id) } });
    api.on('player', (p) => { hud.update(p); this.player?.setWeapon(p.weapon.id); this.player?.setGear(p.wear); this._syncLook(p); this.applyLook(); this.checkFaction(p); });

    this.monsters = new MonsterView({ render, world: null });
    const world = this.world = new ChunkManager({ api, render, monsters: this.monsters });
    this.monsters.world = world;
    const input = this.input = new Input(render.renderer.domElement, {
      onTap: (x, y) => this.onTap(x, y),
      onZoom: (f) => { if (!this.combat.active) render.zoomBy(f, CLIENT_CONFIG.zoomMin, CLIENT_CONFIG.zoomMax); }
    });
    const player = this.player = new PlayerController({ render, world, api, input });
    this.ambient = new Ambient({ render, world });
    const ui = {
      toast,
      setExploreUi: (on) => { hud.setVisible(on); if (!on) $('actionBtn').style.display = 'none'; this.world?.setSignsVisible(on); if (this.monsters) { this.monsters.hidePlates = !on; this.monsters.placePlates(); } },
      sceneFraction: () => 0.54,
      debug: () => this.debugEnabled,
      obstaclesIn: (x0, x1, z0, z1) => this.world?.obstaclesIn(x0, x1, z0, z1) || []
    };
    this.combat = new CombatController({ api, render, monsters: this.monsters, player, ui });
    this.combat.onEnd = (result, info) => this.onCombatEnd(result, info);
    this.buildings = new BuildingUI({ api, modal, toast, onCombat: (res) => this.combat.startTemp(res), onMove: (loc, text) => this.onTravel(loc, text) });
    this.questUi = new QuestUI({ api, modal, toast });
    $('bQuest').onclick = () => { if (!this.combat.active && !this.faction.active) this.questUi.open(); };
    this.cityMap = new CityMap({ api, getQuest: () => this.questSummary });
    $('bMap').onclick = () => { if (!this.combat.active) this.cityMap.open(); };
    $('minimap').onclick = () => { if (!this.combat.active) this.cityMap.open(); };
    api.on('events', (evs) => this.onEvents(evs));
    bindItemCards(document.body, api, toast);   // картинка или название предмета → карточка
    api.on('player', (p) => { $('hQuest').textContent = p.quest?.goal ? 'Задание: ' + p.quest.goal.replace(/<[^>]+>/g, '') : ''; this.questSummary = p.quest; });
    this.character = new CharacterUI({ api, modal, toast, look: () => this.currentLook(),
      devReset: () => api.adapterName !== 'php' && this.debugEnabled, openLook: () => this.appearance.open() });   // сброс — только локальная разработка
    this.lab = new LabUI({ api, modal, toast, onFight: (setup) => this.combat.startLab(setup) });
    // сброс персонажа — только локальный режим (в Online персонажем управляет сервер)
    if (api.adapterName === 'php') $('bReset')?.remove();
    else if ($('bReset')) $('bReset').onclick = async () => { if (!confirm('Сбросить персонажа и начать заново?')) return; const x = await api.resetProgress(); if (x.ok) location.reload(); };
    if ($('bLab')) $('bLab').onclick = () => { if (!this.combat.active && !this.faction.active) this.lab.open(); };
    this.appearance = new AppearanceUI({ api, toast, onClose: () => modal.onClose?.(),
      // сетевой аккаунт: имя героя = ник аккаунта (как на сервере); персонаж и внешность — на сервер
      lockedName: () => this.online?.me?.account.login || null,
      onSaved: (st) => this._saveLookOnline(st) });
    this._accountMenu();
    $('mLook').onclick = () => { if (!this.combat.active && !this.faction.active) this.appearance.open(); };
    this.faction = new FactionUI({ api, modal, toast, onJoined: (loc) => this.onFactionJoined(loc) });

    let init = await api.init();
    // сетевой аккаунт без героя: «Создание героя» (пол и внешность), герой создаётся на сервере, потом игра
    if (!init.ok && init.error.code === 'NO_CHARACTER' && this.online) {
      await new Promise((resolve) => this.appearance.open({ first: true, create: async (st) => { await this.online.createCharacter(st.sexId, st.look); resolve(); } }));
      init = await api.init();
    }
    if (!init.ok) { toast(init.error.message); return; }
    const loc = init.data.location;
    player.teleport(loc.x, loc.z);
    player.setWeapon(api.player.weapon.id);
    this.applyLook();
    render.setFocus(player.position, true);
    render.setOcclusionTarget(player.mesh);
    await world.update(loc.x, loc.z);

    player.onArriveDoor = (d) => this.buildings.open(d.buildingId);
    player.onChunkChange = (c) => {
      world.update(player.position.x, player.position.z);
      api.reportPosition(+player.position.x.toFixed(2), +player.position.z.toFixed(2)).then((r) => {
        // сервер не принял координаты (слишком быстро / стена) — герой возвращается туда, где он по данным сервера
        const back = !r.ok && r.data?.location;
        if (back) { player.teleport(back.x, back.z); world.update(back.x, back.z); render.setFocus(player.position, true); }
      });
    };
    $('actionBtn').onclick = () => { if (player.nearDoor) this.buildings.open(player.nearDoor.buildingId); };
    $('bBag').onclick = () => { if (!this.combat.active && !this.faction.active) this.character.open('inv'); };
    $('bChar').onclick = () => { if (!this.combat.active && !this.faction.active) this.character.open('sheet'); };
    $('bLoc').onclick = () => { if (!this.combat.active && !this.faction.active) this.showLocation(); };
    render.setDistance(CLIENT_CONFIG.cameraDistance);
    this.intro = init.data.intro || null;
    if (this.openLab) setTimeout(() => this.lab.open(), 400);   // ?lab=1 — сразу экран тестирования боя

    this.minimap = new Minimap({ canvas: $('minimap'), world, monsters: this.monsters, player, getQuest: () => this.questSummary, getFaction: () => api.player?.faction?.id ?? api.player?.factionId });
    let pollT = 0;
    render.onUpdate((dt, t) => {
      this.minimap.update(dt);
      const exploring = !this.combat.active && !modal.isOpen && !this.character.isOpen && !this.appearance.isOpen;
      player.enabled = exploring;
      player.update(dt);
      if (exploring) {
        const def = world.defAt(player.position.x, player.position.z);
        this.monsters.update(dt, player.position, !!def && !def.safe, (id) => this.combat.start(id));
        pollT += dt;
        if (pollT > CLIENT_CONFIG.monsterPollMs / 1000) { pollT = 0; world.refreshMonsters(); }
        render.setFocus(player.position);
      }
      this.combat.update(dt);
      this.ambient.update(dt, t, player.position);
      const btn = $('actionBtn');
      if (exploring && player.nearDoor) { btn.style.display = 'block'; btn.textContent = '🚪 Войти: ' + player.nearDoor.name; }
      else btn.style.display = 'none';
      const def = world.defAt(player.position.x, player.position.z);
      hud.setLocation(def);
    });
    render.start();
    this.showIntro();
    // окна «Доступно обновление» / «Игра обновлена» — не в бою и не поверх других окон
    this.updates = new UpdateNotice({ isBusy: () => this.combat.active || modal.isOpen || this.character.isOpen || this.faction.active || this.appearance.isOpen });
    this.started = true;
    if (this.online) { if (modal.isOpen) this._onlinePending = true; else this._syncOnline(); }
  }

  onTap(x, y) {
    if (this.combat.active) { this.combat.tap(x, y); return; }
    if (this.modal.isOpen || this.character?.isOpen || this.appearance?.isOpen) return;
    const R = this.render, P = this.player;
    const mons = [...this.monsters.items.values()].map(it => it.mesh);
    const mh = R.pick(x, y, mons, true);
    if (mh) { let o = mh.object; while (o.parent && !mons.includes(o)) o = o.parent; P.goTo(o.position); this.ambient.showMarker(o.position); return; }
    const bh = R.pick(x, y, this.world.clickable, false);
    if (bh) { const d = bh.object.userData.door; P.goTo(d, d); this.ambient.showMarker(d); return; }
    const grounds = [...this.world.loaded.values()].map(c => c.group);
    const g = R.pick(x, y, grounds, true);
    if (g) { P.goTo(g.point); this.ambient.showMarker(g.point); }
  }

  // Переход по туннелю: сервер уже перенёс бойца к двери постройки назначения.
  async onTravel(loc, text) {
    this.player.teleport(loc.x, loc.z);
    this.render.setFocus(this.player.position, true);
    await this.world.update(loc.x, loc.z);
    if (text) toast(text);
  }

  // События от сервера: шаги заданий, награды, руины — короткие подсказки.
  onEvents(evs) {
    const clean = (t) => String(t || '').replace(/<[^>]+>/g, '');
    for (const e of evs) {
      if (e.type === 'questTaken') toast(`📜 Задание: ${clean(e.title)}`);
      else if (e.type === 'questStep' && e.waiting && e.title) toast(`🎯 ${clean(e.title)}`);
      else if (e.type === 'questReward') toast(e.money ? `💰 +${e.money}` : e.item ? `🎁 ${e.item.name}${e.item.n > 1 ? ' ×' + e.item.n : ''}` : e.skill ? `📈 Навык +${e.skill.add}` : e.rating ? `⭐ Рейтинг +${e.rating}` : '🎁 Награда');
      else if (e.type === 'questDone') toast(`✅ Выполнено: ${clean(e.title)}`);
      else if (e.type === 'ruinRoom') toast(`🏚 Комната ${e.room} из ${e.rooms}`);
      else if (e.type === 'ruinCleared') toast(`🏚 Руина зачищена${e.items?.length ? ': ' + e.items.map(i => i.name).join(', ') : ''}`);
    }
  }

  onCombatEnd(result, { defeat, lab }) {
    if (lab) { toast({ win: '⚔ Тест: победа', lose: '⚔ Тест: поражение', fled: '⚔ Тест: побег' }[result] || '⚔ Тест окончен'); setTimeout(() => this.lab.open(), 300); }
    else if (result === 'lose' && defeat) {
      const lost = (defeat.lostItems || []).map(i => esc(i.name)).join(', ');
      this.modal.show(`<h2>💀 Вас убили</h2><p>Очнулись вы на точке возрождения. Здоровье восстанавливается само — понемногу каждые 10 секунд.</p>
        <p>Шок после смерти: <b>${defeat.shockSeconds} сек</b> — ОД и броня на треть меньше.</p>${lost ? `<p>Потеряно: <b>${lost}</b></p>` : ''}` + button('close', 'Встать и идти дальше'));
    }
    this.world.update(this.player.position.x, this.player.position.z);
  }

  // Описание текущего места (как loc_info в оригинале)
  showLocation() {
    const def = this.world.defAt(this.player.position.x, this.player.position.z);
    if (!def) return;
    this.modal.show(`<h2>📍 ${esc(def.name)}</h2><p>${esc(def.description || 'Описания нет.')}</p>` +
      `<p class="about">Клетка карты: [${esc(def.cell || def.cx + ':' + def.cy)}]${def.safe ? ' · безопасная зона' : ' · здесь водятся твари'}</p>` + button('close', 'Закрыть'));
  }

  showIntro() {
    const help = () => this.showHelp();
    if (this.intro) {
      this.modal.show(`<h2>☠ ГОРОД БЕЗ НАДЕЖД ☠</h2><h3 style="color:#c9a27a;text-align:center;margin-bottom:6px">${esc(this.intro.title)}</h3>` +
        `<div class="say" style="max-height:52vh;overflow:auto">${esc(this.intro.text)}</div>` + button('next', '▶ Дальше'), (act) => { if (act === 'next') help(); });
    } else help();
  }

  showHelp() {
    this.modal.show(`<h2>☠ ГОРОД БЕЗ НАДЕЖД ☠</h2><p><b>Тест 2.5D-графики.</b> Режим: <b>${this.online ? 'аккаунт на сервере (' + esc(this.online.me.account.login) + ')' : this.api.adapterName === 'php' ? 'сервер PHP' : 'без сервера (боты)'}</b>.${this.online ? ' Всё считает сервер: герой, вещи, деньги, бои и награды хранятся на сервере.' : ''}</p>
      <p>👆 <b>Нажми на землю</b> — персонаж пойдёт туда. Нажми на здание или врага — пойдёт к нему. Два пальца — приблизить/отдалить. На ПК: WASD и колесо мыши.</p>
      <p>⛺ Вы — новичок в <b>Лагере беженцев</b>. Семьи у вас пока нет: выбрать её можно с 15 уровня. 🏛 <b>Штаб</b> — работа и рассказы о Городе. 🛒 <b>Раздача припасов</b> — оружие, одежда, патроны и выпивка. 💰 <b>Скупщик трофеев</b> покупает добычу. 🏥 <b>Полевой госпиталь</b> лечит за деньги. 📍 — описание места.</p>
      <p>🦀 Твари водятся на <b>Северном острове</b> — к востоку и к югу от лагеря. Уровня здесь нет: растут <b>навыки</b> — каким оружием бьёшь, тот навык и растёт, а из навыков складывается уровень. Бой пошаговый: у тебя есть <b>очки действий (ОД)</b> на ход — трать их на шаги, удары и «Бухнуть», потом жми «Закончить ход».</p>
      <p>🐞 — режим отладки: журнал запросов и расчётов формул.</p>` + button('close', '▶ Начать'));
  }

  // Облик героя: Семья из состояния игры (когда появится выбор Семьи) либо тестовый облик из 🐞.
  lookOverride() { try { const v = localStorage.getItem('doomcity_look'); return v ? Number(v) : null; } catch { return null; } }
  currentLook() { return this.lookOverride() ?? this.api.player?.faction?.id ?? null; }
  applyLook() { this.player?.setLook(this.currentLook()); }
  // 0.15.0: 3D-герой по снимку игрока (пол и облик); первый запуск — окно «Внешность героя»
  // 0.18: сетевой аккаунт — персонаж с сервера (имя, пол, внешность) переносится в игру; нет персонажа — «Создание героя».
  async _syncOnline() {
    const conn = this.online; if (!conn?.me) return;
    const ch = conn.me.character, p = this.api.player || {};
    if (!ch) { this._lookAsked = true; this.appearance.open({ first: true }); return; }
    if (p.name !== ch.name || p.sexId !== ch.sexId || (ch.look && JSON.stringify(ch.look) !== JSON.stringify(p.look)) || !p.lookSet)
      await this.api.setAppearance({ name: ch.name, sexId: ch.sexId, look: ch.look || p.look || {} });
    toast(`Сервер: ${conn.me.account.login}${conn.me.account.role !== 'player' ? ' (' + (conn.me.account.role === 'superadmin' ? 'SuperAdmin' : 'Admin') + ')' : ''}`);
  }

  async _saveLookOnline(st) {
    const conn = this.online; if (!conn?.me) return;
    try {
      if (!conn.me.character) await conn.createCharacter(st.sexId, st.look);
      else await conn.saveLook(st.look);
    } catch (e) { toast('Сервер: ' + e.message); }
  }

  _accountMenu() {
    const menu = $('gmenu'); if (!menu || $('mAcc')) return;
    const b = document.createElement('button'); b.className = 'nbtn wide'; b.id = 'mAcc';
    b.textContent = this.online ? `Выйти из аккаунта ${this.online.me.account.login}` : 'Войти на сервер';
    // подтверждение вторым нажатием: окно confirm() в приложении Android не показывается
    let armed = 0;
    b.onclick = async () => {
      if (this.online && Date.now() - armed > 4000) {
        armed = Date.now(); b.textContent = 'Нажми ещё раз, чтобы выйти';
        setTimeout(() => { if (Date.now() - armed >= 4000) b.textContent = `Выйти из аккаунта ${this.online.me.account.login}`; }, 4100);
        return;
      }
      if (this.online) { b.disabled = true; b.textContent = 'Выход…'; await this.online.logout(); }
      location.reload();   // экран входа
    };
    menu.insertBefore(b, $('mHud'));
  }

  _syncLook(p) {
    if (!this.player || !p) return;
    const key = JSON.stringify([p.sexId, p.look]);
    if (key !== this._lookKey) { this._lookKey = key; this.player.setAppearance(p); }
    if (!p.lookSet && !this.online && this.started && !this._lookAsked && !this.combat?.active && !this.modal.isOpen) { this._lookAsked = true; this.appearance.open({ first: true }); }
  }
  setLookOverride(id) {
    try { id ? localStorage.setItem('doomcity_look', String(id)) : localStorage.removeItem('doomcity_look'); } catch {}
    this.applyLook();
  }


  // На 15 уровне новичок обязан выбрать Семью: экран блокирующий (как в оригинале).
  checkFaction(p) {
    if (!p?.mustChooseFaction || this.faction?.active || !this.combat || this.combat.active || !this.started || this.modal.isOpen || this.character?.isOpen) return;
    this.faction.open();
  }

  onFactionJoined(loc) {
    this.player.teleport(loc.x, loc.z);
    this.world.update(loc.x, loc.z);
    this.render.setFocus(this.player.position, true);
  }
}
