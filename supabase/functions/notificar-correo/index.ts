import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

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

function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)
  );
}

function fmtFecha(fecha: string): string {
  const [y, m, d] = String(fecha).split('-');
  return y && m && d ? `${d}/${m}/${y}` : String(fecha);
}

function fmtHora(hora: string | null): string {
  return hora ? String(hora).slice(0, 5) : 'Todo el día';
}

function correoEnviable(correo: string | null | undefined): boolean {
  return Boolean(correo && !correo.toLowerCase().endsWith('@kofe.test'));
}

async function enviarBrevo(
  destinatarios: Array<{ email: string; name?: string }>,
  asunto: string,
  html: string,
) {
  const apiKey = Deno.env.get('BREVO_API_KEY');
  const fromEmail = Deno.env.get('MAIL_FROM_EMAIL');
  const fromName = Deno.env.get('MAIL_FROM_NAME') || 'Avisos UNICAH';
  if (!apiKey || !fromEmail) {
    throw new Error('Faltan secretos BREVO_API_KEY o MAIL_FROM_EMAIL');
  }

  const LOTE = 50;
  for (let i = 0; i < destinatarios.length; i += LOTE) {
    const grupo = destinatarios.slice(i, i + LOTE);
    const payload = grupo.length === 1
      ? {
          sender: { email: fromEmail, name: fromName },
          to: [grupo[0]],
          subject: asunto,
          htmlContent: html,
        }
      : {
          sender: { email: fromEmail, name: fromName },
          to: [{ email: fromEmail, name: fromName }],
          bcc: grupo,
          subject: asunto,
          htmlContent: html,
        };

    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const detalle = await res.text();
      throw new Error(`Brevo error (${res.status}): ${detalle}`);
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const appUrl = (Deno.env.get('APP_URL') || '').replace(/\/+$/, '');

    const admin = createClient(supabaseUrl, serviceKey);
    const body = await req.json();
    const tipo = String(body?.tipo || '');
    const avisoId = body?.avisoId ? Number(body.avisoId) : null;

    // ------------------------------------------------------------------
    // CASO 1: Recordatorios diarios ejecutados por pg_cron
    // ------------------------------------------------------------------
    if (tipo === 'recordatorios_diarios') {
      const cronSecret = Deno.env.get('CRON_SECRET');
      if (!cronSecret || req.headers.get('x-cron-secret') !== cronSecret) {
        return json({ error: 'No autorizado' }, 401);
      }

      const { data: hoy } = await admin.rpc('hoy_hn');
      const fechaHoy = String(hoy);
      const fechaManana = new Date(`${fechaHoy}T00:00:00Z`);
      fechaManana.setUTCDate(fechaManana.getUTCDate() + 1);
      const mananaStr = fechaManana.toISOString().slice(0, 10);

      const { data: avisos } = await admin
        .from('avisos')
        .select('id, titulo, fecha, hora, hora_fin, lugar')
        .eq('activo', true)
        .eq('estado', 'aprobado')
        .in('fecha', [fechaHoy, mananaStr]);

      let enviados = 0;
      for (const a of avisos || []) {
        const { data: fin } = await admin.rpc('esta_finalizado', {
          p_fecha: a.fecha,
          p_hora_fin: a.hora_fin,
        });
        if (fin) continue;

        const tipoLog = a.fecha === fechaHoy ? 'recordatorio_hoy' : 'recordatorio_manana';
        const etiqueta = a.fecha === fechaHoy ? 'Hoy' : 'Mañana';

        const [{ data: insc }, { data: recs }] = await Promise.all([
          admin.from('inscripciones').select('usuario_id').eq('aviso_id', a.id),
          admin.from('recordatorios').select('usuario_id').eq('aviso_id', a.id),
        ]);
        const ids = Array.from(new Set([...(insc || []), ...(recs || [])].map((x) => x.usuario_id)));
        if (!ids.length) continue;

        const { data: perfiles } = await admin
          .from('perfiles')
          .select('id, nombre, correo, notif_correo')
          .in('id', ids)
          .eq('notif_correo', true);

        for (const p of perfiles || []) {
          if (!correoEnviable(p.correo)) continue;

          const { data: logRow, error: dup } = await admin
            .from('notificaciones_correo_log')
            .insert({ aviso_id: a.id, usuario_id: p.id, tipo: tipoLog })
            .select('id')
            .single();
          if (dup || !logRow) continue;

          const html = `
            <h2>Recordatorio (${esc(etiqueta)}): ${esc(a.titulo)}</h2>
            <p>Hola <strong>${esc(p.nombre)}</strong>,</p>
            <p>Te recordamos que esta actividad está programada para <strong>${esc(etiqueta)} (${esc(fmtFecha(a.fecha))})</strong> · ${esc(fmtHora(a.hora))}.</p>
            ${a.lugar ? `<p><strong>Lugar:</strong> ${esc(a.lugar)}</p>` : ''}
            ${appUrl ? `<p><a href="${esc(appUrl)}/#/registro/avisos">Abrir Avisos UNICAH</a></p>` : ''}
          `;
          try {
            await enviarBrevo([{ email: p.correo, name: p.nombre }], `Recordatorio (${etiqueta}): ${a.titulo}`, html);
            enviados++;
          } catch (err) {
            await admin.from('notificaciones_correo_log').delete().eq('id', logRow.id);
            throw err;
          }
        }
      }
      return json({ ok: true, enviados });
    }

    // ------------------------------------------------------------------
    // Validar sesión del usuario que invoca la función
    // ------------------------------------------------------------------
    const authHeader = req.headers.get('Authorization') || '';
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: authData, error: authErr } = await userClient.auth.getUser();
    if (authErr || !authData.user) return json({ error: 'Sesión no válida' }, 401);
    const uid = authData.user.id;

    if (!avisoId) return json({ error: 'avisoId requerido' }, 400);

    const { data: aviso } = await admin
      .from('avisos')
      .select('id, titulo, descripcion, fecha, hora, lugar, organizador, activo, estado, campus_id')
      .eq('id', avisoId)
      .single();
    if (!aviso || !aviso.activo || aviso.estado !== 'aprobado') return json({ error: 'Aviso no disponible' }, 404);

    // ------------------------------------------------------------------
    // CASO 2: Nuevo aviso publicado (al aprobarlo el Moderador o al mostrarlo el Administrador)
    // ------------------------------------------------------------------
    if (tipo === 'nuevo_aviso') {
      const { data: caller } = await admin.from('perfiles').select('rol').eq('id', uid).single();
      if (!['Administrador', 'Moderador'].includes(caller?.rol)) return json({ error: 'Solo administradores o moderadores' }, 403);

      const { data: logRow, error: logErr } = await admin
        .from('notificaciones_correo_log')
        .insert({ aviso_id: aviso.id, usuario_id: null, tipo: 'nuevo_aviso' })
        .select('id')
        .single();
      if (logErr || !logRow) return json({ ok: true, omitido: 'Ya notificado previamente' });

      // Solo a quienes pertenecen al campus de la actividad (o sin campus);
      // si la actividad es para todos los campus, a todos
      let consulta = admin
        .from('perfiles')
        .select('nombre, correo')
        .eq('notif_correo', true)
        .neq('id', uid);
      if (aviso.campus_id) consulta = consulta.or(`campus_id.is.null,campus_id.eq.${Number(aviso.campus_id)}`);
      const { data: destinatarios } = await consulta;

      const lista = (destinatarios || [])
        .filter((p) => correoEnviable(p.correo))
        .map((p) => ({ email: p.correo, name: p.nombre }));

      if (!lista.length) return json({ ok: true, enviados: 0 });

      const html = `
        <h2>Nueva actividad UNICAH: ${esc(aviso.titulo)}</h2>
        <p>${esc(aviso.descripcion).replace(/\n/g, '<br>')}</p>
        <ul>
          <li><strong>Fecha:</strong> ${esc(fmtFecha(aviso.fecha))}</li>
          <li><strong>Hora:</strong> ${esc(fmtHora(aviso.hora))}</li>
          ${aviso.lugar ? `<li><strong>Lugar:</strong> ${esc(aviso.lugar)}</li>` : ''}
          ${aviso.organizador ? `<li><strong>Organiza:</strong> ${esc(aviso.organizador)}</li>` : ''}
        </ul>
        ${appUrl ? `<p><a href="${esc(appUrl)}/#/registro/avisos">Ver en Avisos UNICAH</a></p>` : ''}
      `;
      try {
        await enviarBrevo(lista, `Nuevo aviso UNICAH: ${aviso.titulo}`, html);
      } catch (err) {
        await admin.from('notificaciones_correo_log').delete().eq('id', logRow.id);
        throw err;
      }
      return json({ ok: true, enviados: lista.length });
    }

    // ------------------------------------------------------------------
    // CASO 3: Comprobante de inscripción (usuario inscrito)
    // ------------------------------------------------------------------
    if (tipo === 'inscripcion') {
      const { data: insc } = await admin
        .from('inscripciones')
        .select('id')
        .eq('aviso_id', aviso.id)
        .eq('usuario_id', uid)
        .maybeSingle();
      if (!insc) return json({ error: 'No estás inscrito en este aviso' }, 400);

      const { data: perfil } = await admin
        .from('perfiles')
        .select('nombre, correo, notif_correo')
        .eq('id', uid)
        .single();
      if (!perfil?.notif_correo || !correoEnviable(perfil.correo)) {
        return json({ ok: true, omitido: true });
      }

      const html = `
        <h2>Inscripción confirmada</h2>
        <p>Hola <strong>${esc(perfil.nombre)}</strong>, tu inscripción fue registrada correctamente:</p>
        <ul>
          <li><strong>Actividad:</strong> ${esc(aviso.titulo)}</li>
          <li><strong>Fecha:</strong> ${esc(fmtFecha(aviso.fecha))}</li>
          <li><strong>Hora:</strong> ${esc(fmtHora(aviso.hora))}</li>
          ${aviso.lugar ? `<li><strong>Lugar:</strong> ${esc(aviso.lugar)}</li>` : ''}
        </ul>
        ${appUrl ? `<p><a href="${esc(appUrl)}/#/registro/inscripciones">Ver mis inscripciones</a></p>` : ''}
      `;
      await enviarBrevo(
        [{ email: perfil.correo, name: perfil.nombre }],
        `Inscripción confirmada: ${aviso.titulo}`,
        html,
      );
      return json({ ok: true, enviados: 1 });
    }

    return json({ error: 'Tipo de notificación no válido' }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Error interno' }, 500);
  }
});
