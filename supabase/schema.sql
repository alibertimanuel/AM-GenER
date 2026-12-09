-- ============================================================
--  AM-GenER · schema Supabase
--  Esegui tutto questo file in: Supabase → SQL Editor → New query → Run
-- ============================================================

-- Profili utente (nome visualizzato, avatar)
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at  timestamptz not null default now()
);

-- Progetti: ogni progetto contiene l'intero workspace (cartelle, schemi ER, SQL, note) in JSON
create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name        text not null default 'Nuovo progetto',
  description text default '',
  data        jsonb not null default '{}'::jsonb,
  thumbnail   text,              -- piccola anteprima SVG del primo schema
  starred     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists projects_user_idx on public.projects(user_id, updated_at desc);

-- Versioni (snapshot / commit) di un progetto
create table if not exists public.project_versions (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade default auth.uid(),
  message     text not null default 'Snapshot',
  data        jsonb not null,
  created_at  timestamptz not null default now()
);
create index if not exists versions_project_idx on public.project_versions(project_id, created_at desc);

-- updated_at automatico
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists projects_touch on public.projects;
create trigger projects_touch before update on public.projects
for each row execute function public.touch_updated_at();

-- Profilo creato automaticamente alla registrazione
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ============================================================
--  Row Level Security: ogni utente vede SOLO i propri dati
-- ============================================================
-- Accesso API per gli utenti autenticati (le regole RLS sotto limitano comunque ai propri dati)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles, public.projects, public.project_versions to authenticated;

alter table public.profiles         enable row level security;
alter table public.projects         enable row level security;
alter table public.project_versions enable row level security;

drop policy if exists "profiles self" on public.profiles;
create policy "profiles self" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "projects owner" on public.projects;
create policy "projects owner" on public.projects
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "versions owner" on public.project_versions;
create policy "versions owner" on public.project_versions
  for all using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    -- la versione deve appartenere a un progetto dell'utente stesso
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid())
  );
