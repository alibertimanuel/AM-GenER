// Traduzione: schema ER (concettuale) -> schema logico relazionale -> SQL DDL

const snake = (s) => s.trim().replace(/[^\p{L}\p{N}_]+/gu, '_').replace(/^_|_$/g, '');
const lc = (s) => snake(s).toLowerCase();

export function guessType(name) {
  const n = name.toLowerCase();
  if (/^id$|^id_|_id$|^codice$|^cod_|^num|numero|matricola|^n_/.test(n)) return /codice|cod_|matricola/.test(n) ? 'VARCHAR(20)' : 'INTEGER';
  if (/data|date|nascita|scadenza|giorno/.test(n)) return 'DATE';
  if (/ora$|orario|timestamp|created|updated|_at$/.test(n)) return 'TIMESTAMP';
  if (/prezzo|importo|costo|totale|stipendio|saldo|price|amount|salary|tariffa/.test(n)) return 'DECIMAL(10,2)';
  if (/quantit|qta|eta$|età|anno|posti|durata|voto|crediti|piano|count|age|year/.test(n)) return 'INTEGER';
  if (/^is_|^ha_|attivo|flag|disponibil|active|enabled/.test(n)) return 'BOOLEAN';
  if (/descrizione|note|testo|bio|contenuto|description|body/.test(n)) return 'TEXT';
  if (/email|mail/.test(n)) return 'VARCHAR(255)';
  if (/cap$|zip|telefono|phone|cf$|codice_fiscale|piva|isbn|targa/.test(n)) return 'VARCHAR(20)';
  return 'VARCHAR(100)';
}

/**
 * @returns {{ tables: Table[], warnings: string[] }}
 * Table = { name, source, columns:[{name,type,pk,nullable,unique}], fks:[{cols,refTable,refCols,via}], uniques:[[cols]] }
 */
export function toLogical(schema) {
  const warnings = [];
  const ents = new Map(schema.entities.map(e => [e.id, e]));
  const tables = new Map(); // entityId -> table
  const allTables = [];

  const flatten = (attrs, prefix = '') => {
    const out = [];
    for (const a of attrs || []) {
      if (a.multi) continue;
      if (a.children?.length) {
        for (const c of a.children) out.push({ name: lc(prefix + a.name + '_' + c.name), type: c.type || guessType(c.name), pk: a.key, nullable: !!a.optional, src: a });
      } else out.push({ name: lc(prefix + a.name), type: a.type || guessType(a.name), pk: !!a.key, nullable: !!a.optional && !a.key, src: a });
    }
    return out;
  };

  const uniqName = (t, n) => { let name = n, i = 2; while (t.columns.some(c => c.name === name)) name = `${n}_${i++}`; return name; };

  // 1) una tabella per ogni entità
  for (const e of schema.entities) {
    const t = { name: snake(e.name), source: e.name, columns: flatten(e.attrs), fks: [], uniques: [], kind: e.weak ? 'weak' : 'entity' };
    tables.set(e.id, t); allTables.push(t);
  }

  // 2) chiavi primarie risolte ricorsivamente (entità deboli e gerarchie)
  const children = new Map(); // childId -> parentId
  for (const g of schema.generalizations) for (const c of g.children) children.set(c, g.parent);
  const identifying = new Map(); // entityId -> [{rel, otherEntityId, link}]
  const handledRel = new Set();
  for (const r of schema.relations) {
    for (const l of r.links) if (l.identifying) {
      const other = r.links.find(x => x !== l);
      if (!other) continue;
      if (!identifying.has(l.entity)) identifying.set(l.entity, []);
      identifying.get(l.entity).push({ rel: r, other: other.entity, link: l, otherLink: other });
      handledRel.add(r.id);
    }
  }

  const resolving = new Set(), resolved = new Set();
  function pkOf(eid) {
    const t = tables.get(eid);
    if (resolved.has(eid)) return t.columns.filter(c => c.pk);
    if (resolving.has(eid)) { warnings.push(`Ciclo di identificazione su "${t.source}"`); return t.columns.filter(c => c.pk); }
    resolving.add(eid);
    // gerarchia: il figlio eredita la chiave del padre
    if (children.has(eid)) {
      const pid = children.get(eid);
      const ppk = pkOf(pid);
      const pt = tables.get(pid);
      const own = t.columns.filter(c => c.pk);
      if (!own.length) {
        const cols = ppk.map(c => ({ name: uniqName(t, c.name), type: c.type, pk: true, nullable: false }));
        t.columns.unshift(...cols);
        t.fks.push({ cols: cols.map(c => c.name), refTable: pt.name, refCols: ppk.map(c => c.name), via: 'ISA' });
      } else {
        const cols = ppk.map(c => ({ name: uniqName(t, lc(pt.name) + '_' + c.name), type: c.type, pk: false, nullable: false }));
        t.columns.push(...cols);
        t.fks.push({ cols: cols.map(c => c.name), refTable: pt.name, refCols: ppk.map(c => c.name), via: 'ISA' });
        t.uniques.push(cols.map(c => c.name));
      }
    }
    // entità deboli: identificatore esterno
    for (const idf of identifying.get(eid) || []) {
      const ot = tables.get(idf.other);
      if (!ot) continue;
      const opk = pkOf(idf.other);
      const base = idf.otherLink.role ? lc(idf.otherLink.role) : lc(ot.name);
      const cols = opk.map(c => ({ name: uniqName(t, base + '_' + c.name), type: c.type, pk: true, nullable: false }));
      t.columns.splice(t.columns.filter(c => c.pk).length, 0, ...cols);
      t.fks.push({ cols: cols.map(c => c.name), refTable: ot.name, refCols: opk.map(c => c.name), via: idf.rel.name });
      t.columns.push(...flatten(idf.rel.attrs).map(c => ({ ...c, pk: false, name: uniqName(t, c.name) })));
    }
    if (!t.columns.some(c => c.pk)) {
      warnings.push(`L'entità "${t.source}" non ha un identificatore: aggiunta la chiave surrogata "id".`);
      t.columns.unshift({ name: uniqName(t, 'id'), type: 'INTEGER', pk: true, nullable: false, surrogate: true });
    }
    resolving.delete(eid); resolved.add(eid);
    return t.columns.filter(c => c.pk);
  }
  for (const e of schema.entities) pkOf(e.id);

  // 3) relazioni
  const fkCols = (t, refT, refPk, prefix, nullable, asPk) =>
    refPk.map(c => ({ name: uniqName(t, prefix + '_' + c.name), type: c.type, pk: !!asPk, nullable: !!nullable }));

  for (const r of schema.relations) {
    if (handledRel.has(r.id)) continue;
    const links = r.links.filter(l => tables.has(l.entity));
    if (links.length < 2) { warnings.push(`La relazione "${r.name}" ha meno di due partecipanti ed è stata ignorata.`); continue; }
    const recursive = new Set(links.map(l => l.entity)).size < links.length;
    const prefixFor = (l, i) => l.role ? lc(l.role) : (recursive ? `${lc(tables.get(l.entity).name)}_${i + 1}` : lc(tables.get(l.entity).name));

    if (links.length === 2 && (links[0].max === '1' || links[1].max === '1')) {
      // 1:N o 1:1 -> chiave esterna
      let [a, b] = links; // a = lato che riceve la FK (max 1)
      if (a.max !== '1' || (b.max === '1' && a.min === '0' && b.min === '1')) [a, b] = [b, a];
      const ta = tables.get(a.entity), tb = tables.get(b.entity);
      const bpk = tables.get(b.entity).columns.filter(c => c.pk);
      const pre = b.role ? lc(b.role) : (recursive ? lc(r.name) : lc(tb.name));
      const cols = fkCols(ta, tb, bpk, pre, a.min === '0');
      ta.columns.push(...cols);
      ta.fks.push({ cols: cols.map(c => c.name), refTable: tb.name, refCols: bpk.map(c => c.name), via: r.name });
      if (a.max === '1' && b.max === '1') ta.uniques.push(cols.map(c => c.name));
      ta.columns.push(...flatten(r.attrs).map(c => ({ ...c, pk: false, name: uniqName(ta, c.name), nullable: c.nullable || a.min === '0' })));
      if (a.min === '0' && r.attrs?.length) warnings.push(`"${r.name}": gli attributi della relazione sono stati resi opzionali in "${ta.name}".`);
    } else {
      // N:N o n-aria -> nuova tabella
      const t = { name: snake(r.name), source: r.name, columns: [], fks: [], uniques: [], kind: 'relation' };
      while (allTables.some(x => x.name.toLowerCase() === t.name.toLowerCase())) t.name += '_rel';
      links.forEach((l, i) => {
        const ref = tables.get(l.entity); const pk = ref.columns.filter(c => c.pk);
        const cols = fkCols(t, ref, pk, prefixFor(l, i), false, true);
        t.columns.push(...cols);
        t.fks.push({ cols: cols.map(c => c.name), refTable: ref.name, refCols: pk.map(c => c.name), via: r.name });
      });
      // chiave: in una n-aria con un lato a max 1, quel lato non serve nella chiave
      const one = links.length > 2 ? links.findIndex(l => l.max === '1') : -1;
      if (one >= 0) t.fks[one].cols.forEach(cn => { const c = t.columns.find(x => x.name === cn); c.pk = false; });
      t.columns.push(...flatten(r.attrs).map(c => ({ ...c, pk: false, name: uniqName(t, c.name) })));
      allTables.push(t);
    }
  }

  // 4) attributi multivalore -> tabelle separate
  const multiOwners = [...schema.entities.map(e => [e, tables.get(e.id)]), ...schema.relations.map(r => [r, allTables.find(t => t.source === r.name && t.kind === 'relation')])];
  for (const [o, ot] of multiOwners) {
    if (!ot) continue;
    for (const a of (o.attrs || []).filter(a => a.multi)) {
      const t = { name: snake(ot.name + '_' + a.name), source: `${o.name}.${a.name}`, columns: [], fks: [], uniques: [], kind: 'multi' };
      const pk = ot.columns.filter(c => c.pk);
      const cols = pk.map(c => ({ name: lc(ot.name) + '_' + c.name, type: c.type, pk: true, nullable: false }));
      t.columns.push(...cols);
      if (a.children?.length) a.children.forEach(c => t.columns.push({ name: lc(a.name + '_' + c.name), type: c.type || guessType(c.name), pk: true, nullable: false }));
      else t.columns.push({ name: lc(a.name), type: a.type || guessType(a.name), pk: true, nullable: false });
      t.fks.push({ cols: cols.map(c => c.name), refTable: ot.name, refCols: pk.map(c => c.name), via: 'multivalore' });
      allTables.push(t);
    }
  }

  for (const g of schema.generalizations) {
    const p = ents.get(g.parent);
    if (p && g.total) warnings.push(`Generalizzazione totale su "${p.name}": il vincolo di copertura va garantito a livello applicativo o con trigger.`);
  }

  // PK in testa
  for (const t of allTables) t.columns.sort((a, b) => (b.pk ? 1 : 0) - (a.pk ? 1 : 0));
  return { tables: allTables, warnings };
}

// ---------- rendering schema logico ----------
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function logicalHTML({ tables }) {
  if (!tables.length) return '<p class="muted">Lo schema è vuoto: aggiungi entità e relazioni.</p>';
  return tables.map(t => {
    const fkSet = new Set(t.fks.flatMap(f => f.cols));
    const cols = t.columns.map(c => {
      let s = esc(c.name);
      if (c.pk) s = `<u>${s}</u>`;
      if (fkSet.has(c.name)) s = `<span class="fk">${s}</span>`;
      if (c.nullable) s += '<sup>*</sup>';
      return s;
    }).join(', ');
    const fks = t.fks.map(f => `<li>${f.cols.map(esc).join(', ')} → <b>${esc(f.refTable)}</b>(${f.refCols.map(esc).join(', ')})<em>${f.via ? ' · ' + esc(f.via) : ''}</em></li>`).join('');
    return `<div class="lg-table"><div class="lg-row"><b class="lg-name k-${t.kind}">${esc(t.name)}</b>(${cols})</div>${fks ? `<ul class="lg-fk">${fks}</ul>` : ''}</div>`;
  }).join('') + '<p class="lg-legend"><u>sottolineato</u> = chiave primaria · <span class="fk">corsivo</span> = chiave esterna · <sup>*</sup> = può essere NULL</p>';
}

export function logicalText({ tables }) {
  return tables.map(t => `${t.name}(${t.columns.map(c => (c.pk ? '_' + c.name + '_' : c.name) + (c.nullable ? '*' : '')).join(', ')})` +
    t.fks.map(f => `\n  ${f.cols.join(', ')} -> ${f.refTable}(${f.refCols.join(', ')})`).join('')).join('\n\n');
}

// ---------- SQL ----------
const RESERVED = new Set('user order group select table from where key index primary references check default values date time timestamp desc asc limit offset role'.split(' '));

export function toSQL({ tables }, dialect = 'postgresql') {
  const q = (n) => {
    const needs = !/^[a-z_][a-z0-9_]*$/i.test(n) || RESERVED.has(n.toLowerCase());
    if (!needs) return n;
    return dialect === 'mysql' ? '`' + n + '`' : '"' + n + '"';
  };
  const type = (t) => {
    let u = (t || 'VARCHAR(100)').toUpperCase();
    if (dialect === 'sqlite') {
      if (/INT/.test(u)) return 'INTEGER';
      if (/CHAR|TEXT|CLOB/.test(u)) return 'TEXT';
      if (/DEC|NUM|REAL|FLOA|DOUB/.test(u)) return 'REAL';
      if (/BOOL/.test(u)) return 'INTEGER';
      return 'TEXT';
    }
    if (dialect === 'mysql') { if (u === 'TIMESTAMP') return 'DATETIME'; if (u === 'BOOLEAN') return 'TINYINT(1)'; }
    if (dialect === 'postgresql' && /^DATETIME$/.test(u)) return 'TIMESTAMP';
    return u;
  };
  // ordina per dipendenze (le tabelle referenziate prima)
  const byName = new Map(tables.map(t => [t.name, t]));
  const out = [], seen = new Set(), stack = new Set();
  const visit = (t) => {
    if (seen.has(t.name)) return; if (stack.has(t.name)) return;
    stack.add(t.name);
    t.fks.forEach(f => byName.has(f.refTable) && f.refTable !== t.name && visit(byName.get(f.refTable)));
    stack.delete(t.name); seen.add(t.name); out.push(t);
  };
  tables.forEach(visit);

  const head = `-- Generato da AM-GenER · dialetto: ${({ postgresql: 'PostgreSQL', mysql: 'MySQL', sqlite: 'SQLite' })[dialect]}\n-- ${new Date().toLocaleString('it-IT')}\n`;
  const pre = dialect === 'sqlite' ? 'PRAGMA foreign_keys = ON;\n\n' : '';
  const pos = new Map(out.map((t, i) => [t.name, i]));
  const deferred = [];
  const fkSQL = (t, f) => {
    const nullableFk = f.cols.some(cn => t.columns.find(c => c.name === cn)?.nullable);
    return `FOREIGN KEY (${f.cols.map(q).join(', ')}) REFERENCES ${q(f.refTable)} (${f.refCols.map(q).join(', ')})` +
      (f.via === 'ISA' || f.via === 'multivalore' || t.kind === 'relation' || t.kind === 'weak' ? ' ON DELETE CASCADE' : nullableFk ? ' ON DELETE SET NULL' : '');
  };
  const body = out.map(t => {
    const lines = t.columns.map(c => `  ${q(c.name)} ${type(c.type)}${c.nullable ? '' : ' NOT NULL'}`);
    const pk = t.columns.filter(c => c.pk).map(c => q(c.name));
    if (pk.length) lines.push(`  PRIMARY KEY (${pk.join(', ')})`);
    t.uniques.forEach(u => lines.push(`  UNIQUE (${u.map(q).join(', ')})`));
    t.fks.forEach(f => {
      // riferimenti circolari: la FK verso una tabella creata dopo va aggiunta con ALTER TABLE
      if (dialect !== 'sqlite' && (pos.get(f.refTable) ?? -1) > pos.get(t.name)) deferred.push(`ALTER TABLE ${q(t.name)} ADD ${fkSQL(t, f)};`);
      else lines.push('  ' + fkSQL(t, f));
    });
    return `CREATE TABLE ${q(t.name)} (\n${lines.join(',\n')}\n)${dialect === 'mysql' ? ' ENGINE=InnoDB' : ''};`;
  }).join('\n\n');
  const tail = deferred.length ? '\n\n-- Vincoli circolari aggiunti dopo la creazione delle tabelle\n' + deferred.join('\n') : '';
  return head + '\n' + pre + body + tail + '\n';
}
