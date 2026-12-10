-- =====================================================================
-- CAMPUS: cada actividad indica en qué campus de la UNICAH se realiza
--   · Tabla campus (nombre, ciudad, dirección, teléfono), lectura pública.
--   · avisos.campus_id (opcional en la base; el formulario lo pide).
--   · listar_avisos y guardar_aviso incluyen el campus.
-- =====================================================================

-- 1. Tabla de campus
create table if not exists public.campus (
  id        bigint generated always as identity primary key,
  nombre    text    not null unique,
  ciudad    text    not null,
  direccion text,
  telefono  text,
  orden     integer not null default 100,
  activo    boolean not null default true
);

alter table public.campus enable row level security;
revoke all on public.campus from anon, authenticated;
grant select on public.campus to anon, authenticated;
grant select on public.campus to service_role;
drop policy if exists "campus_lectura_publica" on public.campus;
create policy "campus_lectura_publica" on public.campus
  for select to anon, authenticated using (true);

insert into public.campus (nombre, ciudad, direccion, telefono, orden) values
  ('Sagrado Corazón de Jesús', 'Tegucigalpa',          'Calle Los Alcaldes',                                          '9500-0132', 1),
  ('San José',                 'Tegucigalpa',          'Calle El Seminario No. 1501, Barrio Casamata',                null,        2),
  ('San Pedro y San Pablo',    'San Pedro Sula',       'Col. Zerón, 12 calle, 21 avenida',                            '9500-0229', 3),
  ('Jesús Sacramentado',       'Siguatepeque',         'Bo. San Francisco, final del Blvd. Francisco Morazán',        '9800-0246', 4),
  ('San Jorge',                'Olanchito',            null,                                                          '9500-0275', 5),
  ('San Isidro',               'La Ceiba',             'Res. Las Colinas, avenida Vista Azul, calle principal',       '9500-0346', 6),
  ('Santa Rosa de Lima',       'Santa Rosa de Copán',  'Bo. El Carmen, antes del Instituto Álvaro Contreras',         '9800-7670', 7),
  ('Santa Clara',              'Juticalpa',            'Aldea La Concepción',                                         '9500-0159', 8),
  ('Espiritual El Tabor',      'Valle de Ángeles',     'Las Tres Rosas',                                              '9500-0160', 9),
  ('Santiago Apóstol',         'Danlí',                'Col. El Zarzal, salida a Tegucigalpa',                        '9500-0038', 10),
  ('San Juan Bautista',        'Trujillo',             'Bo. Buenos Aires, calle Escuela Naciones Unidas',             '9500-0291', 11),
  ('Dios Espíritu Santo',      'Choluteca',            'Res. Los Llanos, salida a Yusguare',                          '9500-0180', 12)
on conflict (nombre) do update set
  ciudad = excluded.ciudad, direccion = excluded.direccion,
  telefono = excluded.telefono, orden = excluded.orden;

-- 2. Campus de cada actividad
alter table public.avisos add column if not exists campus_id bigint references public.campus(id) on delete set null;
create index if not exists idx_avisos_campus on public.avisos (campus_id);

-- Las actividades de prueba que ya existían son del campus de Tegucigalpa
update public.avisos
   set campus_id = (select id from public.campus where nombre = 'Sagrado Corazón de Jesús')
 where campus_id is null;

-- 3. Lista de avisos con el campus
drop function if exists public.listar_avisos();
create function public.listar_avisos()
returns table (
  id bigint, titulo text, descripcion text, categoria_id bigint, categoria text, color text,
  fecha date, hora time, hora_fin time, lugar text, organizador text, imagen_url text,
  cupo integer, permite_inscripcion boolean, activo boolean, finalizado boolean,
  inscritos integer, inscrito boolean, leido boolean, recordatorio boolean,
  estado text, nota_moderacion text, moderado_en timestamptz,
  campus_id bigint, campus text, campus_ciudad text, campus_direccion text, campus_telefono text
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
    a.campus_id, k.nombre, k.ciudad, k.direccion, k.telefono
  from public.avisos a
  left join public.categorias c on c.id = a.categoria_id
  left join public.campus k on k.id = a.campus_id
  where auth.uid() is not null
    and ((a.activo = true and a.estado = 'aprobado') or public.es_personal())
  order by a.fecha, a.hora nulls last, a.id;
$$;

-- 4. Crear / editar actividad con campus (se reemplaza la versión sin campus)
drop function if exists public.guardar_aviso(bigint, text, text, bigint, date, time, time, text, text, text, integer, boolean);
drop function if exists public.guardar_aviso(bigint, text, text, bigint, bigint, date, time, time, text, text, text, integer, boolean);
create function public.guardar_aviso(
  p_id bigint, p_titulo text, p_descripcion text, p_categoria_id bigint, p_campus_id bigint,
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

-- 5. Permisos
revoke execute on function public.listar_avisos(),
  public.guardar_aviso(bigint, text, text, bigint, bigint, date, time, time, text, text, text, integer, boolean)
  from public, anon;
grant execute on function public.listar_avisos(),
  public.guardar_aviso(bigint, text, text, bigint, bigint, date, time, time, text, text, text, integer, boolean)
  to authenticated;
