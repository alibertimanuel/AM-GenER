// Livello dati: Supabase (cloud) oppure localStorage (modalità demo)
import { SUPABASE_URL, SUPABASE_ANON_KEY, AI_FUNCTION } from './config.js';

const CLOUD = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
let sb = null;

async function client() {
  if (!CLOUD) return null;
  if (!sb) {
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
    sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  }
  return sb;
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36));
const LS = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem(k, JSON.stringify(v)); },
};
const now = () => new Date().toISOString();

// ---------------- AUTH ----------------
export const auth = {
  isCloud: CLOUD,

  async user() {
    if (CLOUD) {
      const c = await client();
      const { data } = await c.auth.getSession();
      const u = data.session?.user;
      return u ? { id: u.id, email: u.email, name: u.user_metadata?.display_name || u.email.split('@')[0], theme: u.user_metadata?.theme || null } : null;
    }
    return LS.get('amg_session', null);
  },

  async signUp(email, password, name) {
    if (CLOUD) {
      const c = await client();
      const { data, error } = await c.auth.signUp({
        email, password,
        options: { data: { display_name: name }, emailRedirectTo: location.origin + location.pathname.replace(/[^/]*$/, '') + 'app.html' },
      });
      if (error) throw error;
      return { needsConfirm: !data.session };
    }
    const users = LS.get('amg_users', {});
    if (users[email]) throw new Error('Esiste già un account con questa email.');
    const u = { id: uid(), email, name: name || email.split('@')[0] };
    users[email] = { ...u, pw: await hash(password) };
    LS.set('amg_users', users);
    LS.set('amg_session', u);
    return { needsConfirm: false };
  },

  async signIn(email, password) {
    if (CLOUD) {
      const c = await client();
      const { error } = await c.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Email o password non corretti.' : error.message);
      return;
    }
    const u = LS.get('amg_users', {})[email];
    if (!u || u.pw !== await hash(password)) throw new Error('Email o password non corretti.');
    LS.set('amg_session', { id: u.id, email: u.email, name: u.name, theme: u.theme || null });
  },

  /** Provider di login attivi sul progetto Supabase, es. { google: true, github: false } */
  async providers() {
    if (!CLOUD) return {};
    const r = await fetch(SUPABASE_URL + '/auth/v1/settings', { headers: { apikey: SUPABASE_ANON_KEY } });
    return r.ok ? (await r.json()).external || {} : {};
  },

  async signInWithProvider(provider) {
    if (!CLOUD) throw new Error('Il login social richiede Supabase configurato.');
    const c = await client();
    const { error } = await c.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin + location.pathname.replace(/[^/]*$/, '') + 'app.html' } });
    if (error) throw error;
  },

  async resetPassword(email) {
    if (!CLOUD) throw new Error('Il recupero password richiede Supabase configurato.');
    const c = await client();
    const { error } = await c.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname.replace(/[^/]*$/, '') + 'auth.html?mode=update' });
    if (error) throw error;
  },

  async updatePassword(password) {
    const c = await client();
    const { error } = await c.auth.updateUser({ password });
    if (error) throw error;
  },

  /** Salva preferenze dell'utente (es. tema) nell'account, così valgono su ogni dispositivo */
  async savePrefs(prefs) {
    if (CLOUD) {
      const c = await client();
      const { error } = await c.auth.updateUser({ data: prefs });
      if (error) throw error;
      return;
    }
    const sess = LS.get('amg_session', null);
    if (!sess) return;
    const users = LS.get('amg_users', {});
    if (users[sess.email]) { Object.assign(users[sess.email], prefs); LS.set('amg_users', users); }
    LS.set('amg_session', { ...sess, ...prefs });
  },

  async signOut() {
    if (CLOUD) { const c = await client(); await c.auth.signOut(); }
    else localStorage.removeItem('amg_session');
  },
};

async function hash(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('amg:' + s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// ---------------- PROJECTS ----------------
async function demoUser() { const u = await auth.user(); if (!u) throw new Error('Non autenticato'); return u; }

export const projects = {
  async list() {
    if (CLOUD) {
      const c = await client();
      const { data, error } = await c.from('projects')
        .select('id,name,description,thumbnail,starred,created_at,updated_at')
        .order('updated_at', { ascending: false });
      if (error) throw error;
      return data;
    }
    const u = await demoUser();
    return LS.get('amg_projects', []).filter(p => p.user_id === u.id)
      .map(({ data, ...p }) => p).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  },

  async get(id) {
    if (CLOUD) {
      const c = await client();
      const { data, error } = await c.from('projects').select('*').eq('id', id).single();
      if (error) throw error;
      return data;
    }
    const p = LS.get('amg_projects', []).find(p => p.id === id);
    if (!p) throw new Error('Progetto non trovato');
    return p;
  },

  async create(name, data, description = '') {
    if (CLOUD) {
      const c = await client();
      const { data: row, error } = await c.from('projects').insert({ name, data, description }).select().single();
      if (error) throw error;
      return row;
    }
    const u = await demoUser();
    const row = { id: uid(), user_id: u.id, name, description, data, thumbnail: null, starred: false, created_at: now(), updated_at: now() };
    const all = LS.get('amg_projects', []); all.push(row); LS.set('amg_projects', all);
    return row;
  },

  async update(id, patch) {
    if (CLOUD) {
      const c = await client();
      const { error } = await c.from('projects').update(patch).eq('id', id);
      if (error) throw error;
      return;
    }
    const all = LS.get('amg_projects', []);
    const p = all.find(p => p.id === id);
    if (p) Object.assign(p, patch, { updated_at: now() });
    LS.set('amg_projects', all);
  },

  async remove(id) {
    if (CLOUD) {
      const c = await client();
      const { error } = await c.from('projects').delete().eq('id', id);
      if (error) throw error;
      return;
    }
    LS.set('amg_projects', LS.get('amg_projects', []).filter(p => p.id !== id));
    LS.set('amg_versions', LS.get('amg_versions', []).filter(v => v.project_id !== id));
  },
};

// ---------------- VERSIONS ----------------
export const versions = {
  async list(projectId) {
    if (CLOUD) {
      const c = await client();
      const { data, error } = await c.from('project_versions').select('id,message,created_at,data')
        .eq('project_id', projectId).order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    }
    return LS.get('amg_versions', []).filter(v => v.project_id === projectId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async create(projectId, message, data) {
    if (CLOUD) {
      const c = await client();
      const { error } = await c.from('project_versions').insert({ project_id: projectId, message, data });
      if (error) throw error;
      return;
    }
    const all = LS.get('amg_versions', []);
    all.push({ id: uid(), project_id: projectId, message, data, created_at: now() });
    LS.set('amg_versions', all);
  },
  async remove(id) {
    if (CLOUD) {
      const c = await client();
      const { error } = await c.from('project_versions').delete().eq('id', id);
      if (error) throw error;
      return;
    }
    LS.set('amg_versions', LS.get('amg_versions', []).filter(v => v.id !== id));
  },
};

// ---------------- AI ----------------
// Restituisce uno schema ER generato dall'AI (Edge Function Supabase), oppure null se non disponibile.
export async function aiGenerate(prompt) {
  if (!CLOUD) return null;
  const c = await client();
  const { data, error } = await c.functions.invoke(AI_FUNCTION, { body: { prompt } });
  if (error) throw error;
  return data?.dsl || null;
}

export { uid };
