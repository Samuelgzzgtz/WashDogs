-- Additive migration: días que el negocio no trabaja (vacaciones, festivos).
-- Un día cerrado no muestra horarios en la app ni en la página de clientes
-- (horarios-washdog), y no acepta solicitudes. No toca ninguna tabla existente.
begin;

create table if not exists public.closed_days (
  user_id uuid not null references auth.users(id) on delete cascade,
  date text not null check (date ~ '^\d{4}-\d{2}-\d{2}$'),
  note text not null default '',
  created_at timestamptz not null default now(),
  primary key (user_id, date)
);

alter table public.closed_days enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'closed_days' and policyname = 'washdog_owner_guard') then
    create policy washdog_owner_guard on public.closed_days as restrictive for all to authenticated
      using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'closed_days' and policyname = 'washdog_owner_access') then
    create policy washdog_owner_access on public.closed_days for all to authenticated
      using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
end $$;

grant select, insert, update, delete on public.closed_days to authenticated;
revoke all on public.closed_days from anon;
grant select on public.closed_days to service_role;

commit;
