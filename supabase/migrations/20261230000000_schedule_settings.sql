-- Additive migration: cómo se ve y qué horas ofrece el calendario, editable desde
-- la pantalla Horario. No toca ninguna tabla existente. Mientras no se aplique, la
-- app y la página siguen con el estilo clásico y las horas de siempre.
begin;

create table if not exists public.schedule_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  -- Nombre del archivo del estilo en washdog-horario/public/estilos.
  style text not null default 'clasico' check (style ~ '^[a-z]{1,20}$'),
  -- {"0": [{"time": "10:00", "end": "12:00"}], …}: 0 domingo … 6 sábado. Null: las de siempre.
  weekly jsonb check (weekly is null or jsonb_typeof(weekly) = 'object'),
  updated_at timestamptz not null default now()
);

alter table public.schedule_settings enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'schedule_settings' and policyname = 'washdog_owner_guard') then
    create policy washdog_owner_guard on public.schedule_settings as restrictive for all to authenticated
      using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'schedule_settings' and policyname = 'washdog_owner_access') then
    create policy washdog_owner_access on public.schedule_settings for all to authenticated
      using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
end $$;

grant select, insert, update on public.schedule_settings to authenticated;
revoke all on public.schedule_settings from anon;
grant select on public.schedule_settings to service_role;

commit;

-- Que la API de Supabase vea la tabla enseguida.
notify pgrst, 'reload schema';
