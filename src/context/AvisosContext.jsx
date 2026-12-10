/* =====================================================================
   AvisosContext — Datos del módulo de Avisos (todo desde Supabase)
   Se monta al entrar a la app de Registro y mantiene:
     · avisos, categorías y recordatorios
     · el estado "finalizado" de cada actividad, recalculado cada minuto
       (si una actividad termina con la app abierta, pasa sola a "Finalizadas")
     · Realtime: cuando un administrador publica una actividad, aparece al
       instante y llega una notificación
     · notificaciones del sistema de los recordatorios (hoy/mañana y
       "empieza en menos de 1 hora")
   ===================================================================== */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as Api from '../lib/api.js';
import { ahoraHN, diasDesdeHoy, estaFinalizado, fmtHora, minutosParaInicio } from '../lib/utilidades.js';
import { notificarSistema } from '../lib/notificaciones.js';
import { useSesion } from './SesionContext.jsx';
import { useUi } from './UiContext.jsx';

const AvisosContext = createContext(null);

export function AvisosProvider({ children }) {
  const { usuario, cerrar } = useSesion();
  const { notificar, conCarga } = useUi();

  const [datos, setDatos] = useState([]);          // tal como vienen de la base
  const [categorias, setCategorias] = useState([]);
  const [recordatoriosBD, setRecordatoriosBD] = useState([]);
  const [estadoCarga, setEstadoCarga] = useState('cargando'); // cargando | listo | error
  const [avisoAbiertoId, setAvisoAbiertoId] = useState(null);
  const [cupoLleno, setCupoLleno] = useState(() => new Set());
  const [ahora, setAhora] = useState(ahoraHN);     // reloj (hora de Honduras)

  /* Errores comunes: si la sesión ya no es válida, se cierra */
  const manejarError = useCallback((e) => {
    const msg = e?.message || 'Ocurrió un error inesperado.';
    if (msg === 'Usuario no válido') {
      notificar('Tu sesión ya no es válida. Vuelve a iniciar sesión.', 'error');
      cerrar();
      return;
    }
    notificar(msg, 'error');
  }, [notificar, cerrar]);

  const cargar = useCallback(async () => {
    if (!usuario) return;
    setEstadoCarga('cargando');
    try {
      const [a, c, r] = await conCarga(() => Promise.all([
        Api.listarAvisos(), Api.listarCategorias(), Api.misRecordatorios()
      ]));
      setDatos(a);
      setCategorias(c);
      setRecordatoriosBD(r);
      setEstadoCarga('listo');
    } catch (e) {
      setEstadoCarga('error');
      manejarError(e);
    }
  }, [usuario, conCarga, manejarError]);

  /* Recarga después de una acción (silenciosa = sin indicador de carga) */
  const refrescar = useCallback(async ({ silenciosa = false } = {}) => {
    if (!usuario) return;
    try {
      const pedir = () => Promise.all([Api.listarAvisos(), Api.misRecordatorios()]);
      const [a, r] = silenciosa ? await pedir() : await conCarga(pedir);
      setDatos(a);
      setRecordatoriosBD(r);
      setEstadoCarga('listo');
    } catch (e) {
      if (!silenciosa) manejarError(e);
    }
  }, [usuario, conCarga, manejarError]);

  useEffect(() => { cargar(); }, [cargar]);

  /* Reloj: cada 30 s recalcula qué actividades ya finalizaron */
  useEffect(() => {
    const t = setInterval(() => setAhora(ahoraHN()), 30000);
    return () => clearInterval(t);
  }, []);

  /* Al volver a la pestaña / app se actualizan los datos */
  useEffect(() => {
    const alVolver = () => { if (document.visibilityState === 'visible') { setAhora(ahoraHN()); refrescar({ silenciosa: true }); } };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, [refrescar]);

  /* Realtime: actividades nuevas o modificadas por un administrador */
  const refrescarRef = useRef(refrescar);
  refrescarRef.current = refrescar;
  useEffect(() => {
    if (!usuario) return undefined;
    let espera;
    return Api.escucharAvisos((cambio) => {
      clearTimeout(espera);
      espera = setTimeout(() => refrescarRef.current({ silenciosa: true }), 400);
      const nuevo = cambio.new;
      if (cambio.eventType === 'INSERT' && nuevo?.activo && nuevo.creado_por !== usuario.id) {
        notificar(`Nueva actividad: ${nuevo.titulo}`, 'info');
        notificarSistema(`nuevo-${nuevo.id}`, 'Nueva actividad UNICAH', {
          cuerpo: `${nuevo.titulo}${nuevo.hora ? ` · ${fmtHora(nuevo.hora)}` : ''}`,
          ruta: '#/registro/avisos'
        });
      }
    });
  }, [usuario, notificar]);

  /* Avisos con el estado "finalizado" al minuto */
  const todos = useMemo(
    () => datos.map((a) => ({ ...a, finalizado: Boolean(a.finalizado) || estaFinalizado(a, ahora) })),
    [datos, ahora]
  );
  // Los estudiantes solo ven las publicadas; el admin ve todas en su panel
  const avisos = useMemo(() => todos.filter((a) => a.activo !== false), [todos]);

  const recordatorios = useMemo(() => {
    const fin = new Set(todos.filter((a) => a.finalizado).map((a) => a.id));
    return recordatoriosBD.filter((r) => !fin.has(r.aviso_id));
  }, [recordatoriosBD, todos]);

  /* Notificaciones del sistema para los recordatorios */
  useEffect(() => {
    recordatorios.forEach((r) => {
      const hora = r.hora ? ` ${fmtHora(r.hora)}` : '';
      notificarSistema(`rec-${r.aviso_id}-${r.fecha}-${r.cuando}`, `${r.cuando}${hora} – ${r.titulo}`, {
        cuerpo: `${r.lugar ? `${r.lugar} · ` : ''}${r.motivo === 'Inscrito' ? 'Estás inscrito' : 'Recordatorio activado'}`,
        ruta: '#/registro/avisos'
      });
      const faltan = minutosParaInicio(r, ahora);
      if (faltan !== null && faltan >= 0 && faltan <= 60) {
        notificarSistema(`pronto-${r.aviso_id}-${r.fecha}`, `Empieza en ${faltan} min: ${r.titulo}`, {
          cuerpo: r.lugar || '', ruta: '#/registro/avisos'
        });
      }
    });
  }, [recordatorios, ahora]);

  /* Abrir el detalle: marca como leído (optimista) */
  const abrirAviso = useCallback((id) => {
    setAvisoAbiertoId(id);
    const aviso = datos.find((a) => a.id === id);
    if (aviso && !aviso.leido) {
      setDatos((lista) => lista.map((a) => (a.id === id ? { ...a, leido: true } : a)));
      Api.marcarLeido(id).catch((e) => {
        setDatos((lista) => lista.map((a) => (a.id === id ? { ...a, leido: false } : a)));
        manejarError(e);
      });
    }
  }, [datos, manejarError]);

  const cerrarAviso = useCallback(() => setAvisoAbiertoId(null), []);

  const inscribirse = useCallback(async (id) => {
    const aviso = datos.find((a) => a.id === id);
    try {
      const r = await conCarga(() => Api.inscribirse(id));
      if (r.mensaje === 'Inscripción realizada') {
        Api.enviarCorreoAviso('inscripcion', id);
      }
      const pronto = aviso && diasDesdeHoy(aviso.fecha) <= 1;
      notificar(pronto ? `${r.mensaje}. Aparecerá en tus recordatorios.` : `${r.mensaje}.`, 'success');
    } catch (e) {
      if (e.message === 'Cupo lleno') {
        setCupoLleno((s) => new Set(s).add(id));
        notificar('Cupo lleno: ya no hay espacios disponibles para esta actividad.', 'error');
      } else {
        manejarError(e);
      }
    }
    await refrescar();
  }, [datos, conCarga, notificar, manejarError, refrescar]);

  const cancelarInscripcion = useCallback(async (id) => {
    try {
      const r = await conCarga(() => Api.cancelarInscripcion(id));
      setCupoLleno((s) => { const n = new Set(s); n.delete(id); return n; });
      notificar(r.mensaje, r.ok ? 'success' : 'info');
    } catch (e) {
      manejarError(e);
    }
    await refrescar();
  }, [conCarga, notificar, manejarError, refrescar]);

  const alternarRecordatorio = useCallback(async (id) => {
    try {
      const activo = await conCarga(() => Api.alternarRecordatorio(id));
      notificar(activo ? 'Recordatorio activado' : 'Recordatorio quitado', activo ? 'success' : 'info');
    } catch (e) {
      manejarError(e);
    }
    await refrescar();
  }, [conCarga, notificar, manejarError, refrescar]);

  // "Nuevos" = sin leer, publicados y que todavía no finalizan
  const noLeidos = useMemo(() => avisos.filter((a) => !a.leido && !a.finalizado).length, [avisos]);
  const avisoAbierto = useMemo(() => todos.find((a) => a.id === avisoAbiertoId) || null, [todos, avisoAbiertoId]);

  const valor = {
    avisos, todos, categorias, recordatorios, estadoCarga, noLeidos, cupoLleno,
    avisoAbierto, abrirAviso, cerrarAviso, manejarError,
    cargar, refrescar, inscribirse, cancelarInscripcion, alternarRecordatorio
  };
  return <AvisosContext.Provider value={valor}>{children}</AvisosContext.Provider>;
}

export const useAvisos = () => useContext(AvisosContext);
