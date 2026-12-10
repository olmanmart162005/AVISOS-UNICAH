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
