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
