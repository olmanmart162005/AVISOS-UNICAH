-- =====================================================================
-- ROL MODERADOR: aprueba, corrige o retira publicaciones
--   · Lo que el Administrador crea o edita queda "pendiente": los
--     estudiantes NO lo ven hasta que un Moderador lo aprueba.
--   · El Moderador puede corregir el contenido, aprobar o retirar
--     (retirar exige un motivo, que ve el Administrador).
--   · El Administrador asigna o quita el rol de Moderador desde la app.
--   Visible para estudiantes = activo (no oculta) Y estado = 'aprobado'.
-- =====================================================================

-- 1. Nuevo rol
alter table public.perfiles drop constraint if exists perfiles_rol_valido;
alter table public.perfiles add  constraint perfiles_rol_valido
  check (rol in ('Estudiante', 'Moderador', 'Administrador'));

-- 2. Estado de moderación de cada actividad (las que ya existen quedan aprobadas)
alter table public.avisos add column if not exists estado          text not null default 'aprobado';
alter table public.avisos add column if not exists nota_moderacion text;
alter table public.avisos add column if not exists moderado_por    uuid references public.perfiles(id) on delete set null;
alter table public.avisos add column if not exists moderado_en     timestamptz;

alter table public.avisos drop constraint if exists avisos_estado_valido;
alter table public.avisos add  constraint avisos_estado_valido
  check (estado in ('pendiente', 'aprobado', 'retirado'));
alter table public.avisos drop constraint if exists avisos_nota_largo;
alter table public.avisos add  constraint avisos_nota_largo
  check (nota_moderacion is null or char_length(nota_moderacion) <= 500);

-- 3. Funciones de rol
create or replace function public.es_moderador()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.perfiles p
                  where p.id = auth.uid() and p.rol = 'Moderador');
$$;

-- Administrador o Moderador: ven también lo pendiente, retirado u oculto
create or replace function public.es_personal()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.perfiles p
                  where p.id = auth.uid() and p.rol in ('Administrador', 'Moderador'));
$$;

create or replace function public._exigir_moderador()
returns uuid
language plpgsql stable security definer set search_path = public
as $$
declare v uuid := public._usuario_actual();
begin
  if not public.es_moderador() then
    raise exception 'Solo un moderador puede hacer esta acción';
  end if;
  return v;
end;
$$;

-- 4. Lectura directa de la tabla (Realtime usa esta política)
drop policy if exists "avisos_lectura" on public.avisos;
create policy "avisos_lectura" on public.avisos
  for select to authenticated
  using ((activo = true and estado = 'aprobado') or public.es_personal());

-- 5. Lista de avisos (agrega estado y nota de moderación)
drop function if exists public.listar_avisos();
create function public.listar_avisos()
returns table (
  id bigint, titulo text, descripcion text, categoria_id bigint, categoria text, color text,
  fecha date, hora time, hora_fin time, lugar text, organizador text, imagen_url text,
  cupo integer, permite_inscripcion boolean, activo boolean, finalizado boolean,
  inscritos integer, inscrito boolean, leido boolean, recordatorio boolean,
  estado text, nota_moderacion text, moderado_en timestamptz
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
    a.estado, a.nota_moderacion, a.moderado_en
  from public.avisos a
  left join public.categorias c on c.id = a.categoria_id
  where auth.uid() is not null
    and ((a.activo = true and a.estado = 'aprobado') or public.es_personal())
  order by a.fecha, a.hora nulls last, a.id;
$$;

-- 6. Inscribirse / recordatorios: solo en actividades aprobadas
create or replace function public.inscribirse(p_aviso_id bigint)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  v_usuario   uuid := public._usuario_actual();
  v_aviso     public.avisos%rowtype;
  v_inscritos integer;
begin
  select * into v_aviso from public.avisos a
   where a.id = p_aviso_id and a.activo = true and a.estado = 'aprobado'
   for update;

  if not found then raise exception 'Aviso no encontrado'; end if;
  if not v_aviso.permite_inscripcion then raise exception 'Este aviso no permite inscripción'; end if;
  if public.esta_finalizado(v_aviso.fecha, v_aviso.hora_fin) then raise exception 'La actividad ya finalizó'; end if;

  select count(*) into v_inscritos from public.inscripciones i where i.aviso_id = p_aviso_id;

  if exists (select 1 from public.inscripciones i
              where i.usuario_id = v_usuario and i.aviso_id = p_aviso_id) then
    return json_build_object('ok', true, 'inscritos', v_inscritos, 'mensaje', 'Ya estabas inscrito');
  end if;

  if v_aviso.cupo is not null and v_inscritos >= v_aviso.cupo then
    raise exception 'Cupo lleno';
  end if;

  insert into public.inscripciones (usuario_id, aviso_id) values (v_usuario, p_aviso_id);
  return json_build_object('ok', true, 'inscritos', v_inscritos + 1, 'mensaje', 'Inscripción realizada');
end;
$$;

create or replace function public.alternar_recordatorio(p_aviso_id bigint)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  v_usuario uuid := public._usuario_actual();
  v_aviso   public.avisos%rowtype;
begin
  -- Quitar siempre se permite
  delete from public.recordatorios r where r.usuario_id = v_usuario and r.aviso_id = p_aviso_id;
  if found then return false; end if;

  select * into v_aviso from public.avisos a
   where a.id = p_aviso_id and a.activo and a.estado = 'aprobado';
  if not found then raise exception 'Aviso no encontrado'; end if;
  if public.esta_finalizado(v_aviso.fecha, v_aviso.hora_fin) then
    raise exception 'La actividad ya finalizó';
  end if;

  insert into public.recordatorios (usuario_id, aviso_id) values (v_usuario, p_aviso_id);
  return true;
end;
$$;

create or replace function public.mis_recordatorios()
returns table (aviso_id bigint, titulo text, fecha date, hora time, lugar text,
               categoria text, color text, cuando text, motivo text)
language sql stable security definer set search_path = public
as $$
  select a.id, a.titulo, a.fecha, a.hora, a.lugar,
         coalesce(c.nombre, 'General'), coalesce(c.color, '#0047BB'),
         case when a.fecha = public.hoy_hn() then 'Hoy' else 'Mañana' end,
         case when exists (select 1 from public.inscripciones i
                            where i.aviso_id = a.id and i.usuario_id = auth.uid())
              then 'Inscrito' else 'Recordatorio' end
  from public.avisos a
  left join public.categorias c on c.id = a.categoria_id
  where auth.uid() is not null
    and a.activo = true and a.estado = 'aprobado'
    and a.fecha between public.hoy_hn() and public.hoy_hn() + 1
    and not public.esta_finalizado(a.fecha, a.hora_fin)
    and (exists (select 1 from public.inscripciones i where i.aviso_id = a.id and i.usuario_id = auth.uid())
      or exists (select 1 from public.recordatorios r where r.aviso_id = a.id and r.usuario_id = auth.uid()))
  order by a.fecha, a.hora nulls last;
$$;

-- 7. Crear / editar actividad
--    · Administrador: crea o edita → queda PENDIENTE de moderación.
--    · Moderador: solo corrige actividades existentes (el estado no cambia).
create or replace function public.guardar_aviso(
  p_id bigint, p_titulo text, p_descripcion text, p_categoria_id bigint,
  p_fecha date, p_hora time, p_hora_fin time, p_lugar text, p_organizador text,
  p_imagen_url text, p_cupo integer, p_permite_inscripcion boolean
)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_usuario   uuid := public._usuario_actual();
  v_es_admin  boolean := public.es_admin();
  v_es_mod    boolean := public.es_moderador();
  v_id        bigint;
  v_inscritos integer;
  v_fecha_ant date;
  v_regla     text;
begin
  if not (v_es_admin or v_es_mod) then
    raise exception 'Solo un administrador o moderador puede hacer esta acción';
  end if;
  if p_id is null and not v_es_admin then
    raise exception 'Solo un administrador puede crear actividades';
  end if;

  if p_fecha is null then raise exception 'La fecha es obligatoria'; end if;
  if p_categoria_id is not null and not exists (select 1 from public.categorias where id = p_categoria_id) then
    raise exception 'Categoría no válida';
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
    insert into public.avisos (titulo, descripcion, categoria_id, fecha, hora, hora_fin, lugar,
                               organizador, imagen_url, cupo, permite_inscripcion, activo, creado_por, estado)
    values (btrim(p_titulo), btrim(p_descripcion), p_categoria_id, p_fecha, p_hora, p_hora_fin,
            nullif(btrim(p_lugar), ''), nullif(btrim(p_organizador), ''), nullif(btrim(p_imagen_url), ''),
            p_cupo, coalesce(p_permite_inscripcion, false), true, v_usuario, 'pendiente')
    returning id into v_id;
    return v_id;
  end if;

  select a.fecha into v_fecha_ant from public.avisos a where a.id = p_id for update;
  if not found then raise exception 'Aviso no encontrado'; end if;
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

-- 8. Aprobar o retirar (solo Moderador). Retirar exige motivo.
create or replace function public.moderar_aviso(p_id bigint, p_accion text, p_nota text default null)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_mod  uuid := public._exigir_moderador();
  v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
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

  update public.avisos set
    estado = case p_accion when 'aprobar' then 'aprobado' else 'retirado' end,
    nota_moderacion = v_nota,
    moderado_por = v_mod, moderado_en = now(), actualizado_en = now()
  where id = p_id;
  if not found then raise exception 'Aviso no encontrado'; end if;

  return case p_accion when 'aprobar' then 'Actividad aprobada y publicada' else 'Actividad retirada' end;
end;
$$;

-- 9. Inscritos: también los puede ver el Moderador
create or replace function public.inscritos_aviso(p_id bigint)
returns table (nombre text, cuenta text, correo text, inscrito_en timestamptz)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.es_personal() then
    raise exception 'Solo un administrador o moderador puede hacer esta acción';
  end if;
  return query
    select p.nombre, p.cuenta, p.correo, i.creado_en
    from public.inscripciones i join public.perfiles p on p.id = i.usuario_id
    where i.aviso_id = p_id
    order by i.creado_en;
end;
$$;

-- 10. Usuarios y roles (solo Administrador)
drop function if exists public.listar_usuarios();
create function public.listar_usuarios()
returns table (id uuid, cuenta text, nombre text, correo text, rol text, foto_url text, creado_en timestamptz)
language plpgsql stable security definer set search_path = public
as $$
begin
  perform public._exigir_admin();
  return query
    select p.id, p.cuenta, p.nombre, p.correo, p.rol, p.foto_url, p.creado_en
    from public.perfiles p
    order by case p.rol when 'Administrador' then 0 when 'Moderador' then 1 else 2 end, p.nombre;
end;
$$;

-- Solo se alterna entre Estudiante y Moderador; nadie se vuelve admin desde la app
create or replace function public.cambiar_rol(p_usuario uuid, p_rol text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_admin uuid := public._exigir_admin();
  v_actual text;
begin
  if p_rol not in ('Estudiante', 'Moderador') then
    raise exception 'Rol no válido';
  end if;
  if p_usuario = v_admin then
    raise exception 'No puedes cambiar tu propio rol';
  end if;
  select rol into v_actual from public.perfiles where id = p_usuario for update;
  if not found then raise exception 'Usuario no encontrado'; end if;
  if v_actual = 'Administrador' then
    raise exception 'No se puede cambiar el rol de un administrador';
  end if;
  update public.perfiles set rol = p_rol where id = p_usuario;
end;
$$;

-- 11. Permisos
revoke execute on function public.es_moderador(), public.es_personal(), public._exigir_moderador(),
  public.moderar_aviso(bigint, text, text), public.listar_usuarios(), public.cambiar_rol(uuid, text),
  public.listar_avisos()
  from public, anon;
grant execute on function public.es_moderador(), public.es_personal(),
  public.moderar_aviso(bigint, text, text), public.listar_usuarios(), public.cambiar_rol(uuid, text),
  public.listar_avisos()
  to authenticated;
grant execute on function public.es_personal() to service_role;
-- (_exigir_moderador queda sin permiso para el frontend: solo uso interno)

-- 12. Imágenes de actividades: el Moderador también puede subir/cambiar
--     (al corregir una publicación). Borrar sigue siendo solo del Administrador.
drop policy if exists "avisos_admin_leer"    on storage.objects;
drop policy if exists "avisos_admin_subir"   on storage.objects;
drop policy if exists "avisos_admin_cambiar" on storage.objects;
create policy "avisos_admin_leer" on storage.objects for select to authenticated
  using (bucket_id = 'avisos' and public.es_personal());
create policy "avisos_admin_subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'avisos' and public.es_personal());
create policy "avisos_admin_cambiar" on storage.objects for update to authenticated
  using (bucket_id = 'avisos' and public.es_personal());

-- 13. Usuario de prueba:  moderador@kofe.test / Mod#2026
select public._crear_usuario_prueba('moderador@kofe.test', 'Mod#2026', null, 'Moderación KOFE', 'Moderador');
