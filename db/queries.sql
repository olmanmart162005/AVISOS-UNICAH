-- =====================================================================
--  AVISOS UNICAH · Prototipo académico · Proyecto KOFE
--  Gestión de Proyectos Informáticos — UNICAH
--
--  Cómo usar: Supabase → SQL Editor → pegar TODO este archivo → Run.
--  El script se puede ejecutar varias veces sin errores (es idempotente).
--  Cada vez que se ejecuta, las fechas de los avisos de prueba se
--  vuelven a calcular a partir de HOY (hora de Honduras).
--
--  NOTA DE SEGURIDAD (para el informe):
--  El inicio de sesión con una tabla propia de usuarios es SOLO para el
--  prototipo. En producción se usaría la autenticación institucional
--  (SSO de la UNICAH / Supabase Auth) y las funciones tomarían el usuario
--  del token de sesión (auth.uid()) en lugar de recibir p_usuario_id
--  desde el navegador.
-- =====================================================================


-- =====================================================================
-- 1. EXTENSIÓN pgcrypto (crypt() y gen_salt() para encriptar contraseñas)
--    En Supabase las extensiones viven en el esquema "extensions".
-- =====================================================================
create extension if not exists pgcrypto with schema extensions;


-- =====================================================================
-- 2. FUNCIÓN AUXILIAR: fecha de "hoy" en hora de Honduras (UTC-6)
--    El servidor de Supabase trabaja en UTC; sin esto, después de las
--    6:00 p.m. en Honduras el servidor ya pensaría que es "mañana".
-- =====================================================================
create or replace function public.hoy_hn()
returns date
language sql
stable
as $$
  select (now() at time zone 'America/Tegucigalpa')::date;
$$;


-- =====================================================================
-- 3. TABLAS
-- =====================================================================

-- 3.1 Usuarios del prototipo (la contraseña se guarda encriptada con bcrypt)
create table if not exists public.usuarios (
  id            bigint generated always as identity primary key,
  cuenta        text        not null unique,          -- número de cuenta
  nombre        text        not null,
  rol           text        not null default 'Estudiante',
  password_hash text        not null,                 -- crypt(password, gen_salt('bf'))
  creado_en     timestamptz not null default now()
);

-- 3.2 Categorías de avisos (con color para la interfaz)
create table if not exists public.categorias (
  id     bigint generated always as identity primary key,
  nombre text not null unique,
  color  text not null default '#0047BB'
);

-- 3.3 Avisos / actividades
--     cupo = null  → sin límite de cupo
--     titulo es único para poder actualizar los datos de prueba al re-ejecutar
create table if not exists public.avisos (
  id                  bigint generated always as identity primary key,
  titulo              text        not null unique,
  descripcion         text        not null default '',
  categoria_id        bigint      references public.categorias(id) on delete set null,
  fecha               date        not null,
  hora                time,
  lugar               text,
  organizador         text,
  imagen_url          text,
  cupo                integer     check (cupo is null or cupo > 0),
  permite_inscripcion boolean     not null default false,
  activo              boolean     not null default true,
  creado_en           timestamptz not null default now()
);

-- 3.4 Inscripciones (un usuario solo se puede inscribir una vez por aviso)
create table if not exists public.inscripciones (
  id         bigint generated always as identity primary key,
  usuario_id bigint      not null references public.usuarios(id) on delete cascade,
  aviso_id   bigint      not null references public.avisos(id)   on delete cascade,
  creado_en  timestamptz not null default now(),
  unique (usuario_id, aviso_id)
);

-- 3.5 Avisos leídos por cada usuario
create table if not exists public.avisos_leidos (
  usuario_id bigint      not null references public.usuarios(id) on delete cascade,
  aviso_id   bigint      not null references public.avisos(id)   on delete cascade,
  leido_en   timestamptz not null default now(),
  primary key (usuario_id, aviso_id)
);

-- 3.6 Recordatorios activados por el usuario
create table if not exists public.recordatorios (
  id         bigint generated always as identity primary key,
  usuario_id bigint      not null references public.usuarios(id) on delete cascade,
  aviso_id   bigint      not null references public.avisos(id)   on delete cascade,
  creado_en  timestamptz not null default now(),
  unique (usuario_id, aviso_id)
);

-- Índices para acelerar los conteos y búsquedas por aviso / fecha
create index if not exists idx_inscripciones_aviso on public.inscripciones (aviso_id);
create index if not exists idx_recordatorios_aviso on public.recordatorios (aviso_id);
create index if not exists idx_avisos_fecha        on public.avisos (fecha);


-- =====================================================================
-- 4. SEGURIDAD: ROW LEVEL SECURITY (RLS)
--    - Todas las tablas tienen RLS activado.
--    - Solo "categorias" y los "avisos" activos se pueden leer con la
--      clave pública (rol anon).
--    - "usuarios" NO se puede leer desde el frontend (no se exponen los
--      password_hash). Inscripciones, leídos y recordatorios solo se
--      manejan a través de las funciones RPC de la sección 5.
-- =====================================================================
alter table public.usuarios      enable row level security;
alter table public.categorias    enable row level security;
alter table public.avisos        enable row level security;
alter table public.inscripciones enable row level security;
alter table public.avisos_leidos enable row level security;
alter table public.recordatorios enable row level security;

-- Quitar cualquier permiso directo sobre las tablas privadas
revoke all on public.usuarios      from anon, authenticated;
revoke all on public.inscripciones from anon, authenticated;
revoke all on public.avisos_leidos from anon, authenticated;
revoke all on public.recordatorios from anon, authenticated;

-- Categorías y avisos: solo lectura
revoke all    on public.categorias, public.avisos from anon, authenticated;
grant  select on public.categorias, public.avisos to   anon, authenticated;

drop policy if exists "categorias_lectura_publica" on public.categorias;
create policy "categorias_lectura_publica"
  on public.categorias
  for select
  to anon, authenticated
  using (true);

drop policy if exists "avisos_activos_lectura_publica" on public.avisos;
create policy "avisos_activos_lectura_publica"
  on public.avisos
  for select
  to anon, authenticated
  using (activo = true);

-- (No se crean políticas para usuarios, inscripciones, avisos_leidos ni
--  recordatorios: con RLS activo y sin políticas, el acceso directo queda
--  bloqueado.)


-- =====================================================================
-- 5. FUNCIONES RPC (security definer)
--    Se ejecutan con los permisos del dueño (postgres), por eso pueden
--    leer las tablas protegidas, pero SOLO devuelven lo necesario.
--    Se eliminan antes de crearlas para poder cambiar su firma sin error.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 5.0 Auxiliar interna: valida que el usuario exista (no se expone)
-- ---------------------------------------------------------------------
create or replace function public._validar_usuario(p_usuario_id bigint)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if p_usuario_id is null
     or not exists (select 1 from public.usuarios u where u.id = p_usuario_id) then
    raise exception 'Usuario no válido';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 5.1 iniciar_sesion: valida número de cuenta y contraseña con crypt()
-- ---------------------------------------------------------------------
drop function if exists public.iniciar_sesion(text, text);
create function public.iniciar_sesion(p_cuenta text, p_password text)
returns table (id bigint, cuenta text, nombre text, rol text)
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if coalesce(trim(p_cuenta), '') = '' or coalesce(p_password, '') = '' then
    raise exception 'Credenciales incorrectas';
  end if;

  return query
    select u.id, u.cuenta, u.nombre, u.rol
    from public.usuarios u
    where u.cuenta = trim(p_cuenta)
      and u.password_hash = crypt(p_password, u.password_hash);

  if not found then
    raise exception 'Credenciales incorrectas';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 5.2 listar_avisos: avisos activos + categoría, color, inscritos y el
--     estado del usuario (inscrito, leído, recordatorio)
-- ---------------------------------------------------------------------
drop function if exists public.listar_avisos(bigint);
create function public.listar_avisos(p_usuario_id bigint)
returns table (
  id                  bigint,
  titulo              text,
  descripcion         text,
  categoria_id        bigint,
  categoria           text,
  color               text,
  fecha               date,
  hora                time,
  lugar               text,
  organizador         text,
  imagen_url          text,
  cupo                integer,
  permite_inscripcion boolean,
  inscritos           integer,
  inscrito            boolean,
  leido               boolean,
  recordatorio        boolean
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select
    a.id,
    a.titulo,
    a.descripcion,
    a.categoria_id,
    coalesce(c.nombre, 'General')  as categoria,
    coalesce(c.color, '#0047BB')   as color,
    a.fecha,
    a.hora,
    a.lugar,
    a.organizador,
    a.imagen_url,
    a.cupo,
    a.permite_inscripcion,
    (select count(*)::int from public.inscripciones i where i.aviso_id = a.id) as inscritos,
    exists (select 1 from public.inscripciones i
             where i.aviso_id = a.id and i.usuario_id = p_usuario_id)     as inscrito,
    exists (select 1 from public.avisos_leidos l
             where l.aviso_id = a.id and l.usuario_id = p_usuario_id)     as leido,
    exists (select 1 from public.recordatorios r
             where r.aviso_id = a.id and r.usuario_id = p_usuario_id)     as recordatorio
  from public.avisos a
  left join public.categorias c on c.id = a.categoria_id
  where a.activo = true
  order by a.fecha, a.hora nulls last, a.id;
$$;

-- ---------------------------------------------------------------------
-- 5.3 inscribirse: con CONTROL DE CUPO
--     "select ... for update" bloquea la fila del aviso mientras dura la
--     transacción. Si dos estudiantes se inscriben al mismo tiempo, el
--     segundo espera a que el primero termine y luego cuenta de nuevo,
--     así nunca se supera el cupo.
-- ---------------------------------------------------------------------
drop function if exists public.inscribirse(bigint, bigint);
create function public.inscribirse(p_usuario_id bigint, p_aviso_id bigint)
returns json
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_aviso     public.avisos%rowtype;
  v_inscritos integer;
begin
  perform public._validar_usuario(p_usuario_id);

  -- Bloqueo de la fila del aviso (control de concurrencia)
  select * into v_aviso
  from public.avisos a
  where a.id = p_aviso_id and a.activo = true
  for update;

  if not found then
    raise exception 'Aviso no encontrado';
  end if;

  if not v_aviso.permite_inscripcion then
    raise exception 'Este aviso no permite inscripción';
  end if;

  if v_aviso.fecha < public.hoy_hn() then
    raise exception 'La actividad ya finalizó';
  end if;

  select count(*) into v_inscritos
  from public.inscripciones i
  where i.aviso_id = p_aviso_id;

  -- Si ya estaba inscrito, no se hace nada (no es un error)
  if exists (select 1 from public.inscripciones i
              where i.usuario_id = p_usuario_id and i.aviso_id = p_aviso_id) then
    return json_build_object('ok', true, 'inscritos', v_inscritos,
                             'mensaje', 'Ya estabas inscrito');
  end if;

  -- Control de cupo
  if v_aviso.cupo is not null and v_inscritos >= v_aviso.cupo then
    raise exception 'Cupo lleno';
  end if;

  insert into public.inscripciones (usuario_id, aviso_id)
  values (p_usuario_id, p_aviso_id);

  return json_build_object('ok', true, 'inscritos', v_inscritos + 1,
                           'mensaje', 'Inscripción realizada');
end;
$$;

-- ---------------------------------------------------------------------
-- 5.4 cancelar_inscripcion
-- ---------------------------------------------------------------------
drop function if exists public.cancelar_inscripcion(bigint, bigint);
create function public.cancelar_inscripcion(p_usuario_id bigint, p_aviso_id bigint)
returns json
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_borradas  integer;
  v_inscritos integer;
begin
  perform public._validar_usuario(p_usuario_id);

  delete from public.inscripciones i
  where i.usuario_id = p_usuario_id and i.aviso_id = p_aviso_id;
  get diagnostics v_borradas = row_count;

  select count(*) into v_inscritos
  from public.inscripciones i
  where i.aviso_id = p_aviso_id;

  return json_build_object('ok', v_borradas > 0, 'inscritos', v_inscritos,
                           'mensaje', case when v_borradas > 0
                                           then 'Inscripción cancelada'
                                           else 'No estabas inscrito' end);
end;
$$;

-- ---------------------------------------------------------------------
-- 5.5 marcar_leido
-- ---------------------------------------------------------------------
drop function if exists public.marcar_leido(bigint, bigint);
create function public.marcar_leido(p_usuario_id bigint, p_aviso_id bigint)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public._validar_usuario(p_usuario_id);

  insert into public.avisos_leidos (usuario_id, aviso_id)
  values (p_usuario_id, p_aviso_id)
  on conflict (usuario_id, aviso_id) do nothing;

  return true;
end;
$$;

-- ---------------------------------------------------------------------
-- 5.6 alternar_recordatorio: lo activa si no existe y lo quita si existe.
--     Devuelve true = recordatorio activo, false = recordatorio quitado.
-- ---------------------------------------------------------------------
drop function if exists public.alternar_recordatorio(bigint, bigint);
create function public.alternar_recordatorio(p_usuario_id bigint, p_aviso_id bigint)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public._validar_usuario(p_usuario_id);

  if not exists (select 1 from public.avisos a where a.id = p_aviso_id and a.activo) then
    raise exception 'Aviso no encontrado';
  end if;

  delete from public.recordatorios r
  where r.usuario_id = p_usuario_id and r.aviso_id = p_aviso_id;

  if found then
    return false;            -- existía → se quitó
  end if;

  insert into public.recordatorios (usuario_id, aviso_id)
  values (p_usuario_id, p_aviso_id);
  return true;               -- no existía → se activó
end;
$$;

-- ---------------------------------------------------------------------
-- 5.7 mis_recordatorios: avisos de HOY y MAÑANA donde el usuario está
--     inscrito o activó un recordatorio.
-- ---------------------------------------------------------------------
drop function if exists public.mis_recordatorios(bigint);
create function public.mis_recordatorios(p_usuario_id bigint)
returns table (
  aviso_id  bigint,
  titulo    text,
  fecha     date,
  hora      time,
  lugar     text,
  categoria text,
  color     text,
  cuando    text,   -- 'Hoy' o 'Mañana'
  motivo    text    -- 'Inscrito' o 'Recordatorio'
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select
    a.id,
    a.titulo,
    a.fecha,
    a.hora,
    a.lugar,
    coalesce(c.nombre, 'General'),
    coalesce(c.color, '#0047BB'),
    case when a.fecha = public.hoy_hn() then 'Hoy' else 'Mañana' end,
    case when exists (select 1 from public.inscripciones i
                       where i.aviso_id = a.id and i.usuario_id = p_usuario_id)
         then 'Inscrito' else 'Recordatorio' end
  from public.avisos a
  left join public.categorias c on c.id = a.categoria_id
  where a.activo = true
    and a.fecha between public.hoy_hn() and public.hoy_hn() + 1
    and (
      exists (select 1 from public.inscripciones i
               where i.aviso_id = a.id and i.usuario_id = p_usuario_id)
      or
      exists (select 1 from public.recordatorios r
               where r.aviso_id = a.id and r.usuario_id = p_usuario_id)
    )
  order by a.fecha, a.hora nulls last;
$$;


-- ---------------------------------------------------------------------
-- 5.8 PERMISOS DE EJECUCIÓN
--     Solo las funciones públicas pueden ser llamadas desde el frontend.
-- ---------------------------------------------------------------------
revoke execute on function public._validar_usuario(bigint) from public, anon, authenticated;

grant execute on function public.hoy_hn()                              to anon, authenticated;
grant execute on function public.iniciar_sesion(text, text)            to anon, authenticated;
grant execute on function public.listar_avisos(bigint)                 to anon, authenticated;
grant execute on function public.inscribirse(bigint, bigint)           to anon, authenticated;
grant execute on function public.cancelar_inscripcion(bigint, bigint)  to anon, authenticated;
grant execute on function public.marcar_leido(bigint, bigint)          to anon, authenticated;
grant execute on function public.alternar_recordatorio(bigint, bigint) to anon, authenticated;
grant execute on function public.mis_recordatorios(bigint)             to anon, authenticated;


-- =====================================================================
-- 6. DATOS DE PRUEBA (SEED)
-- =====================================================================

-- 6.1 Usuarios ficticios — contraseña de todos: kofe2026 (encriptada)
insert into public.usuarios (cuenta, nombre, rol, password_hash) values
  ('20260001', 'Olman Martinez', 'Estudiante', crypt('kofe2026', gen_salt('bf'))),
  ('20260002', 'Fabio Reyes',    'Estudiante', crypt('kofe2026', gen_salt('bf'))),
  ('20260003', 'Kenny Arias',    'Estudiante', crypt('kofe2026', gen_salt('bf'))),
  ('20260004', 'Eduar Posadas',  'Estudiante', crypt('kofe2026', gen_salt('bf')))
on conflict (cuenta) do nothing;

-- 6.2 Categorías con su color
insert into public.categorias (nombre, color) values
  ('Académico',     '#0047BB'),
  ('Deportivo',     '#1E7E34'),
  ('Estudiantil',   '#C2410C'),
  ('Pastoral',      '#7C3AED'),
  ('Institucional', '#0F766E')
on conflict (nombre) do update set color = excluded.color;

-- 6.3 Avisos con fechas RELATIVAS A HOY (hora de Honduras).
--     Si el script se vuelve a ejecutar otro día, las fechas se recalculan.
insert into public.avisos
  (titulo, descripcion, categoria_id, fecha, hora, lugar, organizador,
   imagen_url, cupo, permite_inscripcion, activo)
values
  ('Conferencia: Inteligencia Artificial aplicada a la empresa',
   'Charla sobre el uso práctico de la IA generativa en empresas hondureñas: casos de uso, ética y oportunidades para estudiantes de Ingeniería en Ciencias de la Computación. Se entregará constancia de participación.',
   (select id from public.categorias where nombre = 'Académico'),
   public.hoy_hn() + 0, '18:00', 'Auditorio principal, Campus Sagrado Corazón de Jesús',
   'Facultad de Ingeniería', null, 80, true, true),

  ('Torneo de fútbol sala interfacultades',
   'Inscripción individual para completar los equipos del torneo interfacultades. Traer uniforme deportivo y carné estudiantil. ¡Quedan pocos espacios!',
   (select id from public.categorias where nombre = 'Deportivo'),
   public.hoy_hn() + 1, '15:00', 'Cancha multiusos del campus',
   'Coordinación de Deportes', null, 4, true, true),

  ('Cancelación de período',
   'Último plazo para solicitar la cancelación del período académico. El trámite se realiza en Registro / Gestiones del portal. Para consultas, comunicarse con Admisiones UNICAH al +504 9800-0004.',
   (select id from public.categorias where nombre = 'Institucional'),
   public.hoy_hn() + 3, null, 'Registro Académico (en línea)',
   'Registro Académico', 'assets/banner-cancelacion-periodo.jpeg', null, false, true),

  ('Taller de primeros auxilios',
   'Taller práctico de RCP, atención de heridas y manejo de emergencias básicas. Cupo limitado por la cantidad de equipos de práctica disponibles.',
   (select id from public.categorias where nombre = 'Estudiantil'),
   public.hoy_hn() + 5, '09:00', 'Laboratorio de Ciencias de la Salud',
   'Vida Estudiantil', null, 3, true, true),

  ('Misa de Adviento',
   'Celebración eucarística de inicio del tiempo de Adviento. Toda la comunidad universitaria está invitada. Puedes confirmar tu asistencia.',
   (select id from public.categorias where nombre = 'Pastoral'),
   public.hoy_hn() + 6, '07:00', 'Capilla universitaria',
   'Pastoral Universitaria', null, null, true, true),

  ('Feria de proyectos de Ingeniería en Sistemas',
   'Exposición de proyectos finales de las asignaturas de la carrera. Los equipos inscritos tendrán un stand para presentar su prototipo ante docentes y empresas invitadas.',
   (select id from public.categorias where nombre = 'Académico'),
   public.hoy_hn() + 10, '10:00', 'Lobby del edificio de Ingeniería',
   'Coordinación de Ingeniería en Ciencias de la Computación', null, 40, true, true),

  ('Jornada de donación de sangre',
   'Jornada en conjunto con la Cruz Roja Hondureña. Requisitos: tener entre 18 y 60 años, pesar más de 110 libras y haber desayunado. Inscríbete para reservar tu turno.',
   (select id from public.categorias where nombre = 'Estudiantil'),
   public.hoy_hn() + 14, '08:00', 'Gimnasio universitario',
   'Vida Estudiantil y Cruz Roja Hondureña', null, 30, true, true),

  ('Fecha límite de pago de matrícula',
   'Último día para cancelar el pago de matrícula del próximo período sin recargo. Puedes pagar en agencias bancarias autorizadas o en línea. Revisa tu estado de cuenta.',
   (select id from public.categorias where nombre = 'Institucional'),
   public.hoy_hn() + 20, null, 'Tesorería / pago en línea',
   'Tesorería', null, null, false, true)
on conflict (titulo) do update set
  descripcion         = excluded.descripcion,
  categoria_id        = excluded.categoria_id,
  fecha               = excluded.fecha,
  hora                = excluded.hora,
  lugar               = excluded.lugar,
  organizador         = excluded.organizador,
  imagen_url          = excluded.imagen_url,
  cupo                = excluded.cupo,
  permite_inscripcion = excluded.permite_inscripcion,
  activo              = excluded.activo;

-- 6.4 Inscripciones de prueba para simular cupos
--     · Torneo de fútbol sala (cupo 4): 3 inscritos → CUPO CASI LLENO
--     · Taller de primeros auxilios (cupo 3): 3 inscritos → CUPO LLENO
--     · Feria de proyectos: 1 inscrito
insert into public.inscripciones (usuario_id, aviso_id)
select u.id, a.id
from (values
  ('20260002', 'Torneo de fútbol sala interfacultades'),
  ('20260003', 'Torneo de fútbol sala interfacultades'),
  ('20260004', 'Torneo de fútbol sala interfacultades'),
  ('20260002', 'Taller de primeros auxilios'),
  ('20260003', 'Taller de primeros auxilios'),
  ('20260004', 'Taller de primeros auxilios'),
  ('20260003', 'Feria de proyectos de Ingeniería en Sistemas')
) as s(cuenta, titulo)
join public.usuarios u on u.cuenta = s.cuenta
join public.avisos   a on a.titulo = s.titulo
on conflict (usuario_id, aviso_id) do nothing;

-- 6.5 Recordatorio de prueba: Olman tiene un recordatorio en la
--     conferencia de HOY, para que el panel de recordatorios muestre
--     algo desde el primer ingreso.
insert into public.recordatorios (usuario_id, aviso_id)
select u.id, a.id
from public.usuarios u, public.avisos a
where u.cuenta = '20260001'
  and a.titulo = 'Conferencia: Inteligencia Artificial aplicada a la empresa'
on conflict (usuario_id, aviso_id) do nothing;


-- =====================================================================
-- 7. CONSULTAS DE VERIFICACIÓN (opcionales)
--    Quita los "--" de la consulta que quieras probar y ejecútala sola.
--    Nota: las que modifican datos (inscribirse, marcar_leido, etc.)
--    afectan los datos de prueba; puedes deshacerlas con la contraria.
-- =====================================================================

-- ¿Qué fecha considera "hoy" la base de datos (hora de Honduras)?
-- select public.hoy_hn();

-- Usuarios (sin mostrar el hash completo)
-- select id, cuenta, nombre, rol, left(password_hash, 7) || '…' as hash from public.usuarios;

-- Login correcto → devuelve id, cuenta, nombre y rol
-- select * from public.iniciar_sesion('20260001', 'kofe2026');

-- Login incorrecto → ERROR: Credenciales incorrectas
-- select * from public.iniciar_sesion('20260001', 'otra');

-- Avisos con el estado del usuario 1
-- select id, titulo, categoria, fecha, hora, cupo, inscritos, inscrito, leido, recordatorio
-- from public.listar_avisos((select id from public.usuarios where cuenta = '20260001'));

-- Inscribir a Olman en el torneo (último espacio disponible)
-- select public.inscribirse(
--   (select id from public.usuarios where cuenta = '20260001'),
--   (select id from public.avisos where titulo = 'Torneo de fútbol sala interfacultades'));

-- Intentar inscribir a Olman en el taller → ERROR: Cupo lleno
-- select public.inscribirse(
--   (select id from public.usuarios where cuenta = '20260001'),
--   (select id from public.avisos where titulo = 'Taller de primeros auxilios'));

-- Cancelar la inscripción del torneo
-- select public.cancelar_inscripcion(
--   (select id from public.usuarios where cuenta = '20260001'),
--   (select id from public.avisos where titulo = 'Torneo de fútbol sala interfacultades'));

-- Marcar como leído un aviso
-- select public.marcar_leido(
--   (select id from public.usuarios where cuenta = '20260001'),
--   (select id from public.avisos where titulo = 'Cancelación de período'));

-- Activar / quitar recordatorio (ejecutar dos veces para ver true y luego false)
-- select public.alternar_recordatorio(
--   (select id from public.usuarios where cuenta = '20260001'),
--   (select id from public.avisos where titulo = 'Misa de Adviento'));

-- Recordatorios de HOY y MAÑANA del usuario 1
-- select * from public.mis_recordatorios((select id from public.usuarios where cuenta = '20260001'));

-- Conteo de inscritos vs. cupo por aviso
-- select a.titulo, a.cupo, count(i.id) as inscritos
-- from public.avisos a left join public.inscripciones i on i.aviso_id = a.id
-- group by a.id order by a.fecha;

-- Comprobar seguridad: como "anon" la tabla usuarios debe dar
-- "permission denied" y los avisos sí deben poder leerse
-- set role anon; select * from public.usuarios; reset role;
-- set role anon; select id, titulo from public.avisos; reset role;
-- =====================================================================
-- FIN DEL SCRIPT
-- =====================================================================
