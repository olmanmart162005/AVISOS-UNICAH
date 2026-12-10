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
