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
