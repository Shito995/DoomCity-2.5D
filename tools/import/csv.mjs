// Разбор CSV оригинала: разделитель «;», кавычки, переносы строк внутри кавычек.
// Кодировка определяется автоматически: UTF-8 или windows-1251 (cp1251, как в Perl-версии).
export function decode(buf) {
  const utf = new TextDecoder('utf-8', { fatal: true });
  try { return utf.decode(buf); } catch { return new TextDecoder('windows-1251').decode(buf); }
}

export function parseCsv(text, sep = ';') {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const clean = (s) => (s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

// Строки вида: ID;название;краткое;полное → { [id]: { name, short, long } }
export function textsFromRows(rows, cols = { name: 1, short: 2, long: 3 }) {
  const out = {};
  for (const r of rows) {
    if (!/^\d+$/.test((r[0] || '').trim())) continue;
    const e = { name: clean(r[cols.name]), short: clean(r[cols.short]), long: clean(r[cols.long]) };
    if (e.name || e.short || e.long) out[r[0].trim()] = e;
  }
  return out;
}
