import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { cmpVersion, notesBetween } from '../client/ui/UpdateNotice.js';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
const notes = JSON.parse(readFileSync(new URL('../release-notes.json', import.meta.url)));

// 0.14.9: окно обновления сверяет версию игры с version.json; заметки — release-notes.json
describe('обновления', () => {
  it('верхняя заметка — текущая версия игры (не забыть написать «Что нового»)', () => {
    expect(notes.versions[0].version).toBe(pkg.version);
    for (const v of notes.versions) expect(v.notes.length).toBeGreaterThan(0);
  });
  it('сравнение версий и выбор заметок между версиями', () => {
    expect(cmpVersion('0.14.10', '0.14.9')).toBeGreaterThan(0);
    expect(cmpVersion('0.15.0', '0.14.99')).toBeGreaterThan(0);
    expect(cmpVersion('0.14.9', '0.14.9')).toBe(0);
    expect(notesBetween(notes.versions, '0.14.5', '0.14.9').map(v => v.version)).toEqual(['0.14.9', '0.14.8', '0.14.6']);
  });
});

// 0.19: обновление игры внутри APK — разбор описания выпуска на GitHub
import { parseApkRelease } from '../client/ui/UpdateNotice.js';
describe('обновление APK', () => {
  const rel = {
    body: '<!-- doomcity-apk code=100042 version=0.19.0 -->\nПредварительная сборка.\n\n- Выход из аккаунта вторым нажатием\n- Игра запоминает вход\n',
    assets: [{ name: 'DoomCity.apk', browser_download_url: 'https://github.com/Shito995/DoomCity-2.5D/releases/download/app-preview/DoomCity.apk' }],
  };
  it('номер сборки, версия, ссылка и «Что нового»', () => {
    const r = parseApkRelease(rel);
    expect(r.code).toBe(100042);
    expect(r.version).toBe('0.19.0');
    expect(r.url).toMatch(/DoomCity\.apk$/);
    expect(r.notes).toEqual(['Выход из аккаунта вторым нажатием', 'Игра запоминает вход']);
  });
  it('без отметки сборки или без APK — обновления нет', () => {
    expect(parseApkRelease({ body: 'старый выпуск', assets: rel.assets })).toBeNull();
    expect(parseApkRelease({ body: rel.body, assets: [] })).toBeNull();
    expect(parseApkRelease(null)).toBeNull();
  });
});
