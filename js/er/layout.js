// Layout automatico (force-directed) per gli elementi non ancora posizionati

export function autoLayout(schema, { all = false } = {}) {
  const nodes = [];
  const idx = new Map();
  const add = (o, kind) => {
    const fixed = !all && (o._placed || (o.x || o.y));
    const n = { o, kind, fixed, x: o.x || 0, y: o.y || 0, r: 90 + Math.min(8, o.attrs?.length || 0) * 12 };
    idx.set(o.id, nodes.length); nodes.push(n);
  };
  schema.entities.forEach(e => add(e, 'e'));
  schema.relations.forEach(r => add(r, 'r'));
  if (!nodes.length) return schema;

  const edges = [];
  schema.relations.forEach(r => r.links.forEach(l => { if (idx.has(l.entity)) edges.push([idx.get(r.id), idx.get(l.entity), 1]); }));
  schema.generalizations.forEach(g => g.children.forEach(c => { if (idx.has(c) && idx.has(g.parent)) edges.push([idx.get(c), idx.get(g.parent), 1.2]); }));

  // posizione iniziale: entità libere su una griglia, relazioni al baricentro
  const free = nodes.filter(n => !n.fixed);
  const cols = Math.max(2, Math.ceil(Math.sqrt(schema.entities.length)));
  let k = 0;
  const fixedNodes = nodes.filter(n => n.fixed);
  const offX = fixedNodes.length ? Math.max(...fixedNodes.map(n => n.x)) + 400 : 0;
  free.filter(n => n.kind === 'e').forEach(n => {
    n.x = offX + (k % cols) * 380 + (Math.random() - .5) * 40;
    n.y = Math.floor(k / cols) * 300 + (Math.random() - .5) * 40; k++;
  });
  free.filter(n => n.kind === 'r').forEach(n => {
    const ps = n.o.links.map(l => nodes[idx.get(l.entity)]).filter(Boolean);
    if (ps.length) {
      n.x = ps.reduce((s, p) => s + p.x, 0) / ps.length + (Math.random() - .5) * 60;
      n.y = ps.reduce((s, p) => s + p.y, 0) / ps.length + (Math.random() - .5) * 60;
    } else { n.x = offX + (k % cols) * 380; n.y = Math.floor(k / cols) * 300; k++; }
  });

  if (free.length) {
    const L = 250;
    for (let it = 0; it < 500; it++) {
      const t = 1 - it / 500;
      const fx = new Float64Array(nodes.length), fy = new Float64Array(nodes.length);
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        let dx = a.x - b.x, dy = a.y - b.y; let d2 = dx * dx + dy * dy;
        if (d2 < 1) { dx = Math.random() - .5; dy = Math.random() - .5; d2 = 1; }
        const d = Math.sqrt(d2), min = a.r + b.r;
        const f = (min * min) / d2 * 3 + (d < min ? (min - d) * 0.8 : 0);
        fx[i] += dx / d * f; fy[i] += dy / d * f; fx[j] -= dx / d * f; fy[j] -= dy / d * f;
      }
      for (const [i, j, w] of edges) {
        const a = nodes[i], b = nodes[j];
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
        const f = (d - L * w) * 0.08;
        fx[i] += dx / d * f; fy[i] += dy / d * f; fx[j] -= dx / d * f; fy[j] -= dy / d * f;
      }
      // leggera gravità verso il centro
      const cx = nodes.reduce((s, n) => s + n.x, 0) / nodes.length, cy = nodes.reduce((s, n) => s + n.y, 0) / nodes.length;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i]; if (n.fixed) continue;
        fx[i] += (cx - n.x) * 0.004; fy[i] += (cy - n.y) * 0.006;
        const m = Math.hypot(fx[i], fy[i]), cap = 30 * t + 1;
        const s = m > cap ? cap / m : 1;
        n.x += fx[i] * s; n.y += fy[i] * s;
      }
    }
  }
  // normalizza: porta in coordinate positive e snap a 10px
  const minX = Math.min(...nodes.map(n => n.x)), minY = Math.min(...nodes.map(n => n.y));
  const shiftX = fixedNodes.length ? 0 : 200 - minX, shiftY = fixedNodes.length ? 0 : 160 - minY;
  for (const n of nodes) {
    if (!n.fixed) { n.o.x = Math.round((n.x + shiftX) / 10) * 10; n.o.y = Math.round((n.y + shiftY) / 10) * 10; }
    delete n.o._placed;
  }
  // gli attributi tornano in posizione automatica
  for (const n of free) n.o.attrs?.forEach(a => { delete a.dx; delete a.dy; });
  return schema;
}
