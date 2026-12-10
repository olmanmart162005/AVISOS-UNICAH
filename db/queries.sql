-- =====================================================================
--  AVISOS UNICAH · Prototipo académico · Proyecto KOFE   (versión 2)
--  Gestión de Proyectos Informáticos — UNICAH
--
--  Cómo usar: Supabase → SQL Editor → pegar TODO este archivo → Run.
--  El script es idempotente (se puede ejecutar varias veces).
--  Cada vez que se ejecuta, las fechas de los avisos de prueba se
--  recalculan a partir de HOY (hora de Honduras).
--
--  NOVEDADES DE LA VERSIÓN 2
--   · Autenticación real con Supabase Auth (correo + contraseña, con
--     correo de confirmación enviado por el servidor SMTP configurado).
--   · Todas las funciones toman el usuario del TOKEN (auth.uid()); el
--     navegador ya no puede enviar el id de otra persona.
--   · Perfiles con foto (Supabase Storage, bucket "avatars").
--   · Rol "Administrador" que crea, edita, desactiva y elimina actividades.
--   · Actividades finalizadas: se calculan con fecha + hora de fin en
--     hora de Honduras; ya no permiten inscripción ni recordatorios.
--   · Validaciones en la base de datos (CHECK + funciones), además de
--     las del formulario.
--   · Realtime en "avisos" para notificar actividades nuevas al instante.
--
--  ⚠ La versión 1 (tabla "usuarios" propia) se elimina automáticamente
--    junto con sus inscripciones de prueba.
-- =====================================================================


-- =====================================================================
-- 1. EXTENSIÓN pgcrypto (solo para crear los usuarios de prueba)
-- =====================================================================
create extension if not exists pgcrypto with schema extensions;


-- =====================================================================
-- 2. MIGRACIÓN DESDE LA VERSIÓN 1
--    Si existen las tablas viejas (usuario_id bigint), se eliminan.
-- =====================================================================
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'inscripciones'
                and column_name = 'usuario_id' and data_type = 'bigint') then
    drop table if exists public.inscripciones  cascade;
    drop table if exists public.avisos_leidos  cascade;
    drop table if exists public.recordatorios  cascade;
  end if;
end $$;

drop function if exists public.iniciar_sesion(text, text);
drop function if exists public.listar_avisos(bigint);
drop function if exists public.inscribirse(bigint, bigint);
drop function if exists public.cancelar_inscripcion(bigint, bigint);
drop function if exists public.marcar_leido(bigint, bigint);
drop function if exists public.alternar_recordatorio(bigint, bigint);
drop function if exists public.mis_recordatorios(bigint);
drop function if exists public._validar_usuario(bigint);
drop table    if exists public.usuarios cascade;


-- =====================================================================
-- 3. FECHA Y HORA DE HONDURAS (UTC-6)
--    El servidor trabaja en UTC; sin esto, después de las 6:00 p.m. en
--    Honduras el servidor ya pensaría que es "mañana".
-- =====================================================================
create or replace function public.hoy_hn()
returns date language sql stable as $$
  select (now() at time zone 'America/Tegucigalpa')::date;
$$;

create or replace function public.ahora_hn()
returns timestamp language sql stable as $$
  select (now() at time zone 'America/Tegucigalpa')::timestamp;
$$;

-- Una actividad está FINALIZADA cuando ya pasó su fecha + hora de fin.
-- Sin hora de fin, termina al final del día (23:59:59).
create or replace function public.esta_finalizado(p_fecha date, p_hora_fin time)
returns boolean language sql stable as $$
  select (p_fecha + coalesce(p_hora_fin, time '23:59:59')) < public.ahora_hn();
$$;


-- =====================================================================
-- 4. TABLAS
-- =====================================================================

-- 4.1 Perfiles: 1 a 1 con auth.users (Supabase Auth guarda correo y
--     contraseña encriptada; aquí solo van los datos públicos del perfil)
create table if not exists public.perfiles (
  id           uuid        primary key references auth.users(id) on delete cascade,
  cuenta       text        unique,
  nombre       text        not null,
  correo       text        not null,
  rol          text        not null default 'Estudiante',
  foto_url     text,
  notif_correo boolean     not null default true,
  creado_en    timestamptz not null default now()
);
alter table public.perfiles add column if not exists notif_correo boolean not null default true;

-- 4.2 Categorías
create table if not exists public.categorias (
  id     bigint generated always as identity primary key,
  nombre text not null unique,
  color  text not null default '#0047BB'
);

-- 4.3 Avisos / actividades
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
  cupo                integer,
  permite_inscripcion boolean     not null default false,
  activo              boolean     not null default true,
  creado_en           timestamptz not null default now()
);
alter table public.avisos add column if not exists hora_fin       time;
alter table public.avisos add column if not exists creado_por     uuid references public.perfiles(id) on delete set null;
alter table public.avisos add column if not exists actualizado_en timestamptz not null default now();

-- 4.4 Inscripciones (una por usuario y aviso)
create table if not exists public.inscripciones (
  id         bigint generated always as identity primary key,
  usuario_id uuid        not null references public.perfiles(id) on delete cascade,
  aviso_id   bigint      not null references public.avisos(id)   on delete cascade,
  creado_en  timestamptz not null default now(),
  unique (usuario_id, aviso_id)
);

-- 4.5 Avisos leídos
create table if not exists public.avisos_leidos (
  usuario_id uuid        not null references public.perfiles(id) on delete cascade,
  aviso_id   bigint      not null references public.avisos(id)   on delete cascade,
  leido_en   timestamptz not null default now(),
  primary key (usuario_id, aviso_id)
);

-- 4.6 Recordatorios
create table if not exists public.recordatorios (
  id         bigint generated always as identity primary key,
  usuario_id uuid        not null references public.perfiles(id) on delete cascade,
  aviso_id   bigint      not null references public.avisos(id)   on delete cascade,
  creado_en  timestamptz not null default now(),
  unique (usuario_id, aviso_id)
);

-- 4.7 Bitácora de notificaciones por correo (solo accesible con service_role)
create table if not exists public.notificaciones_correo_log (
  id         bigint      generated always as identity primary key,
  aviso_id   bigint      references public.avisos(id)   on delete cascade,
  usuario_id uuid        references public.perfiles(id) on delete cascade,
  tipo       text        not null,
  enviado_en timestamptz not null default now()
);

create index if not exists idx_inscripciones_aviso on public.inscripciones (aviso_id);
create index if not exists idx_recordatorios_aviso on public.recordatorios (aviso_id);
create index if not exists idx_avisos_fecha        on public.avisos (fecha);
create unique index if not exists idx_notif_correo_unica
  on public.notificaciones_correo_log (
    aviso_id,
    coalesce(usuario_id, '00000000-0000-0000-0000-000000000000'::uuid),
    tipo
  );


-- =====================================================================
-- 5. VALIDACIONES EN LA BASE DE DATOS (CHECK)
--    Aunque alguien salte el formulario, la base rechaza datos inválidos.
-- =====================================================================
alter table public.perfiles drop constraint if exists perfiles_cuenta_formato;
alter table public.perfiles add  constraint perfiles_cuenta_formato
  check (cuenta is null or cuenta ~ '^[0-9]{8,13}$');

alter table public.perfiles drop constraint if exists perfiles_nombre_formato;
alter table public.perfiles add  constraint perfiles_nombre_formato
  check (char_length(btrim(nombre)) between 3 and 80
         and nombre ~ '^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ''. -]+$');

alter table public.perfiles drop constraint if exists perfiles_rol_valido;
alter table public.perfiles add  constraint perfiles_rol_valido
  check (rol in ('Estudiante', 'Moderador', 'Administrador'));

-- La foto solo puede venir del bucket "avatars" en la carpeta del propio usuario
alter table public.perfiles drop constraint if exists perfiles_foto_valida;
alter table public.perfiles add  constraint perfiles_foto_valida
  check (foto_url is null
         or foto_url ~ ('^https://[A-Za-z0-9.-]+/storage/v1/object/public/avatars/' || id::text || '/[A-Za-z0-9._-]+$'));

alter table public.categorias drop constraint if exists categorias_color_hex;
alter table public.categorias add  constraint categorias_color_hex check (color ~ '^#[0-9A-Fa-f]{6}$');

alter table public.avisos drop constraint if exists avisos_cupo_check;          -- (versión 1)
alter table public.avisos drop constraint if exists avisos_titulo_largo;
alter table public.avisos add  constraint avisos_titulo_largo      check (char_length(btrim(titulo)) between 5 and 120);
alter table public.avisos drop constraint if exists avisos_descripcion_largo;
alter table public.avisos add  constraint avisos_descripcion_largo check (char_length(btrim(descripcion)) between 10 and 2000);
alter table public.avisos drop constraint if exists avisos_lugar_largo;
alter table public.avisos add  constraint avisos_lugar_largo       check (lugar is null or char_length(lugar) <= 150);
alter table public.avisos drop constraint if exists avisos_organizador_largo;
alter table public.avisos add  constraint avisos_organizador_largo check (organizador is null or char_length(organizador) <= 120);
alter table public.avisos drop constraint if exists avisos_cupo_rango;
alter table public.avisos add  constraint avisos_cupo_rango        check (cupo is null or cupo between 1 and 5000);
alter table public.avisos drop constraint if exists avisos_horas_orden;
alter table public.avisos add  constraint avisos_horas_orden       check (hora_fin is null or hora is null or hora_fin > hora);
-- Imagen: archivo local de la app (assets/...) o el bucket "avisos" de Supabase
alter table public.avisos drop constraint if exists avisos_imagen_valida;
alter table public.avisos add  constraint avisos_imagen_valida
  check (imagen_url is null
         or imagen_url ~ '^assets/[A-Za-z0-9._/-]+$'
         or imagen_url ~ '^https://[A-Za-z0-9.-]+/storage/v1/object/public/avisos/[A-Za-z0-9._/-]+$');


-- =====================================================================
-- 6. PERFIL AUTOMÁTICO AL REGISTRARSE
--    Cuando Supabase Auth crea un usuario, este trigger crea su perfil con
--    los datos enviados en el registro (cuenta y nombre).
--    El ROL siempre es "Estudiante": nadie puede registrarse como admin.
-- =====================================================================
create or replace function public._crear_perfil()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cuenta text := nullif(btrim(new.raw_user_meta_data ->> 'cuenta'), '');
  v_nombre text := nullif(regexp_replace(btrim(coalesce(new.raw_user_meta_data ->> 'nombre', '')), '\s+', ' ', 'g'), '');
begin
  if v_cuenta is not null and exists (select 1 from public.perfiles p where p.cuenta = v_cuenta) then
    raise exception 'El número de cuenta ya está registrado';
  end if;

  -- Usuarios creados desde el panel de Supabase (sin nombre): se usa la
  -- parte del correo antes de la @, dejando solo letras
  if v_nombre is null then
    v_nombre := btrim(regexp_replace(split_part(new.email, '@', 1), '[^A-Za-z]+', ' ', 'g'));
    if char_length(v_nombre) < 3 then v_nombre := 'Usuario'; end if;
  end if;

  insert into public.perfiles (id, cuenta, nombre, correo, rol)
  values (new.id, v_cuenta, v_nombre, new.email, 'Estudiante');
  return new;
end;
$$;

drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario
  after insert on auth.users
  for each row execute function public._crear_perfil();

-- Si el usuario cambia su correo en Auth, se actualiza en el perfil
create or replace function public._sincronizar_correo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.perfiles set correo = new.email where id = new.id;
  return new;
end;
$$;

drop trigger if exists al_cambiar_correo on auth.users;
create trigger al_cambiar_correo
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public._sincronizar_correo();


-- =====================================================================
-- 7. FUNCIONES AUXILIARES DE SEGURIDAD
-- =====================================================================

-- ¿El usuario de la sesión es administrador?
create or replace function public.es_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.perfiles p
                  where p.id = auth.uid() and p.rol = 'Administrador');
$$;

-- Exige sesión iniciada; devuelve el id del usuario
create or replace function public._usuario_actual()
returns uuid
language plpgsql stable security definer set search_path = public
as $$
declare v uuid := auth.uid();
begin
  if v is null or not exists (select 1 from public.perfiles p where p.id = v) then
    raise exception 'Usuario no válido';
  end if;
  return v;
end;
$$;

create or replace function public._exigir_admin()
returns uuid
language plpgsql stable security definer set search_path = public
as $$
declare v uuid := public._usuario_actual();
begin
  if not public.es_admin() then
    raise exception 'Solo un administrador puede hacer esta acción';
  end if;
  return v;
end;
$$;


-- =====================================================================
-- 8. ROW LEVEL SECURITY
--    · Todas las tablas con RLS.
--    · anon (sin sesión) solo puede leer categorías.
--    · authenticated: lee avisos activos (los admin, también inactivos) y
--      su propio perfil. Lo demás se hace SOLO por funciones RPC.
-- =====================================================================
alter table public.perfiles                  enable row level security;
alter table public.categorias                enable row level security;
alter table public.avisos                    enable row level security;
alter table public.inscripciones             enable row level security;
alter table public.avisos_leidos             enable row level security;
alter table public.recordatorios             enable row level security;
alter table public.notificaciones_correo_log enable row level security;

revoke all on public.perfiles, public.categorias, public.avisos, public.inscripciones,
              public.avisos_leidos, public.recordatorios, public.notificaciones_correo_log
       from anon, authenticated;

grant select on public.categorias to anon, authenticated;
grant select on public.avisos     to authenticated;
grant select on public.perfiles   to authenticated;

drop policy if exists "categorias_lectura_publica" on public.categorias;
create policy "categorias_lectura_publica" on public.categorias
  for select to anon, authenticated using (true);

drop policy if exists "avisos_activos_lectura_publica" on public.avisos;  -- (versión 1)
drop policy if exists "avisos_lectura" on public.avisos;
create policy "avisos_lectura" on public.avisos
  for select to authenticated using (activo = true or public.es_admin());

drop policy if exists "perfil_propio_lectura" on public.perfiles;
create policy "perfil_propio_lectura" on public.perfiles
  for select to authenticated using (id = auth.uid());


-- =====================================================================
-- 9. FUNCIONES RPC — PERFIL
-- =====================================================================

-- 9.1 ¿Está libre el número de cuenta? (validación del formulario de registro)
drop function if exists public.cuenta_disponible(text);
create function public.cuenta_disponible(p_cuenta text)
returns boolean
language plpgsql stable security definer set search_path = public
as $$
begin
  if p_cuenta is null or p_cuenta !~ '^[0-9]{8,13}$' then
    raise exception 'Número de cuenta no válido';
  end if;
  return not exists (select 1 from public.perfiles p where p.cuenta = p_cuenta);
end;
$$;

-- 9.2 Perfil del usuario de la sesión
drop function if exists public.mi_perfil();
create function public.mi_perfil()
returns table (id uuid, cuenta text, nombre text, correo text, rol text, foto_url text, notif_correo boolean)
language sql stable security definer set search_path = public
as $$
  select p.id, p.cuenta, p.nombre, p.correo, p.rol, p.foto_url, p.notif_correo
  from public.perfiles p where p.id = auth.uid();
$$;

-- 9.3 Actualizar nombre, foto y preferencia de correo (el rol y la cuenta NO se pueden cambiar)
drop function if exists public.actualizar_perfil(text, text);
drop function if exists public.actualizar_perfil(text, text, boolean);
create function public.actualizar_perfil(p_nombre text, p_foto_url text, p_notif_correo boolean default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare v uuid := public._usuario_actual();
begin
  update public.perfiles
     set nombre       = regexp_replace(btrim(p_nombre), '\s+', ' ', 'g'),
         foto_url     = nullif(btrim(p_foto_url), ''),
         notif_correo = coalesce(p_notif_correo, notif_correo)
   where id = v;
exception
  when check_violation then
    raise exception 'Datos de perfil no válidos (revisa el nombre o la foto)';
end;
$$;


-- =====================================================================
-- 10. FUNCIONES RPC — AVISOS (estudiantes)
-- =====================================================================

-- 10.1 Avisos con el estado del usuario de la sesión
drop function if exists public.listar_avisos();
create function public.listar_avisos()
returns table (
  id bigint, titulo text, descripcion text, categoria_id bigint, categoria text, color text,
  fecha date, hora time, hora_fin time, lugar text, organizador text, imagen_url text,
  cupo integer, permite_inscripcion boolean, activo boolean, finalizado boolean,
  inscritos integer, inscrito boolean, leido boolean, recordatorio boolean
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
    exists (select 1 from public.recordatorios r where r.aviso_id = a.id and r.usuario_id = auth.uid())
  from public.avisos a
  left join public.categorias c on c.id = a.categoria_id
  where auth.uid() is not null
    and (a.activo = true or public.es_admin())
  order by a.fecha, a.hora nulls last, a.id;
$$;

-- 10.2 Inscribirse con CONTROL DE CUPO ("for update" evita sobrecupo
--      si dos personas se inscriben al mismo tiempo)
drop function if exists public.inscribirse(bigint);
create function public.inscribirse(p_aviso_id bigint)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  v_usuario   uuid := public._usuario_actual();
  v_aviso     public.avisos%rowtype;
  v_inscritos integer;
begin
  select * into v_aviso from public.avisos a
   where a.id = p_aviso_id and a.activo = true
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

-- 10.3 Cancelar inscripción (no se puede si la actividad ya finalizó)
drop function if exists public.cancelar_inscripcion(bigint);
create function public.cancelar_inscripcion(p_aviso_id bigint)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  v_usuario   uuid := public._usuario_actual();
  v_borradas  integer;
  v_inscritos integer;
begin
  if exists (select 1 from public.avisos a
              where a.id = p_aviso_id and public.esta_finalizado(a.fecha, a.hora_fin)) then
    raise exception 'La actividad ya finalizó';
  end if;

  delete from public.inscripciones i where i.usuario_id = v_usuario and i.aviso_id = p_aviso_id;
  get diagnostics v_borradas = row_count;

  select count(*) into v_inscritos from public.inscripciones i where i.aviso_id = p_aviso_id;

  return json_build_object('ok', v_borradas > 0, 'inscritos', v_inscritos,
                           'mensaje', case when v_borradas > 0 then 'Inscripción cancelada'
                                           else 'No estabas inscrito' end);
end;
$$;

-- 10.4 Marcar como leído
drop function if exists public.marcar_leido(bigint);
create function public.marcar_leido(p_aviso_id bigint)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare v_usuario uuid := public._usuario_actual();
begin
  if not exists (select 1 from public.avisos a where a.id = p_aviso_id) then
    raise exception 'Aviso no encontrado';
  end if;
  insert into public.avisos_leidos (usuario_id, aviso_id) values (v_usuario, p_aviso_id)
  on conflict (usuario_id, aviso_id) do nothing;
  return true;
end;
$$;

-- 10.5 Activar / quitar recordatorio (true = activo). Quitar siempre se
--      permite; activar no, si la actividad ya finalizó.
drop function if exists public.alternar_recordatorio(bigint);
create function public.alternar_recordatorio(p_aviso_id bigint)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  v_usuario uuid := public._usuario_actual();
  v_aviso   public.avisos%rowtype;
begin
  select * into v_aviso from public.avisos a where a.id = p_aviso_id and a.activo;
  if not found then raise exception 'Aviso no encontrado'; end if;

  delete from public.recordatorios r where r.usuario_id = v_usuario and r.aviso_id = p_aviso_id;
  if found then return false; end if;

  if public.esta_finalizado(v_aviso.fecha, v_aviso.hora_fin) then
    raise exception 'La actividad ya finalizó';
  end if;

  insert into public.recordatorios (usuario_id, aviso_id) values (v_usuario, p_aviso_id);
  return true;
end;
$$;

-- 10.6 Recordatorios de HOY y MAÑANA (inscrito o con recordatorio),
--      sin las actividades que ya finalizaron
drop function if exists public.mis_recordatorios();
create function public.mis_recordatorios()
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
    and a.activo = true
    and a.fecha between public.hoy_hn() and public.hoy_hn() + 1
    and not public.esta_finalizado(a.fecha, a.hora_fin)
    and (exists (select 1 from public.inscripciones i where i.aviso_id = a.id and i.usuario_id = auth.uid())
      or exists (select 1 from public.recordatorios r where r.aviso_id = a.id and r.usuario_id = auth.uid()))
  order by a.fecha, a.hora nulls last;
$$;


-- =====================================================================
-- 11. FUNCIONES RPC — ADMINISTRADOR
-- =====================================================================

-- 11.1 Crear (p_id null) o editar (p_id con valor) una actividad
drop function if exists public.guardar_aviso(bigint, text, text, bigint, date, time, time, text, text, text, integer, boolean);
create function public.guardar_aviso(
  p_id bigint, p_titulo text, p_descripcion text, p_categoria_id bigint,
  p_fecha date, p_hora time, p_hora_fin time, p_lugar text, p_organizador text,
  p_imagen_url text, p_cupo integer, p_permite_inscripcion boolean
)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_admin     uuid := public._exigir_admin();
  v_id        bigint;
  v_inscritos integer;
  v_fecha_ant date;
  v_regla     text;
begin
  -- Validaciones de negocio (los CHECK de la tabla validan largos y formatos)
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
                               organizador, imagen_url, cupo, permite_inscripcion, activo, creado_por)
    values (btrim(p_titulo), btrim(p_descripcion), p_categoria_id, p_fecha, p_hora, p_hora_fin,
            nullif(btrim(p_lugar), ''), nullif(btrim(p_organizador), ''), nullif(btrim(p_imagen_url), ''),
            p_cupo, coalesce(p_permite_inscripcion, false), true, v_admin)
    returning id into v_id;
    return v_id;
  end if;

  select a.fecha into v_fecha_ant from public.avisos a where a.id = p_id for update;
  if not found then raise exception 'Aviso no encontrado'; end if;
  -- Al editar se puede dejar la fecha que ya tenía, pero no moverla al pasado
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
    permite_inscripcion = coalesce(p_permite_inscripcion, false), actualizado_en = now()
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

-- 11.2 Publicar / ocultar una actividad
drop function if exists public.cambiar_estado_aviso(bigint, boolean);
create function public.cambiar_estado_aviso(p_id bigint, p_activo boolean)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  perform public._exigir_admin();
  update public.avisos set activo = coalesce(p_activo, false), actualizado_en = now() where id = p_id;
  if not found then raise exception 'Aviso no encontrado'; end if;
end;
$$;

-- 11.3 Eliminar una actividad (borra también inscripciones y recordatorios)
drop function if exists public.eliminar_aviso(bigint);
create function public.eliminar_aviso(p_id bigint)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  perform public._exigir_admin();
  delete from public.avisos where id = p_id;
  if not found then raise exception 'Aviso no encontrado'; end if;
end;
$$;

-- 11.4 Lista de inscritos de una actividad
drop function if exists public.inscritos_aviso(bigint);
create function public.inscritos_aviso(p_id bigint)
returns table (nombre text, cuenta text, correo text, inscrito_en timestamptz)
language plpgsql stable security definer set search_path = public
as $$
begin
  perform public._exigir_admin();
  return query
    select p.nombre, p.cuenta, p.correo, i.creado_en
    from public.inscripciones i join public.perfiles p on p.id = i.usuario_id
    where i.aviso_id = p_id
    order by i.creado_en;
end;
$$;


-- =====================================================================
-- 12. PERMISOS DE EJECUCIÓN
--     Por defecto Postgres permite ejecutar funciones a "public"; se
--     quita y se da solo a quien corresponde.
-- =====================================================================
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.hoy_hn()                    to anon, authenticated;
grant execute on function public.ahora_hn()                  to anon, authenticated;
grant execute on function public.esta_finalizado(date, time) to authenticated;
grant execute on function public.es_admin()                  to authenticated;
grant execute on function public.cuenta_disponible(text)     to anon, authenticated;
grant execute on function public.mi_perfil()                 to authenticated;
grant execute on function public.actualizar_perfil(text, text, boolean) to authenticated;
grant execute on function public.listar_avisos()             to authenticated;
grant execute on function public.inscribirse(bigint)         to authenticated;
grant execute on function public.cancelar_inscripcion(bigint) to authenticated;
grant execute on function public.marcar_leido(bigint)        to authenticated;
grant execute on function public.alternar_recordatorio(bigint) to authenticated;
grant execute on function public.mis_recordatorios()         to authenticated;
grant execute on function public.guardar_aviso(bigint, text, text, bigint, date, time, time, text, text, text, integer, boolean) to authenticated;
grant execute on function public.cambiar_estado_aviso(bigint, boolean) to authenticated;
grant execute on function public.eliminar_aviso(bigint)      to authenticated;
grant execute on function public.inscritos_aviso(bigint)     to authenticated;
-- (_crear_perfil, _sincronizar_correo, _usuario_actual y _exigir_admin
--  quedan sin permiso para el frontend: solo se usan internamente.)


-- =====================================================================
-- 13. STORAGE: fotos de perfil ("avatars") e imágenes de actividades ("avisos")
--     · Buckets públicos para LEER (las imágenes se muestran con su URL).
--     · Límite de tamaño y tipos permitidos (JPG, PNG, WEBP).
--     · Cada usuario solo puede subir/cambiar/borrar en SU carpeta.
--     · Solo los administradores suben imágenes de actividades.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('avisos',  'avisos',  true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "avatars_leer_propio"   on storage.objects;
drop policy if exists "avatars_subir_propio"  on storage.objects;
drop policy if exists "avatars_cambiar_propio" on storage.objects;
drop policy if exists "avatars_borrar_propio" on storage.objects;
drop policy if exists "avisos_admin_leer"     on storage.objects;
drop policy if exists "avisos_admin_subir"    on storage.objects;
drop policy if exists "avisos_admin_cambiar"  on storage.objects;
drop policy if exists "avisos_admin_borrar"   on storage.objects;

create policy "avatars_leer_propio" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars_subir_propio" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars_cambiar_propio" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars_borrar_propio" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avisos_admin_leer" on storage.objects for select to authenticated
  using (bucket_id = 'avisos' and public.es_admin());
create policy "avisos_admin_subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'avisos' and public.es_admin());
create policy "avisos_admin_cambiar" on storage.objects for update to authenticated
  using (bucket_id = 'avisos' and public.es_admin());
create policy "avisos_admin_borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'avisos' and public.es_admin());


-- =====================================================================
-- 14. REALTIME: la app recibe al instante las actividades nuevas
--     (respeta RLS: cada quien solo recibe lo que puede leer)
-- =====================================================================
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'avisos') then
    alter publication supabase_realtime add table public.avisos;
  end if;
end $$;


-- =====================================================================
-- 15. DATOS DE PRUEBA
-- =====================================================================

-- 15.1 Usuarios de prueba (se crean directo en Supabase Auth, ya confirmados)
--      Administrador:  admin@kofe.test   / Admin#2026
--      Moderador:      moderador@kofe.test / Mod#2026  (se crea en la sección 20)
--      Estudiantes:    olman@kofe.test, fabio@kofe.test, kenny@kofe.test,
--                      eduar@kofe.test   / Kofe#2026  (campus Sagrado Corazón)
--      Más estudiantes de otros campus en la sección 22 (también Kofe#2026)
--      Admin y moderador de cada campus (sección 23):
--                      admin.<campus>@kofe.test / Admin#2026
--                      mod.<campus>@kofe.test   / Mod#2026
--        <campus> = sagrado, sanjose, sps, siguatepeque, olanchito, ceiba,
--                   santarosa, juticalpa, tabor, danli, trujillo, choluteca
create or replace function public._crear_usuario_prueba(
  p_correo text, p_password text, p_cuenta text, p_nombre text, p_rol text)
returns void
language plpgsql security definer set search_path = public, extensions
as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where email = p_correo;
  if v_id is null then
    v_id := gen_random_uuid();
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, email_change, email_change_token_new, recovery_token)
    values (
      '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
      p_correo, crypt(p_password, gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('cuenta', p_cuenta, 'nombre', p_nombre),
      now(), now(), '', '', '', '');

    insert into auth.identities (id, user_id, provider_id, identity_data, provider,
                                 last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, v_id::text,
            jsonb_build_object('sub', v_id::text, 'email', p_correo, 'email_verified', true),
            'email', now(), now(), now());
  end if;
  -- El rol solo se asigna desde aquí (SQL Editor), nunca desde la app
  update public.perfiles set rol = p_rol where id = v_id;
end;
$$;
revoke execute on function public._crear_usuario_prueba(text, text, text, text, text) from public, anon, authenticated;

select public._crear_usuario_prueba('admin@kofe.test', 'Admin#2026', null,       'Administración KOFE', 'Administrador');
select public._crear_usuario_prueba('olman@kofe.test', 'Kofe#2026',  '20260001', 'Olman Martinez',     'Estudiante');
select public._crear_usuario_prueba('fabio@kofe.test', 'Kofe#2026',  '20260002', 'Fabio Reyes',        'Estudiante');
select public._crear_usuario_prueba('kenny@kofe.test', 'Kofe#2026',  '20260003', 'Kenny Arias',        'Estudiante');
select public._crear_usuario_prueba('eduar@kofe.test', 'Kofe#2026',  '20260004', 'Eduar Posadas',      'Estudiante');

-- 15.2 Categorías
insert into public.categorias (nombre, color) values
  ('Académico',     '#0047BB'),
  ('Deportivo',     '#1E7E34'),
  ('Estudiantil',   '#C2410C'),
  ('Pastoral',      '#7C3AED'),
  ('Institucional', '#0F766E')
on conflict (nombre) do update set color = excluded.color;

-- 15.3 Avisos con fechas RELATIVAS A HOY (incluye 2 ya FINALIZADOS
--      para probar el filtro "Finalizadas")
insert into public.avisos
  (titulo, descripcion, categoria_id, fecha, hora, hora_fin, lugar, organizador,
   imagen_url, cupo, permite_inscripcion, activo)
values
  ('Conferencia: Inteligencia Artificial aplicada a la empresa',
   'Charla sobre el uso práctico de la IA generativa en empresas hondureñas: casos de uso, ética y oportunidades para estudiantes de Ingeniería en Ciencias de la Computación. Se entregará constancia de participación.',
   (select id from public.categorias where nombre = 'Académico'),
   public.hoy_hn() + 0, '18:00', '20:00', 'Auditorio principal, Campus Sagrado Corazón de Jesús',
   'Facultad de Ingeniería', null, 80, true, true),

  ('Torneo de fútbol sala interfacultades',
   'Inscripción individual para completar los equipos del torneo interfacultades. Traer uniforme deportivo y carné estudiantil. ¡Quedan pocos espacios!',
   (select id from public.categorias where nombre = 'Deportivo'),
   public.hoy_hn() + 1, '15:00', '18:00', 'Cancha multiusos del campus',
   'Coordinación de Deportes', null, 4, true, true),

  ('Cancelación de período',
   'Último plazo para solicitar la cancelación del período académico. El trámite se realiza en Registro / Gestiones del portal. Para consultas, comunicarse con Admisiones UNICAH al +504 9800-0004.',
   (select id from public.categorias where nombre = 'Institucional'),
   public.hoy_hn() + 3, null, null, 'Registro Académico (en línea)',
   'Registro Académico', 'assets/banner-cancelacion-periodo.jpeg', null, false, true),

  ('Taller de primeros auxilios',
   'Taller práctico de RCP, atención de heridas y manejo de emergencias básicas. Cupo limitado por la cantidad de equipos de práctica disponibles.',
   (select id from public.categorias where nombre = 'Estudiantil'),
   public.hoy_hn() + 5, '09:00', '12:00', 'Laboratorio de Ciencias de la Salud',
   'Vida Estudiantil', null, 3, true, true),

  ('Misa de Adviento',
   'Celebración eucarística de inicio del tiempo de Adviento. Toda la comunidad universitaria está invitada. Puedes confirmar tu asistencia.',
   (select id from public.categorias where nombre = 'Pastoral'),
   public.hoy_hn() + 6, '07:00', '08:00', 'Capilla universitaria',
   'Pastoral Universitaria', null, null, true, true),

  ('Feria de proyectos de Ingeniería en Sistemas',
   'Exposición de proyectos finales de las asignaturas de la carrera. Los equipos inscritos tendrán un stand para presentar su prototipo ante docentes y empresas invitadas.',
   (select id from public.categorias where nombre = 'Académico'),
   public.hoy_hn() + 10, '10:00', '16:00', 'Lobby del edificio de Ingeniería',
   'Coordinación de Ingeniería en Ciencias de la Computación', null, 40, true, true),

  ('Jornada de donación de sangre',
   'Jornada en conjunto con la Cruz Roja Hondureña. Requisitos: tener entre 18 y 60 años, pesar más de 110 libras y haber desayunado. Inscríbete para reservar tu turno.',
   (select id from public.categorias where nombre = 'Estudiantil'),
   public.hoy_hn() + 14, '08:00', '14:00', 'Gimnasio universitario',
   'Vida Estudiantil y Cruz Roja Hondureña', null, 30, true, true),

  ('Fecha límite de pago de matrícula',
   'Último día para cancelar el pago de matrícula del próximo período sin recargo. Puedes pagar en agencias bancarias autorizadas o en línea. Revisa tu estado de cuenta.',
   (select id from public.categorias where nombre = 'Institucional'),
   public.hoy_hn() + 20, null, null, 'Tesorería / pago en línea',
   'Tesorería', null, null, false, true),

  -- Ya pasaron (aparecen en el filtro "Finalizadas")
  ('Charla de orientación vocacional',
   'Charla con psicólogos de Vida Estudiantil sobre elección de énfasis y planificación de carrera. Actividad ya realizada.',
   (select id from public.categorias where nombre = 'Estudiantil'),
   public.hoy_hn() - 3, '10:00', '11:30', 'Aula magna',
   'Vida Estudiantil', null, 50, true, true),

  ('Hackatón KOFE 2026',
   'Competencia de 12 horas para desarrollar soluciones tecnológicas para la comunidad universitaria. Actividad ya realizada.',
   (select id from public.categorias where nombre = 'Académico'),
   public.hoy_hn() - 8, '08:00', '20:00', 'Laboratorios de cómputo',
   'Facultad de Ingeniería', null, 30, true, true)
on conflict (titulo) do update set
  descripcion = excluded.descripcion, categoria_id = excluded.categoria_id,
  fecha = excluded.fecha, hora = excluded.hora, hora_fin = excluded.hora_fin,
  lugar = excluded.lugar, organizador = excluded.organizador, imagen_url = excluded.imagen_url,
  cupo = excluded.cupo, permite_inscripcion = excluded.permite_inscripcion, activo = excluded.activo;

-- 15.4 Inscripciones de prueba (cupo casi lleno, cupo lleno, finalizadas)
insert into public.inscripciones (usuario_id, aviso_id)
select p.id, a.id
from (values
  ('fabio@kofe.test', 'Torneo de fútbol sala interfacultades'),
  ('kenny@kofe.test', 'Torneo de fútbol sala interfacultades'),
  ('eduar@kofe.test', 'Torneo de fútbol sala interfacultades'),
  ('fabio@kofe.test', 'Taller de primeros auxilios'),
  ('kenny@kofe.test', 'Taller de primeros auxilios'),
  ('eduar@kofe.test', 'Taller de primeros auxilios'),
  ('kenny@kofe.test', 'Feria de proyectos de Ingeniería en Sistemas'),
  ('olman@kofe.test', 'Hackatón KOFE 2026'),
  ('olman@kofe.test', 'Charla de orientación vocacional')
) as s(correo, titulo)
join public.perfiles p on p.correo = s.correo
join public.avisos   a on a.titulo = s.titulo
on conflict (usuario_id, aviso_id) do nothing;

-- 15.5 Recordatorio de prueba: Olman, conferencia de HOY
insert into public.recordatorios (usuario_id, aviso_id)
select p.id, a.id from public.perfiles p, public.avisos a
where p.correo = 'olman@kofe.test'
  and a.titulo = 'Conferencia: Inteligencia Artificial aplicada a la empresa'
on conflict (usuario_id, aviso_id) do nothing;


-- =====================================================================
-- 16. CONVERTIR UNA CUENTA EN ADMINISTRADOR (cuando la necesites)
--     Cambia el correo y ejecuta solo esta línea:
-- update public.perfiles set rol = 'Administrador' where correo = 'tu-correo@ejemplo.com';
-- =====================================================================


-- =====================================================================
-- 17. CONSULTAS DE VERIFICACIÓN (opcionales)
-- =====================================================================
-- select public.hoy_hn(), public.ahora_hn();
-- select id, cuenta, nombre, correo, rol from public.perfiles;
-- select titulo, fecha, hora_fin, public.esta_finalizado(fecha, hora_fin) as finalizado
--   from public.avisos order by fecha;
-- select a.titulo, a.cupo, count(i.id) as inscritos
--   from public.avisos a left join public.inscripciones i on i.aviso_id = a.id
--   group by a.id order by a.fecha;
--
-- Comprobar seguridad (deben fallar o devolver vacío sin sesión):
-- set role anon; select * from public.perfiles; reset role;          -- permission denied
-- set role anon; select * from public.listar_avisos(); reset role;   -- permission denied
-- =====================================================================
-- 18. RECORDATORIOS DIARIOS POR CORREO (opcional, con pg_cron + pg_net)
--     1) Habilitar extensiones pg_cron y pg_net en Database → Extensions.
--     2) Desplegar Edge Function "notificar-correo" con --no-verify-jwt.
--        La función valida la sesión de usuario o el encabezado x-cron-secret.
--        Guardar el mismo valor en CRON_SECRET de la función y en Vault
--        bajo el nombre avisos_unicah_cron_secret.
--     3) Ejecutar una vez (7:00 a.m. Honduras = 13:00 UTC):
-- select cron.schedule(
--   'recordatorios-diarios-unicah',
--   '0 13 * * *',
--   $$
--   select net.http_post(
--     url := 'https://cfonxsngbhjqubzqewoc.supabase.co/functions/v1/notificar-correo',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'x-cron-secret', secreto.decrypted_secret
--     ),
--     body := '{"tipo": "recordatorios_diarios"}'::jsonb,
--     timeout_milliseconds := 60000
--   )
--   from vault.decrypted_secrets as secreto
--   where secreto.name = 'avisos_unicah_cron_secret';
--   $$
-- );
-- =====================================================================
-- 19. NOTIFICACIONES PUSH  (= supabase/migrations/20261210000100_notificaciones_push.sql)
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


-- =====================================================================
-- 20. ROL MODERADOR  (= supabase/migrations/20261210000200_moderador.sql)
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


-- =====================================================================
-- 21. CAMPUS  (= supabase/migrations/20261210000300_campus.sql)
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

-- (Sin campus = la actividad es para TODOS los campus. El campus de las
--  actividades de prueba se asigna en la migración campus_estudiante.)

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


-- =====================================================================
-- 22. CAMPUS DEL ESTUDIANTE + DATOS DE PRUEBA POR CAMPUS  (= supabase/migrations/20261210000400_campus_estudiante.sql)
-- =====================================================================
-- CAMPUS DEL ESTUDIANTE
--   · Cada perfil tiene su campus (se elige al crear la cuenta).
--   · El estudiante solo ve las actividades de SU campus y las que son
--     para "Todos los campus" (avisos.campus_id = null).
--   · Administrador y Moderador ven todo.
--   · Si un estudiante todavía no tiene campus, ve todo hasta elegirlo
--     (la app se lo pide al entrar).
--   · Datos de prueba: estudiantes y actividades en varios campus.
-- =====================================================================

-- 1. Campus del perfil
alter table public.perfiles add column if not exists campus_id bigint references public.campus(id) on delete set null;
create index if not exists idx_perfiles_campus on public.perfiles (campus_id);

-- 2. Funciones de apoyo
create or replace function public.mi_campus()
returns bigint
language sql stable security definer set search_path = public
as $$
  select p.campus_id from public.perfiles p where p.id = auth.uid();
$$;

-- ¿El usuario de la sesión puede ver una actividad de ese campus?
create or replace function public._ve_campus(p_campus bigint)
returns boolean
language sql stable security definer set search_path = public
as $$
  select p_campus is null
      or public.es_personal()
      or public.mi_campus() is null
      or p_campus = public.mi_campus();
$$;

-- 3. Al crear la cuenta se guarda el campus enviado en el registro
create or replace function public._crear_perfil()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cuenta text := nullif(btrim(new.raw_user_meta_data ->> 'cuenta'), '');
  v_nombre text := nullif(regexp_replace(btrim(coalesce(new.raw_user_meta_data ->> 'nombre', '')), '\s+', ' ', 'g'), '');
  v_campus bigint;
begin
  if v_cuenta is not null and exists (select 1 from public.perfiles p where p.cuenta = v_cuenta) then
    raise exception 'El número de cuenta ya está registrado';
  end if;

  if v_nombre is null then
    v_nombre := btrim(regexp_replace(split_part(new.email, '@', 1), '[^A-Za-z]+', ' ', 'g'));
    if char_length(v_nombre) < 3 then v_nombre := 'Usuario'; end if;
  end if;

  -- Campus: solo si es un número de un campus existente (si no, queda vacío)
  if coalesce(new.raw_user_meta_data ->> 'campus_id', '') ~ '^[0-9]{1,9}$' then
    select k.id into v_campus from public.campus k
     where k.id = (new.raw_user_meta_data ->> 'campus_id')::bigint and k.activo;
  end if;

  insert into public.perfiles (id, cuenta, nombre, correo, rol, campus_id)
  values (new.id, v_cuenta, v_nombre, new.email, 'Estudiante', v_campus);
  return new;
end;
$$;

-- 4. Perfil con campus
drop function if exists public.mi_perfil();
create function public.mi_perfil()
returns table (id uuid, cuenta text, nombre text, correo text, rol text, foto_url text, notif_correo boolean,
               campus_id bigint, campus text, campus_ciudad text)
language sql stable security definer set search_path = public
as $$
  select p.id, p.cuenta, p.nombre, p.correo, p.rol, p.foto_url, p.notif_correo,
         p.campus_id, k.nombre, k.ciudad
  from public.perfiles p
  left join public.campus k on k.id = p.campus_id
  where p.id = auth.uid();
$$;

-- El usuario elige o cambia su campus (Mi perfil / primer ingreso)
create or replace function public.cambiar_mi_campus(p_campus_id bigint)
returns void
language plpgsql security definer set search_path = public
as $$
declare v uuid := public._usuario_actual();
begin
  if p_campus_id is null or not exists (select 1 from public.campus k where k.id = p_campus_id and k.activo) then
    raise exception 'Campus no válido';
  end if;
  update public.perfiles set campus_id = p_campus_id where id = v;
end;
$$;

-- 5. Lectura directa de la tabla (Realtime): también filtra por campus
drop policy if exists "avisos_lectura" on public.avisos;
create policy "avisos_lectura" on public.avisos
  for select to authenticated
  using ((activo = true and estado = 'aprobado' and public._ve_campus(campus_id)) or public.es_personal());

-- 6. Lista de avisos: el estudiante ve su campus + "Todos los campus"
create or replace function public.listar_avisos()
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
    and ((a.activo = true and a.estado = 'aprobado' and public._ve_campus(a.campus_id))
         or public.es_personal())
  order by a.fecha, a.hora nulls last, a.id;
$$;

-- 7. Inscribirse / recordatorios: solo en actividades de su campus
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
     and public._ve_campus(a.campus_id)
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
  delete from public.recordatorios r where r.usuario_id = v_usuario and r.aviso_id = p_aviso_id;
  if found then return false; end if;

  select * into v_aviso from public.avisos a
   where a.id = p_aviso_id and a.activo and a.estado = 'aprobado'
     and public._ve_campus(a.campus_id);
  if not found then raise exception 'Aviso no encontrado'; end if;
  if public.esta_finalizado(v_aviso.fecha, v_aviso.hora_fin) then
    raise exception 'La actividad ya finalizó';
  end if;

  insert into public.recordatorios (usuario_id, aviso_id) values (v_usuario, p_aviso_id);
  return true;
end;
$$;

-- 8. Usuarios con su campus (pestaña "Usuarios y roles" del Administrador)
drop function if exists public.listar_usuarios();
create function public.listar_usuarios()
returns table (id uuid, cuenta text, nombre text, correo text, rol text, foto_url text, creado_en timestamptz,
               campus_id bigint, campus text, campus_ciudad text)
language plpgsql stable security definer set search_path = public
as $$
begin
  perform public._exigir_admin();
  return query
    select p.id, p.cuenta, p.nombre, p.correo, p.rol, p.foto_url, p.creado_en,
           p.campus_id, k.nombre, k.ciudad
    from public.perfiles p
    left join public.campus k on k.id = p.campus_id
    order by case p.rol when 'Administrador' then 0 when 'Moderador' then 1 else 2 end, p.nombre;
end;
$$;

-- 9. Permisos
revoke execute on function public.mi_campus(), public._ve_campus(bigint), public.mi_perfil(),
  public.cambiar_mi_campus(bigint), public.listar_usuarios(), public.listar_avisos(),
  public.inscribirse(bigint), public.alternar_recordatorio(bigint)
  from public, anon;
grant execute on function public.mi_campus(), public._ve_campus(bigint), public.mi_perfil(),
  public.cambiar_mi_campus(bigint), public.listar_usuarios(), public.listar_avisos(),
  public.inscribirse(bigint), public.alternar_recordatorio(bigint)
  to authenticated;


-- =====================================================================
-- 10. DATOS DE PRUEBA POR CAMPUS
--     Estudiantes nuevos (contraseña Kofe#2026), actividades en varios
--     campus, avisos para todos los campus, pendientes y retiradas para
--     probar la moderación, inscripciones y recordatorios.
--     Fechas relativas a HOY (hora de Honduras).
-- =====================================================================

-- 10.1 Estudiantes de prueba en distintos campus
select public._crear_usuario_prueba('ana@kofe.test',     'Kofe#2026', '20260101', 'Ana Hernández',        'Estudiante');
select public._crear_usuario_prueba('luis@kofe.test',    'Kofe#2026', '20260102', 'Luis Castillo',        'Estudiante');
select public._crear_usuario_prueba('maria@kofe.test',   'Kofe#2026', '20260201', 'María Fernanda López', 'Estudiante');
select public._crear_usuario_prueba('jose@kofe.test',    'Kofe#2026', '20260301', 'José Antonio Mejía',   'Estudiante');
select public._crear_usuario_prueba('daniela@kofe.test', 'Kofe#2026', '20260401', 'Daniela Pineda',       'Estudiante');
select public._crear_usuario_prueba('carlos@kofe.test',  'Kofe#2026', '20260501', 'Carlos Zelaya',        'Estudiante');
select public._crear_usuario_prueba('sofia@kofe.test',   'Kofe#2026', '20260601', 'Sofía Rivera',         'Estudiante');
select public._crear_usuario_prueba('andrea@kofe.test',  'Kofe#2026', '20260701', 'Andrea Ordóñez',       'Estudiante');

-- Campus de cada estudiante de prueba (admin y moderador quedan sin campus: ven todo)
update public.perfiles p set campus_id = k.id
from (values
  ('olman@kofe.test',   'Sagrado Corazón de Jesús'),
  ('fabio@kofe.test',   'Sagrado Corazón de Jesús'),
  ('kenny@kofe.test',   'Sagrado Corazón de Jesús'),
  ('eduar@kofe.test',   'Sagrado Corazón de Jesús'),
  ('ana@kofe.test',     'San Pedro y San Pablo'),
  ('luis@kofe.test',    'San Pedro y San Pablo'),
  ('maria@kofe.test',   'San Isidro'),
  ('jose@kofe.test',    'Dios Espíritu Santo'),
  ('daniela@kofe.test', 'Jesús Sacramentado'),
  ('carlos@kofe.test',  'Santiago Apóstol'),
  ('sofia@kofe.test',   'Santa Rosa de Lima'),
  ('andrea@kofe.test',  'Santa Clara')
) as s(correo, campus)
join public.campus k on k.nombre = s.campus
where p.correo = s.correo;

-- 10.2 Actividades de prueba en varios campus
insert into public.avisos
  (titulo, descripcion, categoria_id, campus_id, fecha, hora, hora_fin, lugar, organizador,
   imagen_url, cupo, permite_inscripcion, activo, estado, nota_moderacion)
select s.titulo, s.descripcion,
       (select id from public.categorias where nombre = s.categoria),
       (select id from public.campus where nombre = s.campus),
       public.hoy_hn() + s.dias, s.hora::time, s.hora_fin::time, s.lugar, s.organizador,
       null, s.cupo, s.inscripcion, true, s.estado, s.nota
from (values
  -- San Pedro y San Pablo (San Pedro Sula)
  ('Congreso de Emprendimiento Sampedrano',
   'Conferencias y paneles con emprendedores de la zona norte sobre cómo iniciar un negocio, conseguir financiamiento y crecer de forma sostenible. Incluye constancia de participación.',
   'Académico', 'San Pedro y San Pablo', 2, '08:00', '12:00', 'Auditorio del campus', 'Facultad de Ciencias Económicas', 120, true, 'aprobado', null),
  ('Torneo de baloncesto San Pedro y San Pablo',
   'Torneo relámpago de baloncesto 3x3 entre carreras. Inscripción individual; la coordinación arma los equipos. Traer ropa deportiva y carné estudiantil.',
   'Deportivo', 'San Pedro y San Pablo', 4, '16:00', '19:00', 'Cancha techada', 'Coordinación de Deportes', 24, true, 'aprobado', null),
  ('Charla: salud mental en época de exámenes',
   'Psicólogos de Vida Estudiantil comparten técnicas para manejar el estrés, organizar el tiempo de estudio y dormir mejor durante los exámenes. Actividad ya realizada.',
   'Estudiantil', 'San Pedro y San Pablo', -2, '10:00', '11:00', 'Aula 204', 'Vida Estudiantil', 60, true, 'aprobado', null),

  -- San Isidro (La Ceiba)
  ('Limpieza de playa con voluntariado universitario',
   'Jornada de voluntariado para limpiar la playa y clasificar residuos reciclables. Se entregarán guantes, bolsas e hidratación. Cuenta como horas de vinculación.',
   'Estudiantil', 'San Isidro', 3, '07:00', '11:00', 'Playa La Barra, La Ceiba', 'Pastoral Social', 40, true, 'aprobado', null),
  ('Taller de turismo sostenible en Atlántida',
   'Taller práctico sobre diseño de rutas turísticas responsables con las comunidades y el medio ambiente del litoral atlántico.',
   'Académico', 'San Isidro', 8, '14:00', '17:00', 'Laboratorio de Turismo', 'Carrera de Turismo', 35, true, 'aprobado', null),

  -- Dios Espíritu Santo (Choluteca)
  ('Feria agroindustrial del Sur',
   'Exposición de proyectos de estudiantes y productores de la zona sur: agroindustria, camarón, melón y energías renovables. Entrada libre para toda la comunidad.',
   'Institucional', 'Dios Espíritu Santo', 5, '09:00', '15:00', 'Explanada del campus', 'Dirección del campus', null, false, 'aprobado', null),
  ('Misa de acción de gracias del campus Dios Espíritu Santo',
   'Celebración eucarística de fin de período para dar gracias por el año académico. Toda la comunidad universitaria está invitada; confirma tu asistencia.',
   'Pastoral', 'Dios Espíritu Santo', 1, '07:00', '08:00', 'Capilla del campus', 'Pastoral Universitaria', null, true, 'aprobado', null),

  -- Jesús Sacramentado (Siguatepeque)
  ('Jornada de reforestación en Siguatepeque',
   'Siembra de 500 árboles nativos en la zona de recarga hídrica del municipio, junto al ICF y la alcaldía. Llevar ropa cómoda, gorra y agua.',
   'Estudiantil', 'Jesús Sacramentado', 6, '07:30', '11:30', 'Cerro Calanterique (punto de reunión: portón del campus)', 'Vida Estudiantil', 50, true, 'aprobado', null),
  ('Seminario de enfermería comunitaria',
   'Seminario sobre atención primaria en salud, visitas domiciliarias y promoción de la salud en comunidades rurales.',
   'Académico', 'Jesús Sacramentado', 12, '08:00', '12:00', 'Auditorio del campus', 'Facultad de Ciencias de la Salud', 45, true, 'aprobado', null),

  -- Santiago Apóstol (Danlí)
  ('Festival cultural del Oriente',
   'Noche de música, danza folclórica y gastronomía del oriente del país presentada por los grupos artísticos del campus. Entrada libre.',
   'Estudiantil', 'Santiago Apóstol', 9, '17:00', '21:00', 'Plaza central del campus', 'Grupos artísticos UNICAH', null, false, 'aprobado', null),

  -- Santa Rosa de Lima (Santa Rosa de Copán)
  ('Recorrido histórico por Santa Rosa de Copán',
   'Visita guiada por el centro histórico, la catedral y la antigua fábrica de puros. Cupo limitado por el transporte.',
   'Estudiantil', 'Santa Rosa de Lima', 7, '08:00', '12:00', 'Salida desde el portón del campus', 'Vida Estudiantil', 25, true, 'aprobado', null),

  -- Santa Clara (Juticalpa)
  ('Taller de producción ganadera sostenible',
   'Taller con productores de Olancho sobre manejo de pastos, bienestar animal y reducción de costos en la producción ganadera.',
   'Académico', 'Santa Clara', 10, '09:00', '12:00', 'Finca experimental, aldea La Concepción', 'Carrera de Agronomía', 30, true, 'aprobado', null),

  -- Sagrado Corazón de Jesús (Tegucigalpa)
  ('Simulacro de evacuación por sismo',
   'Simulacro institucional de evacuación. Al escuchar la alarma, sigue las rutas señalizadas hasta el punto de reunión de tu edificio. Participación obligatoria.',
   'Institucional', 'Sagrado Corazón de Jesús', 2, '10:00', '10:45', 'Todos los edificios del campus', 'Comité de Emergencias', null, false, 'aprobado', null),

  -- San José (Tegucigalpa)
  ('Conversatorio de teología y sociedad',
   'Diálogo abierto con docentes de Teología sobre el papel de la fe en los retos sociales de Honduras. Habrá espacio para preguntas.',
   'Académico', 'San José', 4, '18:00', '20:00', 'Salón de usos múltiples', 'Facultad de Teología', 60, true, 'aprobado', null),

  -- Espiritual El Tabor (Valle de Ángeles)
  ('Retiro espiritual de Adviento en El Tabor',
   'Día de retiro con oración, reflexión y convivencia para prepararse a la Navidad. Incluye almuerzo y transporte desde Tegucigalpa.',
   'Pastoral', 'Espiritual El Tabor', 11, '07:00', '16:00', 'Casa de retiros El Tabor', 'Pastoral Universitaria', 40, true, 'aprobado', null),

  -- San Jorge (Olanchito) y San Juan Bautista (Trujillo)
  ('Jornada de orientación para nuevo ingreso en Olanchito',
   'Bienvenida a los estudiantes de nuevo ingreso: recorrido por el campus, uso del portal estudiantil y presentación de los servicios universitarios.',
   'Institucional', 'San Jorge', 6, '08:30', '11:30', 'Salón principal del campus', 'Admisiones', 80, true, 'aprobado', null),
  ('Clínica de primeros auxilios acuáticos en Trujillo',
   'Práctica de rescate básico y RCP en playa con apoyo de la Cruz Roja Hondureña. Cupo limitado por equipo de práctica.',
   'Estudiantil', 'San Juan Bautista', 8, '08:00', '12:00', 'Playa municipal de Trujillo', 'Vida Estudiantil y Cruz Roja Hondureña', 20, true, 'aprobado', null),

  -- Para todos los campus (campus = null)
  ('Encuesta de satisfacción estudiantil',
   'Responde la encuesta anual de satisfacción desde el portal estudiantil. Tus respuestas son anónimas y ayudan a mejorar los servicios de todos los campus.',
   'Institucional', null, 15, null, null, 'En línea (portal estudiantil)', 'Dirección de Calidad', null, false, 'aprobado', null),

  -- Para probar la moderación
  ('Concierto navideño universitario',
   'Concierto con el coro y la orquesta de la universidad, con villancicos tradicionales y música hondureña. Entrada con inscripción previa.',
   'Estudiantil', 'Sagrado Corazón de Jesús', 13, '18:00', '20:00', 'Auditorio principal', 'Coordinación de Arte y Cultura', 200, true, 'pendiente', null),
  ('Hackatón regional San Pedro Sula',
   'Competencia de 12 horas para crear soluciones tecnológicas para la industria de la zona norte. Equipos de 3 a 4 estudiantes.',
   'Académico', 'San Pedro y San Pablo', 16, '08:00', '20:00', 'Laboratorios de cómputo', 'Facultad de Ingeniería', 40, true, 'pendiente', null),
  ('Venta de comida en el campus (duplicada)',
   'Venta de comida típica para recaudar fondos para la graduación. Se aceptan pedidos con anticipación.',
   'Estudiantil', 'Sagrado Corazón de Jesús', 3, '11:00', '14:00', 'Cafetería', 'Asociación de Estudiantes', null, false, 'retirado',
   'Publicación duplicada: ya existe un aviso con la misma información. Unificar en uno solo.')
) as s(titulo, descripcion, categoria, campus, dias, hora, hora_fin, lugar, organizador, cupo, inscripcion, estado, nota)
on conflict (titulo) do update set
  descripcion = excluded.descripcion, categoria_id = excluded.categoria_id, campus_id = excluded.campus_id,
  fecha = excluded.fecha, hora = excluded.hora, hora_fin = excluded.hora_fin,
  lugar = excluded.lugar, organizador = excluded.organizador, cupo = excluded.cupo,
  permite_inscripcion = excluded.permite_inscripcion, activo = excluded.activo,
  estado = excluded.estado, nota_moderacion = excluded.nota_moderacion;

-- 10.3 Actividades de prueba originales: Tegucigalpa, excepto los avisos
--      institucionales que aplican a TODOS los campus (campus = null)
update public.avisos
   set campus_id = (select id from public.campus where nombre = 'Sagrado Corazón de Jesús')
 where titulo in ('Conferencia: Inteligencia Artificial aplicada a la empresa',
                  'Torneo de fútbol sala interfacultades', 'Taller de primeros auxilios',
                  'Misa de Adviento', 'Feria de proyectos de Ingeniería en Sistemas',
                  'Jornada de donación de sangre', 'Charla de orientación vocacional',
                  'Hackatón KOFE 2026');
update public.avisos set campus_id = null
 where titulo in ('Cancelación de período', 'Fecha límite de pago de matrícula');

-- 10.4 Inscripciones de prueba (cada estudiante en actividades de su campus)
insert into public.inscripciones (usuario_id, aviso_id)
select p.id, a.id
from (values
  ('ana@kofe.test',     'Congreso de Emprendimiento Sampedrano'),
  ('luis@kofe.test',    'Congreso de Emprendimiento Sampedrano'),
  ('luis@kofe.test',    'Torneo de baloncesto San Pedro y San Pablo'),
  ('ana@kofe.test',     'Charla: salud mental en época de exámenes'),
  ('luis@kofe.test',    'Charla: salud mental en época de exámenes'),
  ('maria@kofe.test',   'Limpieza de playa con voluntariado universitario'),
  ('jose@kofe.test',    'Misa de acción de gracias del campus Dios Espíritu Santo'),
  ('daniela@kofe.test', 'Jornada de reforestación en Siguatepeque'),
  ('sofia@kofe.test',   'Recorrido histórico por Santa Rosa de Copán'),
  ('andrea@kofe.test',  'Taller de producción ganadera sostenible')
) as s(correo, titulo)
join public.perfiles p on p.correo = s.correo
join public.avisos   a on a.titulo = s.titulo
on conflict (usuario_id, aviso_id) do nothing;

-- 10.5 Recordatorios de prueba
insert into public.recordatorios (usuario_id, aviso_id)
select p.id, a.id
from (values
  ('maria@kofe.test', 'Taller de turismo sostenible en Atlántida'),
  ('jose@kofe.test',  'Feria agroindustrial del Sur'),
  ('olman@kofe.test', 'Simulacro de evacuación por sismo'),
  ('carlos@kofe.test','Festival cultural del Oriente')
) as s(correo, titulo)
join public.perfiles p on p.correo = s.correo
join public.avisos   a on a.titulo = s.titulo
on conflict (usuario_id, aviso_id) do nothing;


-- =====================================================================
-- 23. ADMINISTRADOR Y MODERADOR POR CAMPUS  (= supabase/migrations/20261210000500_personal_por_campus.sql)
-- =====================================================================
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


-- =====================================================================
-- 24. CAMPUS CONFIRMADO  (= supabase/migrations/20261210000600_campus_confirmado.sql)
-- =====================================================================
-- =====================================================================
-- CAMPUS CONFIRMADO (el estudiante ya no puede cambiarlo)
--   · Al entrar, la app le pide al estudiante CONFIRMAR el campus que
--     tiene guardado en la base. Si no tiene campus, lo elige una vez.
--   · Después de confirmarlo (o elegirlo) ya no lo puede modificar desde
--     la app. Así sus inscripciones nunca quedan en otro campus.
--   · Si un estudiante quedó en el campus equivocado, se corrige en el
--     SQL Editor (ver el final del archivo).
-- =====================================================================

-- 1. Marca de confirmación (las cuentas existentes deberán confirmar al entrar)
alter table public.perfiles add column if not exists campus_confirmado boolean not null default false;

-- 2. Perfil con la marca de confirmación
drop function if exists public.mi_perfil();
create function public.mi_perfil()
returns table (id uuid, cuenta text, nombre text, correo text, rol text, foto_url text, notif_correo boolean,
               campus_id bigint, campus text, campus_ciudad text, campus_confirmado boolean)
language sql stable security definer set search_path = public
as $$
  select p.id, p.cuenta, p.nombre, p.correo, p.rol, p.foto_url, p.notif_correo,
         p.campus_id, k.nombre, k.ciudad, p.campus_confirmado
  from public.perfiles p
  left join public.campus k on k.id = p.campus_id
  where p.id = auth.uid();
$$;

-- 3. Elegir campus: SOLO si todavía no tiene (queda confirmado de una vez)
create or replace function public.cambiar_mi_campus(p_campus_id bigint)
returns void
language plpgsql security definer set search_path = public
as $$
declare v uuid := public._usuario_actual();
begin
  if public.es_personal() then
    raise exception 'El campus del personal lo asigna la administración general';
  end if;
  if exists (select 1 from public.perfiles p where p.id = v and p.campus_id is not null) then
    raise exception 'Tu campus ya está registrado y no se puede cambiar. Si es incorrecto, comunícate con la administración.';
  end if;
  if p_campus_id is null or not exists (select 1 from public.campus k where k.id = p_campus_id and k.activo) then
    raise exception 'Campus no válido';
  end if;
  update public.perfiles set campus_id = p_campus_id, campus_confirmado = true where id = v;
end;
$$;

-- 4. Confirmar el campus que ya tiene registrado
create or replace function public.confirmar_mi_campus()
returns void
language plpgsql security definer set search_path = public
as $$
declare v uuid := public._usuario_actual();
begin
  update public.perfiles set campus_confirmado = true where id = v and campus_id is not null;
  if not found then raise exception 'Todavía no tienes campus: elígelo primero'; end if;
end;
$$;

-- 5. Permisos
revoke execute on function public.mi_perfil(), public.cambiar_mi_campus(bigint), public.confirmar_mi_campus()
  from public, anon;
grant execute on function public.mi_perfil(), public.cambiar_mi_campus(bigint), public.confirmar_mi_campus()
  to authenticated;

-- 6. El personal no necesita confirmar (su campus lo asigna la administración)
update public.perfiles set campus_confirmado = true where rol in ('Administrador', 'Moderador');

-- =====================================================================
-- Corregir el campus de un estudiante (solo desde el SQL Editor):
-- update public.perfiles
--    set campus_id = (select id from public.campus where nombre = 'San Isidro'),
--        campus_confirmado = false            -- se le vuelve a pedir confirmar
--  where correo = 'estudiante@ejemplo.com';
-- =====================================================================


-- =====================================================================
-- 25. MODERADOR SIEMPRE CON CAMPUS  (= supabase/migrations/20261210000700_moderador_con_campus.sql)
-- =====================================================================
-- =====================================================================
-- MODERADOR SIEMPRE CON CAMPUS
--   Un usuario sin campus que se vuelve Moderador quedaría como
--   moderador GENERAL (de los 12 campus). Por eso solo se puede hacer
--   moderador a quien ya tiene campus; será moderador de ese campus.
--   (Los moderadores generales se crean solo desde el SQL Editor.)
-- =====================================================================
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
  if p_rol = 'Moderador' and v_campus is null then
    raise exception 'Este usuario no tiene campus: solo se puede hacer moderador a alguien con campus';
  end if;
  update public.perfiles set rol = p_rol where id = p_usuario;
end;
$$;

revoke execute on function public.cambiar_rol(uuid, text) from public, anon;
grant execute on function public.cambiar_rol(uuid, text) to authenticated;


-- =====================================================================
-- 26. NOMBRE CON LETRAS  (= supabase/migrations/20261210000800_nombre_con_letras.sql)
-- =====================================================================
-- =====================================================================
-- NOMBRE CON AL MENOS 2 PALABRAS CON LETRAS
--   Antes se aceptaba un nombre hecho solo de signos (". -"). Ahora el
--   nombre debe tener al menos 2 palabras con letras (nombre y apellido),
--   igual que valida el formulario (validarNombre en validaciones.js).
-- =====================================================================

-- 1. Corregir nombres existentes que no cumplen (para poder crear la regla)
update public.perfiles
   set nombre = case
     when nombre ~ '[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]' and char_length(btrim(nombre)) <= 73 then btrim(nombre) || ' UNICAH'
     else 'Usuario UNICAH' end
 where not (nombre ~ '[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]\S*\s+(\S*\s+)*\S*[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]');

-- 2. Regla: formato de siempre + al menos 2 palabras con letras
alter table public.perfiles drop constraint if exists perfiles_nombre_formato;
alter table public.perfiles add  constraint perfiles_nombre_formato
  check (char_length(btrim(nombre)) between 3 and 80
         and nombre ~ '^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ''. -]+$'
         and nombre ~ '[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]\S*\s+(\S*\s+)*\S*[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]');

-- 3. Usuarios creados desde el panel de Supabase (sin nombre): el nombre
--    que se arma con el correo se completa para que tenga 2 palabras
create or replace function public._crear_perfil()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cuenta text := nullif(btrim(new.raw_user_meta_data ->> 'cuenta'), '');
  v_nombre text := nullif(regexp_replace(btrim(coalesce(new.raw_user_meta_data ->> 'nombre', '')), '\s+', ' ', 'g'), '');
  v_campus bigint;
begin
  if v_cuenta is not null and exists (select 1 from public.perfiles p where p.cuenta = v_cuenta) then
    raise exception 'El número de cuenta ya está registrado';
  end if;

  if v_nombre is null then
    v_nombre := btrim(regexp_replace(split_part(new.email, '@', 1), '[^A-Za-z]+', ' ', 'g'));
    if char_length(v_nombre) < 3 then v_nombre := 'Usuario'; end if;
    v_nombre := left(v_nombre, 70);
    if v_nombre !~ '[A-Za-z]\S*\s+\S*[A-Za-z]' then v_nombre := v_nombre || ' UNICAH'; end if;
  end if;

  -- Campus: solo si es un número de un campus existente (si no, queda vacío)
  if coalesce(new.raw_user_meta_data ->> 'campus_id', '') ~ '^[0-9]{1,9}$' then
    select k.id into v_campus from public.campus k
     where k.id = (new.raw_user_meta_data ->> 'campus_id')::bigint and k.activo;
  end if;

  insert into public.perfiles (id, cuenta, nombre, correo, rol, campus_id)
  values (new.id, v_cuenta, v_nombre, new.email, 'Estudiante', v_campus);
  return new;
end;
$$;


-- =====================================================================
-- 27. CORREGIR EL CAMPUS AL CONFIRMARLO  (= supabase/migrations/20261210000900_corregir_campus_al_confirmar.sql)
-- =====================================================================
-- =====================================================================
-- CORREGIR EL CAMPUS AL CONFIRMARLO (una sola vez)
--   · Mientras el estudiante NO ha confirmado su campus, puede elegir
--     otro (si el que tiene registrado no es el suyo). Al hacerlo queda
--     confirmado y ya no se puede volver a cambiar.
--   · Sus inscripciones y recordatorios de actividades FUTURAS de otro
--     campus se cancelan (para que no ocupen cupo escondidas).
-- =====================================================================
create or replace function public.cambiar_mi_campus(p_campus_id bigint)
returns void
language plpgsql security definer set search_path = public
as $$
declare v uuid := public._usuario_actual();
begin
  if public.es_personal() then
    raise exception 'El campus del personal lo asigna la administración general';
  end if;
  if exists (select 1 from public.perfiles p where p.id = v and p.campus_id is not null and p.campus_confirmado) then
    raise exception 'Tu campus ya está confirmado y no se puede cambiar. Si es incorrecto, comunícate con la administración.';
  end if;
  if p_campus_id is null or not exists (select 1 from public.campus k where k.id = p_campus_id and k.activo) then
    raise exception 'Campus no válido';
  end if;

  -- Cancela lo que quedaría en otro campus (solo actividades que no han terminado)
  delete from public.inscripciones i
   using public.avisos a
   where i.aviso_id = a.id and i.usuario_id = v
     and a.campus_id is not null and a.campus_id <> p_campus_id
     and not public.esta_finalizado(a.fecha, a.hora_fin);
  delete from public.recordatorios r
   using public.avisos a
   where r.aviso_id = a.id and r.usuario_id = v
     and a.campus_id is not null and a.campus_id <> p_campus_id;

  update public.perfiles set campus_id = p_campus_id, campus_confirmado = true where id = v;
end;
$$;

revoke execute on function public.cambiar_mi_campus(bigint) from public, anon;
grant execute on function public.cambiar_mi_campus(bigint) to authenticated;


-- =====================================================================
-- 28. RETIRO AUTOMÁTICO DE PENDIENTES VENCIDAS  (= supabase/migrations/20261210001000_retiro_automatico.sql)
-- =====================================================================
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


-- =====================================================================
-- FIN DEL SCRIPT
-- =====================================================================
