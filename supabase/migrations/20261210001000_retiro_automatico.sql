-- =====================================================================
-- RETIRO AUTOMÁTICO DE PENDIENTES VENCIDAS
--   Una actividad "pendiente" (en revisión) cuya fecha y hora de fin ya
--   pasaron se RETIRA sola: ya no tiene sentido aprobarla.
--   · listar_avisos la muestra como retirada al instante.
--   · pg_cron la cambia en la tabla cada 5 minutos.
--   · moderar_aviso ya no permite aprobar actividades terminadas.
-- =====================================================================

-- 1. Retira las pendientes vencidas (devuelve cuántas retiró)
create or replace function public.retirar_pendientes_vencidos()
returns integer
language plpgsql security definer set search_path = public
as $$
declare n integer;
begin
  update public.avisos
     set estado = 'retirado',
         nota_moderacion = 'Retirada automáticamente: la actividad terminó sin ser aprobada.',
         moderado_en = now(), actualizado_en = now()
   where estado = 'pendiente' and public.esta_finalizado(fecha, hora_fin);
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.retirar_pendientes_vencidos() from public, anon, authenticated;
grant execute on function public.retirar_pendientes_vencidos() to service_role;

select public.retirar_pendientes_vencidos();

-- 2. Programación cada 5 minutos (si pg_cron está habilitado)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('retirar-pendientes-vencidos', '*/5 * * * *',
                          'select public.retirar_pendientes_vencidos()');
  else
    raise notice 'pg_cron no está habilitado: habilítalo en Database → Extensions y vuelve a ejecutar este archivo';
  end if;
end $$;

-- 3. Lista de avisos: una pendiente que ya terminó se muestra como retirada
create or replace function public.listar_avisos()
returns table (
  id bigint, titulo text, descripcion text, categoria_id bigint, categoria text, color text,
  fecha date, hora time, hora_fin time, lugar text, organizador text, imagen_url text,
  cupo integer, permite_inscripcion boolean, activo boolean, finalizado boolean,
  inscritos integer, inscrito boolean, leido boolean, recordatorio boolean,
  estado text, nota_moderacion text, moderado_en timestamptz,
  campus_id bigint, campus text, campus_ciudad text, campus_direccion text, campus_telefono text,
  gestionable boolean
)
language sql stable security definer set search_path = public
as $$
  select
    a.id, a.titulo, a.descripcion, a.categoria_id,
    coalesce(c.nombre, 'General'), coalesce(c.color, '#0047BB'),
    a.fecha, a.hora, a.hora_fin, a.lugar, a.organizador, a.imagen_url,
    a.cupo, a.permite_inscripcion, a.activo,
    public.esta_finalizado(a.fecha, a.hora_fin),
    (select count(*)::int from public.inscripciones i where i.aviso_id = a.id),
    exists (select 1 from public.inscripciones i where i.aviso_id = a.id and i.usuario_id = auth.uid()),
    exists (select 1 from public.avisos_leidos l where l.aviso_id = a.id and l.usuario_id = auth.uid()),
    exists (select 1 from public.recordatorios r where r.aviso_id = a.id and r.usuario_id = auth.uid()),
    case when a.estado = 'pendiente' and public.esta_finalizado(a.fecha, a.hora_fin)
         then 'retirado' else a.estado end,
    case when a.estado = 'pendiente' and public.esta_finalizado(a.fecha, a.hora_fin)
         then 'Retirada automáticamente: la actividad terminó sin ser aprobada.' else a.nota_moderacion end,
    a.moderado_en,
    a.campus_id, k.nombre, k.ciudad, k.direccion, k.telefono,
    public._gestiona_campus(a.campus_id)
  from public.avisos a
  left join public.categorias c on c.id = a.categoria_id
  left join public.campus k on k.id = a.campus_id
  where auth.uid() is not null
    and public._ve_campus(a.campus_id)
    and ((a.activo = true and a.estado = 'aprobado') or public.es_personal())
  order by a.fecha, a.hora nulls last, a.id;
$$;

-- 4. No se puede aprobar una actividad que ya terminó
create or replace function public.moderar_aviso(p_id bigint, p_accion text, p_nota text default null)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_mod    uuid := public._exigir_moderador();
  v_nota   text := nullif(btrim(coalesce(p_nota, '')), '');
  v_aviso  public.avisos%rowtype;
begin
  if p_accion not in ('aprobar', 'retirar') then
    raise exception 'Acción de moderación no válida';
  end if;
  if p_accion = 'retirar' and (v_nota is null or char_length(v_nota) < 5) then
    raise exception 'Escribe el motivo del retiro (mínimo 5 caracteres)';
  end if;
  if char_length(coalesce(v_nota, '')) > 500 then
    raise exception 'La nota admite máximo 500 caracteres';
  end if;

  select * into v_aviso from public.avisos a where a.id = p_id for update;
  if not found then raise exception 'Aviso no encontrado'; end if;
  if not public._gestiona_campus(v_aviso.campus_id) then
    raise exception 'Esta actividad es de otro campus: la modera el moderador de ese campus';
  end if;
  if p_accion = 'aprobar' and public.esta_finalizado(v_aviso.fecha, v_aviso.hora_fin) then
    raise exception 'La actividad ya terminó: no se puede aprobar';
  end if;

  update public.avisos set
    estado = case p_accion when 'aprobar' then 'aprobado' else 'retirado' end,
    nota_moderacion = v_nota,
    moderado_por = v_mod, moderado_en = now(), actualizado_en = now()
  where id = p_id;

  return case p_accion when 'aprobar' then 'Actividad aprobada y publicada' else 'Actividad retirada' end;
end;
$$;

revoke execute on function public.listar_avisos(), public.moderar_aviso(bigint, text, text) from public, anon;
grant execute on function public.listar_avisos(), public.moderar_aviso(bigint, text, text) to authenticated;
