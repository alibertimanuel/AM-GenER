// Editor grafico ER in SVG (notazione Chen)
import { uid } from '../store.js';

const NS = 'http://www.w3.org/2000/svg';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const measureCtx = document.createElement('canvas').getContext('2d');
const tw = (s, font) => { measureCtx.font = font; return measureCtx.measureText(s || '').width; };
const F_ENT = "700 14px Inter, system-ui, sans-serif";
const F_REL = "600 13px Inter, system-ui, sans-serif";
const F_ATTR = "500 12px Inter, system-ui, sans-serif";

export const SVG_STYLE = `
.er text{font-family:Inter,system-ui,sans-serif;dominant-baseline:central;text-anchor:middle;user-select:none}
.er .ent rect{fill:rgba(34,211,238,.07);stroke:#22d3ee;stroke-width:2}
.er .ent .inner{fill:none;stroke:#22d3ee;stroke-width:1.2}
.er .ent text{fill:#e7f6ff;font-weight:700;font-size:14px;letter-spacing:.02em}
.er .rel polygon{fill:rgba(168,85,247,.1);stroke:#a855f7;stroke-width:2}
.er .rel text{fill:#f1e8ff;font-weight:600;font-size:13px}
.er .link{fill:none;stroke:#7b8fc4;stroke-width:1.6}
.er .link.idf{stroke:#22d3ee;stroke-width:3.2}
.er .card{fill:#fbbf24;font-family:'JetBrains Mono',monospace!important;font-size:11.5px;font-weight:600}
.er .attr line,.er .attr path{stroke:#6f86c0;stroke-width:1.3;fill:none}
.er .attr circle{fill:#0b1226;stroke:#7dd3fc;stroke-width:1.6}
.er .attr.key circle{fill:#22d3ee;stroke:#22d3ee}
.er .attr text{fill:#b9c6e8;font-size:12px;font-weight:500}
.er .attr.key text{fill:#e7f6ff;font-weight:700}
.er .attr .ac{fill:#fbbf24;font-size:10px;font-family:'JetBrains Mono',monospace}
.er .isa path{fill:none;stroke:#c084fc;stroke-width:1.8}
.er .isa .head{fill:#c084fc;stroke:#c084fc}
.er .isa .head.partial{fill:#0b1226}
.er .isa text{fill:#d8b4fe;font-size:11px;font-family:'JetBrains Mono',monospace}
.er.light .ent rect{fill:#ecfeff;stroke:#0e7490}.er.light .ent .inner{stroke:#0e7490}.er.light .ent text{fill:#0b2530}
.er.light .rel polygon{fill:#f5f3ff;stroke:#7c3aed}.er.light .rel text{fill:#2e1065}
.er.light .link{stroke:#475569}.er.light .link.idf{stroke:#0e7490}.er.light .card{fill:#b45309}
.er.light .attr line,.er.light .attr path{stroke:#64748b}.er.light .attr circle{fill:#fff;stroke:#0e7490}.er.light .attr.key circle{fill:#0e7490}
.er.light .attr text{fill:#334155}.er.light .attr.key text{fill:#0f172a}.er.light .attr .ac{fill:#b45309}
.er.light .isa path{stroke:#7c3aed}.er.light .isa .head{fill:#7c3aed;stroke:#7c3aed}.er.light .isa .head.partial{fill:#fff}.er.light .isa text{fill:#6d28d9}
`;

const CARDS = [['0', '1'], ['1', '1'], ['0', 'N'], ['1', 'N']];

export class ERCanvas {
  constructor(host, { onChange, onSelect } = {}) {
    this.host = host;
    this.onChange = onChange || (() => {});
    this.onSelect = onSelect || (() => {});
    this.schema = { entities: [], relations: [], generalizations: [] };
    this.view = { x: 0, y: 0, k: 1 };
    this.tool = 'select';
    this.sel = new Set();
    this.past = []; this.future = [];
    this.geo = new Map();
    this.drag = null;

    host.classList.add('er-host');
    host.innerHTML = `<svg class="er-svg" xmlns="${NS}"><defs><style>${SVG_STYLE}</style>
      <filter id="erGlow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
      <g class="vp er"><g class="layer"></g><g class="overlay"></g></g></svg>
      <div class="er-empty">
        <div class="er-empty-in"><b>Canvas vuoto</b><span>Scegli <kbd>E</kbd> Entità o <kbd>R</kbd> Relazione e clicca sul canvas,<br/>oppure scrivi il codice nel pannello a sinistra o usa <b>Genera con AI</b>.</span></div>
      </div>`;
    this.svg = host.querySelector('svg');
    this.vp = host.querySelector('.vp');
    this.layer = host.querySelector('.layer');
    this.overlay = host.querySelector('.overlay');
    this.emptyEl = host.querySelector('.er-empty');
    // il diagramma segue il tema chiaro/scuro dell'interfaccia
    const syncTheme = () => this.vp.classList.toggle('light', document.documentElement.dataset.theme === 'light');
    syncTheme(); window.addEventListener('amg-theme', syncTheme);
    this.bind();
  }

  // ---------------- stato ----------------
  load(schema, { keepView = false } = {}) {
    this.schema = schema || { entities: [], relations: [], generalizations: [] };
    this.schema.generalizations ||= [];
    this.sel.clear(); this.past = []; this.future = [];
    this.render();
    if (!keepView) requestAnimationFrame(() => this.fit());
    this.onSelect(this.selection());
  }
  setSchemaFromCode(schema) {
    // aggiornamento dal pannello codice: mantiene la cronologia
    this.past.push(JSON.stringify(this.schema)); this.future = [];
    this.schema = schema;
    for (const k of [...this.sel]) if (!this.lookup(k)) this.sel.delete(k);
    this.render(); this.onSelect(this.selection());
  }
  snapshot() { return JSON.stringify(this.schema); }
  mutate(fn, { silent = false } = {}) {
    const before = this.snapshot();
    fn(this.schema);
    if (this.snapshot() !== before) {
      this.past.push(before); if (this.past.length > 200) this.past.shift();
      this.future = [];
      this.render();
      if (!silent) this.onChange(this.schema);
      this.onSelect(this.selection());
    }
  }
  undo() {
    if (!this.past.length) return;
    this.future.push(this.snapshot());
    this.schema = JSON.parse(this.past.pop());
    for (const k of [...this.sel]) if (!this.lookup(k)) this.sel.delete(k);
    this.render(); this.onChange(this.schema); this.onSelect(this.selection());
  }
  redo() {
    if (!this.future.length) return;
    this.past.push(this.snapshot());
    this.schema = JSON.parse(this.future.pop());
    this.render(); this.onChange(this.schema); this.onSelect(this.selection());
  }

  ent(id) { return this.schema.entities.find(e => e.id === id); }
  rel(id) { return this.schema.relations.find(r => r.id === id); }
  owner(id) { return this.ent(id) || this.rel(id); }
  lookup(key) {
    const [t, a, b] = key.split(':');
    if (t === 'e') return this.ent(a);
    if (t === 'r') return this.rel(a);
    if (t === 'g') return this.schema.generalizations.find(g => g.id === a);
    if (t === 'a') return this.owner(a)?.attrs.find(x => x.id === b);
    if (t === 'l') return this.rel(a)?.links.find(x => x.id === b);
  }
  selection() {
    return [...this.sel].map(k => ({ key: k, type: k[0], obj: this.lookup(k), owner: k[0] === 'a' || k[0] === 'l' ? this.owner(k.split(':')[1]) : null })).filter(s => s.obj);
  }
  select(keys, add = false) {
    if (!add) this.sel.clear();
    for (const k of [].concat(keys)) { if (add && this.sel.has(k)) this.sel.delete(k); else this.sel.add(k); }
    this.render(); this.onSelect(this.selection());
  }

  setTool(t) {
    this.tool = t;
    this.host.dataset.tool = t;
    this.host.dispatchEvent(new CustomEvent('toolchange', { detail: t }));
  }

  // ---------------- geometria ----------------
  sizeOf(o, kind) {
    if (kind === 'e') return { w: Math.max(120, tw(o.name, F_ENT) + 44), h: 50 };
    return { w: Math.max(120, tw(o.name, F_REL) + 64), h: 72 };
  }
  border(cx, cy, w, h, kind, dx, dy) {
    const hw = w / 2, hh = h / 2;
    if (!dx && !dy) return { x: cx, y: cy };
    const t = kind === 'e' ? Math.min(Math.abs(dx) ? hw / Math.abs(dx) : Infinity, Math.abs(dy) ? hh / Math.abs(dy) : Infinity)
      : 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
    return { x: cx + dx * t, y: cy + dy * t };
  }
  neighborAngles(o, kind) {
    const out = [];
    if (kind === 'e') {
      for (const r of this.schema.relations) for (const l of r.links) if (l.entity === o.id) out.push(Math.atan2(r.y - o.y, r.x - o.x));
      for (const g of this.schema.generalizations) {
        if (g.parent === o.id) g.children.forEach(c => { const e = this.ent(c); if (e) out.push(Math.atan2(e.y - o.y, e.x - o.x)); });
        if (g.children.includes(o.id)) { const p = this.ent(g.parent); if (p) out.push(Math.atan2(p.y - o.y, p.x - o.x)); }
      }
    } else for (const l of o.links) { const e = this.ent(l.entity); if (e) out.push(Math.atan2(e.y - o.y, e.x - o.x)); }
    return out;
  }
  attrLayout(o, kind) {
    const { w, h } = this.sizeOf(o, kind);
    const auto = o.attrs.filter(a => a.dx == null);
    const n = auto.length;
    const res = new Map();
    if (n) {
      const nb = this.neighborAngles(o, kind);
      let best = -Math.PI / 2, bestScore = -1;
      const step = (2 * Math.PI) / n;
      for (let s = 0; s < 24; s++) {
        const off = -Math.PI / 2 + (s / 24) * step;
        let score = Infinity;
        for (let i = 0; i < n; i++) for (const a of nb) {
          let d = Math.abs(((off + i * step - a) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
          score = Math.min(score, d);
        }
        if (!nb.length) score = s === 0 ? 1 : 0;
        if (score > bestScore + 1e-6) { bestScore = score; best = off; }
      }
      const rx = w / 2 + 46 + Math.max(0, n - 6) * 4, ry = h / 2 + 40 + Math.max(0, n - 6) * 4;
      auto.forEach((a, i) => {
        const ang = best + i * step;
        res.set(a.id, { cx: o.x + Math.cos(ang) * rx, cy: o.y + Math.sin(ang) * ry });
      });
    }
    for (const a of o.attrs) if (a.dx != null) res.set(a.id, { cx: o.x + a.dx, cy: o.y + a.dy });
    for (const a of o.attrs) {
      const p = res.get(a.id);
      const b = this.border(o.x, o.y, w, h, kind, p.cx - o.x, p.cy - o.y);
      p.ax = b.x; p.ay = b.y; p.ang = Math.atan2(p.cy - o.y, p.cx - o.x);
    }
    return res;
  }

  // ---------------- rendering ----------------
  render() {
    const s = this.schema;
    const out = [];
    this.geo.clear();
    const sel = (k) => this.sel.has(k) ? ' sel' : '';

    for (const e of s.entities) this.geo.set(e.id, { ...this.sizeOf(e, 'e'), kind: 'e', o: e });
    for (const r of s.relations) this.geo.set(r.id, { ...this.sizeOf(r, 'r'), kind: 'r', o: r });

    // generalizzazioni
    for (const g of s.generalizations) {
      const p = this.ent(g.parent); const kids = g.children.map(c => this.ent(c)).filter(Boolean);
      if (!p || !kids.length) continue;
      const pg = this.geo.get(p.id);
      const cx = kids.reduce((a, k) => a + k.x, 0) / kids.length, cy = kids.reduce((a, k) => a + k.y, 0) / kids.length;
      const jx = p.x + (cx - p.x) * 0.45, jy = p.y + (cy - p.y) * 0.45;
      const tip = this.border(p.x, p.y, pg.w, pg.h, 'e', jx - p.x, jy - p.y);
      const ang = Math.atan2(tip.y - jy, tip.x - jx);
      const L = 13, Wd = 7;
      const bx = tip.x - Math.cos(ang) * L, by = tip.y - Math.sin(ang) * L;
      const head = `${tip.x},${tip.y} ${bx + Math.sin(ang) * Wd},${by - Math.cos(ang) * Wd} ${bx - Math.sin(ang) * Wd},${by + Math.cos(ang) * Wd}`;
      let d = `M${jx},${jy} L${bx},${by}`;
      for (const k of kids) {
        const kg = this.geo.get(k.id);
        const b = this.border(k.x, k.y, kg.w, kg.h, 'e', jx - k.x, jy - k.y);
        d += ` M${b.x},${b.y} L${jx},${jy}`;
      }
      const lbl = `(${g.total ? 't' : 'p'},${g.exclusive ? 'e' : 'o'})`;
      out.push(`<g class="isa${sel('g:' + g.id)}" data-key="g:${g.id}"><path class="hit" d="${d}"/><path d="${d}"/><polygon class="head ${g.total ? '' : 'partial'}" points="${head}"/>
        <text x="${jx + 26}" y="${jy}">${lbl}</text></g>`);
    }

    // collegamenti relazione-entità
    for (const r of s.relations) {
      const rg = this.geo.get(r.id);
      const groups = {};
      r.links.forEach(l => (groups[l.entity] ||= []).push(l));
      for (const [eid, ls] of Object.entries(groups)) {
        const e = this.ent(eid); if (!e) continue;
        const eg = this.geo.get(eid);
        ls.forEach((l, i) => {
          const off = ls.length > 1 ? (i - (ls.length - 1) / 2) * 70 : 0;
          const mx = (e.x + r.x) / 2, my = (e.y + r.y) / 2;
          const len = Math.hypot(r.x - e.x, r.y - e.y) || 1;
          const nx = -(r.y - e.y) / len, ny = (r.x - e.x) / len;
          const qx = mx + nx * off * 1.6, qy = my + ny * off * 1.6;
          const a = this.border(e.x, e.y, eg.w, eg.h, 'e', (off ? qx : r.x) - e.x, (off ? qy : r.y) - e.y);
          const b = this.border(r.x, r.y, rg.w, rg.h, 'r', (off ? qx : e.x) - r.x, (off ? qy : e.y) - r.y);
          const d = off ? `M${a.x},${a.y} Q${qx},${qy} ${b.x},${b.y}` : `M${a.x},${a.y} L${b.x},${b.y}`;
          // posizione cardinalità vicino all'entità
          const tx = (off ? qx : b.x) - a.x, ty = (off ? qy : b.y) - a.y, tl = Math.hypot(tx, ty) || 1;
          const ux = tx / tl, uy = ty / tl;
          const side = ux * uy >= 0 ? 1 : -1;
          const cxp = a.x + ux * 30 + (-uy) * 13 * side, cyp = a.y + uy * 30 + ux * 13 * side;
          const key = `l:${r.id}:${l.id}`;
          const role = l.role ? `<text class="card" x="${(a.x + b.x) / 2 + (-uy) * 14}" y="${(a.y + b.y) / 2 + ux * 14}" style="fill:#94a3b8;font-style:italic">${esc(l.role)}</text>` : '';
          out.push(`<g class="lk${sel(key)}" data-key="${key}"><path class="hit" d="${d}"/><path class="link${l.identifying ? ' idf' : ''}" d="${d}"/>
            <text class="card" data-card="${key}" x="${cxp}" y="${cyp}">(${l.min},${l.max})</text>${role}</g>`);
        });
      }
    }

    // attributi
    const drawAttrs = (o, kind) => {
      const lay = this.attrLayout(o, kind);
      for (const a of o.attrs) {
        const p = lay.get(a.id);
        const key = `a:${o.id}:${a.id}`;
        this.geo.set(a.id, { kind: 'a', o: a, owner: o, ...p });
        const right = Math.cos(p.ang) >= -0.2;
        const below = Math.sin(p.ang) > 0.85, above = Math.sin(p.ang) < -0.85;
        let tx = p.cx + (right ? 11 : -11), ty = p.cy, anchor = right ? 'start' : 'end';
        if (above) { tx = p.cx; ty = p.cy - 16; anchor = 'middle'; }
        if (below) { tx = p.cx; ty = p.cy + 16; anchor = 'middle'; }
        let extra = '';
        if (a.children?.length) {
          const m = a.children.length;
          a.children.forEach((c, i) => {
            const ang = p.ang + (i - (m - 1) / 2) * 0.55;
            const x2 = p.cx + Math.cos(ang) * 40, y2 = p.cy + Math.sin(ang) * 40;
            const r2 = Math.cos(ang) >= 0;
            extra += `<line x1="${p.cx}" y1="${p.cy}" x2="${x2}" y2="${y2}"/><circle cx="${x2}" cy="${y2}" r="4.5"/><text x="${x2 + (r2 ? 8 : -8)}" y="${y2}" style="text-anchor:${r2 ? 'start' : 'end'};font-size:11px">${esc(c.name)}</text>`;
          });
          // l'etichetta del composto non deve sovrapporsi ai figli
          tx = p.cx - Math.cos(p.ang) * 0; ty = p.cy + (Math.sin(p.ang) >= 0 ? -14 : 14); anchor = 'middle';
        }
        const card = a.multi ? (a.optional ? '(0,N)' : '(1,N)') : a.optional ? '(0,1)' : '';
        const cardEl = card ? `<text class="ac" x="${(p.ax + p.cx) / 2 + (-Math.sin(p.ang)) * 10}" y="${(p.ay + p.cy) / 2 + Math.cos(p.ang) * 10}">${card}</text>` : '';
        out.push(`<g class="attr${a.key ? ' key' : ''}${sel(key)}" data-key="${key}"><line x1="${p.ax}" y1="${p.ay}" x2="${p.cx}" y2="${p.cy}"/>${extra}
          <circle cx="${p.cx}" cy="${p.cy}" r="6"/><circle class="hit" cx="${p.cx}" cy="${p.cy}" r="12"/>
          <text x="${tx}" y="${ty}" style="text-anchor:${anchor}">${esc(a.name)}</text>${cardEl}</g>`);
      }
    };
    s.entities.forEach(e => drawAttrs(e, 'e'));
    s.relations.forEach(r => drawAttrs(r, 'r'));

    // relazioni
    for (const r of s.relations) {
      const { w, h } = this.geo.get(r.id);
      const k = 'r:' + r.id;
      out.push(`<g class="node rel${sel(k)}" data-key="${k}"><polygon points="${r.x},${r.y - h / 2} ${r.x + w / 2},${r.y} ${r.x},${r.y + h / 2} ${r.x - w / 2},${r.y}"/>
        <text x="${r.x}" y="${r.y}">${esc(r.name)}</text></g>`);
    }
    // entità
    for (const e of s.entities) {
      const { w, h } = this.geo.get(e.id);
      const k = 'e:' + e.id;
      out.push(`<g class="node ent${sel(k)}" data-key="${k}"><rect x="${e.x - w / 2}" y="${e.y - h / 2}" width="${w}" height="${h}" rx="4"/>
        ${e.weak ? `<rect class="inner" x="${e.x - w / 2 + 5}" y="${e.y - h / 2 + 5}" width="${w - 10}" height="${h - 10}" rx="2"/>` : ''}
        <text x="${e.x}" y="${e.y}">${esc(e.name)}</text></g>`);
    }

    this.layer.innerHTML = out.join('');
    this.emptyEl.hidden = s.entities.length + s.relations.length > 0;
    this.applyView();
  }

  applyView() {
    const { x, y, k } = this.view;
    this.vp.setAttribute('transform', `translate(${x},${y}) scale(${k})`);
    const g = 24 * k;
    this.host.style.backgroundSize = `${g}px ${g}px, ${g}px ${g}px, ${g * 5}px ${g * 5}px, ${g * 5}px ${g * 5}px`;
    this.host.style.backgroundPosition = `${x}px ${y}px`;
    this.host.dispatchEvent(new CustomEvent('viewchange', { detail: this.view }));
  }

  bbox() {
    const pts = [];
    for (const [, g] of this.geo) {
      if (g.kind === 'a') { pts.push([g.cx - 80, g.cy - 20], [g.cx + 80, g.cy + 20]); continue; }
      pts.push([g.o.x - g.w / 2, g.o.y - g.h / 2], [g.o.x + g.w / 2, g.o.y + g.h / 2]);
    }
    if (!pts.length) return null;
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  }
  fit() {
    const b = this.bbox(); const r = this.host.getBoundingClientRect();
    if (!b || !r.width) { this.view = { x: r.width / 2 || 0, y: r.height / 2 || 0, k: 1 }; return this.applyView(); }
    const left = r.width > 500 ? 90 : 0; // spazio occupato dalla toolbar
    const k = Math.min(1.4, Math.max(0.2, Math.min((r.width - left - 80) / b.w, (r.height - 120) / b.h)));
    this.view = { k, x: left + (r.width - left) / 2 - (b.x + b.w / 2) * k, y: r.height / 2 + 10 - (b.y + b.h / 2) * k };
    this.applyView();
  }
  zoomBy(f, cx, cy) {
    const r = this.host.getBoundingClientRect();
    cx ??= r.width / 2; cy ??= r.height / 2;
    const k = Math.min(4, Math.max(0.15, this.view.k * f));
    const wx = (cx - this.view.x) / this.view.k, wy = (cy - this.view.y) / this.view.k;
    this.view = { k, x: cx - wx * k, y: cy - wy * k };
    this.applyView();
  }
  toWorld(ev) {
    const r = this.svg.getBoundingClientRect();
    return { x: (ev.clientX - r.left - this.view.x) / this.view.k, y: (ev.clientY - r.top - this.view.y) / this.view.k, sx: ev.clientX - r.left, sy: ev.clientY - r.top };
  }
  center() { const r = this.host.getBoundingClientRect(); return { x: (r.width / 2 - this.view.x) / this.view.k, y: (r.height / 2 - this.view.y) / this.view.k }; }

  // ---------------- creazione ----------------
  uniqueName(base, list) {
    let i = 1; const names = new Set(list.map(x => x.name.toLowerCase()));
    while (names.has((base + i).toLowerCase())) i++;
    return base + i;
  }
  addEntity(x, y, name) {
    const e = { id: uid(), name: name || this.uniqueName('Entita', this.schema.entities), x: Math.round(x / 10) * 10, y: Math.round(y / 10) * 10, weak: false, attrs: [] };
    this.mutate(s => s.entities.push(e));
    this.select('e:' + e.id);
    return e;
  }
  addRelation(x, y, links = [], name) {
    const r = { id: uid(), name: name || this.uniqueName('Relazione', this.schema.relations), x: Math.round(x / 10) * 10, y: Math.round(y / 10) * 10, attrs: [], links };
    this.mutate(s => s.relations.push(r));
    this.select('r:' + r.id);
    return r;
  }
  addAttribute(ownerId, name) {
    const o = this.owner(ownerId); if (!o) return;
    const a = { id: uid(), name: name || this.uniqueName('attributo', o.attrs), type: '', key: false, optional: false, multi: false };
    if (this.ent(ownerId) && !o.attrs.some(x => x.key) && o.attrs.length === 0 && !this.schema.generalizations.some(g => g.children.includes(ownerId))) { a.name = 'id'; a.key = true; }
    this.mutate(() => o.attrs.push(a));
    this.select(`a:${o.id}:${a.id}`);
    return a;
  }
  connect(aKey, bKey) {
    const [ta, ia] = aKey.split(':'), [tb, ib] = bKey.split(':');
    if (ta === 'e' && tb === 'r') return this.addLink(ib, ia);
    if (ta === 'r' && tb === 'e') return this.addLink(ia, ib);
    if (ta === 'e' && tb === 'e') {
      const a = this.ent(ia), b = this.ent(ib);
      const self = ia === ib;
      const x = self ? a.x + 200 : (a.x + b.x) / 2, y = self ? a.y : (a.y + b.y) / 2;
      const r = this.addRelation(x, y, [
        { id: uid(), entity: ia, min: '0', max: 'N', role: self ? 'ruolo1' : '', identifying: false },
        { id: uid(), entity: ib, min: '0', max: 'N', role: self ? 'ruolo2' : '', identifying: false },
      ]);
      return r;
    }
  }
  addLink(relId, entId) {
    const r = this.rel(relId);
    const l = { id: uid(), entity: entId, min: '0', max: 'N', role: '', identifying: false };
    this.mutate(() => r.links.push(l));
    this.select(`l:${relId}:${l.id}`);
  }
  addIsa(childId, parentId) {
    if (childId === parentId) return;
    this.mutate(s => {
      let g = s.generalizations.find(g => g.parent === parentId);
      s.generalizations.forEach(x => { if (x.parent !== parentId) x.children = x.children.filter(c => c !== childId); });
      s.generalizations = s.generalizations.filter(x => x.children.length);
      if (g) { if (!g.children.includes(childId)) g.children.push(childId); }
      else s.generalizations.push({ id: uid(), parent: parentId, children: [childId], total: false, exclusive: true });
    });
  }
  deleteSelection() {
    if (!this.sel.size) return;
    const keys = [...this.sel];
    this.mutate(s => {
      for (const k of keys) {
        const [t, a, b] = k.split(':');
        if (t === 'e') {
          s.entities = s.entities.filter(e => e.id !== a);
          s.relations.forEach(r => r.links = r.links.filter(l => l.entity !== a));
          s.generalizations.forEach(g => g.children = g.children.filter(c => c !== a));
          s.generalizations = s.generalizations.filter(g => g.parent !== a && g.children.length);
        } else if (t === 'r') s.relations = s.relations.filter(r => r.id !== a);
        else if (t === 'g') s.generalizations = s.generalizations.filter(g => g.id !== a);
        else if (t === 'a') { const o = this.owner(a); if (o) o.attrs = o.attrs.filter(x => x.id !== b); }
        else if (t === 'l') { const r = this.rel(a); if (r) r.links = r.links.filter(x => x.id !== b); }
      }
    });
    this.sel.clear(); this.render(); this.onSelect([]);
  }
  duplicateSelection() {
    const ids = [...this.sel].filter(k => k[0] === 'e' || k[0] === 'r').map(k => k.split(':')[1]);
    if (!ids.length) return;
    const map = new Map(); const newKeys = [];
    this.mutate(s => {
      for (const id of ids) {
        const o = this.owner(id); const isE = !!this.ent(id);
        const c = JSON.parse(JSON.stringify(o)); c.id = uid(); map.set(id, c.id);
        c.name = this.uniqueName(o.name.replace(/\d+$/, ''), isE ? s.entities : s.relations);
        c.x += 40; c.y += 40; c.attrs.forEach(a => a.id = uid());
        if (isE) s.entities.push(c); else { c.links = []; s.relations.push(c); }
        newKeys.push((isE ? 'e:' : 'r:') + c.id);
      }
      for (const id of ids) {
        const r = this.rel(id); if (!r) continue;
        const c = s.relations.find(x => x.id === map.get(id));
        c.links = r.links.map(l => ({ ...l, id: uid(), entity: map.get(l.entity) || l.entity }));
      }
    });
    this.select(newKeys);
  }
  selectAll() { this.select([...this.schema.entities.map(e => 'e:' + e.id), ...this.schema.relations.map(r => 'r:' + r.id)]); }
  nudge(dx, dy) {
    const ids = [...this.sel].filter(k => k[0] === 'e' || k[0] === 'r').map(k => k.split(':')[1]);
    if (!ids.length) return;
    this.mutate(() => ids.forEach(id => { const o = this.owner(id); o.x += dx; o.y += dy; }));
  }
  cycleCard(key) {
    const l = this.lookup(key); if (!l) return;
    const i = CARDS.findIndex(([a, b]) => a === l.min && b === l.max);
    const [min, max] = CARDS[(i + 1) % CARDS.length];
    this.mutate(() => { l.min = min; l.max = max; });
  }

  // ---------------- editing inline ----------------
  rename(key) {
    const o = this.lookup(key); if (!o || key[0] === 'l' || key[0] === 'g') return;
    const g = this.geo.get(o.id);
    let wx, wy;
    if (key[0] === 'a') { wx = g.cx; wy = g.cy + 18; } else { wx = o.x; wy = o.y; }
    const sx = wx * this.view.k + this.view.x, sy = wy * this.view.k + this.view.y;
    const inp = document.createElement('input');
    inp.className = 'er-rename'; inp.value = o.name; inp.spellcheck = false;
    inp.style.left = sx + 'px'; inp.style.top = sy + 'px';
    this.host.appendChild(inp); inp.focus(); inp.select();
    let done = false;
    const finish = (ok) => {
      if (done) return; done = true;
      const v = inp.value.trim().replace(/\s+/g, '_');
      inp.remove();
      if (ok && v && v !== o.name) {
        if (!/^[\p{L}_][\p{L}\p{N}_]*$/u.test(v)) { this.host.dispatchEvent(new CustomEvent('ernotice', { detail: 'Usa solo lettere, numeri e _ (senza iniziare con un numero).' })); return; }
        this.mutate(() => { o.name = v; });
      }
    };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); });
    inp.addEventListener('blur', () => finish(true));
  }

  // ---------------- eventi ----------------
  keyFromEvent(ev) { const g = ev.target.closest('[data-key]'); return g?.dataset.key || null; }

  bind() {
    const svg = this.svg;
    let spaceDown = false;
    window.addEventListener('keydown', (e) => { if (e.code === 'Space' && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) { spaceDown = true; this.host.classList.add('panning'); } });
    window.addEventListener('keyup', (e) => { if (e.code === 'Space') { spaceDown = false; this.host.classList.remove('panning'); } });

    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = this.toWorld(e);
      if (e.ctrlKey || e.metaKey || !e.shiftKey && Math.abs(e.deltaY) >= Math.abs(e.deltaX) && e.deltaMode === 0 && Math.abs(e.deltaY) > 40 || e.deltaMode === 1) {
        this.zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), p.sx, p.sy);
      } else {
        this.view.x -= e.shiftKey ? e.deltaY : e.deltaX; this.view.y -= e.shiftKey ? 0 : e.deltaY; this.applyView();
      }
    }, { passive: false });

    svg.addEventListener('dblclick', (e) => {
      const k = this.keyFromEvent(e);
      if (k && (k[0] === 'e' || k[0] === 'r' || k[0] === 'a')) this.rename(k);
      else if (!k) { const p = this.toWorld(e); const en = this.addEntity(p.x, p.y); this.rename('e:' + en.id); }
    });

    svg.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return;
      svg.setPointerCapture(e.pointerId);
      const p = this.toWorld(e);
      const key = this.keyFromEvent(e);
      const cardKey = e.target.dataset?.card;

      if (e.button === 1 || spaceDown || this.tool === 'pan') {
        this.drag = { mode: 'pan', sx: e.clientX, sy: e.clientY, vx: this.view.x, vy: this.view.y };
        this.host.classList.add('grabbing'); return;
      }
      if (this.tool === 'entity') {
        if (key?.[0] === 'e') { this.select(key); return; }
        const en = this.addEntity(p.x, p.y); if (!e.shiftKey) this.setTool('select'); this.rename('e:' + en.id); return;
      }
      if (this.tool === 'relation') {
        const r = this.addRelation(p.x, p.y); if (!e.shiftKey) this.setTool('select'); this.rename('r:' + r.id); return;
      }
      if (this.tool === 'attr') {
        if (key && (key[0] === 'e' || key[0] === 'r')) { const a = this.addAttribute(key.split(':')[1]); if (!e.shiftKey) this.setTool('select'); a && this.rename(`a:${key.split(':')[1]}:${a.id}`); }
        return;
      }
      if (this.tool === 'link' || this.tool === 'isa') {
        if (key && (key[0] === 'e' || (this.tool === 'link' && key[0] === 'r'))) this.drag = { mode: this.tool, from: key, p };
        return;
      }
      // select
      if (cardKey) { this.drag = { mode: 'card', key: cardKey, sx: e.clientX, sy: e.clientY }; return; }
      if (key) {
        if (e.shiftKey) { this.select(key, true); }
        else if (!this.sel.has(key)) this.select(key);
        const t = key[0];
        if (t === 'e' || t === 'r' || t === 'a') {
          const nodes = [...this.sel].filter(k => k[0] === 'e' || k[0] === 'r').map(k => this.owner(k.split(':')[1]));
          const attrs = [...this.sel].filter(k => k[0] === 'a').map(k => { const [, oid, aid] = k.split(':'); const o = this.owner(oid); return { o, a: o.attrs.find(x => x.id === aid) }; });
          this.drag = {
            mode: 'move', start: p, before: this.snapshot(), moved: false,
            nodes: nodes.map(n => ({ n, x: n.x, y: n.y })),
            attrs: attrs.filter(x => x.a).map(({ o, a }) => { const g = this.geo.get(a.id); return { o, a, cx: g.cx, cy: g.cy }; }),
          };
        }
      } else {
        if (!e.shiftKey) { this.sel.clear(); this.render(); this.onSelect([]); }
        this.drag = { mode: 'box', start: p, add: e.shiftKey };
      }
    });

    svg.addEventListener('pointermove', (e) => {
      const d = this.drag; if (!d) return;
      const p = this.toWorld(e);
      if (d.mode === 'pan') { this.view.x = d.vx + e.clientX - d.sx; this.view.y = d.vy + e.clientY - d.sy; this.applyView(); return; }
      if (d.mode === 'move') {
        const dx = p.x - d.start.x, dy = p.y - d.start.y;
        if (!d.moved && Math.hypot(dx, dy) * this.view.k < 3) return;
        d.moved = true;
        const snap = (v) => e.altKey ? v : Math.round(v / 10) * 10;
        d.nodes.forEach(({ n, x, y }) => { n.x = snap(x + dx); n.y = snap(y + dy); });
        d.attrs.forEach(({ o, a, cx, cy }) => { if (d.nodes.some(x => x.n === o)) return; a.dx = Math.round(cx + dx - o.x); a.dy = Math.round(cy + dy - o.y); });
        this.render(); return;
      }
      if (d.mode === 'box') {
        const x = Math.min(p.x, d.start.x), y = Math.min(p.y, d.start.y), w = Math.abs(p.x - d.start.x), h = Math.abs(p.y - d.start.y);
        d.rect = { x, y, w, h };
        this.overlay.innerHTML = `<rect class="er-box" x="${x}" y="${y}" width="${w}" height="${h}"/>`; return;
      }
      if (d.mode === 'link' || d.mode === 'isa') {
        const o = this.owner(d.from.split(':')[1]);
        this.overlay.innerHTML = `<line class="er-temp ${d.mode}" x1="${o.x}" y1="${o.y}" x2="${p.x}" y2="${p.y}"/>`;
        const over = this.keyFromEvent(e);
        this.layer.querySelectorAll('.target').forEach(n => n.classList.remove('target'));
        if (over && over !== d.from && (over[0] === 'e' || over[0] === 'r')) this.layer.querySelector(`[data-key="${over}"]`)?.classList.add('target');
      }
    });

    svg.addEventListener('pointerup', (e) => {
      const d = this.drag; this.drag = null;
      this.host.classList.remove('grabbing');
      this.overlay.innerHTML = '';
      if (!d) return;
      if (d.mode === 'card') { if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) { this.select(d.key); this.cycleCard(d.key); } return; }
      if (d.mode === 'move' && d.moved) {
        this.past.push(d.before); this.future = [];
        this.onChange(this.schema); this.onSelect(this.selection());
      }
      if (d.mode === 'box' && d.rect) {
        const { x, y, w, h } = d.rect;
        const inside = (o) => o.x >= x && o.x <= x + w && o.y >= y && o.y <= y + h;
        const keys = [...this.schema.entities.filter(inside).map(e => 'e:' + e.id), ...this.schema.relations.filter(inside).map(r => 'r:' + r.id)];
        this.select(keys, d.add);
      }
      if (d.mode === 'link' || d.mode === 'isa') {
        const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-key]')?.dataset.key;
        this.layer.querySelectorAll('.target').forEach(n => n.classList.remove('target'));
        const p = this.toWorld(e);
        if (d.mode === 'link') {
          if (t && (t[0] === 'e' || t[0] === 'r') && !(t[0] === 'r' && d.from[0] === 'r')) this.connect(d.from, t);
          else if (!t && d.from[0] === 'e' && Math.hypot(p.x - d.p.x, p.y - d.p.y) > 60) {
            // trascinato nel vuoto: crea una nuova relazione collegata
            this.addRelation(p.x, p.y, [{ id: uid(), entity: d.from.split(':')[1], min: '0', max: 'N', role: '', identifying: false }]);
          }
        } else if (t?.[0] === 'e') this.addIsa(d.from.split(':')[1], t.split(':')[1]);
      }
    });

    new ResizeObserver(() => this.applyView()).observe(this.host);
  }

  // ---------------- export ----------------
  exportSVG({ theme = 'dark', padding = 40 } = {}) {
    const b = this.bbox() || { x: 0, y: 0, w: 400, h: 300 };
    const x = b.x - padding, y = b.y - padding, w = b.w + padding * 2, h = b.h + padding * 2;
    const content = this.layer.innerHTML.replace(/ sel"/g, '"').replace(/<path class="hit"[^>]*\/>|<circle class="hit"[^>]*\/>/g, '');
    const bg = theme === 'light' ? '#ffffff' : '#070b16';
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="${NS}" width="${Math.round(w)}" height="${Math.round(h)}" viewBox="${x} ${y} ${w} ${h}">
<style>@import url('https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700&amp;family=JetBrains+Mono:wght@600&amp;display=swap');${SVG_STYLE}</style>
<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${bg}"/>
<g class="er ${theme === 'light' ? 'light' : ''}">${content}</g></svg>`;
  }
  async exportPNG({ theme = 'dark', scale = 2 } = {}) {
    const svg = this.exportSVG({ theme }).replace(/@import[^;]+;/, '');
    const m = svg.match(/width="(\d+)" height="(\d+)"/);
    const w = +m[1], h = +m[2];
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
    const c = document.createElement('canvas'); c.width = w * scale; c.height = h * scale;
    const ctx = c.getContext('2d'); ctx.scale(scale, scale); ctx.drawImage(img, 0, 0);
    URL.revokeObjectURL(url);
    return new Promise(r => c.toBlob(r, 'image/png'));
  }
}

/** Miniatura SVG leggera di uno schema (per le card del dashboard) */
export function thumbSVG(schema) {
  if (!schema || !(schema.entities?.length || schema.relations?.length)) return null;
  const items = [...schema.entities.map(e => ({ ...e, k: 'e' })), ...schema.relations.map(r => ({ ...r, k: 'r' }))];
  const xs = items.map(i => i.x), ys = items.map(i => i.y);
  const minX = Math.min(...xs) - 120, minY = Math.min(...ys) - 80, w = Math.max(...xs) - minX + 120, h = Math.max(...ys) - minY + 80;
  const ent = new Map(schema.entities.map(e => [e.id, e]));
  let s = '';
  for (const r of schema.relations) for (const l of r.links) { const e = ent.get(l.entity); if (e) s += `<line x1="${e.x}" y1="${e.y}" x2="${r.x}" y2="${r.y}" stroke="#7b8fc4" stroke-width="3"/>`; }
  for (const r of schema.relations) s += `<polygon points="${r.x},${r.y - 34} ${r.x + 60},${r.y} ${r.x},${r.y + 34} ${r.x - 60},${r.y}" fill="rgba(168,85,247,.14)" stroke="#a855f7" stroke-width="4"/>`;
  for (const e of schema.entities) s += `<rect x="${e.x - 65}" y="${e.y - 25}" width="130" height="50" rx="6" fill="rgba(34,211,238,.14)" stroke="#22d3ee" stroke-width="4"/>`;
  return `<svg xmlns="${NS}" viewBox="${minX} ${minY} ${w} ${h}" preserveAspectRatio="xMidYMid meet">${s}</svg>`;
}
