// Helper UI: icone, toast, modali, menu contestuali, download

const P = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const ICON = {
  select: P('<path d="M5 3l14 8-6 2-3 6z"/>'),
  pan: P('<path d="M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3"/>'),
  entity: P('<rect x="3" y="7" width="18" height="10" rx="1.5"/>'),
  relation: P('<path d="M12 4l9 8-9 8-9-8z"/>'),
  attr: P('<circle cx="17" cy="7" r="3"/><path d="M4 20l10.9-10.9"/>'),
  link: P('<path d="M9 15l6-6"/><path d="M11 6l1-1a4 4 0 0 1 6 6l-1 1M13 18l-1 1a4 4 0 0 1-6-6l1-1"/>'),
  isa: P('<path d="M12 4l4 6H8z"/><path d="M12 10v4M6 20v-3h12v3"/>'),
  export: P('<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v3h16v-3"/>'),
  translate: P('<rect x="3" y="4" width="7" height="6" rx="1"/><rect x="14" y="14" width="7" height="6" rx="1"/><path d="M6.5 10v4a3 3 0 0 0 3 3H14"/>'),
  undo: P('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>'),
  redo: P('<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>'),
  plus: P('<path d="M12 5v14M5 12h14"/>'),
  minus: P('<path d="M5 12h14"/>'),
  fit: P('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  layout: P('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><path d="M10 6.5h4a3 3 0 0 1 3 3V14"/>'),
  files: P('<path d="M4 4h6l2 2h8v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/>'),
  folder: P('<path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>'),
  folderOpen: P('<path d="M3 7V6a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v2"/><path d="M3 19l2.5-8h16L19 19z"/>'),
  file: P('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>'),
  schema: P('<rect x="3" y="4" width="8" height="6" rx="1"/><path d="M17 12l4 4-4 4-4-4z"/><path d="M7 10v6h6"/>'),
  sql: P('<ellipse cx="12" cy="5" rx="7" ry="2.5"/><path d="M5 5v14c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V5"/><path d="M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5"/>'),
  note: P('<path d="M5 3h14v18H5z"/><path d="M9 8h6M9 12h6M9 16h4"/>'),
  history: P('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>'),
  sparkle: P('<path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z"/><path d="M19 15l.8 1.9 1.9.8-1.9.8L19 20.4l-.8-1.9-1.9-.8 1.9-.8z"/>'),
  code: P('<path d="M8 6l-6 6 6 6M16 6l6 6-6 6"/>'),
  props: P('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
  close: P('<path d="M6 6l12 12M18 6L6 18"/>'),
  back: P('<path d="M15 18l-6-6 6-6"/>'),
  search: P('<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/>'),
  trash: P('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  edit: P('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
  copy: P('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
  more: P('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'),
  star: P('<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>'),
  upload: P('<path d="M12 21V9M7 14l5-5 5 5"/><path d="M4 7V4h16v3"/>'),
  cloud: P('<path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z"/>'),
  check: P('<path d="M5 12l5 5L20 7"/>'),
  logout: P('<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>'),
  play: P('<path d="M7 4l13 8-13 8z"/>'),
  help: P('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h0"/>'),
  template: P('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>'),
  chevron: P('<path d="M9 6l6 6-6 6"/>'),
  sun: P('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  key: P('<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>'),
};

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function toast(msg, type = '') {
  let box = document.getElementById('toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.innerHTML = `<span class="ti"></span><span>${esc(msg)}</span>`;
  box.appendChild(t);
  setTimeout(() => { t.style.transition = 'opacity .3s, transform .3s'; t.style.opacity = '0'; t.style.transform = 'translateX(20px)'; setTimeout(() => t.remove(), 300); }, type === 'err' ? 5200 : 3000);
}

/** Modale generica. body: stringa HTML. buttons: [{label, cls, value}] → Promise(value|null) */
export function modal({ title, body, buttons = [{ label: 'Chiudi', value: null }], wide = false, onOpen }) {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
      <div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-x>${ICON.close}</button></div>
      <div class="modal-body">${body}</div>
      <div class="modal-foot">${buttons.map((b, i) => `<button class="btn ${b.cls || ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div></div>`;
    document.body.appendChild(back);
    const close = (v) => { back.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(null); }
      if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'BUTTON') {
        const primary = buttons.findIndex(b => /primary|violet|danger/.test(b.cls || ''));
        if (primary >= 0) { e.preventDefault(); e.stopPropagation(); back.querySelector(`[data-i="${primary}"]`).click(); }
      }
    };
    document.addEventListener('keydown', onKey, true);
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(null); });
    back.querySelector('[data-x]').onclick = () => close(null);
    back.querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
      const btn = buttons[+b.dataset.i];
      const v = typeof btn.value === 'function' ? btn.value(back) : btn.value;
      if (v === false) return; // validazione fallita
      close(v);
    });
    onOpen?.(back, close);
    setTimeout(() => back.querySelector('input,textarea,select')?.focus(), 30);
  });
}

export function promptDialog(title, label, value = '', { placeholder = '', okLabel = 'OK' } = {}) {
  return modal({
    title,
    body: `<div><label class="lbl">${esc(label)}</label><input class="input" id="pd-in" value="${esc(value)}" placeholder="${esc(placeholder)}"/></div>`,
    buttons: [{ label: 'Annulla', value: null }, { label: okLabel, cls: 'btn-primary', value: (m) => m.querySelector('#pd-in').value.trim() || false }],
    onOpen: (m) => setTimeout(() => m.querySelector('#pd-in').select(), 40),
  });
}

export function confirmDialog(title, text, { okLabel = 'Conferma', danger = false } = {}) {
  return modal({ title, body: `<p style="margin:0;color:var(--text-2)">${text}</p>`, buttons: [{ label: 'Annulla', value: false }, { label: okLabel, cls: danger ? 'btn-danger' : 'btn-primary', value: true }] });
}

/** Menu contestuale: items [{label, icon, action, danger, sep}] */
export function contextMenu(x, y, items) {
  document.querySelectorAll('.ctx').forEach(m => m.remove());
  const m = document.createElement('div');
  m.className = 'ctx';
  m.innerHTML = items.map((it, i) => it.sep ? '<div class="ctx-sep"></div>' :
    `<button data-i="${i}" class="${it.danger ? 'danger' : ''}" ${it.disabled ? 'disabled' : ''}>${it.svg || (it.icon ? ICON[it.icon] : '<i></i>')}<span>${esc(it.label)}</span>${it.kbd ? `<kbd>${esc(it.kbd)}</kbd>` : ''}</button>`).join('');
  document.body.appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
  m.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
  const close = () => { m.remove(); document.removeEventListener('mousedown', out, true); };
  const out = (e) => { if (!m.contains(e.target)) close(); };
  setTimeout(() => document.addEventListener('mousedown', out, true));
  m.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { close(); items[+b.dataset.i].action?.(); });
  return close;
}

export function download(name, content, type = 'text/plain') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function pickFile(accept) {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept;
    i.onchange = () => resolve(i.files[0] || null);
    i.click();
  });
}

export function timeAgo(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'adesso';
  if (s < 3600) return `${Math.floor(s / 60)} min fa`;
  if (s < 86400) return `${Math.floor(s / 3600)} h fa`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} g fa`;
  return new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function debounce(fn, ms) {
  let t; const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.flush = (...a) => { clearTimeout(t); return fn(...a); };
  d.cancel = () => clearTimeout(t);
  return d;
}
