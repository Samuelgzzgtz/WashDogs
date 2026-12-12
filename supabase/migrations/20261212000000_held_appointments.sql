-- "Apartar" en Horario guarda una cita sin cliente (client_id vacío y
-- client_name 'Por confirmar') para tachar el horario al instante. El candado
-- contra citas huérfanas la rechazaba con WASHDOG_CLIENT_MISSING, así que el
-- botón nunca funcionó. Solo ese nombre reservado se acepta sin cliente; el
-- resto de la función queda igual.
create or replace function public.washdog_track_series() returns trigger
language plpgsql set search_path = '' as $$
declare existing boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  select exists (select 1 from public.appointments where user_id = new.user_id and id = new.id) into existing;
  if not existing
    and not (new.client_id = '' and new.client_name = 'Por confirmar')
    and not exists (select 1 from public.clients c where c.user_id = new.user_id
    and (c.id = new.client_id or (new.client_id = '' and c.owner_name = new.client_name and c.pet_name = new.pet_name))
    and not public.washdog_is_deleted(c.user_id, 'clients', c.id, c.updated_at)) then
    -- A known deletion is final for orphan uploads; a missing parent must remain retryable.
    if exists (select 1 from public.tombstones where user_id = new.user_id
      and entity = 'clients' and entity_id = new.client_id) then return null; end if;
    raise exception 'WASHDOG_CLIENT_MISSING';
  end if;
  if new.series_id is null or new.repeat_every_days is null then return new; end if;
  if exists (select 1 from public.tombstones where user_id = new.user_id
    and entity = 'appointment_series' and entity_id = new.series_id)
    or exists (select 1 from public.appointment_series where user_id = new.user_id and id = new.series_id and stopped_at <> '') then
    if not existing then return null; end if;
    new.repeat_every_days = null;
    return new;
  end if;
  insert into public.appointment_series(id, user_id, template) values (new.series_id, new.user_id, to_jsonb(new))
    on conflict (id) do nothing;
  return new;
end $$;
