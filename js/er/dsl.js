// AM-GenER DSL: rappresentazione testuale di uno schema ER (bidirezionale con il canvas)
//
//   # commento
//   entity Utente {
//     *id INTEGER          (* = identificatore)
//     nome
//     ?telefono            (? = opzionale)
//     +hobby               (+ = multivalore)
//     indirizzo { via, citta, cap }   (attributo composto)
//   }
//   weak entity Riga { *numero INTEGER }
//   relation Effettua (Utente 0..N, Ordine 1..1) { data DATE }
//   relation Contiene (Ordine 1..N, Riga 1..1!)   (! = partecipazione identificante)
//   relation Supervisiona (Impiegato:capo 0..N, Impiegato:sottoposto 0..1)
//   isa Persona -> Studente, Docente (total, exclusive)

import { uid } from '../store.js';

export function emptySchema() {
  return { entities: [], relations: [], generalizations: [] };
}

function parseCard(s) {
  s = (s || '').trim().toUpperCase().replace(/\s/g, '');
  let m = s.match(/^\(?([01N])[,.]{1,2}([1N])\)?$/) || s.match(/^([01])([1N])$/);
  if (!m) return null;
  return { min: m[1] === 'N' ? '1' : m[1], max: m[2] };
}

function parseAttrLine(line) {
  line = line.trim().replace(/[,;]$/, '');
  if (!line) return null;
  let key = false, optional = false, multi = false;
  while (/^[*?+]/.test(line)) {
    const c = line[0];
    if (c === '*') key = true; else if (c === '?') optional = true; else multi = true;
    line = line.slice(1);
  }
  const comp = line.match(/^([\p{L}_][\p{L}\p{N}_]*)\s*\{([^}]*)\}\s*$/u);
  if (comp) {
    const children = comp[2].split(',').map(s => s.trim()).filter(Boolean).map(n => {
      const [nm, ...t] = n.split(/\s+/);
      return { id: uid(), name: nm, type: t.join(' ') };
    });
    return { id: uid(), name: comp[1], type: '', key, optional, multi, children };
  }
  const m = line.match(/^([\p{L}_][\p{L}\p{N}_]*)\s*(.*)$/u);
  if (!m) return null;
  return { id: uid(), name: m[1], type: m[2].trim(), key, optional, multi };
}

function splitAttrs(body) {
  // separa per newline o ';' ma non dentro { }
  const out = []; let depth = 0, cur = '';
  for (const ch of body) {
    if (ch === '{') depth++;
    if (ch === '}') depth--;
    if ((ch === '\n' || ch === ';') && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out.map(s => s.trim()).filter(Boolean);
}

/**
 * Converte testo DSL in schema. `prev` (opzionale) serve a mantenere posizioni e id per nome.
 * Restituisce { schema, errors: [{line, msg}] }
 */
export function parseDSL(text, prev) {
  const schema = emptySchema();
  const errors = [];
  const src = text.replace(/\r/g, '');
  // rimuovi commenti mantenendo le righe
  const clean = src.split('\n').map(l => l.replace(/(^|\s)(#|\/\/).*$/, '')).join('\n');

  // tokenizza a blocchi: dichiarazione + eventuale corpo {...}
  const re = /(weak\s+entity|entity|relation|isa)\b([^{\n]*)(\{((?:[^{}]|\{[^{}]*\})*)\})?/giy;
  let pos = 0;
  const lineOf = (i) => src.slice(0, i).split('\n').length;
  const pending = [];

  while (pos < clean.length) {
    const ws = /\s*/y; ws.lastIndex = pos; ws.exec(clean); pos = ws.lastIndex;
    if (pos >= clean.length) break;
    re.lastIndex = pos;
    const m = re.exec(clean);
    if (!m) {
      const end = clean.indexOf('\n', pos);
      const bad = clean.slice(pos, end < 0 ? undefined : end).trim();
      errors.push({ line: lineOf(pos), msg: `Istruzione non riconosciuta: "${bad.slice(0, 40)}"` });
      pos = end < 0 ? clean.length : end + 1;
      continue;
    }
    const kw = m[1].toLowerCase().replace(/\s+/, ' ');
    const head = m[2].trim();
    const body = m[4] || '';
    const ln = lineOf(m.index);
    pos = re.lastIndex;

    if (kw === 'entity' || kw === 'weak entity') {
      const name = head.match(/^[\p{L}_][\p{L}\p{N}_]*/u)?.[0];
      if (!name) { errors.push({ line: ln, msg: 'Nome entità mancante' }); continue; }
      if (schema.entities.some(e => e.name === name)) { errors.push({ line: ln, msg: `Entità "${name}" duplicata` }); continue; }
      schema.entities.push({ id: uid(), name, x: 0, y: 0, weak: kw === 'weak entity', attrs: splitAttrs(body).map(parseAttrLine).filter(Boolean) });
    } else if (kw === 'relation') {
      const hm = head.match(/^([\p{L}_][\p{L}\p{N}_]*)\s*\((.*)\)\s*$/u);
      if (!hm) { errors.push({ line: ln, msg: 'Sintassi: relation Nome (Entità min..max, Entità min..max)' }); continue; }
      pending.push({ ln, name: hm[1], parts: hm[2], body });
    } else if (kw === 'isa') {
      const hm = head.match(/^([\p{L}_][\p{L}\p{N}_]*)\s*->\s*([^()]*)(\((.*)\))?$/u);
      if (!hm) { errors.push({ line: ln, msg: 'Sintassi: isa Padre -> Figlio1, Figlio2 (total, exclusive)' }); continue; }
      pending.push({ ln, isa: true, parent: hm[1], children: hm[2], flags: (hm[4] || '').toLowerCase() });
    }
  }

  const byName = (n) => schema.entities.find(e => e.name.toLowerCase() === n.toLowerCase());

  for (const p of pending) {
    if (p.isa) {
      const parent = byName(p.parent);
      if (!parent) { errors.push({ line: p.ln, msg: `Entità "${p.parent}" non definita` }); continue; }
      const kids = p.children.split(',').map(s => s.trim()).filter(Boolean);
      const ids = [];
      for (const k of kids) { const e = byName(k); if (e) ids.push(e.id); else errors.push({ line: p.ln, msg: `Entità "${k}" non definita` }); }
      if (!ids.length) continue;
      schema.generalizations.push({ id: uid(), parent: parent.id, children: ids, total: /total/.test(p.flags), exclusive: !/overlap/.test(p.flags) });
      continue;
    }
    const links = [];
    for (const part of p.parts.split(',').map(s => s.trim()).filter(Boolean)) {
      const pm = part.match(/^([\p{L}_][\p{L}\p{N}_]*)(?::([\p{L}_][\p{L}\p{N}_]*))?\s*(\S+)?\s*$/u);
      if (!pm) { errors.push({ line: p.ln, msg: `Partecipante non valido: "${part}"` }); continue; }
      const ent = byName(pm[1]);
      if (!ent) { errors.push({ line: p.ln, msg: `Entità "${pm[1]}" non definita` }); continue; }
      let cardTxt = pm[3] || '0..N';
      const identifying = cardTxt.endsWith('!');
      cardTxt = cardTxt.replace(/!$/, '');
      const card = parseCard(cardTxt);
      if (!card) { errors.push({ line: p.ln, msg: `Cardinalità non valida: "${cardTxt}" (usa 0..1, 1..1, 0..N, 1..N)` }); continue; }
      links.push({ id: uid(), entity: ent.id, ...card, role: pm[2] || '', identifying });
    }
    schema.relations.push({ id: uid(), name: p.name, x: 0, y: 0, links, attrs: splitAttrs(p.body).map(parseAttrLine).filter(Boolean) });
  }

  if (prev) mergeLayout(schema, prev);
  return { schema, errors };
}

/** Copia posizioni/id dallo schema precedente per nomi coincidenti */
export function mergeLayout(schema, prev) {
  const pe = new Map(prev.entities.map(e => [e.name.toLowerCase(), e]));
  const pr = new Map(prev.relations.map(r => [r.name.toLowerCase(), r]));
  const idMap = new Map();
  for (const e of schema.entities) {
    const o = pe.get(e.name.toLowerCase());
    if (o) { idMap.set(e.id, o.id); e.id = o.id; e.x = o.x; e.y = o.y; e._placed = true; copyAttrPos(e.attrs, o.attrs); }
  }
  for (const r of schema.relations) {
    r.links.forEach(l => { if (idMap.has(l.entity)) l.entity = idMap.get(l.entity); });
    const o = pr.get(r.name.toLowerCase());
    if (o) { r.id = o.id; r.x = o.x; r.y = o.y; r._placed = true; copyAttrPos(r.attrs, o.attrs); }
  }
  for (const g of schema.generalizations) {
    g.parent = idMap.get(g.parent) || g.parent;
    g.children = g.children.map(c => idMap.get(c) || c);
  }
}
function copyAttrPos(attrs, old) {
  const m = new Map((old || []).map(a => [a.name.toLowerCase(), a]));
  for (const a of attrs) { const o = m.get(a.name.toLowerCase()); if (o) { a.id = o.id; if (o.dx != null) { a.dx = o.dx; a.dy = o.dy; } } }
}

function attrToLine(a) {
  const pre = (a.key ? '*' : '') + (a.optional ? '?' : '') + (a.multi ? '+' : '');
  if (a.children?.length) return `${pre}${a.name} { ${a.children.map(c => c.name + (c.type ? ' ' + c.type : '')).join(', ')} }`;
  return `${pre}${a.name}${a.type ? ' ' + a.type : ''}`;
}
function block(attrs) {
  if (!attrs?.length) return '';
  return ' {\n' + attrs.map(a => '  ' + attrToLine(a)).join('\n') + '\n}';
}

export function toDSL(schema) {
  const out = [];
  const ent = new Map(schema.entities.map(e => [e.id, e]));
  for (const e of schema.entities) out.push(`${e.weak ? 'weak ' : ''}entity ${e.name}${block(e.attrs)}`);
  if (schema.relations.length) out.push('');
  for (const r of schema.relations) {
    const parts = r.links.map(l => {
      const en = ent.get(l.entity)?.name || '?';
      return `${en}${l.role ? ':' + l.role : ''} ${l.min}..${l.max}${l.identifying ? '!' : ''}`;
    });
    out.push(`relation ${r.name} (${parts.join(', ')})${block(r.attrs)}`);
  }
  if (schema.generalizations.length) out.push('');
  for (const g of schema.generalizations) {
    const p = ent.get(g.parent)?.name; const kids = g.children.map(c => ent.get(c)?.name).filter(Boolean);
    if (p && kids.length) out.push(`isa ${p} -> ${kids.join(', ')} (${g.total ? 'total' : 'partial'}, ${g.exclusive ? 'exclusive' : 'overlap'})`);
  }
  return out.join('\n');
}
