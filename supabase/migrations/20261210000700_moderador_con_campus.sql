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
