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
