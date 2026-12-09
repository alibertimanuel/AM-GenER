// Reverse engineering: SQL (CREATE TABLE) -> schema ER
import { uid } from '../store.js';
import { autoLayout } from './layout.js';

const unq = (s) => s.trim().replace(/^[`"\[]|[`"\]]$/g, '').split('.').pop().replace(/^[`"\[]|[`"\]]$/g, '');
const list = (s) => s.split(',').map(unq).filter(Boolean);

function splitTop(body) {
  const out = []; let d = 0, cur = '', q = null;
  for (const ch of body) {
    if (q) { cur += ch; if (ch === q) q = null; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { q = ch; cur += ch; continue; }
    if (ch === '(') d++; if (ch === ')') d--;
    if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export function parseSQL(sql) {
  const src = sql.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const tables = [];
  const re = /create\s+(?:temporary\s+|temp\s+)?table\s+(?:if\s+not\s+exists\s+)?([`"\[]?[\w.]+[`"\]]?(?:\.[`"\[]?\w+[`"\]]?)?)\s*\(/gi;
  let m;
  while ((m = re.exec(src))) {
    let i = re.lastIndex, d = 1;
    while (i < src.length && d > 0) { if (src[i] === '(') d++; else if (src[i] === ')') d--; i++; }
    const body = src.slice(re.lastIndex, i - 1);
    const t = { name: unq(m[1]), cols: [], pk: [], fks: [], uniques: [] };
    for (const item of splitTop(body)) {
      let s = item.replace(/^constraint\s+\S+\s+/i, '');
      let mm;
      if ((mm = s.match(/^primary\s+key\s*\(([^)]*)\)/i))) { t.pk = list(mm[1]); continue; }
      if ((mm = s.match(/^foreign\s+key\s*\(([^)]*)\)\s*references\s+([`"\[]?[\w.]+[`"\]]?)\s*(?:\(([^)]*)\))?/i))) {
        t.fks.push({ cols: list(mm[1]), ref: unq(mm[2]), refCols: mm[3] ? list(mm[3]) : [] }); continue;
      }
      if ((mm = s.match(/^unique\s*(?:key|index)?\s*\S*?\s*\(([^)]*)\)/i))) { t.uniques.push(list(mm[1])); continue; }
      if (/^(check|key|index|fulltext|spatial|exclude)\b/i.test(s)) continue;
      const cm = s.match(/^([`"\[]?[\w]+[`"\]]?)\s+([\w]+(?:\s*\([^)]*\))?(?:\s+(?:varying|precision|unsigned|zone|with(?:out)?\s+time\s+zone))*)?(.*)$/i);
      if (!cm) continue;
      const col = { name: unq(cm[1]), type: (cm[2] || '').replace(/\s+/g, ' ').toUpperCase(), notNull: false, unique: false };
      const rest = cm[3] || '';
      if (/primary\s+key/i.test(rest)) { t.pk.push(col.name); col.notNull = true; }
      if (/not\s+null/i.test(rest)) col.notNull = true;
      if (/\bunique\b/i.test(rest)) col.unique = true;
      const rm = rest.match(/references\s+([`"\[]?[\w.]+[`"\]]?)\s*(?:\(([^)]*)\))?/i);
      if (rm) t.fks.push({ cols: [col.name], ref: unq(rm[1]), refCols: rm[2] ? list(rm[2]) : [] });
      t.cols.push(col);
    }
    tables.push(t);
  }
  // vincoli aggiunti dopo: ALTER TABLE x ADD [CONSTRAINT n] FOREIGN KEY (...) REFERENCES y (...)
  const alt = /alter\s+table\s+(?:only\s+)?([`"\[]?[\w.]+[`"\]]?)\s+add\s+(?:constraint\s+\S+\s+)?foreign\s+key\s*\(([^)]*)\)\s*references\s+([`"\[]?[\w.]+[`"\]]?)\s*(?:\(([^)]*)\))?/gi;
  while ((m = alt.exec(src))) {
    const t = tables.find(x => x.name.toLowerCase() === unq(m[1]).toLowerCase());
    if (t) t.fks.push({ cols: list(m[2]), ref: unq(m[3]), refCols: m[4] ? list(m[4]) : [] });
  }
  return tables;
}

const niceType = (t) => /^(INT|INTEGER|SERIAL|BIGSERIAL|SMALLSERIAL)$/.test(t) ? 'INTEGER' : t;

export function sqlToSchema(sql) {
  const tables = parseSQL(sql);
  const schema = { entities: [], relations: [], generalizations: [] };
  const warnings = [];
  if (!tables.length) return { schema, warnings: ['Nessuna istruzione CREATE TABLE trovata.'], tables: 0 };

  const names = new Set(tables.map(t => t.name.toLowerCase()));
  const isJunction = (t) => {
    const fkCols = new Set(t.fks.flatMap(f => f.cols));
    const refs = t.fks.filter(f => names.has(f.ref.toLowerCase()) && f.cols.every(c => t.pk.includes(c)));
    return refs.length >= 2 && t.pk.length > 0 && t.pk.every(c => fkCols.has(c)) &&
      t.cols.filter(c => !fkCols.has(c.name)).length <= 3;
  };

  const entByTable = new Map();
  const junctions = [];
  for (const t of tables) {
    if (isJunction(t)) { junctions.push(t); continue; }
    const e = { id: uid(), name: t.name, x: 0, y: 0, weak: false, attrs: [] };
    entByTable.set(t.name.toLowerCase(), { e, t });
    schema.entities.push(e);
  }

  // attributi e relazioni 1:N / 1:1
  for (const { e, t } of entByTable.values()) {
    const fkCols = new Set();
    for (const f of t.fks) {
      const target = entByTable.get(f.ref.toLowerCase());
      if (!target) { warnings.push(`${t.name}: riferimento a tabella sconosciuta "${f.ref}"`); continue; }
      f.cols.forEach(c => fkCols.add(c));
      const cols = f.cols.map(c => t.cols.find(x => x.name === c)).filter(Boolean);
      const nullable = cols.some(c => !c.notNull && !t.pk.includes(c.name));
      const inPk = f.cols.every(c => t.pk.includes(c));
      const isWholePk = inPk && t.pk.length === f.cols.length;
      const unique = isWholePk || cols.every(c => c.unique) || t.uniques.some(u => u.length === f.cols.length && u.every(c => f.cols.includes(c)));
      const identifying = inPk && !isWholePk;
      if (identifying) e.weak = true;
      const self = target.e === e;
      const rname = self ? `${t.name}_${f.cols[0]}` : `${t.name}_${target.t.name}`;
      schema.relations.push({
        id: uid(), name: rname.replace(/_id$/i, ''), x: 0, y: 0, attrs: [],
        links: [
          { id: uid(), entity: e.id, min: nullable ? '0' : '1', max: '1', role: self ? f.cols[0].replace(/_id$/i, '') : '', identifying },
          { id: uid(), entity: target.e.id, min: '0', max: unique ? '1' : 'N', role: self ? 'riferito' : '', identifying: false },
        ],
      });
    }
    for (const c of t.cols) {
      if (fkCols.has(c.name)) continue;
      e.attrs.push({ id: uid(), name: c.name, type: niceType(c.type), key: t.pk.includes(c.name), optional: !c.notNull && !t.pk.includes(c.name), multi: false });
    }
  }

  // tabelle ponte -> relazioni N:N / n-arie
  for (const t of junctions) {
    const fkCols = new Set(t.fks.flatMap(f => f.cols));
    const links = t.fks.map(f => {
      const target = entByTable.get(f.ref.toLowerCase());
      return target && { id: uid(), entity: target.e.id, min: '0', max: 'N', role: '', identifying: false };
    }).filter(Boolean);
    // ruoli per relazioni ricorsive
    const counts = {}; links.forEach(l => counts[l.entity] = (counts[l.entity] || 0) + 1);
    links.forEach((l, i) => { if (counts[l.entity] > 1) l.role = t.fks[i].cols[0].replace(/_id$/i, ''); });
    schema.relations.push({
      id: uid(), name: t.name, x: 0, y: 0, links,
      attrs: t.cols.filter(c => !fkCols.has(c.name)).map(c => ({ id: uid(), name: c.name, type: niceType(c.type), key: false, optional: !c.notNull, multi: false })),
    });
  }

  autoLayout(schema, { all: true });
  return { schema, warnings, tables: tables.length };
}
