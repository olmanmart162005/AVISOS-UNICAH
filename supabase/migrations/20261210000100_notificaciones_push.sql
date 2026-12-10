-- =====================================================================
-- Notificaciones PUSH (llegan con la app cerrada)
--   · push_suscripciones: un registro por dispositivo (endpoint del navegador)
--   · notificaciones_push_log: evita enviar dos veces la misma notificación
--   · RPC guardar/quitar suscripción (el usuario se toma del token)
--   · Programación con pg_cron (ver el final del archivo)
-- =====================================================================

create table if not exists public.push_suscripciones (
  id         bigint generated always as identity primary key,
  usuario_id uuid        not null references public.perfiles(id) on delete cascade,
  endpoint   text        not null unique,
  p256dh     text        not null,
  auth       text        not null,
  creado_en  timestamptz not null default now()
);
create index if not exists idx_push_usuario on public.push_suscripciones (usuario_id);

create table if not exists public.notificaciones_push_log (
  id         bigint generated always as identity primary key,
  aviso_id   bigint      references public.avisos(id)   on delete cascade,
  usuario_id uuid        references public.perfiles(id) on delete cascade,
  tipo       text        not null,
  enviado_en timestamptz not null default now()
);
create unique index if not exists idx_notif_push_unica
  on public.notificaciones_push_log (
    aviso_id,
    coalesce(usuario_id, '00000000-0000-0000-0000-000000000000'::uuid),
    tipo
  );

-- Solo el servidor (service_role) lee estas tablas; el frontend usa las RPC
alter table public.push_suscripciones enable row level security;
alter table public.notificaciones_push_log enable row level security;
revoke all on public.push_suscripciones, public.notificaciones_push_log from public, anon, authenticated;
grant select, insert, update, delete on public.push_suscripciones to service_role;
grant select, insert, delete on public.notificaciones_push_log to service_role;

-- Guarda (o reasigna) la suscripción de este dispositivo al usuario actual
create or replace function public.guardar_suscripcion_push(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql security definer set search_path = public
as $$
declare v uuid := public._usuario_actual();
begin
  if coalesce(p_endpoint, '') !~ '^https://' or length(p_endpoint) > 1000
     or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'Suscripción de notificaciones no válida';
  end if;
  insert into public.push_suscripciones (usuario_id, endpoint, p256dh, auth)
  values (v, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set usuario_id = excluded.usuario_id, p256dh = excluded.p256dh,
        auth = excluded.auth, creado_en = now();
end;
$$;

-- Quita la suscripción de este dispositivo (al cerrar sesión)
create or replace function public.quitar_suscripcion_push(p_endpoint text)
returns void
language sql security definer set search_path = public
as $$
  delete from public.push_suscripciones
   where endpoint = p_endpoint and usuario_id = auth.uid();
$$;

revoke execute on function public.guardar_suscripcion_push(text, text, text),
  public.quitar_suscripcion_push(text) from public, anon;
grant execute on function public.guardar_suscripcion_push(text, text, text),
  public.quitar_suscripcion_push(text) to authenticated;

-- =====================================================================
-- Programación (ejecutar UNA vez en el SQL Editor, después de desplegar
-- la función "notificar-push"; usa el mismo secreto de Vault que el correo):
--
-- select cron.schedule(
--   'push-recordatorios-unicah',
--   '*/10 * * * *',
--   $$
--   select net.http_post(
--     url := 'https://cfonxsngbhjqubzqewoc.supabase.co/functions/v1/notificar-push',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'x-cron-secret', secreto.decrypted_secret
--     ),
--     body := '{"tipo": "recordatorios"}'::jsonb,
--     timeout_milliseconds := 60000
--   )
--   from vault.decrypted_secrets as secreto
--   where secreto.name = 'avisos_unicah_cron_secret';
--   $$
-- );
-- =====================================================================
