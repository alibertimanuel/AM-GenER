// AM-GenER · applicazione (dashboard + workspace)
import { auth, projects, versions, aiGenerate, uid } from './store.js';
import { ICON, $, $$, esc, toast, modal, promptDialog, confirmDialog, contextMenu, download, pickFile, timeAgo, debounce } from './ui.js';
import { ERCanvas, thumbSVG } from './er/canvas.js';
import { parseDSL, toDSL, emptySchema } from './er/dsl.js';
import { toLogical, logicalHTML, logicalText, toSQL } from './er/translate.js';
import { sqlToSchema } from './er/reverse.js';
import { TEMPLATES, templateSchema, offlineGenerate } from './er/templates.js';
import { autoLayout } from './er/layout.js';
import { CodeEditor } from './code.js';
import { bindThemeButtons, onThemeSaved, setTheme, getPref, THEMES, THEME_ICON } from './theme.js';

const S = {
  user: null, list: [], filter: 'all', q: '',
  proj: null, data: null, tabs: [], active: null,
  editors: new Map(), dirty: false, saving: false, savePending: false,
  dialect: localStorage.getItem('amg_dialect') || 'postgresql',
};

const icons = (root = document) => $$('[data-icon]', root).forEach(el => { if (!el.firstChild) el.innerHTML = ICON[el.dataset.icon] || ''; });
const TYPE_ICON = { erschema: 'schema', sql: 'sql', txt: 'note' };
const EXT = { erschema: '.erschema', sql: '.sql', txt: '.txt' };
const typeOf = (name) => /\.erschema$/i.test(name) ? 'erschema' : /\.sql$/i.test(name) ? 'sql' : 'txt';
const baseName = (n) => n.replace(/\.(erschema|sql|txt)$/i, '');

// datalist tipi SQL per il pannello proprietà
document.body.insertAdjacentHTML('beforeend', `<datalist id="sqlTypes">${['INTEGER', 'BIGINT', 'SERIAL', 'VARCHAR(20)', 'VARCHAR(50)', 'VARCHAR(100)', 'VARCHAR(255)', 'CHAR(16)', 'TEXT', 'DATE', 'TIMESTAMP', 'TIME', 'BOOLEAN', 'DECIMAL(10,2)', 'REAL', 'UUID', 'JSON'].map(t => `<option value="${t}">`).join('')}</datalist>`);

// =====================================================================
//  BOOT & ROUTING
// =====================================================================
async function boot() {
  icons();
  try {
    S.user = await auth.user();
  } catch (e) { console.error(e); }
  if (!S.user) { location.replace('auth.html'); return; }
  // tema: la preferenza salvata nell'account vale su ogni dispositivo
  if (S.user.theme && S.user.theme !== getPref()) setTheme(S.user.theme, { save: false });
  onThemeSaved((theme) => auth.savePrefs({ theme }).catch(e => console.warn('Tema non salvato nel cloud:', e)));
  bindThemeButtons();
  const initial = (S.user.name || S.user.email || '?').trim()[0].toUpperCase();
  $('#avatar').textContent = initial; $('#avatar2').textContent = initial;
  $('#userBtn').onclick = (e) => userMenu(e.currentTarget);
  $('#userBtn2').onclick = (e) => userMenu(e.currentTarget);
  bindDashboard();
  bindWorkspace();
  window.addEventListener('hashchange', route);
  await route();
  $('#boot').hidden = true;
}

async function route() {
  $$('.modal-back, .palette-back, .ctx').forEach(el => el.remove());
  const m =location.hash.match(/^#\/p\/([\w-]+)/);
  if (m) {
    if (S.proj?.id === m[1]) return;
    await openProject(m[1]);
  } else {
    if (S.proj) { if (!(await leaveProject())) { history.replaceState(null, '', '#/p/' + S.proj.id); return; } }
    await showDashboard();
  }
}

function userMenu(btn) {
  const r = btn.getBoundingClientRect();
  const close = contextMenu(r.right - 220, r.bottom + 8, [
    { label: 'I miei progetti', icon: 'files', action: () => { location.hash = '#/'; } },
    { label: 'Home page', icon: 'back', action: () => { location.href = 'index.html'; } },
    { sep: true },
    ...THEMES.map(t => ({ label: `Tema ${t.label.toLowerCase()}`, svg: THEME_ICON[t.id], kbd: getPref() === t.id ? '✓' : '', action: () => setTheme(t.id) })),
    { sep: true },
    { label: 'Esci', icon: 'logout', danger: true, action: async () => { if (S.proj) await saveNow(); await auth.signOut(); location.href = 'index.html'; } },
  ]);
  const ctx = $('.ctx');
  ctx.insertAdjacentHTML('afterbegin', `<div class="user-card"><b>${esc(S.user.name)}</b><span>${esc(S.user.email)}</span>
    <span class="mode ${auth.isCloud ? '' : 'demo'}">${auth.isCloud ? '● Cloud Supabase attivo' : '● Modalità demo (locale)'}</span></div><div class="ctx-sep"></div>`);
  return close;
}

// =====================================================================
//  DASHBOARD
// =====================================================================
function bindDashboard() {
  $('#tplRow').innerHTML = TEMPLATES.map(t => `<button class="tpl" data-tpl="${t.id}"><span class="em">${t.icon}</span><b>${esc(t.name)}</b><span>${esc(t.desc)}</span></button>`).join('');
  $$('#tplRow .tpl').forEach(b => b.onclick = () => createFromTemplate(b.dataset.tpl));
  $('#dashNew').onclick = () => createProjectDialog();
  $('#dashSearch').oninput = (e) => { S.q = e.target.value.toLowerCase(); renderProjects(); };
  $$('#projFilter button').forEach(b => b.onclick = () => { S.filter = b.dataset.f; $$('#projFilter button').forEach(x => x.classList.toggle('on', x === b)); renderProjects(); });
  $('#dashAi').onsubmit = (e) => { e.preventDefault(); const p = $('#dashAiInput').value.trim(); aiDialog({ prompt: p, newProject: true, autorun: !!p }); };
  $$('.qa').forEach(b => b.onclick = async () => {
    const q = b.dataset.qa;
    if (q === 'blank') createProjectDialog();
    if (q === 'tpl') $('#tplRow').scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (q === 'sql') importSQLAsProject();
    if (q === 'open') importProjectFile();
  });
}

async function showDashboard() {
  S.proj = null; S.data = null;
  $('#ws').hidden = true; $('#dash').hidden = false;
  document.title = 'I tuoi progetti · AM-GenER';
  const h = new Date().getHours();
  $('#hello').textContent = `${h < 12 ? 'Buongiorno' : h < 18 ? 'Buon pomeriggio' : 'Buonasera'}, ${S.user.name} 👋`;
  $('#projGrid').innerHTML = `<div class="empty-proj"><span class="spinner" style="margin:auto"></span></div>`;
  try { S.list = await projects.list(); } catch (e) { toast('Errore nel caricamento dei progetti: ' + e.message, 'err'); S.list = []; }
  renderProjects();
  const pending = sessionStorage.getItem('amg_pending_prompt');
  if (pending) { sessionStorage.removeItem('amg_pending_prompt'); aiDialog({ prompt: pending, newProject: true, autorun: true }); }
}

function renderProjects() {
  let list = S.list;
  if (S.filter === 'star') list = list.filter(p => p.starred);
  if (S.q) list = list.filter(p => p.name.toLowerCase().includes(S.q) || (p.description || '').toLowerCase().includes(S.q));
  $('#projCount').textContent = S.list.length;
  const g = $('#projGrid');
  if (!list.length) {
    g.innerHTML = `<div class="empty-proj"><b>${S.list.length ? 'Nessun progetto trovato' : 'Ancora nessun progetto'}</b>${S.list.length ? 'Prova con un\'altra ricerca.' : 'Crea il tuo primo progetto, parti da un template o fatti aiutare dall\'AI.'}</div>`;
    return;
  }
  g.innerHTML = list.map(p => `
    <article class="proj" data-id="${p.id}">
      <div class="proj-thumb">${p.thumbnail ? `<img alt="" style="width:88%;height:82%;object-fit:contain" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(p.thumbnail)}">` : `<span class="ph">${ICON.schema}</span>`}</div>
      <button class="icon-btn star ${p.starred ? 'on' : ''}" data-star title="Preferito">${ICON.star}</button>
      <div class="proj-info"><div><b>${esc(p.name)}</b><span>Modificato ${timeAgo(p.updated_at)}</span></div>
        <button class="icon-btn" data-more title="Altro">${ICON.more}</button></div>
    </article>`).join('');
  $$('.proj', g).forEach(card => {
    const p = S.list.find(x => x.id === card.dataset.id);
    card.onclick = (e) => { if (!e.target.closest('button')) location.hash = '#/p/' + p.id; };
    card.querySelector('[data-star]').onclick = async () => {
      p.starred = !p.starred; renderProjects();
      try { await projects.update(p.id, { starred: p.starred }); } catch (e) { toast(e.message, 'err'); }
    };
    card.querySelector('[data-more]').onclick = (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      contextMenu(r.left - 160, r.bottom + 4, [
        { label: 'Apri', icon: 'play', action: () => location.hash = '#/p/' + p.id },
        { label: 'Rinomina', icon: 'edit', action: async () => {
          const n = await promptDialog('Rinomina progetto', 'Nome', p.name); if (!n) return;
          p.name = n; renderProjects(); await projects.update(p.id, { name: n }).catch(e => toast(e.message, 'err'));
        } },
        { label: 'Duplica', icon: 'copy', action: async () => {
          const full = await projects.get(p.id);
          await projects.create(p.name + ' (copia)', full.data, full.description); toast('Progetto duplicato', 'ok'); showDashboard();
        } },
        { label: 'Esporta .amger', icon: 'export', action: async () => {
          const full = await projects.get(p.id);
          download(`${full.name}.amger`, JSON.stringify({ format: 'amger', version: 1, name: full.name, data: full.data }, null, 2), 'application/json');
        } },
        { sep: true },
        { label: 'Elimina', icon: 'trash', danger: true, action: async () => {
          if (!(await confirmDialog('Eliminare il progetto?', `"<b>${esc(p.name)}</b>" e tutte le sue versioni verranno eliminati definitivamente.`, { okLabel: 'Elimina', danger: true }))) return;
          try { await projects.remove(p.id); S.list = S.list.filter(x => x.id !== p.id); renderProjects(); toast('Progetto eliminato'); } catch (e) { toast(e.message, 'err'); }
        } },
      ]);
    };
  });
}

function newProjectData(schema, fileName = 'Main schema.erschema') {
  const f = { id: uid(), name: fileName, type: 'erschema', folder: null, content: schema || emptySchema() };
  return { v: 1, folders: [], files: [f], open: [f.id], active: f.id };
}

async function createProjectDialog() {
  const name = await promptDialog('Nuovo progetto', 'Nome del progetto', 'Nuovo diagramma', { okLabel: 'Crea' });
  if (!name) return;
  await createProject(name, newProjectData());
}

async function createProject(name, data, description = '') {
  try {
    const sch = data.files.find(f => f.type === 'erschema')?.content;
    const row = await projects.create(name, data, description);
    if (sch) projects.update(row.id, { thumbnail: thumbSVG(sch) }).catch(() => {});
    location.hash = '#/p/' + row.id;
    return row;
  } catch (e) { toast('Impossibile creare il progetto: ' + e.message, 'err'); }
}

async function createFromTemplate(id) {
  const t = TEMPLATES.find(t => t.id === id);
  await createProject(t.name, newProjectData(templateSchema(id), `${t.name}.erschema`), t.desc);
}

async function importSQLAsProject() {
  const f = await pickFile('.sql,.txt');
  if (!f) return;
  const sql = await f.text();
  const { schema, warnings, tables } = sqlToSchema(sql);
  if (!tables) return toast('Nessuna CREATE TABLE trovata nel file.', 'err');
  const data = newProjectData(schema, baseName(f.name) + '.erschema');
  data.files.push({ id: uid(), name: f.name.endsWith('.sql') ? f.name : baseName(f.name) + '.sql', type: 'sql', folder: null, content: sql });
  await createProject(baseName(f.name), data, 'Importato da SQL');
  toast(`Reverse engineering completato: ${tables} tabelle${warnings.length ? ` (${warnings.length} avvisi)` : ''}`, 'ok');
}

async function importProjectFile() {
  const f = await pickFile('.amger,.json,.erschema');
  if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (j.format === 'amger' && j.data) return createProject(j.name || baseName(f.name), j.data);
    const schema = j.schema || j;
    if (schema.entities) return createProject(baseName(f.name), newProjectData(schema, baseName(f.name) + '.erschema'));
    throw new Error('formato non riconosciuto');
  } catch (e) { toast('File non valido: ' + e.message, 'err'); }
}

// =====================================================================
//  WORKSPACE
// =====================================================================
function bindWorkspace() {
  $('#wsBack').onclick = () => { location.hash = '#/'; };
  $('#wsName').onchange = (e) => { const v = e.target.value.trim(); if (!v) { e.target.value = S.proj.name; return; } S.proj.name = v; document.title = `${v} · AM-GenER`; markDirty(); };
  $('#wsName').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); e.stopPropagation(); };
  $('#aiBtn').onclick = () => aiDialog({});
  $('#translateBtn').onclick = () => openTranslate();
  $('#exportBtn').onclick = () => exportDialog();
  $('#commitBtn').onclick = () => { switchPanel('versions'); $('#commitMsg').focus(); };
  $('#cmdBtn').onclick = () => palette();
  $$('.activity [data-panel]').forEach(b => b.onclick = () => switchPanel(b.dataset.panel));
  $$('[data-new]').forEach(b => b.onclick = () => b.dataset.new === 'folder' ? newFolder(null) : newFile(b.dataset.new, null));
  $('#commitForm').onsubmit = (e) => { e.preventDefault(); commit($('#commitMsg').value.trim()); };
  $('#sideTpls').innerHTML = TEMPLATES.map(t => `<button class="tpl" data-tpl="${t.id}"><span class="em">${t.icon}</span><div><b>${esc(t.name)}</b><span>${esc(t.desc)}</span></div></button>`).join('');
  $$('#sideTpls .tpl').forEach(b => b.onclick = () => {
    const t = TEMPLATES.find(x => x.id === b.dataset.tpl);
    const f = addFile(uniqueFileName(t.name + '.erschema'), 'erschema', null, templateSchema(t.id));
    openFile(f.id); toast(`Template "${t.name}" aggiunto`, 'ok');
  });
  $('#helpPanel').innerHTML = HELP_HTML;
  // tree: drop sulla radice
  const tree = $('#tree');
  tree.addEventListener('dragover', (e) => { e.preventDefault(); });
  tree.addEventListener('drop', (e) => { e.preventDefault(); const id = e.dataTransfer.getData('text/amg-file'); if (id && !e.target.closest('.tree-item.folder')) moveFile(id, null); });
  tree.addEventListener('contextmenu', (e) => {
    if (e.target.closest('.tree-item')) return;
    e.preventDefault();
    contextMenu(e.clientX, e.clientY, [
      { label: 'Nuovo schema ER', icon: 'schema', action: () => newFile('erschema', null) },
      { label: 'Nuovo file SQL', icon: 'sql', action: () => newFile('sql', null) },
      { label: 'Nuova nota', icon: 'note', action: () => newFile('txt', null) },
      { label: 'Nuova cartella', icon: 'folder', action: () => newFolder(null) },
      { sep: true },
      { label: 'Importa file…', icon: 'upload', action: () => importIntoProject() },
    ]);
  });
  // resize sidebar
  dragResize($('#sideResizer'), $('#side'), 1);
  // scorciatoie
  window.addEventListener('keydown', onKey);
  window.addEventListener('beforeunload', (e) => { if (S.dirty) { saveNow(); e.preventDefault(); e.returnValue = ''; } });
}

function dragResize(handle, target, dir) {
  handle.addEventListener('pointerdown', (e) => {
    e.preventDefault(); handle.classList.add('on');
    const sx = e.clientX, sw = target.getBoundingClientRect().width;
    const mv = (ev) => { target.style.width = Math.max(180, Math.min(620, sw + (ev.clientX - sx) * dir)) + 'px'; };
    const up = () => { handle.classList.remove('on'); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });
}

function switchPanel(p) {
  $$('.activity [data-panel]').forEach(b => b.classList.toggle('on', b.dataset.panel === p));
  $$('.side-panel').forEach(x => x.hidden = x.dataset.panel !== p);
  if (p === 'versions') renderVersions();
}

async function openProject(id) {
  $('#bootMsg').textContent = 'Apertura progetto…';
  $('#boot').hidden = false;
  try {
    const row = await projects.get(id);
    S.proj = row;
    S.data = normalizeData(row.data);
    S.dirty = false;
    S.tabs = []; S.active = null;
    S.editors.forEach(ed => ed.pane.remove()); S.editors.clear();
    $('#dash').hidden = true; $('#ws').hidden = false;
    $('#wsName').value = row.name;
    document.title = `${row.name} · AM-GenER`;
    $('#stCloud').innerHTML = `${ICON.cloud}${auth.isCloud ? 'Cloud · sincronizzato' : 'Demo · salvato nel browser'}`;
    setSaveState('saved');
    renderTree();
    const open = (S.data.open || []).filter(fid => S.data.files.some(f => f.id === fid));
    openTab('welcome', false);
    open.forEach(fid => openFile(fid, false));
    if (S.data.active && (S.data.active === 'welcome' || open.includes(S.data.active))) activate(S.data.active);
    else if (open.length) activate(open[0]);
    else activate('welcome');
    switchPanel('explorer');
  } catch (e) {
    console.error(e);
    toast('Impossibile aprire il progetto: ' + e.message, 'err');
    location.hash = '#/';
  } finally { $('#boot').hidden = true; }
}

async function leaveProject() {
  if (S.dirty) await saveNow();
  S.editors.forEach(ed => ed.pane.remove()); S.editors.clear();
  S.tabs = []; S.active = null;
  return true;
}

function normalizeData(d) {
  d = d && typeof d === 'object' ? structuredClone(d) : {};
  d.v ||= 1; d.folders ||= []; d.files ||= [];
  for (const f of d.files) {
    f.type ||= typeOf(f.name);
    if (f.type === 'erschema') { f.content = f.content && typeof f.content === 'object' ? f.content : emptySchema(); f.content.generalizations ||= []; }
    else if (typeof f.content !== 'string') f.content = '';
  }
  return d;
}

// ---------------- salvataggio ----------------
function setSaveState(st) {
  const el = $('#saveState');
  el.className = 'save-state ' + st;
  el.innerHTML = `<span class="d"></span>${{ saved: auth.isCloud ? 'Salvato nel cloud' : 'Salvato in locale', dirty: 'Modifiche non salvate', saving: 'Salvataggio…', error: 'Errore di salvataggio' }[st]}`;
}
const scheduleSave = debounce(() => saveNow(), 1400);
function markDirty() { if (!S.proj) return; S.dirty = true; setSaveState('dirty'); scheduleSave(); }

async function saveNow() {
  scheduleSave.cancel();
  if (!S.proj || !S.dirty) return;
  if (S.saving) { S.savePending = true; return; }
  S.saving = true; S.dirty = false; setSaveState('saving');
  S.data.open = S.tabs.filter(t => t !== 'welcome');
  S.data.active = S.active;
  const first = S.data.files.find(f => f.type === 'erschema' && (f.content.entities.length || f.content.relations.length));
  try {
    await projects.update(S.proj.id, { name: S.proj.name, data: S.data, thumbnail: first ? thumbSVG(first.content) : null });
    if (!S.dirty) setSaveState('saved');
  } catch (e) {
    S.dirty = true; setSaveState('error');
    toast('Salvataggio non riuscito: ' + e.message, 'err');
  } finally {
    S.saving = false;
    if (S.savePending) { S.savePending = false; saveNow(); }
  }
}

// ---------------- explorer ----------------
function uniqueFileName(name, folder = null) {
  const ext = name.match(/\.[a-z]+$/i)?.[0] || '';
  const base = name.slice(0, name.length - ext.length);
  let n = name, i = 2;
  while (S.data.files.some(f => f.folder === folder && f.name.toLowerCase() === n.toLowerCase())) n = `${base} ${i++}${ext}`;
  return n;
}
function addFile(name, type, folder, content) {
  const f = { id: uid(), name, type, folder, content: content ?? (type === 'erschema' ? emptySchema() : type === 'sql' ? '-- Scrivi qui le tue query o incolla uno schema SQL\n-- e usa "Reverse → ER" per generare il diagramma.\n\n' : '') };
  S.data.files.push(f); renderTree(); markDirty();
  return f;
}
async function newFile(type, folder) {
  const def = { erschema: 'Nuovo schema', sql: 'query', txt: 'note' }[type];
  const n = await promptDialog({ erschema: 'Nuovo schema ER', sql: 'Nuovo file SQL', txt: 'Nuova nota' }[type], 'Nome file', def, { okLabel: 'Crea' });
  if (!n) return;
  const f = addFile(uniqueFileName(baseName(n) + EXT[type], folder), type, folder);
  if (folder) S.data.folders.find(x => x.id === folder).open = true;
  openFile(f.id);
}
async function newFolder(parent) {
  const n = await promptDialog('Nuova cartella', 'Nome cartella', 'schemi', { okLabel: 'Crea' });
  if (!n) return;
  S.data.folders.push({ id: uid(), name: n, parent, open: true }); renderTree(); markDirty();
}
function moveFile(id, folder) {
  const f = S.data.files.find(x => x.id === id); if (!f || f.folder === folder) return;
  f.folder = folder; f.name = uniqueFileName(f.name, folder); renderTree(); renderTabs(); markDirty();
}
async function importIntoProject(folder = null) {
  const file = await pickFile('.erschema,.sql,.txt,.json,.md');
  if (!file) return;
  const text = await file.text();
  let f;
  if (/\.(erschema|json)$/i.test(file.name)) {
    try { const j = JSON.parse(text); const sch = j.schema || j; if (!sch.entities) throw 0; f = addFile(uniqueFileName(baseName(file.name.replace(/\.json$/i, '')) + '.erschema', folder), 'erschema', folder, normalizeData({ files: [{ name: 'x.erschema', content: sch }] }).files[0].content); }
    catch { return toast('Schema non valido', 'err'); }
  } else f = addFile(uniqueFileName(file.name.endsWith('.sql') ? file.name : baseName(file.name) + '.txt', folder), typeOf(file.name), folder, text);
  openFile(f.id);
}

function renderTree() {
  const { folders, files } = S.data;
  $('#projSub').textContent = `${files.length} file · ${folders.length} cartelle`;
  const tree = $('#tree');
  if (!files.length && !folders.length) {
    tree.innerHTML = `<div class="tree-empty"><span data-icon="schema" style="color:var(--cyan)"></span>Nessun file nel progetto<button class="btn btn-primary btn-sm" id="treeNew">Crea schema</button></div>`;
    icons(tree); $('#treeNew').onclick = () => newFile('erschema', null); return;
  }
  const sortF = (a, b) => a.name.localeCompare(b.name, 'it');
  const level = (parent) => {
    let h = '';
    for (const d of folders.filter(x => x.parent === parent).sort(sortF)) {
      h += `<div class="tree-item folder ${d.open ? 'open' : ''}" data-folder="${d.id}"><span class="chev">${ICON.chevron}</span><span class="ic-folder">${d.open ? ICON.folderOpen : ICON.folder}</span><span>${esc(d.name)}</span></div>`;
      if (d.open) h += `<div class="tree-children">${level(d.id)}</div>`;
    }
    for (const f of files.filter(x => (x.folder || null) === parent).sort(sortF)) {
      h += `<div class="tree-item file ${S.active === f.id ? 'active' : ''}" draggable="true" data-file="${f.id}"><span class="chev"></span><span class="ic-${f.type === 'erschema' ? 'schema' : f.type}">${ICON[TYPE_ICON[f.type]]}</span><span>${esc(f.name)}</span></div>`;
    }
    return h;
  };
  tree.innerHTML = level(null);
  $$('.tree-item.file', tree).forEach(el => {
    const id = el.dataset.file;
    el.onclick = () => openFile(id);
    el.ondragstart = (e) => e.dataTransfer.setData('text/amg-file', id);
    el.oncontextmenu = (e) => { e.preventDefault(); fileMenu(id, e.clientX, e.clientY); };
  });
  $$('.tree-item.folder', tree).forEach(el => {
    const d = folders.find(x => x.id === el.dataset.folder);
    el.onclick = () => { d.open = !d.open; renderTree(); };
    el.ondragover = (e) => { e.preventDefault(); el.classList.add('drop'); };
    el.ondragleave = () => el.classList.remove('drop');
    el.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); el.classList.remove('drop'); moveFile(e.dataTransfer.getData('text/amg-file'), d.id); d.open = true; renderTree(); };
    el.oncontextmenu = (e) => { e.preventDefault(); folderMenu(d, e.clientX, e.clientY); };
  });
}

function fileMenu(id, x, y) {
  const f = S.data.files.find(z => z.id === id);
  const folderItems = [{ label: '(radice)', id: null }, ...S.data.folders.map(d => ({ label: d.name, id: d.id }))].filter(o => o.id !== (f.folder || null));
  contextMenu(x, y, [
    { label: 'Apri', icon: 'play', action: () => openFile(id) },
    { label: 'Rinomina', icon: 'edit', action: () => renameFile(id) },
    { label: 'Duplica', icon: 'copy', action: () => { const c = addFile(uniqueFileName(f.name, f.folder), f.type, f.folder, structuredClone(f.content)); openFile(c.id); } },
    { label: 'Scarica', icon: 'export', action: () => downloadFile(f) },
    ...(folderItems.length ? [{ label: 'Sposta in…', icon: 'folder', action: async () => {
      const v = await modal({ title: 'Sposta file', body: `<div><label class="lbl">Cartella di destinazione</label><select class="select" id="mvSel">${folderItems.map((o, i) => `<option value="${i}">${esc(o.label)}</option>`).join('')}</select></div>`, buttons: [{ label: 'Annulla', value: null }, { label: 'Sposta', cls: 'btn-primary', value: (m) => m.querySelector('#mvSel').value }] });
      if (v != null) moveFile(id, folderItems[+v].id);
    } }] : []),
    { sep: true },
    { label: 'Elimina', icon: 'trash', danger: true, action: async () => {
      if (!(await confirmDialog('Eliminare il file?', `"<b>${esc(f.name)}</b>" verrà rimosso dal progetto. Potrai recuperarlo da una versione precedente se ne hai salvata una.`, { okLabel: 'Elimina', danger: true }))) return;
      closeTab(id); S.data.files = S.data.files.filter(z => z.id !== id); renderTree(); markDirty();
    } },
  ]);
}
function folderMenu(d, x, y) {
  contextMenu(x, y, [
    { label: 'Nuovo schema qui', icon: 'schema', action: () => newFile('erschema', d.id) },
    { label: 'Nuovo SQL qui', icon: 'sql', action: () => newFile('sql', d.id) },
    { label: 'Nuova nota qui', icon: 'note', action: () => newFile('txt', d.id) },
    { label: 'Nuova sottocartella', icon: 'folder', action: () => newFolder(d.id) },
    { label: 'Importa qui…', icon: 'upload', action: () => importIntoProject(d.id) },
    { sep: true },
    { label: 'Rinomina', icon: 'edit', action: async () => { const n = await promptDialog('Rinomina cartella', 'Nome', d.name); if (n) { d.name = n; renderTree(); markDirty(); } } },
    { label: 'Elimina cartella', icon: 'trash', danger: true, action: async () => {
      const ids = new Set([d.id]); let grew = true;
      while (grew) { grew = false; for (const x of S.data.folders) if (!ids.has(x.id) && ids.has(x.parent)) { ids.add(x.id); grew = true; } }
      const fs = S.data.files.filter(f => ids.has(f.folder));
      if (!(await confirmDialog('Eliminare la cartella?', `Verranno eliminati anche ${fs.length} file contenuti.`, { okLabel: 'Elimina', danger: true }))) return;
      fs.forEach(f => closeTab(f.id));
      S.data.files = S.data.files.filter(f => !ids.has(f.folder)); S.data.folders = S.data.folders.filter(x => !ids.has(x.id));
      renderTree(); markDirty();
    } },
  ]);
}
async function renameFile(id) {
  const f = S.data.files.find(z => z.id === id);
  const n = await promptDialog('Rinomina file', 'Nome', baseName(f.name));
  if (!n) return;
  f.name = uniqueFileName(baseName(n) + EXT[f.type], f.folder) === f.name ? f.name : uniqueFileName(baseName(n) + EXT[f.type], f.folder);
  renderTree(); renderTabs(); markDirty();
}
function downloadFile(f) {
  if (f.type === 'erschema') download(f.name, JSON.stringify({ format: 'erschema', version: 1, schema: f.content }, null, 2), 'application/json');
  else download(f.name, f.content);
}

// ---------------- tabs ----------------
function openFile(id, activateIt = true) { openTab(id, activateIt); }
function openTab(id, activateIt = true) {
  if (!S.tabs.includes(id)) {
    S.tabs.push(id);
    createPane(id);
  }
  if (activateIt) activate(id); else renderTabs();
}
function activate(id) {
  S.active = id;
  S.editors.forEach((ed, k) => ed.pane.hidden = k !== id);
  renderTabs(); renderTree();
  const ed = S.editors.get(id);
  ed?.onShow?.();
  updateStatus();
  if (S.proj) { S.data.active = id; }
}
function closeTab(id) {
  const i = S.tabs.indexOf(id); if (i < 0) return;
  S.tabs.splice(i, 1);
  const ed = S.editors.get(id); ed?.pane.remove(); S.editors.delete(id);
  if (S.active === id) activate(S.tabs[Math.min(i, S.tabs.length - 1)] || (openTab('welcome', false), 'welcome'));
  else renderTabs();
  markDirty();
}
function renderTabs() {
  const el = $('#tabs');
  el.innerHTML = S.tabs.map(id => {
    if (id === 'welcome') return `<div class="tab ${S.active === id ? 'on' : ''}" data-tab="welcome"><span>${ICON.sparkle}</span>Benvenuto<button class="x" data-close>${ICON.close}</button></div>`;
    const f = S.data.files.find(x => x.id === id); if (!f) return '';
    return `<div class="tab ${S.active === id ? 'on' : ''}" data-tab="${id}" title="${esc(f.name)}"><span class="ic-${f.type}">${ICON[TYPE_ICON[f.type]]}</span>${esc(f.name)}<button class="x" data-close>${ICON.close}</button></div>`;
  }).join('');
  $$('.tab', el).forEach(t => {
    t.onclick = (e) => { if (e.target.closest('[data-close]')) closeTab(t.dataset.tab); else activate(t.dataset.tab); };
    t.onauxclick = (e) => { if (e.button === 1) closeTab(t.dataset.tab); };
    t.querySelectorAll('svg').forEach(s => { s.style.width = '14px'; s.style.height = '14px'; });
  });
}

function createPane(id) {
  const pane = document.createElement('div');
  pane.className = 'pane'; pane.hidden = true;
  $('#panes').appendChild(pane);
  if (id === 'welcome') { S.editors.set(id, { pane, kind: 'welcome', onShow: () => renderWelcome(pane) }); return; }
  const f = S.data.files.find(x => x.id === id);
  if (f.type === 'erschema') S.editors.set(id, createEREditor(f, pane));
  else S.editors.set(id, createTextEditor(f, pane));
}

// ---------------- welcome ----------------
function renderWelcome(pane) {
  pane.className = 'pane welcome';
  const schemas = S.data.files.filter(f => f.type === 'erschema');
  const ents = schemas.reduce((a, f) => a + f.content.entities.length, 0);
  pane.innerHTML = `<div class="welcome-in">
    <div class="wl-head"><span class="logo-mark"></span><div><span class="wl-badge">${esc(S.proj.name.toUpperCase())}</span><h1>AM-<span class="grad-text">GenER</span></h1><p>Editor di diagrammi ER con AI, traduzione logica e cloud.</p></div></div>
    <div class="wl-grid">
      <div class="wl-col"><h5>START</h5>
        <button class="wl-act primary" data-w="schema"><span data-icon="schema"></span><div><b>Nuovo schema</b><span>Avvia un canvas ER in questo progetto.</span></div><span data-icon="chevron"></span></button>
        <button class="wl-act" data-w="ai"><span data-icon="sparkle" style="color:#c084fc"></span><div><b>Genera con AI</b><span>Descrivi il dominio e ottieni il diagramma.</span></div><span data-icon="chevron"></span></button>
        <button class="wl-act" data-w="sql"><span data-icon="sql"></span><div><b>Nuovo SQL (.sql)</b><span>Scrivi query o incolla SQL per il reverse engineering.</span></div><span data-icon="chevron"></span></button>
        <button class="wl-act" data-w="txt"><span data-icon="note"></span><div><b>Nuova nota (.txt)</b><span>Tieni appunti tecnici accanto ai tuoi schemi.</span></div><span data-icon="chevron"></span></button>
        <button class="wl-act" data-w="import"><span data-icon="upload"></span><div><b>Importa file</b><span>Aggiungi .erschema, .sql o .txt al progetto.</span></div><span data-icon="chevron"></span></button>
      </div>
      <div class="wl-col"><h5>PROGETTO</h5>
        <div class="wl-kv">
          <div class="full"><small>NOME PROGETTO</small><b>${esc(S.proj.name)}</b></div>
          <div><small>FILE</small><b>${S.data.files.length}</b></div><div><small>CARTELLE</small><b>${S.data.folders.length}</b></div>
          <div><small>SCHEMI ER</small><b>${schemas.length}</b></div><div><small>ENTITÀ</small><b>${ents}</b></div>
          <div class="full"><small>ULTIMA MODIFICA</small><b style="font-size:14px">${timeAgo(S.proj.updated_at)}</b></div>
        </div>
      </div>
      <div class="wl-col"><h5>SUGGERIMENTI</h5>
        <div class="wl-tip"><span data-icon="check"></span>Scrivi nel pannello <b>Codice</b> e il canvas si aggiorna in tempo reale (e viceversa).</div>
        <div class="wl-tip"><span data-icon="check"></span>Con lo strumento <b>Collega</b> trascina da un'entità all'altra per creare subito una relazione.</div>
        <div class="wl-tip"><span data-icon="check"></span>Clicca su una cardinalità per cambiarla al volo.</div>
        <div class="wl-tip"><span data-icon="check"></span>Fai <b>Commit</b> per conservare la storia del progetto nel cloud.</div>
      </div>
    </div></div>`;
  icons(pane);
  $$('[data-w]', pane).forEach(b => b.onclick = () => {
    const w = b.dataset.w;
    if (w === 'schema') newFile('erschema', null);
    if (w === 'sql') newFile('sql', null);
    if (w === 'txt') newFile('txt', null);
    if (w === 'ai') aiDialog({});
    if (w === 'import') importIntoProject();
  });
}

// ---------------- editor testo/SQL ----------------
function createTextEditor(f, pane) {
  const isSQL = f.type === 'sql';
  pane.innerHTML = `<div class="ed-text ${isSQL ? '' : 'note'}">
    <div class="ed-bar">${isSQL ? `<button class="btn btn-sm btn-primary" data-a="reverse"><span data-icon="schema"></span>Reverse → ER</button><button class="btn btn-sm" data-a="copy"><span data-icon="copy"></span>Copia</button>` : ''}
      <button class="btn btn-sm" data-a="dl"><span data-icon="export"></span>Scarica</button><span class="hint">${isSQL ? 'Incolla istruzioni CREATE TABLE e genera il diagramma' : 'Nota di testo · salvataggio automatico'}</span></div>
    <div class="ce-mount" style="flex:1;display:flex;min-height:0"></div></div>`;
  icons(pane);
  const ed = new CodeEditor($('.ce-mount', pane), {
    lang: isSQL ? 'sql' : 'text', value: f.content,
    placeholder: isSQL ? 'CREATE TABLE ...' : 'Scrivi qui i tuoi appunti…',
    onInput: (v) => { f.content = v; markDirty(); },
  });
  $$('[data-a]', pane).forEach(b => b.onclick = () => {
    const a = b.dataset.a;
    if (a === 'dl') downloadFile(f);
    if (a === 'copy') navigator.clipboard.writeText(f.content).then(() => toast('SQL copiato', 'ok'));
    if (a === 'reverse') {
      const { schema, warnings, tables } = sqlToSchema(f.content);
      if (!tables) return toast('Nessuna CREATE TABLE trovata.', 'err');
      const nf = addFile(uniqueFileName(baseName(f.name) + '.erschema', f.folder), 'erschema', f.folder, schema);
      openFile(nf.id);
      toast(`Diagramma generato da ${tables} tabelle${warnings.length ? ' · ' + warnings[0] : ''}`, 'ok');
    }
  });
  return { pane, kind: f.type, file: f, editor: ed, onShow: () => {} };
}

// =====================================================================
//  EDITOR ER
// =====================================================================
function createEREditor(f, pane) {
  pane.innerHTML = `<div class="ed-er">
    <aside class="code-pane">
      <div class="cp-head"><div class="cp-tabs"><button data-v="dsl" class="on">CODICE</button><button data-v="logical">LOGICO</button><button data-v="sql">SQL</button></div>
        <button class="icon-btn sm" data-a="hide-code" title="Chiudi pannello">${ICON.close}</button></div>
      <div class="cp-body">
        <div class="cp-view" data-v="dsl"><div class="ce-mount" style="flex:1;display:flex;min-height:0"></div><div class="cp-errors"></div></div>
        <div class="cp-view" data-v="logical" hidden><div class="cp-logical"></div></div>
        <div class="cp-view" data-v="sql" hidden><div class="cp-toolbar">
          <select class="select" data-a="dialect"><option value="postgresql">PostgreSQL</option><option value="mysql">MySQL</option><option value="sqlite">SQLite</option></select>
          <button class="btn btn-sm" data-a="copy-sql">${ICON.copy}Copia</button><button class="btn btn-sm" data-a="dl-sql">${ICON.export}.sql</button></div>
          <div class="ce-mount2" style="flex:1;display:flex;min-height:0"></div></div>
      </div>
    </aside>
    <div class="cp-resizer"></div>
    <div class="canvas-wrap">
      <div class="toolbar">
        <button class="tool on" data-tool="select" title="Selezione (V)"><span data-icon="select"></span>Selezione</button>
        <button class="tool" data-tool="pan" title="Pan (H o Spazio)"><span data-icon="pan"></span>Pan</button>
        <div class="sep"></div>
        <button class="tool" data-tool="entity" title="Entità (E)"><span data-icon="entity"></span>Entità</button>
        <button class="tool" data-tool="relation" title="Relazione (R)"><span data-icon="relation"></span>Relazione</button>
        <button class="tool" data-tool="attr" title="Attributo (A)"><span data-icon="attr"></span>Attributo</button>
        <button class="tool" data-tool="link" title="Collega (C)"><span data-icon="link"></span>Collega</button>
        <button class="tool" data-tool="isa" title="Generalizzazione (G)"><span data-icon="isa"></span>ISA</button>
        <div class="sep"></div>
        <button class="tool" data-a="export" title="Esporta"><span data-icon="export"></span>Esporta</button>
        <button class="tool accent" data-a="translate" title="Traduci (T)"><span data-icon="translate"></span>Traduci</button>
      </div>
      <div class="topbar-float">
        <button class="chipbtn" data-a="undo" title="Annulla (Ctrl+Z)"><span data-icon="undo"></span></button>
        <button class="chipbtn" data-a="redo" title="Ripeti (Ctrl+Y)"><span data-icon="redo"></span></button>
        <button class="chipbtn" data-a="layout" title="Disposizione automatica"><span data-icon="layout"></span>Auto-layout</button>
        <button class="chipbtn on" data-a="toggle-code" title="Pannello codice"><span data-icon="code"></span>Codice</button>
        <button class="chipbtn on" data-a="toggle-props" title="Pannello proprietà"><span data-icon="props"></span>Proprietà</button>
      </div>
      <div class="er-mount"></div>
      <div class="zoombar">
        <button class="icon-btn sm" data-a="zoom-out" title="Riduci (-)">${ICON.minus}</button>
        <span data-a="zoom-reset" title="Reimposta zoom">100%</span>
        <button class="icon-btn sm" data-a="zoom-in" title="Ingrandisci (+)">${ICON.plus}</button>
        <button class="icon-btn sm" data-a="fit" title="Adatta (F)">${ICON.fit}</button>
      </div>
    </div>
    <aside class="props-pane"></aside>
  </div>`;
  icons(pane);
  const codePane = $('.code-pane', pane), propsPane = $('.props-pane', pane);
  const errBox = $('.cp-errors', pane);
  let view = 'dsl';
  let loaded = false;
  const cur = () => (loaded ? canvas.schema : f.content);
  const ed = { pane, kind: 'erschema', file: f };

  const canvas = new ERCanvas($('.er-mount', pane), {
    onChange: (schema) => { f.content = schema; markDirty(); refreshCode(); updateStatus(); },
    onSelect: (sel) => renderProps(ed, sel),
  });
  ed.canvas = canvas;
  canvas.host.addEventListener('toolchange', (e) => $$('.tool[data-tool]', pane).forEach(b => b.classList.toggle('on', b.dataset.tool === e.detail)));
  canvas.host.addEventListener('viewchange', (e) => { $('[data-a="zoom-reset"]', pane).textContent = Math.round(e.detail.k * 100) + '%'; if (S.active === f.id) $('#stZoom').textContent = `Zoom ${Math.round(e.detail.k * 100)}%`; });
  canvas.host.addEventListener('ernotice', (e) => toast(e.detail, 'err'));
  canvas.host.addEventListener('contextmenu', (e) => { e.preventDefault(); canvasMenu(ed, e); });

  const dsl = new CodeEditor($('.ce-mount', pane), {
    lang: 'dsl', value: toDSL(f.content),
    placeholder: '# Scrivi il tuo schema, ad esempio:\nentity Studente {\n  *matricola\n  nome\n}\nentity Corso { *codice; titolo }\nrelation Frequenta (Studente 0..N, Corso 0..N)',
    onInput: debounce((txt) => {
      const { schema, errors } = parseDSL(txt, cur());
      errBox.innerHTML = errors.map(e => `<div>riga ${e.line}: ${esc(e.msg)}</div>`).join('');
      dsl.markErrors(errors.map(e => e.line));
      if (errors.length) return;
      autoLayout(schema);
      canvas.setSchemaFromCode(schema);
      f.content = canvas.schema; markDirty(); updateStatus();
      refreshCode(true);
    }, 450),
  });
  const sqlView = new CodeEditor($('.ce-mount2', pane), { lang: 'sql', value: '', readOnly: true });
  ed.dsl = dsl;

  function refreshCode(skipDsl = false) {
    if (!skipDsl && !dsl.focused()) { dsl.value = toDSL(cur()); errBox.innerHTML = ''; dsl.markErrors([]); }
    if (view === 'logical') $('.cp-logical', pane).innerHTML = logicalHTML(toLogical(cur()));
    if (view === 'sql') sqlView.value = toSQL(toLogical(cur()), S.dialect);
  }
  ed.refreshCode = refreshCode;

  $$('.cp-tabs button', pane).forEach(b => b.onclick = () => {
    view = b.dataset.v;
    $$('.cp-tabs button', pane).forEach(x => x.classList.toggle('on', x === b));
    $$('.cp-view', pane).forEach(x => x.hidden = x.dataset.v !== view);
    refreshCode();
  });
  const dialectSel = $('[data-a="dialect"]', pane);
  dialectSel.value = S.dialect;
  dialectSel.onchange = () => { S.dialect = dialectSel.value; localStorage.setItem('amg_dialect', S.dialect); refreshCode(); };
  dragResize($('.cp-resizer', pane), codePane, 1);

  const actions = {
    'hide-code': () => toggleCode(false), 'toggle-code': () => toggleCode(), 'toggle-props': () => toggleProps(),
    undo: () => canvas.undo(), redo: () => canvas.redo(),
    layout: () => { canvas.mutate(s => autoLayout(s, { all: true })); canvas.fit(); },
    'zoom-in': () => canvas.zoomBy(1.2), 'zoom-out': () => canvas.zoomBy(1 / 1.2), 'zoom-reset': () => { canvas.zoomBy(1 / canvas.view.k); }, fit: () => canvas.fit(),
    export: () => exportDialog(), translate: () => openTranslate(),
    'copy-sql': () => navigator.clipboard.writeText(sqlView.value).then(() => toast('SQL copiato', 'ok')),
    'dl-sql': () => download(baseName(f.name) + '.sql', sqlView.value),
  };
  function toggleCode(force, save = true) { const on = force ?? codePane.classList.contains('collapsed'); codePane.classList.toggle('collapsed', !on); $('.cp-resizer', pane).hidden = !on; $('[data-a="toggle-code"]', pane).classList.toggle('on', on); if (save) { localStorage.setItem('amg_code', on ? '1' : '0'); requestAnimationFrame(() => canvas.fit()); } if (on) refreshCode(); }
  function toggleProps(force, save = true) { const on = force ?? propsPane.classList.contains('collapsed'); propsPane.classList.toggle('collapsed', !on); $('[data-a="toggle-props"]', pane).classList.toggle('on', on); if (save) { localStorage.setItem('amg_props', on ? '1' : '0'); requestAnimationFrame(() => canvas.fit()); } }
  $$('[data-a]', pane).forEach(b => { if (actions[b.dataset.a]) b.addEventListener('click', actions[b.dataset.a]); });
  $$('.tool[data-tool]', pane).forEach(b => b.onclick = () => canvas.setTool(b.dataset.tool));
  const cp = localStorage.getItem('amg_code'), pp = localStorage.getItem('amg_props');
  toggleCode(cp ? cp === '1' : innerWidth >= 1600, false);
  toggleProps(pp ? pp === '1' : innerWidth >= 1000, false);

  ed.onShow = () => {
    if (!ed.loading) { ed.loading = true; requestAnimationFrame(() => { canvas.load(f.content); loaded = true; }); }
    updateStatus();
  };
  ed.reload = () => { canvas.load(f.content, { keepView: false }); refreshCode(); };
  return ed;
}

function canvasMenu(ed, e) {
  const c = ed.canvas;
  const key = c.keyFromEvent(e);
  const p = c.toWorld(e);
  if (key && !c.sel.has(key)) c.select(key);
  const items = [];
  if (key && (key[0] === 'e' || key[0] === 'r')) {
    const id = key.split(':')[1];
    items.push(
      { label: 'Rinomina', icon: 'edit', kbd: 'F2', action: () => c.rename(key) },
      { label: 'Aggiungi attributo', icon: 'attr', action: () => { const a = c.addAttribute(id); a && c.rename(`a:${id}:${a.id}`); } },
      { label: 'Duplica', icon: 'copy', kbd: 'Ctrl D', action: () => c.duplicateSelection() },
    );
    if (key[0] === 'e') items.push({ label: c.ent(id).weak ? 'Rendi entità forte' : 'Rendi entità debole', icon: 'entity', action: () => c.mutate(() => { const en = c.ent(id); en.weak = !en.weak; }) });
    items.push({ sep: true }, { label: 'Elimina', icon: 'trash', danger: true, kbd: 'Canc', action: () => c.deleteSelection() });
  } else if (key) {
    if (key[0] === 'a') items.push({ label: 'Rinomina', icon: 'edit', action: () => c.rename(key) }, { label: 'Identificatore (chiave)', icon: 'key', action: () => c.mutate(() => { const a = c.lookup(key); a.key = !a.key; if (a.key) a.optional = false; }) }, { label: 'Riposiziona automaticamente', icon: 'layout', action: () => c.mutate(() => { const a = c.lookup(key); delete a.dx; delete a.dy; }) });
    if (key[0] === 'l') items.push({ label: 'Cambia cardinalità', icon: 'edit', action: () => c.cycleCard(key) });
    items.push({ sep: true }, { label: 'Elimina', icon: 'trash', danger: true, action: () => c.deleteSelection() });
  } else {
    items.push(
      { label: 'Nuova entità qui', icon: 'entity', action: () => { const en = c.addEntity(p.x, p.y); c.rename('e:' + en.id); } },
      { label: 'Nuova relazione qui', icon: 'relation', action: () => { const r = c.addRelation(p.x, p.y); c.rename('r:' + r.id); } },
      { sep: true },
      { label: 'Seleziona tutto', icon: 'select', kbd: 'Ctrl A', action: () => c.selectAll() },
      { label: 'Adatta alla vista', icon: 'fit', kbd: 'F', action: () => c.fit() },
      { label: 'Disposizione automatica', icon: 'layout', action: () => { c.mutate(s => autoLayout(s, { all: true })); c.fit(); } },
    );
  }
  contextMenu(e.clientX, e.clientY, items);
}

// ---------------- pannello proprietà ----------------
const CARD_OPTS = ['0..1', '1..1', '0..N', '1..N'];
const cardSel = (l) => `<select class="select" data-card>${CARD_OPTS.map(o => `<option ${o === `${l.min}..${l.max}` ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
const attrRows = (o) => o.attrs.map(a => `
  <div class="attr-row" data-attr="${a.id}">
    <input class="input" data-af="name" value="${esc(a.name)}" title="Nome attributo"/>
    <input class="input" data-af="type" value="${esc(a.type)}" placeholder="auto" list="sqlTypes" title="Tipo SQL (vuoto = dedotto dal nome)"/>
    <button class="icon-btn sm" data-del-attr title="Elimina">${ICON.trash}</button>
    <div class="flags">
      <button class="flag k ${a.key ? 'on' : ''}" data-flag="key" title="Identificatore">PK</button>
      <button class="flag o ${a.optional ? 'on' : ''}" data-flag="optional" title="Opzionale (0,1)">OPZ</button>
      <button class="flag m ${a.multi ? 'on' : ''}" data-flag="multi" title="Multivalore (1,N)">MULTI</button>
      ${a.children?.length ? `<span class="muted" style="font-size:11px;margin-left:auto">composto: ${a.children.map(c => esc(c.name)).join(', ')}</span>` : ''}
    </div>
  </div>`).join('');

function renderProps(ed, sel) {
  const pp = $('.props-pane', ed.pane);
  const c = ed.canvas;
  const s = c.schema;
  const entOpts = (cur) => s.entities.map(e => `<option value="${e.id}" ${e.id === cur ? 'selected' : ''}>${esc(e.name)}</option>`).join('');
  let h = '';

  if (!sel.length) {
    const attrs = s.entities.reduce((a, e) => a + e.attrs.length, 0) + s.relations.reduce((a, r) => a + r.attrs.length, 0);
    h = `<div class="pp-sec"><div class="pp-title">Schema</div>
      <div class="stat-grid"><div class="stat"><b>${s.entities.length}</b><span>Entità</span></div><div class="stat"><b>${s.relations.length}</b><span>Relazioni</span></div>
      <div class="stat"><b>${attrs}</b><span>Attributi</span></div><div class="stat"><b>${s.generalizations.length}</b><span>Gerarchie</span></div></div></div>
      <div class="pp-sec"><div class="pp-title">Come si usa</div><div class="pp-help">
        Seleziona un elemento per modificarne le proprietà. Doppio clic per rinominare, doppio clic sul vuoto crea un'entità.
        <table style="margin-top:8px">
          <tr><td>Selezione / Pan</td><td><kbd>V</kbd> <kbd>H</kbd></td></tr>
          <tr><td>Entità / Relazione</td><td><kbd>E</kbd> <kbd>R</kbd></td></tr>
          <tr><td>Attributo / Collega</td><td><kbd>A</kbd> <kbd>C</kbd></td></tr>
          <tr><td>Generalizzazione</td><td><kbd>G</kbd></td></tr>
          <tr><td>Annulla / Ripeti</td><td><kbd>Ctrl Z</kbd> <kbd>Ctrl Y</kbd></td></tr>
          <tr><td>Duplica / Elimina</td><td><kbd>Ctrl D</kbd> <kbd>Canc</kbd></td></tr>
          <tr><td>Adatta vista</td><td><kbd>F</kbd></td></tr>
          <tr><td>Traduci</td><td><kbd>T</kbd></td></tr>
          <tr><td>Comandi</td><td><kbd>Ctrl K</kbd></td></tr>
        </table></div></div>`;
  } else if (sel.length > 1) {
    h = `<div class="pp-sec"><div class="pp-title">${sel.length} elementi selezionati</div>
      <div class="pp-row"><button class="btn btn-sm" data-act="dup">${ICON.copy}Duplica</button><button class="btn btn-sm btn-danger" data-act="del">${ICON.trash}Elimina</button></div></div>`;
  } else {
    const { type, obj: o, owner } = sel[0];
    if (type === 'e') {
      const parts = s.relations.flatMap(r => r.links.filter(l => l.entity === o.id).map(l => ({ r, l })));
      const isaP = s.generalizations.find(g => g.parent === o.id);
      h = `<div class="pp-sec"><div class="pp-title"><span class="pill e">ENTITÀ</span></div>
          <div><label class="lbl">Nome</label><input class="input" data-f="name" value="${esc(o.name)}"/></div>
          <label class="check"><input type="checkbox" data-f="weak" ${o.weak ? 'checked' : ''}/> Entità debole (identificatore esterno)</label></div>
        <div class="pp-sec"><div class="pp-title">Attributi <span class="grow"></span><button class="btn btn-sm" data-act="add-attr">${ICON.plus}Aggiungi</button></div>
          <div class="attr-list">${attrRows(o) || '<span class="pp-help">Nessun attributo.</span>'}</div></div>
        <div class="pp-sec"><div class="pp-title">Partecipazioni</div>
          ${parts.length ? parts.map(({ r, l }) => `<div class="pp-row" style="font-size:13px"><span>${esc(r.name)}${l.role ? ` <em class="muted">(${esc(l.role)})</em>` : ''}</span><span style="text-align:right;font-family:var(--mono);color:var(--amber)">(${l.min},${l.max})${l.identifying ? ' ⚑' : ''}</span></div>`).join('') : '<span class="pp-help">Non partecipa ad alcuna relazione.</span>'}
          ${isaP ? `<span class="pp-help">Padre di: ${isaP.children.map(cid => esc(c.ent(cid)?.name)).join(', ')}</span>` : ''}</div>
        <div class="pp-sec"><div class="pp-row"><button class="btn btn-sm" data-act="dup">${ICON.copy}Duplica</button><button class="btn btn-sm btn-danger" data-act="del">${ICON.trash}Elimina</button></div></div>`;
    } else if (type === 'r') {
      h = `<div class="pp-sec"><div class="pp-title"><span class="pill r">RELAZIONE</span></div>
          <div><label class="lbl">Nome</label><input class="input" data-f="name" value="${esc(o.name)}"/></div></div>
        <div class="pp-sec"><div class="pp-title">Partecipanti <span class="grow"></span><button class="btn btn-sm" data-act="add-link" ${s.entities.length ? '' : 'disabled'}>${ICON.plus}Aggiungi</button></div>
          ${o.links.map(l => `<div class="link-row" data-link="${l.id}"><select class="select" data-lf="entity">${entOpts(l.entity)}</select>${cardSel(l)}<button class="icon-btn sm" data-del-link title="Rimuovi">${ICON.trash}</button>
            <div class="sub"><input class="input" data-lf="role" placeholder="ruolo (opzionale)" value="${esc(l.role || '')}"/><label class="check" title="L'entità è identificata tramite questa relazione"><input type="checkbox" data-lf="identifying" ${l.identifying ? 'checked' : ''}/>Identif.</label></div></div>`).join('') || '<span class="pp-help">Usa lo strumento <b>Collega</b> o "Aggiungi" per collegare entità.</span>'}
        </div>
        <div class="pp-sec"><div class="pp-title">Attributi <span class="grow"></span><button class="btn btn-sm" data-act="add-attr">${ICON.plus}Aggiungi</button></div>
          <div class="attr-list">${attrRows(o) || '<span class="pp-help">Nessun attributo.</span>'}</div></div>
        <div class="pp-sec"><div class="pp-row"><button class="btn btn-sm" data-act="dup">${ICON.copy}Duplica</button><button class="btn btn-sm btn-danger" data-act="del">${ICON.trash}Elimina</button></div></div>`;
    } else if (type === 'a') {
      h = `<div class="pp-sec"><div class="pp-title"><span class="pill a">ATTRIBUTO</span><span class="muted" style="text-transform:none;letter-spacing:0">di ${esc(owner.name)}</span></div>
          <div><label class="lbl">Nome</label><input class="input" data-f="name" value="${esc(o.name)}"/></div>
          <div><label class="lbl">Tipo SQL</label><input class="input" data-f="type" value="${esc(o.type)}" placeholder="dedotto automaticamente" list="sqlTypes"/></div>
          <div class="pp-checks">
            <label class="check"><input type="checkbox" data-f="key" ${o.key ? 'checked' : ''}/>Identificatore</label>
            <label class="check"><input type="checkbox" data-f="optional" ${o.optional ? 'checked' : ''}/>Opzionale</label>
            <label class="check"><input type="checkbox" data-f="multi" ${o.multi ? 'checked' : ''}/>Multivalore</label></div>
          <div><label class="lbl">Sotto-attributi (attributo composto)</label><input class="input" data-f="children" value="${esc((o.children || []).map(c => c.name).join(', '))}" placeholder="es. via, citta, cap"/></div>
          <div class="pp-row"><button class="btn btn-sm" data-act="reset-pos">${ICON.layout}Posizione auto</button><button class="btn btn-sm btn-danger" data-act="del">${ICON.trash}Elimina</button></div></div>`;
    } else if (type === 'l') {
      h = `<div class="pp-sec"><div class="pp-title"><span class="pill r">PARTECIPAZIONE</span><span class="muted" style="text-transform:none;letter-spacing:0">a ${esc(owner.name)}</span></div>
          <div><label class="lbl">Entità</label><select class="select" data-f="entity">${entOpts(o.entity)}</select></div>
          <div><label class="lbl">Cardinalità (min, max)</label>${cardSel(o)}</div>
          <div><label class="lbl">Ruolo</label><input class="input" data-f="role" value="${esc(o.role || '')}" placeholder="opzionale (utile per relazioni ricorsive)"/></div>
          <label class="check"><input type="checkbox" data-f="identifying" ${o.identifying ? 'checked' : ''}/> Identificante (entità debole)</label>
          <span class="pp-help">Suggerimento: clicca sulla cardinalità nel canvas per ciclare tra i valori.</span>
          <button class="btn btn-sm btn-danger" data-act="del">${ICON.trash}Rimuovi collegamento</button></div>`;
    } else if (type === 'g') {
      const others = s.entities.filter(e => e.id !== o.parent && !o.children.includes(e.id));
      h = `<div class="pp-sec"><div class="pp-title"><span class="pill g">GENERALIZZAZIONE</span></div>
          <div><label class="lbl">Entità padre</label><select class="select" data-f="parent">${entOpts(o.parent)}</select></div>
          <div><label class="lbl">Entità figlie</label>${o.children.map(cid => `<div class="pp-row" style="margin-bottom:4px"><span>${esc(c.ent(cid)?.name)}</span><button class="icon-btn sm" style="flex:none" data-del-child="${cid}">${ICON.trash}</button></div>`).join('')}
            ${others.length ? `<select class="select" data-f="add-child"><option value="">+ aggiungi figlia…</option>${others.map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select>` : ''}</div>
          <div class="pp-checks"><label class="check"><input type="checkbox" data-f="total" ${o.total ? 'checked' : ''}/>Totale</label><label class="check"><input type="checkbox" data-f="exclusive" ${o.exclusive ? 'checked' : ''}/>Esclusiva</label></div>
          <span class="pp-help">(t,e) totale/esclusiva · (p,o) parziale/sovrapposta</span>
          <button class="btn btn-sm btn-danger" data-act="del">${ICON.trash}Elimina gerarchia</button></div>`;
    }
  }
  pp.innerHTML = h;
  $$('.btn svg', pp).forEach(svg => { svg.style.width = '15px'; svg.style.height = '15px'; });
  const one = sel.length === 1 ? sel[0] : null;
  const validName = (v) => /^[\p{L}_][\p{L}\p{N}_]*$/u.test(v);

  // campi dell'oggetto selezionato
  $$('[data-f]', pp).forEach(inp => inp.addEventListener('change', () => {
    const f = inp.dataset.f, o = one.obj;
    let v = inp.type === 'checkbox' ? inp.checked : inp.value.trim();
    if (f === 'name') { v = v.replace(/\s+/g, '_'); if (!validName(v)) { toast('Nome non valido: usa lettere, numeri e _', 'err'); inp.value = o.name; return; } }
    c.mutate(() => {
      if (f === 'children') { const names = v.split(',').map(x => x.trim()).filter(Boolean); o.children = names.length ? names.map(n => ({ id: uid(), name: n.replace(/\s+/g, '_'), type: '' })) : undefined; if (!o.children) delete o.children; return; }
      if (f === 'add-child') { if (v) o.children.push(v); return; }
      o[f] = v;
      if (f === 'key' && v) o.optional = false;
    });
  }));
  $$('[data-card]', pp).forEach(sel2 => sel2.addEventListener('change', () => {
    const row = sel2.closest('[data-link]');
    const l = row ? one.obj.links.find(x => x.id === row.dataset.link) : one.obj;
    const [min, max] = sel2.value.split('..');
    c.mutate(() => { l.min = min; l.max = max; });
  }));
  $$('[data-lf]', pp).forEach(inp => inp.addEventListener('change', () => {
    const l = one.obj.links.find(x => x.id === inp.closest('[data-link]').dataset.link);
    c.mutate(() => { l[inp.dataset.lf] = inp.type === 'checkbox' ? inp.checked : inp.value.trim(); });
  }));
  $$('[data-del-link]', pp).forEach(b => b.onclick = () => { const id = b.closest('[data-link]').dataset.link; c.mutate(() => { one.obj.links = one.obj.links.filter(l => l.id !== id); }); });
  $$('[data-del-child]', pp).forEach(b => b.onclick = () => c.mutate(s2 => { one.obj.children = one.obj.children.filter(x => x !== b.dataset.delChild); if (!one.obj.children.length) { s2.generalizations = s2.generalizations.filter(g => g !== one.obj); c.sel.clear(); } }));
  // attributi in lista
  $$('[data-attr]', pp).forEach(row => {
    const a = one.obj.attrs.find(x => x.id === row.dataset.attr);
    $$('[data-af]', row).forEach(inp => inp.addEventListener('change', () => {
      let v = inp.value.trim();
      if (inp.dataset.af === 'name') { v = v.replace(/\s+/g, '_'); if (!validName(v)) { toast('Nome non valido', 'err'); inp.value = a.name; return; } }
      c.mutate(() => { a[inp.dataset.af] = v; });
    }));
    $$('[data-flag]', row).forEach(b => b.onclick = () => c.mutate(() => { const k = b.dataset.flag; a[k] = !a[k]; if (k === 'key' && a.key) a.optional = false; }));
    $('[data-del-attr]', row).onclick = () => c.mutate(() => { one.obj.attrs = one.obj.attrs.filter(x => x !== a); });
    row.addEventListener('mouseenter', () => c.layer.querySelector(`[data-key="a:${one.obj.id}:${a.id}"]`)?.classList.add('sel'));
    row.addEventListener('mouseleave', () => { if (!c.sel.has(`a:${one.obj.id}:${a.id}`)) c.layer.querySelector(`[data-key="a:${one.obj.id}:${a.id}"]`)?.classList.remove('sel'); });
  });
  $$('[data-act]', pp).forEach(b => b.onclick = () => {
    const act = b.dataset.act;
    if (act === 'del') c.deleteSelection();
    if (act === 'dup') c.duplicateSelection();
    if (act === 'add-attr') { const a = c.addAttribute(one.obj.id); c.select(one.key); setTimeout(() => { const i = pp.querySelector(`[data-attr="${a.id}"] [data-af="name"]`); i?.focus(); i?.select(); }, 20); }
    if (act === 'add-link') c.mutate(() => one.obj.links.push({ id: uid(), entity: s.entities[0].id, min: '0', max: 'N', role: '', identifying: false }));
    if (act === 'reset-pos') c.mutate(() => { delete one.obj.dx; delete one.obj.dy; });
  });
}

function activeER() {
  const ed = S.editors.get(S.active);
  return ed?.kind === 'erschema' ? ed : null;
}
function updateStatus() {
  const ed = S.editors.get(S.active);
  if (!ed || ed.kind === 'welcome') { $('#stFile').textContent = 'Benvenuto'; $('#stCounts').textContent = ''; $('#stZoom').textContent = ''; return; }
  $('#stFile').textContent = ed.file.name;
  if (ed.kind === 'erschema') {
    const s = ed.file.content;
    $('#stCounts').textContent = `${s.entities.length} entità · ${s.relations.length} relazioni`;
    $('#stZoom').textContent = `Zoom ${Math.round((ed.canvas?.view.k || 1) * 100)}%`;
  } else { $('#stCounts').textContent = `${ed.file.content.split('\n').length} righe`; $('#stZoom').textContent = ''; }
}

// =====================================================================
//  TRADUZIONE
// =====================================================================
async function openTranslate() {
  const ed = activeER();
  if (!ed) {
    const first = S.data?.files.find(f => f.type === 'erschema');
    if (!first) return toast('Apri o crea uno schema ER da tradurre.', 'err');
    openFile(first.id); return setTimeout(openTranslate, 50);
  }
  const schema = ed.canvas.schema;
  if (!schema.entities.length) return toast('Lo schema è vuoto: aggiungi almeno un\'entità.', 'err');
  const logical = toLogical(schema);
  let sqlEd;
  const res = await modal({
    title: `Traduzione · ${ed.file.name}`, wide: true,
    body: `${logical.warnings.length ? `<div class="warns">${logical.warnings.map(w => `<div class="warn">⚠ ${esc(w)}</div>`).join('')}</div>` : ''}
      <div class="tr-grid">
        <div class="tr-col"><h4>SCHEMA LOGICO <button class="btn btn-sm" id="trCopyL">${ICON.copy}Copia</button></h4><div class="cp-logical">${logicalHTML(logical)}</div></div>
        <div class="tr-col"><h4>SQL <select class="select" id="trDialect"><option value="postgresql">PostgreSQL</option><option value="mysql">MySQL</option><option value="sqlite">SQLite</option></select></h4><div id="trSql" style="display:flex;flex:1;min-height:0"></div></div>
      </div>`,
    buttons: [{ label: 'Copia SQL', value: 'copy' }, { label: 'Scarica .sql', value: 'dl' }, { label: 'Aggiungi al progetto', cls: 'btn-primary', value: 'add' }],
    onOpen: (m) => {
      m.querySelectorAll('h4 svg').forEach(s => { s.style.width = '14px'; s.style.height = '14px'; });
      sqlEd = new CodeEditor(m.querySelector('#trSql'), { lang: 'sql', value: toSQL(logical, S.dialect), readOnly: true });
      const d = m.querySelector('#trDialect'); d.value = S.dialect;
      d.onchange = () => { S.dialect = d.value; localStorage.setItem('amg_dialect', S.dialect); sqlEd.value = toSQL(logical, S.dialect); };
      m.querySelector('#trCopyL').onclick = () => navigator.clipboard.writeText(logicalText(logical)).then(() => toast('Schema logico copiato', 'ok'));
    },
  });
  const sql = toSQL(logical, S.dialect);
  if (res === 'copy') navigator.clipboard.writeText(sql).then(() => toast('SQL copiato negli appunti', 'ok'));
  if (res === 'dl') download(baseName(ed.file.name) + '.sql', sql);
  if (res === 'add') { const f = addFile(uniqueFileName(baseName(ed.file.name) + '.sql', ed.file.folder), 'sql', ed.file.folder, sql); openFile(f.id); toast('File SQL aggiunto al progetto', 'ok'); }
}

// =====================================================================
//  EXPORT
// =====================================================================
async function exportDialog() {
  const ed = activeER();
  const name = ed ? baseName(ed.file.name) : S.proj.name;
  const v = await modal({
    title: 'Esporta', body: `
      ${ed ? `<div class="pp-row" style="gap:12px"><span class="lbl" style="margin:0;flex:none">Tema immagine</span>
        <div class="seg" id="expTheme"><button class="${document.documentElement.dataset.theme !== 'light' ? 'on' : ''}" data-t="dark">Scuro</button><button class="${document.documentElement.dataset.theme === 'light' ? 'on' : ''}" data-t="light">Chiaro</button></div></div>` : ''}
      <div class="exp-grid">
        ${ed ? `<button data-x="png"><span data-icon="export"></span><div><b>Immagine PNG</b><span>Alta risoluzione (2×)</span></div></button>
        <button data-x="svg"><span data-icon="export"></span><div><b>Vettoriale SVG</b><span>Scalabile, per documenti</span></div></button>
        <button data-x="sql"><span data-icon="sql"></span><div><b>SQL DDL</b><span>${({ postgresql: 'PostgreSQL', mysql: 'MySQL', sqlite: 'SQLite' })[S.dialect]}</span></div></button>
        <button data-x="dsl"><span data-icon="code"></span><div><b>Codice AM-GenER</b><span>File di testo .amg</span></div></button>
        <button data-x="schema"><span data-icon="schema"></span><div><b>Schema .erschema</b><span>Solo questo diagramma</span></div></button>` : ''}
        <button data-x="project"><span data-icon="files"></span><div><b>Progetto .amger</b><span>Tutti i file e le cartelle</span></div></button>
      </div>`,
    buttons: [{ label: 'Chiudi', value: null }],
    onOpen: (m, close) => {
      icons(m);
      let theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
      m.querySelectorAll('#expTheme button').forEach(b => b.onclick = () => { theme = b.dataset.t; m.querySelectorAll('#expTheme button').forEach(x => x.classList.toggle('on', x === b)); });
      m.querySelectorAll('[data-x]').forEach(b => b.onclick = () => close({ x: b.dataset.x, theme }));
    },
  });
  if (!v) return;
  try {
    if (v.x === 'png') download(name + '.png', await ed.canvas.exportPNG({ theme: v.theme }));
    if (v.x === 'svg') download(name + '.svg', ed.canvas.exportSVG({ theme: v.theme }), 'image/svg+xml');
    if (v.x === 'sql') download(name + '.sql', toSQL(toLogical(ed.canvas.schema), S.dialect));
    if (v.x === 'dsl') download(name + '.amg', toDSL(ed.canvas.schema));
    if (v.x === 'schema') downloadFile(ed.file);
    if (v.x === 'project') { await saveNow(); download(S.proj.name + '.amger', JSON.stringify({ format: 'amger', version: 1, name: S.proj.name, data: S.data }, null, 2), 'application/json'); }
    toast('Esportazione completata', 'ok');
  } catch (e) { toast('Esportazione non riuscita: ' + e.message, 'err'); }
}

// =====================================================================
//  VERSIONI
// =====================================================================
async function commit(msg) {
  if (!S.proj) return;
  await saveNow();
  try {
    await versions.create(S.proj.id, msg || `Snapshot ${new Date().toLocaleString('it-IT')}`, S.data);
    $('#commitMsg').value = '';
    toast('Versione salvata', 'ok');
    renderVersions();
  } catch (e) { toast('Commit non riuscito: ' + e.message, 'err'); }
}
async function renderVersions() {
  const box = $('#verList');
  box.innerHTML = '<div class="tree-empty"><span class="spinner"></span></div>';
  let list = [];
  try { list = await versions.list(S.proj.id); } catch (e) { box.innerHTML = `<div class="tree-empty">${esc(e.message)}</div>`; return; }
  if (!list.length) { box.innerHTML = '<div class="tree-empty">Nessuna versione salvata.<br/>Scrivi un messaggio e fai il primo commit.</div>'; return; }
  box.innerHTML = list.map(v => `<div class="ver" data-v="${v.id}"><b>${esc(v.message)}</b><span>${timeAgo(v.created_at)} · ${new Date(v.created_at).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}</span>
    <div class="ver-actions"><button class="btn btn-sm" data-va="restore">Ripristina</button><button class="btn btn-sm" data-va="dl">${ICON.export}</button><button class="btn btn-sm btn-danger" data-va="del">${ICON.trash}</button></div></div>`).join('');
  $$('.ver-actions svg', box).forEach(s => { s.style.width = '14px'; s.style.height = '14px'; });
  $$('.ver', box).forEach(el => {
    const v = list.find(x => x.id === el.dataset.v);
    $$('[data-va]', el).forEach(b => b.onclick = async () => {
      const a = b.dataset.va;
      if (a === 'dl') download(`${S.proj.name} - ${v.message}.amger`, JSON.stringify({ format: 'amger', version: 1, name: S.proj.name, data: v.data }, null, 2), 'application/json');
      if (a === 'del') {
        if (!(await confirmDialog('Eliminare la versione?', `La versione "<b>${esc(v.message)}</b>" verrà eliminata definitivamente.`, { okLabel: 'Elimina', danger: true }))) return;
        await versions.remove(v.id).catch(e => toast(e.message, 'err')); renderVersions();
      }
      if (a === 'restore') {
        if (!(await confirmDialog('Ripristinare questa versione?', 'Lo stato attuale verrà prima salvato automaticamente come nuova versione, così potrai tornarci.', { okLabel: 'Ripristina' }))) return;
        await saveNow();
        await versions.create(S.proj.id, 'Backup automatico prima del ripristino', S.data).catch(() => {});
        S.data = normalizeData(v.data);
        S.editors.forEach(e => e.pane.remove()); S.editors.clear(); S.tabs = [];
        renderTree(); openTab('welcome', false);
        const first = S.data.files.find(f => f.type === 'erschema');
        if (first) openFile(first.id); else activate('welcome');
        S.dirty = true; await saveNow();
        toast('Versione ripristinata', 'ok'); renderVersions();
      }
    });
  });
}

// =====================================================================
//  AI
// =====================================================================
const AI_EXAMPLES = ['Un e-commerce con clienti, ordini, prodotti, categorie e recensioni', 'Una biblioteca con libri, autori, copie, soci e prestiti', 'Gestionale palestra: iscritti, corsi, istruttori, abbonamenti', 'Un ospedale con pazienti, medici, reparti e ricoveri', 'Un social network con utenti, post, commenti e follower'];

async function aiDialog({ prompt = '', newProject = false, autorun = false }) {
  const inWs = !!S.proj && !newProject;
  let running = false;
  const result = await modal({
    title: 'Genera diagramma con AI', wide: false,
    body: `<div><label class="lbl">Descrivi il dominio del database</label>
      <textarea class="input" id="aiPrompt" placeholder="Es. Una scuola guida con allievi, istruttori, veicoli e lezioni. Ogni lezione ha data e ora…">${esc(prompt)}</textarea></div>
      <div class="ai-ex">${AI_EXAMPLES.map(e => `<button type="button">${esc(e)}</button>`).join('')}</div>
      ${inWs ? `<div class="radio-cards"><label><input type="radio" name="aiT" value="new" checked/><span><b>Nuovo schema</b><br/>Aggiunto come file al progetto</span></label>
        <label><input type="radio" name="aiT" value="replace" ${activeER() ? '' : 'disabled'}/><span><b>Sostituisci</b><br/>Sovrascrive lo schema aperto</span></label></div>` : ''}
      <div id="aiStatus"></div>`,
    buttons: [{ label: 'Annulla', value: null }, { label: '✦ Genera', cls: 'btn-violet', value: (m) => { run(m); return false; } }],
    onOpen: (m, close) => {
      m.querySelectorAll('.ai-ex button').forEach(b => b.onclick = () => { m.querySelector('#aiPrompt').value = b.textContent; });
      m._close = close;
      if (autorun && prompt) setTimeout(() => run(m), 200);
    },
  });

  async function run(m) {
    if (running) return;
    const p = m.querySelector('#aiPrompt').value.trim();
    if (p.length < 8) return toast('Scrivi una descrizione un po\' più dettagliata.', 'err');
    running = true;
    const st = m.querySelector('#aiStatus');
    st.innerHTML = `<div class="ai-loading"><span class="spinner"></span>Sto progettando entità, relazioni e cardinalità…</div>`;
    m.querySelectorAll('.modal-foot button').forEach(b => b.disabled = true);
    let schema = null, source = 'ai', note = '';
    try {
      const dsl = await aiGenerate(p);
      if (dsl) {
        const r = parseDSL(dsl);
        if (r.schema.entities.length) { schema = autoLayout(r.schema, { all: true }); if (r.errors.length) note = `${r.errors.length} righe ignorate`; }
      }
    } catch (e) { console.warn('AI non disponibile:', e); note = 'servizio AI non raggiungibile'; }
    if (!schema) {
      const off = offlineGenerate(p);
      if (off) { schema = off.schema; source = 'template'; note = `AI non configurata: usato il modello "${off.template.name}" più vicino alla richiesta`; }
    }
    running = false;
    m.querySelectorAll('.modal-foot button').forEach(b => b.disabled = false);
    if (!schema) {
      st.innerHTML = `<div class="warn">L'AI non è configurata e non ho trovato un template adatto. Configura la Edge Function <code>generate-er</code> (vedi README) oppure prova con uno degli esempi.</div>`;
      return;
    }
    const target = m.querySelector('input[name="aiT"]:checked')?.value || 'new';
    m._close({ schema, source, note, target, prompt: p });
  }

  if (!result) return;
  const { schema, note, target, prompt: p } = result;
  const title = p.replace(/^(un[ao']?|una|il|lo|la|gestionale( di)?)\s+/i, '').split(/[,.:;]| con /)[0].trim().slice(0, 40) || 'Schema AI';
  const nice = title.charAt(0).toUpperCase() + title.slice(1);
  if (!S.proj || newProject) {
    await createProject(nice, newProjectData(schema, nice + '.erschema'), p.slice(0, 200));
  } else if (target === 'replace' && activeER()) {
    const ed = activeER();
    ed.canvas.mutate(s => { s.entities = schema.entities; s.relations = schema.relations; s.generalizations = schema.generalizations; });
    ed.canvas.fit();
  } else {
    const f = addFile(uniqueFileName(nice + '.erschema'), 'erschema', null, schema);
    openFile(f.id);
  }
  toast(note ? `Diagramma creato · ${note}` : 'Diagramma generato con AI ✦', note ? '' : 'ok');
}

// =====================================================================
//  COMMAND PALETTE & SCORCIATOIE
// =====================================================================
function palette() {
  if (!S.proj || $('.palette-back')) return;
  const cmds = [
    { label: 'Nuovo schema ER', icon: 'schema', run: () => newFile('erschema', null) },
    { label: 'Nuovo file SQL', icon: 'sql', run: () => newFile('sql', null) },
    { label: 'Nuova nota', icon: 'note', run: () => newFile('txt', null) },
    { label: 'Nuova cartella', icon: 'folder', run: () => newFolder(null) },
    { label: 'Genera con AI', icon: 'sparkle', run: () => aiDialog({}) },
    { label: 'Traduci in schema logico e SQL', icon: 'translate', hint: 'T', run: () => openTranslate() },
    { label: 'Esporta…', icon: 'export', run: () => exportDialog() },
    { label: 'Commit snapshot', icon: 'history', run: () => { switchPanel('versions'); $('#commitMsg').focus(); } },
    { label: 'Importa file nel progetto', icon: 'upload', run: () => importIntoProject() },
    { label: 'Disposizione automatica', icon: 'layout', run: () => { const ed = activeER(); if (ed) { ed.canvas.mutate(s => autoLayout(s, { all: true })); ed.canvas.fit(); } } },
    { label: 'Salva ora', icon: 'cloud', hint: 'Ctrl S', run: () => { S.dirty = true; saveNow(); } },
    { label: 'Pagina di benvenuto', icon: 'sparkle', run: () => openTab('welcome') },
    { label: 'Torna ai progetti', icon: 'back', run: () => { location.hash = '#/'; } },
    ...S.data.files.map(f => ({ label: f.name, icon: TYPE_ICON[f.type], hint: 'file', run: () => openFile(f.id) })),
    ...TEMPLATES.map(t => ({ label: `Template: ${t.name}`, icon: 'template', run: () => { const f = addFile(uniqueFileName(t.name + '.erschema'), 'erschema', null, templateSchema(t.id)); openFile(f.id); } })),
  ];
  const back = document.createElement('div');
  back.className = 'palette-back';
  back.innerHTML = `<div class="palette"><input placeholder="Cerca comandi, file e azioni…"/><div class="pal-list"></div></div>`;
  document.body.appendChild(back);
  const inp = $('input', back), listEl = $('.pal-list', back);
  let items = cmds, idx = 0;
  const draw = () => {
    listEl.innerHTML = items.map((c, i) => `<div class="pal-item ${i === idx ? 'on' : ''}" data-i="${i}"><span>${ICON[c.icon] || ''}</span>${esc(c.label)}${c.hint ? `<small>${esc(c.hint)}</small>` : ''}</div>`).join('') || '<div class="pal-item">Nessun risultato</div>';
    $$('.pal-item svg', listEl).forEach(s => { s.style.width = '16px'; s.style.height = '16px'; });
    $$('[data-i]', listEl).forEach(el => el.onclick = () => go(+el.dataset.i));
    listEl.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  };
  const close = () => back.remove();
  const go = (i) => { const c = items[i]; close(); c?.run(); };
  inp.oninput = () => {
    const q = inp.value.toLowerCase().trim();
    items = !q ? cmds : cmds.filter(c => { let j = 0; const l = c.label.toLowerCase(); for (const ch of q) { j = l.indexOf(ch, j); if (j < 0) return false; j++; } return true; })
      .sort((a, b) => (b.label.toLowerCase().includes(q) ? 1 : 0) - (a.label.toLowerCase().includes(q) ? 1 : 0));
    idx = 0; draw();
  };
  inp.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'ArrowDown') { idx = Math.min(items.length - 1, idx + 1); draw(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { idx = Math.max(0, idx - 1); draw(); e.preventDefault(); }
    if (e.key === 'Enter') go(idx);
    if (e.key === 'Escape') close();
  };
  back.onmousedown = (e) => { if (e.target === back) close(); };
  draw(); inp.focus();
}

function onKey(e) {
  if (!S.proj || $('#ws').hidden) return;
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); palette(); return; }
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); S.dirty = true; saveNow(); return; }
  if (typing || $('.modal-back') || $('.palette-back')) return;
  const ed = activeER(); if (!ed) return;
  const c = ed.canvas;
  const k = e.key.toLowerCase();
  if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); c.undo(); return; }
  if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); c.redo(); return; }
  if (mod && k === 'd') { e.preventDefault(); c.duplicateSelection(); return; }
  if (mod && k === 'a') { e.preventDefault(); c.selectAll(); return; }
  if (mod) return;
  const tools = { v: 'select', h: 'pan', e: 'entity', r: 'relation', a: 'attr', c: 'link', g: 'isa' };
  if (tools[k]) { c.setTool(tools[k]); return; }
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); c.deleteSelection(); return; }
  if (k === 'escape') { c.setTool('select'); c.select([]); return; }
  if (k === 'f') { c.fit(); return; }
  if (k === 't') { openTranslate(); return; }
  if (k === 'f2') { const s = [...c.sel][0]; if (s) c.rename(s); return; }
  if (k === '+' || k === '=') { c.zoomBy(1.2); return; }
  if (k === '-') { c.zoomBy(1 / 1.2); return; }
  const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
  if (arrows[k]) { e.preventDefault(); const st = e.shiftKey ? 50 : 10; c.nudge(arrows[k][0] * st, arrows[k][1] * st); }
}

const HELP_HTML = `
  <h4>Notazione</h4>
  <table>
    <tr><td>Entità</td><td>rettangolo</td></tr>
    <tr><td>Entità debole</td><td>doppio rettangolo</td></tr>
    <tr><td>Relazione</td><td>rombo</td></tr>
    <tr><td>Identificatore</td><td>pallino pieno</td></tr>
    <tr><td>Partecipazione identificante</td><td>linea spessa</td></tr>
    <tr><td>Generalizzazione</td><td>freccia (t/p, e/o)</td></tr>
  </table>
  <h4>Linguaggio del pannello Codice</h4>
  <pre># * identificatore, ? opzionale, + multivalore
entity Cliente {
  *id INTEGER
  nome
  ?telefono
  +email
  indirizzo { via, citta, cap }
}
weak entity Riga { *num INTEGER }
entity Ordine { *codice; data DATE }

relation Effettua (Cliente 0..N, Ordine 1..1)
relation Ha (Ordine 1..N, Riga 1..1!)
relation Segue (Cliente:fan 0..N,
                Cliente:idolo 0..N)

isa Persona -> Studente, Docente (total, exclusive)</pre>
  <h4>Mouse</h4>
  <table>
    <tr><td>Rotella</td><td>zoom</td></tr>
    <tr><td>Spazio + trascina</td><td>pan</td></tr>
    <tr><td>Shift + clic</td><td>selezione multipla</td></tr>
    <tr><td>Trascina sul vuoto</td><td>selezione ad area</td></tr>
    <tr><td>Alt mentre trascini</td><td>senza griglia</td></tr>
    <tr><td>Clic su cardinalità</td><td>cambia valore</td></tr>
    <tr><td>Collega: entità → entità</td><td>nuova relazione</td></tr>
  </table>
  <h4>Tastiera</h4>
  <table>
    <tr><td>Strumenti</td><td><kbd>V</kbd> <kbd>H</kbd> <kbd>E</kbd> <kbd>R</kbd> <kbd>A</kbd> <kbd>C</kbd> <kbd>G</kbd></td></tr>
    <tr><td>Annulla / Ripeti</td><td><kbd>Ctrl Z</kbd> <kbd>Ctrl Y</kbd></td></tr>
    <tr><td>Salva</td><td><kbd>Ctrl S</kbd></td></tr>
    <tr><td>Comandi</td><td><kbd>Ctrl K</kbd></td></tr>
    <tr><td>Sposta selezione</td><td><kbd>← ↑ → ↓</kbd></td></tr>
  </table>`;

boot();
