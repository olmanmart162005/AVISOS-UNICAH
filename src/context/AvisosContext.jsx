/* =====================================================================
   AvisosContext — Datos del módulo de Avisos (todo desde Supabase)
   Se monta al entrar a la app de Registro y mantiene:
     · avisos, categorías y recordatorios
     · el aviso abierto en el modal de detalle
     · las acciones: inscribirse, cancelar, recordatorio, marcar leído
   ===================================================================== */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as Api from '../lib/api.js';
import { diasDesdeHoy } from '../lib/utilidades.js';
import { useSesion } from './SesionContext.jsx';
import { useUi } from './UiContext.jsx';

const AvisosContext = createContext(null);

export function AvisosProvider({ children }) {
  const { usuario, cerrar } = useSesion();
  const { notificar, conCarga } = useUi();

  const [avisos, setAvisos] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [recordatorios, setRecordatorios] = useState([]);
  const [estadoCarga, setEstadoCarga] = useState('cargando'); // cargando | listo | error
  const [avisoAbiertoId, setAvisoAbiertoId] = useState(null);
  const [cupoLleno, setCupoLleno] = useState(() => new Set()); // avisos donde la BD dijo "Cupo lleno"

  /* Errores comunes: si el usuario ya no existe, se cierra la sesión */
  const manejarError = useCallback((e) => {
    const msg = e?.message || 'Ocurrió un error inesperado.';
    if (msg === 'Usuario no válido') {
      notificar('Tu sesión ya no es válida. Vuelve a iniciar sesión.', 'error');
      cerrar();
      return;
    }
    notificar(msg, 'error');
  }, [notificar, cerrar]);

  /* Carga inicial: avisos + categorías + recordatorios */
  const cargar = useCallback(async () => {
    if (!usuario) return;
    setEstadoCarga('cargando');
    try {
      const [a, c, r] = await conCarga(() => Promise.all([
        Api.listarAvisos(usuario.id),
        Api.listarCategorias(),
        Api.misRecordatorios(usuario.id)
      ]));
      setAvisos(a);
      setCategorias(c);
      setRecordatorios(r);
      setEstadoCarga('listo');
    } catch (e) {
      setEstadoCarga('error');
      manejarError(e);
    }
  }, [usuario, conCarga, manejarError]);

  /* Recarga después de una acción */
  const refrescar = useCallback(async () => {
    if (!usuario) return;
    try {
      const [a, r] = await conCarga(() => Promise.all([
        Api.listarAvisos(usuario.id),
        Api.misRecordatorios(usuario.id)
      ]));
      setAvisos(a);
      setRecordatorios(r);
      setEstadoCarga('listo');
    } catch (e) {
      manejarError(e);
    }
  }, [usuario, conCarga, manejarError]);

  useEffect(() => { cargar(); }, [cargar]);

  /* Abrir el detalle: marca como leído (optimista, el contador baja al instante) */
  const abrirAviso = useCallback((id) => {
    setAvisoAbiertoId(id);
    const aviso = avisos.find((a) => a.id === id);
    if (aviso && !aviso.leido) {
      setAvisos((lista) => lista.map((a) => (a.id === id ? { ...a, leido: true } : a)));
      Api.marcarLeido(usuario.id, id).catch((e) => {
        setAvisos((lista) => lista.map((a) => (a.id === id ? { ...a, leido: false } : a)));
        manejarError(e);
      });
    }
  }, [avisos, usuario, manejarError]);

  const cerrarAviso = useCallback(() => setAvisoAbiertoId(null), []);

  const inscribirse = useCallback(async (id) => {
    const aviso = avisos.find((a) => a.id === id);
    try {
      const r = await conCarga(() => Api.inscribirse(usuario.id, id));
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
  }, [avisos, usuario, conCarga, notificar, manejarError, refrescar]);

  const cancelarInscripcion = useCallback(async (id) => {
    try {
      const r = await conCarga(() => Api.cancelarInscripcion(usuario.id, id));
      setCupoLleno((s) => { const n = new Set(s); n.delete(id); return n; });
      notificar(r.mensaje, r.ok ? 'success' : 'info');
    } catch (e) {
      manejarError(e);
    }
    await refrescar();
  }, [usuario, conCarga, notificar, manejarError, refrescar]);

  const alternarRecordatorio = useCallback(async (id) => {
    try {
      const activo = await conCarga(() => Api.alternarRecordatorio(usuario.id, id));
      notificar(activo ? 'Recordatorio activado' : 'Recordatorio quitado', activo ? 'success' : 'info');
    } catch (e) {
      manejarError(e);
    }
    await refrescar();
  }, [usuario, conCarga, notificar, manejarError, refrescar]);

  const noLeidos = useMemo(() => avisos.filter((a) => !a.leido).length, [avisos]);
  const avisoAbierto = useMemo(() => avisos.find((a) => a.id === avisoAbiertoId) || null, [avisos, avisoAbiertoId]);

  const valor = {
    avisos, categorias, recordatorios, estadoCarga, noLeidos, cupoLleno,
    avisoAbierto, abrirAviso, cerrarAviso,
    cargar, refrescar, inscribirse, cancelarInscripcion, alternarRecordatorio
  };
  return <AvisosContext.Provider value={valor}>{children}</AvisosContext.Provider>;
}

export const useAvisos = () => useContext(AvisosContext);
