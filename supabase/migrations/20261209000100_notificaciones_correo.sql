alter table public.perfiles
  add column if not exists notif_correo boolean not null default true;

create table if not exists public.notificaciones_correo_log (
  id bigint generated always as identity primary key,
  aviso_id bigint references public.avisos(id) on delete cascade,
  usuario_id uuid references public.perfiles(id) on delete cascade,
  tipo text not null,
  enviado_en timestamptz not null default now()
);

create unique index if not exists idx_notif_correo_unica
  on public.notificaciones_correo_log (
    aviso_id,
    coalesce(usuario_id, '00000000-0000-0000-0000-000000000000'::uuid),
    tipo
  );

alter table public.notificaciones_correo_log enable row level security;
revoke all on public.notificaciones_correo_log from public, anon, authenticated;
grant select, insert, delete on public.notificaciones_correo_log to service_role;
grant select on public.avisos, public.perfiles, public.inscripciones,
  public.recordatorios to service_role;

drop function if exists public.mi_perfil();
create function public.mi_perfil()
returns table (id uuid, cuenta text, nombre text, correo text, rol text, foto_url text, notif_correo boolean)
language sql stable security definer set search_path = public
as $$
  select p.id, p.cuenta, p.nombre, p.correo, p.rol, p.foto_url, p.notif_correo
  from public.perfiles p where p.id = auth.uid();
$$;

drop function if exists public.actualizar_perfil(text, text);
create or replace function public.actualizar_perfil(
  p_nombre text, p_foto_url text, p_notif_correo boolean default null
)
returns void
language plpgsql security definer set search_path = public
as $$
declare v uuid := public._usuario_actual();
begin
  update public.perfiles
     set nombre = regexp_replace(btrim(p_nombre), '\s+', ' ', 'g'),
         foto_url = nullif(btrim(p_foto_url), ''),
         notif_correo = coalesce(p_notif_correo, notif_correo)
   where id = v;
exception
  when check_violation then
    raise exception 'Datos de perfil no válidos (revisa el nombre o la foto)';
end;
$$;

revoke execute on function public.mi_perfil(),
  public.actualizar_perfil(text, text, boolean) from public, anon;
grant execute on function public.mi_perfil(),
  public.actualizar_perfil(text, text, boolean) to authenticated;
grant execute on function public.hoy_hn(), public.ahora_hn(),
  public.esta_finalizado(date, time) to service_role;
