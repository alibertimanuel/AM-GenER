-- AM-GenER · correzione sicurezza (da eseguire una volta nell'SQL Editor)
-- Impedisce di aggiungere versioni a progetti di altri utenti.
drop policy if exists "versions owner" on public.project_versions;
create policy "versions owner" on public.project_versions
  for all using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid())
  );
