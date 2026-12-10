-- =====================================================================
-- ADMINISTRADOR Y MODERADOR POR CAMPUS
--   · Un Administrador o Moderador CON campus solo maneja las
--     actividades de su campus: crea, edita, oculta, elimina, aprueba,
--     retira y ve inscritos únicamente ahí. Ve también los avisos
--     generales ("Todos los campus"), pero no los puede tocar.
--   · Un Administrador o Moderador SIN campus es GENERAL: maneja todos
--     los campus y los avisos generales (admin@kofe.test, moderador@kofe.test).
--   · El Administrador de campus solo ve y cambia el rol de los usuarios
--     de su campus.
--   · El personal no puede cambiar su propio campus desde la app.
--   · Datos de prueba: un Administrador y un Moderador para cada campus.
-- =====================================================================

-- 1. ¿El usuario de la sesión puede ADMINISTRAR o MODERAR una actividad
--    de ese campus? (personal general: todo; personal de campus: solo el suyo)
create or replace function public._gestiona_campus(p_campus bigint)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.es_personal()
     and (public.mi_campus() is null or coalesce(p_campus = public.mi_campus(), false));
$$;

-- ¿Puede VER una actividad de ese campus? (su campus + avisos generales;
-- quien no tiene campus ve todos)
create or replace function public._ve_campus(p_campus bigint)
returns boolean
language sql stable security definer set search_path = public
as $$
  select p_campus is null
      or public.mi_campus() is null
      or p_campus = public.mi_campus();
$$;

-- 2. Lectura directa de la tabla (Realtime)
drop policy if exists "avisos_lectura" on public.avisos;
create policy "avisos_lectura" on public.avisos
  for select to authenticated
  using (public._ve_campus(campus_id)
         and ((activo = true and estado = 'aprobado') or public.es_personal()));

-- 3. Lista de avisos: agrega "gestionable" (si el usuario la puede administrar/moderar)
drop function if exists public.listar_avisos();
create function public.listar_avisos()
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
    a.estado, a.nota_moderacion, a.moderado_en,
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

-- 4. Crear / editar actividad: el personal de campus solo en su campus
create or replace function public.guardar_aviso(
  p_id bigint, p_titulo text, p_descripcion text, p_categoria_id bigint, p_campus_id bigint,
  p_fecha date, p_hora time, p_hora_fin time, p_lugar text, p_organizador text,
  p_imagen_url text, p_cupo integer, p_permite_inscripcion boolean
)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_usuario    uuid := public._usuario_actual();
  v_es_admin   boolean := public.es_admin();
  v_es_mod     boolean := public.es_moderador();
  v_mi_campus  bigint := public.mi_campus();
  v_id         bigint;
  v_inscritos  integer;
  v_fecha_ant  date;
  v_campus_ant bigint;
  v_regla      text;
begin
  if not (v_es_admin or v_es_mod) then
    raise exception 'Solo un administrador o moderador puede hacer esta acción';
  end if;
  if p_id is null and not v_es_admin then
    raise exception 'Solo un administrador puede crear actividades';
  end if;
  if v_mi_campus is not null and p_campus_id is distinct from v_mi_campus then
    raise exception 'Solo puedes publicar actividades de tu campus';
  end if;

  if p_fecha is null then raise exception 'La fecha es obligatoria'; end if;
  if p_categoria_id is not null and not exists (select 1 from public.categorias where id = p_categoria_id) then
    raise exception 'Categoría no válida';
  end if;
  if p_campus_id is not null and not exists (select 1 from public.campus where id = p_campus_id and activo) then
    raise exception 'Campus no válido';
  end if;
  if p_hora_fin is not null and p_hora is null then
    raise exception 'Indica la hora de inicio si pones hora de fin';
  end if;
  if not coalesce(p_permite_inscripcion, false) and p_cupo is not null then
    raise exception 'El cupo solo aplica si la actividad permite inscripción';
  end if;

  if p_id is null then
    if p_fecha < public.hoy_hn() then
      raise exception 'La fecha no puede ser anterior a hoy';
    end if;
    insert into public.avisos (titulo, descripcion, categoria_id, campus_id, fecha, hora, hora_fin, lugar,
                               organizador, imagen_url, cupo, permite_inscripcion, activo, creado_por, estado)
    values (btrim(p_titulo), btrim(p_descripcion), p_categoria_id, p_campus_id, p_fecha, p_hora, p_hora_fin,
            nullif(btrim(p_lugar), ''), nullif(btrim(p_organizador), ''), nullif(btrim(p_imagen_url), ''),
            p_cupo, coalesce(p_permite_inscripcion, false), true, v_usuario, 'pendiente')
    returning id into v_id;
    return v_id;
  end if;

  select a.fecha, a.campus_id into v_fecha_ant, v_campus_ant from public.avisos a where a.id = p_id for update;
  if not found then raise exception 'Aviso no encontrado'; end if;
  if not public._gestiona_campus(v_campus_ant) then
    raise exception 'Esta actividad es de otro campus';
  end if;
  if p_fecha <> v_fecha_ant and p_fecha < public.hoy_hn() then
    raise exception 'La fecha no puede ser anterior a hoy';
  end if;

  select count(*) into v_inscritos from public.inscripciones i where i.aviso_id = p_id;
  if p_cupo is not null and p_cupo < v_inscritos then
    raise exception 'El cupo no puede ser menor que los % inscritos actuales', v_inscritos;
  end if;
  if not coalesce(p_permite_inscripcion, false) and v_inscritos > 0 then
    raise exception 'No se puede quitar la inscripción: ya hay % inscritos', v_inscritos;
  end if;

  update public.avisos set
    titulo = btrim(p_titulo), descripcion = btrim(p_descripcion), categoria_id = p_categoria_id,
    campus_id = p_campus_id,
    fecha = p_fecha, hora = p_hora, hora_fin = p_hora_fin,
    lugar = nullif(btrim(p_lugar), ''), organizador = nullif(btrim(p_organizador), ''),
    imagen_url = nullif(btrim(p_imagen_url), ''), cupo = p_cupo,
    permite_inscripcion = coalesce(p_permite_inscripcion, false), actualizado_en = now(),
    -- Cambios del administrador vuelven a revisión; las correcciones del moderador no
    estado          = case when v_es_admin then 'pendiente' else estado end,
    nota_moderacion = case when v_es_admin then null else nota_moderacion end,
    moderado_por    = case when v_es_mod then v_usuario else moderado_por end,
    moderado_en     = case when v_es_mod then now() else moderado_en end
  where id = p_id;
  return p_id;
exception
  when unique_violation then raise exception 'Ya existe una actividad con ese título';
  when check_violation  then
    get stacked diagnostics v_regla = constraint_name;
    raise exception '%', case v_regla
      when 'avisos_titulo_largo'      then 'El título debe tener entre 5 y 120 caracteres'
      when 'avisos_descripcion_largo' then 'La descripción debe tener entre 10 y 2000 caracteres'
      when 'avisos_lugar_largo'       then 'El lugar admite máximo 150 caracteres'
      when 'avisos_organizador_largo' then 'El organizador admite máximo 120 caracteres'
      when 'avisos_cupo_rango'        then 'El cupo debe estar entre 1 y 5000'
      when 'avisos_horas_orden'       then 'La hora de fin debe ser posterior a la hora de inicio'
      when 'avisos_imagen_valida'     then 'La imagen no es válida'
      else 'Datos no válidos' end;
end;
$$;

-- 5. Ocultar / publicar y eliminar: solo actividades de su campus
create or replace function public.cambiar_estado_aviso(p_id bigint, p_activo boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_campus bigint;
begin
  perform public._exigir_admin();
  select a.campus_id into v_campus from public.avisos a where a.id = p_id;
  if not found then raise exception 'Aviso no encontrado'; end if;
  if not public._gestiona_campus(v_campus) then raise exception 'Esta actividad es de otro campus'; end if;
  update public.avisos set activo = coalesce(p_activo, false), actualizado_en = now() where id = p_id;
end;
$$;

create or replace function public.eliminar_aviso(p_id bigint)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_campus bigint;
begin
  perform public._exigir_admin();
  select a.campus_id into v_campus from public.avisos a where a.id = p_id;
  if not found then raise exception 'Aviso no encontrado'; end if;
  if not public._gestiona_campus(v_campus) then raise exception 'Esta actividad es de otro campus'; end if;
  delete from public.avisos where id = p_id;
end;
$$;

-- 6. Aprobar o retirar: el Moderador de campus solo en su campus
create or replace function public.moderar_aviso(p_id bigint, p_accion text, p_nota text default null)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_mod    uuid := public._exigir_moderador();
  v_nota   text := nullif(btrim(coalesce(p_nota, '')), '');
  v_campus bigint;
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

  select a.campus_id into v_campus from public.avisos a where a.id = p_id for update;
  if not found then raise exception 'Aviso no encontrado'; end if;
  if not public._gestiona_campus(v_campus) then
    raise exception 'Esta actividad es de otro campus: la modera el moderador de ese campus';
  end if;

  update public.avisos set
    estado = case p_accion when 'aprobar' then 'aprobado' else 'retirado' end,
    nota_moderacion = v_nota,
    moderado_por = v_mod, moderado_en = now(), actualizado_en = now()
  where id = p_id;

  return case p_accion when 'aprobar' then 'Actividad aprobada y publicada' else 'Actividad retirada' end;
end;
$$;

-- 7. Inscritos: solo de actividades de su campus
create or replace function public.inscritos_aviso(p_id bigint)
returns table (nombre text, cuenta text, correo text, inscrito_en timestamptz)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.es_personal() then
    raise exception 'Solo un administrador o moderador puede hacer esta acción';
  end if;
  if not exists (select 1 from public.avisos a where a.id = p_id and public._gestiona_campus(a.campus_id)) then
    raise exception 'Esta actividad es de otro campus';
  end if;
  return query
    select p.nombre, p.cuenta, p.correo, i.creado_en
    from public.inscripciones i join public.perfiles p on p.id = i.usuario_id
    where i.aviso_id = p_id
    order by i.creado_en;
end;
$$;

-- 8. Usuarios y roles: el Administrador de campus solo ve y cambia los de su campus
create or replace function public.listar_usuarios()
returns table (id uuid, cuenta text, nombre text, correo text, rol text, foto_url text, creado_en timestamptz,
               campus_id bigint, campus text, campus_ciudad text)
language plpgsql stable security definer set search_path = public
as $$
declare v_mi_campus bigint;
begin
  perform public._exigir_admin();
  v_mi_campus := public.mi_campus();
  return query
    select p.id, p.cuenta, p.nombre, p.correo, p.rol, p.foto_url, p.creado_en,
           p.campus_id, k.nombre, k.ciudad
    from public.perfiles p
    left join public.campus k on k.id = p.campus_id
    where v_mi_campus is null or p.campus_id = v_mi_campus
    order by case p.rol when 'Administrador' then 0 when 'Moderador' then 1 else 2 end,
             k.orden nulls first, p.nombre;
end;
$$;

create or replace function public.cambiar_rol(p_usuario uuid, p_rol text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_admin     uuid := public._exigir_admin();
  v_mi_campus bigint := public.mi_campus();
  v_actual    text;
  v_campus    bigint;
begin
  if p_rol not in ('Estudiante', 'Moderador') then
    raise exception 'Rol no válido';
  end if;
  if p_usuario = v_admin then
    raise exception 'No puedes cambiar tu propio rol';
  end if;
  select rol, campus_id into v_actual, v_campus from public.perfiles where id = p_usuario for update;
  if not found then raise exception 'Usuario no encontrado'; end if;
  if v_actual = 'Administrador' then
    raise exception 'No se puede cambiar el rol de un administrador';
  end if;
  if v_mi_campus is not null and v_campus is distinct from v_mi_campus then
    raise exception 'Solo puedes cambiar el rol de usuarios de tu campus';
  end if;
  update public.perfiles set rol = p_rol where id = p_usuario;
end;
$$;

-- 9. El personal no cambia su propio campus (definiría qué puede administrar)
create or replace function public.cambiar_mi_campus(p_campus_id bigint)
returns void
language plpgsql security definer set search_path = public
as $$
declare v uuid := public._usuario_actual();
begin
  if public.es_personal() then
    raise exception 'El campus del personal lo asigna la administración general';
  end if;
  if p_campus_id is null or not exists (select 1 from public.campus k where k.id = p_campus_id and k.activo) then
    raise exception 'Campus no válido';
  end if;
  update public.perfiles set campus_id = p_campus_id where id = v;
end;
$$;

-- 10. Permisos
revoke execute on function public._gestiona_campus(bigint), public.listar_avisos() from public, anon;
grant execute on function public._gestiona_campus(bigint), public.listar_avisos() to authenticated;
grant execute on function public.mi_campus(), public.es_personal(), public._gestiona_campus(bigint) to service_role;

-- 11. Datos de prueba: un Administrador y un Moderador por campus
--     admin.<campus>@kofe.test / Admin#2026     mod.<campus>@kofe.test / Mod#2026
do $$
declare r record;
begin
  for r in
    select s.slug, s.campus, k.id as campus_id
    from (values
      ('sagrado',      'Sagrado Corazón de Jesús'),
      ('sanjose',      'San José'),
      ('sps',          'San Pedro y San Pablo'),
      ('siguatepeque', 'Jesús Sacramentado'),
      ('olanchito',    'San Jorge'),
      ('ceiba',        'San Isidro'),
      ('santarosa',    'Santa Rosa de Lima'),
      ('juticalpa',    'Santa Clara'),
      ('tabor',        'Espiritual El Tabor'),
      ('danli',        'Santiago Apóstol'),
      ('trujillo',     'San Juan Bautista'),
      ('choluteca',    'Dios Espíritu Santo')
    ) as s(slug, campus)
    join public.campus k on k.nombre = s.campus
  loop
    perform public._crear_usuario_prueba('admin.' || r.slug || '@kofe.test', 'Admin#2026', null,
                                         'Administración ' || r.campus, 'Administrador');
    perform public._crear_usuario_prueba('mod.' || r.slug || '@kofe.test', 'Mod#2026', null,
                                         'Moderación ' || r.campus, 'Moderador');
    update public.perfiles set campus_id = r.campus_id
     where correo in ('admin.' || r.slug || '@kofe.test', 'mod.' || r.slug || '@kofe.test');
  end loop;
end $$;

-- Las cuentas generales quedan sin campus (manejan todos los campus)
update public.perfiles set campus_id = null where correo in ('admin@kofe.test', 'moderador@kofe.test');
