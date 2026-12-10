/* =====================================================================
   notificar-push — Notificaciones push (llegan aunque la app esté cerrada)
   Tipos:
     · recordatorios → lo llama pg_cron cada 10 min (encabezado x-cron-secret)
         - "Hoy 21:43 – Actividad" / "Mañana …" (una vez, entre 6:00 y 21:59)
         - "Empieza en N min: Actividad" (en la hora previa al inicio)
     · nuevo_aviso   → un moderador aprobó una actividad
     · pendiente_moderacion → el administrador creó o editó una actividad:
         avisa a los moderadores de ese campus y a los generales
     · prueba        → el usuario acaba de activar las notificaciones
   Secretos: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:…),
             CRON_SECRET (el mismo de notificar-correo).
   Desplegar con: supabase functions deploy notificar-push --no-verify-jwt
   ===================================================================== */
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

const fmtHora = (hora: string | null) => (hora ? String(hora).slice(0, 5) : '');

type Sub = { id: number; usuario_id: string; endpoint: string; p256dh: string; auth: string };
type Mensaje = { titulo: string; cuerpo: string; ruta?: string; tag?: string };

/* Envía un mensaje a una lista de dispositivos. Borra los que ya no existen. */
async function enviar(admin: SupabaseClient, subs: Sub[], m: Mensaje): Promise<number> {
  const vapidDetails = {
    subject: Deno.env.get('VAPID_SUBJECT') || 'mailto:avisos@unicah.edu',
    publicKey: Deno.env.get('VAPID_PUBLIC_KEY') || '',
    privateKey: Deno.env.get('VAPID_PRIVATE_KEY') || '',
  };
  if (!vapidDetails.publicKey || !vapidDetails.privateKey) {
    throw new Error('Faltan secretos VAPID_PUBLIC_KEY o VAPID_PRIVATE_KEY');
  }

  const payload = JSON.stringify({ ruta: '#/registro/avisos', ...m });
  let ok = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      const det = webpush.generateRequestDetails(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payload,
        { vapidDetails, TTL: 12 * 3600, urgency: 'high' },
      );
      const res = await fetch(det.endpoint, { method: det.method, headers: det.headers, body: det.body });
      if (res.status === 404 || res.status === 410) {
        await admin.from('push_suscripciones').delete().eq('id', s.id);   // dispositivo dado de baja
      } else if (res.ok) {
        ok++;
      } else {
        console.warn('Push rechazado', res.status, await res.text());
      }
    } catch (e) {
      console.warn('Push falló', e instanceof Error ? e.message : e);
    }
  }));
  return ok;
}

/* Registra en la bitácora; devuelve false si ya se había enviado */
async function marcar(admin: SupabaseClient, avisoId: number, usuarioId: string | null, tipo: string) {
  const { error } = await admin.from('notificaciones_push_log')
    .insert({ aviso_id: avisoId, usuario_id: usuarioId, tipo });
  return !error;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceKey);
    const body = await req.json().catch(() => ({}));
    const tipo = String(body?.tipo || '');

    // ------------------------------------------------------------------
    // CASO 1: Recordatorios (pg_cron cada 10 minutos)
    // ------------------------------------------------------------------
    if (tipo === 'recordatorios') {
      const cronSecret = Deno.env.get('CRON_SECRET');
      if (!cronSecret || req.headers.get('x-cron-secret') !== cronSecret) {
        return json({ error: 'No autorizado' }, 401);
      }

      const { data: ahoraRaw } = await admin.rpc('ahora_hn');
      const ahoraStr = String(ahoraRaw).replace(' ', 'T').slice(0, 19);     // hora de Honduras
      const ahoraMs = Date.parse(`${ahoraStr}Z`);
      const hoy = ahoraStr.slice(0, 10);
      const horaActual = Number(ahoraStr.slice(11, 13));
      const manana = new Date(ahoraMs + 86400000).toISOString().slice(0, 10);
      const horarioDia = horaActual >= 6 && horaActual < 22;   // no despertar a nadie de madrugada

      const { data: avisos } = await admin.from('avisos')
        .select('id, titulo, fecha, hora, hora_fin, lugar')
        .eq('activo', true)
        .eq('estado', 'aprobado')
        .in('fecha', [hoy, manana]);

      let enviados = 0;
      for (const a of avisos || []) {
        const finMs = Date.parse(`${a.fecha}T${a.hora_fin ? String(a.hora_fin).slice(0, 8) : '23:59:59'}Z`);
        if (finMs < ahoraMs) continue;                              // ya finalizó

        const esHoy = a.fecha === hoy;
        const faltan = esHoy && a.hora
          ? Math.round((Date.parse(`${a.fecha}T${String(a.hora).slice(0, 8)}Z`) - ahoraMs) / 60000)
          : null;
        const pronto = faltan !== null && faltan >= 0 && faltan <= 60;
        if (!pronto && !horarioDia) continue;

        const [{ data: insc }, { data: recs }] = await Promise.all([
          admin.from('inscripciones').select('usuario_id').eq('aviso_id', a.id),
          admin.from('recordatorios').select('usuario_id').eq('aviso_id', a.id),
        ]);
        const inscritos = new Set((insc || []).map((x) => x.usuario_id));
        const ids = Array.from(new Set([...inscritos, ...(recs || []).map((x) => x.usuario_id)]));
        if (!ids.length) continue;

        const { data: subs } = await admin.from('push_suscripciones')
          .select('id, usuario_id, endpoint, p256dh, auth').in('usuario_id', ids);
        const porUsuario = new Map<string, Sub[]>();
        (subs || []).forEach((s) => porUsuario.set(s.usuario_id, [...(porUsuario.get(s.usuario_id) || []), s]));

        const cuando = esHoy ? 'Hoy' : 'Mañana';
        const tipoDia = `rec-${esHoy ? 'hoy' : 'manana'}-${a.fecha}`;
        for (const [uid, lista] of porUsuario) {
          if (pronto) {
            await marcar(admin, a.id, uid, tipoDia);                // ya no hace falta el aviso del día
            if (await marcar(admin, a.id, uid, `pronto-${a.fecha}`)) {
              enviados += await enviar(admin, lista, {
                titulo: `Empieza en ${faltan} min: ${a.titulo}`,
                cuerpo: a.lugar || 'Actividad UNICAH',
                tag: `pronto-${a.id}-${a.fecha}`,
              });
            }
          } else if (await marcar(admin, a.id, uid, tipoDia)) {
            const hora = a.hora ? ` ${fmtHora(a.hora)}` : '';
            enviados += await enviar(admin, lista, {
              titulo: `${cuando}${hora} – ${a.titulo}`,
              cuerpo: `${a.lugar ? `${a.lugar} · ` : ''}${inscritos.has(uid) ? 'Estás inscrito' : 'Recordatorio activado'}`,
              tag: `rec-${a.id}-${a.fecha}-${cuando}`,
            });
          }
        }
      }
      return json({ ok: true, enviados });
    }

    // ------------------------------------------------------------------
    // Los demás casos requieren la sesión del usuario
    // ------------------------------------------------------------------
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: req.headers.get('Authorization') || '' } },
    });
    const { data: authData, error: authErr } = await userClient.auth.getUser();
    if (authErr || !authData.user) return json({ error: 'Sesión no válida' }, 401);
    const uid = authData.user.id;

    // CASO 2: prueba al activar las notificaciones en este usuario
    if (tipo === 'prueba') {
      const { data: subs } = await admin.from('push_suscripciones')
        .select('id, usuario_id, endpoint, p256dh, auth').eq('usuario_id', uid);
      const enviados = await enviar(admin, subs || [], {
        titulo: 'Avisos UNICAH',
        cuerpo: '¡Listo! Así se verán tus avisos y recordatorios.',
        tag: 'prueba',
      });
      return json({ ok: true, enviados });
    }

    // CASO 3: nueva actividad publicada (la aprueba un Moderador o la muestra el Administrador)
    if (tipo === 'nuevo_aviso') {
      const { data: caller } = await admin.from('perfiles').select('rol').eq('id', uid).single();
      if (!['Administrador', 'Moderador'].includes(caller?.rol)) return json({ error: 'Solo administradores o moderadores' }, 403);

      const avisoId = Number(body?.avisoId);
      const { data: aviso } = await admin.from('avisos')
        .select('id, titulo, hora, activo, estado, campus_id').eq('id', avisoId).single();
      if (!aviso || !aviso.activo || aviso.estado !== 'aprobado') return json({ error: 'Aviso no disponible' }, 404);
      if (!(await marcar(admin, aviso.id, null, 'nuevo_aviso'))) {
        return json({ ok: true, omitido: 'Ya notificado previamente' });
      }

      // Solo a quienes pertenecen al campus de la actividad (o sin campus);
      // si la actividad es para todos los campus, a todos
      let subsQuery = admin.from('push_suscripciones')
        .select('id, usuario_id, endpoint, p256dh, auth').neq('usuario_id', uid);
      if (aviso.campus_id) {
        const { data: perfiles } = await admin.from('perfiles').select('id')
          .or(`campus_id.is.null,campus_id.eq.${Number(aviso.campus_id)}`);
        subsQuery = subsQuery.in('usuario_id', (perfiles || []).map((p) => p.id));
      }
      const { data: subs } = await subsQuery;
      const enviados = await enviar(admin, subs || [], {
        titulo: 'Nueva actividad UNICAH',
        cuerpo: `${aviso.titulo}${aviso.hora ? ` · ${fmtHora(aviso.hora)}` : ''}`,
        tag: `nuevo-${aviso.id}`,
      });
      return json({ ok: true, enviados });
    }

    // CASO 4: actividad en revisión → avisar a los moderadores que la pueden aprobar
    if (tipo === 'pendiente_moderacion') {
      const { data: caller } = await admin.from('perfiles').select('rol').eq('id', uid).single();
      if (caller?.rol !== 'Administrador') return json({ error: 'Solo administradores' }, 403);

      const avisoId = Number(body?.avisoId);
      const { data: aviso } = await admin.from('avisos')
        .select('id, titulo, fecha, hora, estado, campus_id, actualizado_en, campus(nombre)')
        .eq('id', avisoId).single();
      if (!aviso || aviso.estado !== 'pendiente') return json({ error: 'La actividad no está en revisión' }, 404);
      // Una vez por cada versión enviada a revisión (cada edición del admin)
      if (!(await marcar(admin, aviso.id, null, `pendiente-${aviso.actualizado_en}`))) {
        return json({ ok: true, omitido: 'Ya notificado' });
      }

      // Moderadores generales (sin campus) + los del campus de la actividad
      const { data: mods } = await admin.from('perfiles').select('id').eq('rol', 'Moderador')
        .or(aviso.campus_id ? `campus_id.is.null,campus_id.eq.${Number(aviso.campus_id)}` : 'campus_id.is.null');
      const ids = (mods || []).map((m) => m.id);
      if (!ids.length) return json({ ok: true, enviados: 0 });

      const { data: subs } = await admin.from('push_suscripciones')
        .select('id, usuario_id, endpoint, p256dh, auth').in('usuario_id', ids);
      // deno-lint-ignore no-explicit-any
      const campus = (aviso as any).campus?.nombre;
      const enviados = await enviar(admin, subs || [], {
        titulo: 'Actividad por revisar',
        cuerpo: `${aviso.titulo}${campus ? ` · ${campus}` : ' · Todos los campus'}`,
        ruta: '#/registro/moderar',
        tag: `pendiente-${aviso.id}`,
      });
      return json({ ok: true, enviados });
    }

    return json({ error: 'Tipo de notificación no válido' }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Error interno' }, 500);
  }
});
