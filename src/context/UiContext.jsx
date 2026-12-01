/* =====================================================================
   UiContext — Mensajes emergentes (Snackbar) e indicador de carga global
   Uso:  const { notificar, conCarga } = useUi();
         notificar('Texto', 'success' | 'error' | 'info' | 'warning')
         await conCarga(() => llamadaASupabase())
   ===================================================================== */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Backdrop, CircularProgress, Snackbar, Stack, Typography } from '@mui/material';

const UiContext = createContext(null);

export function UiProvider({ children }) {
  const [mensaje, setMensaje] = useState(null);   // { texto, tipo, clave }
  const [cola, setCola] = useState([]);
  const [pendientes, setPendientes] = useState(0);
  const contador = useRef(0);

  const notificar = useCallback((texto, tipo = 'info') => {
    contador.current += 1;
    setCola((c) => [...c, { texto, tipo, clave: contador.current }]);
  }, []);

  // Muestra los mensajes uno por uno
  useEffect(() => {
    if (cola.length && !mensaje) {
      setMensaje(cola[0]);
      setCola((c) => c.slice(1));
    }
  }, [cola, mensaje]);

  const conCarga = useCallback(async (fn) => {
    setPendientes((n) => n + 1);
    try {
      return await fn();
    } finally {
      setPendientes((n) => Math.max(0, n - 1));
    }
  }, []);

  // Avisos de conexión del navegador
  useEffect(() => {
    const off = () => notificar('Sin conexión a internet. Los cambios no se guardarán.', 'warning');
    const on = () => notificar('Conexión restablecida', 'success');
    window.addEventListener('offline', off);
    window.addEventListener('online', on);
    return () => {
      window.removeEventListener('offline', off);
      window.removeEventListener('online', on);
    };
  }, [notificar]);

  const valor = useMemo(() => ({ notificar, conCarga }), [notificar, conCarga]);

  return (
    <UiContext.Provider value={valor}>
      {children}

      {/* Indicador de carga mientras responde Supabase */}
      <Backdrop open={pendientes > 0} sx={{ zIndex: (t) => t.zIndex.modal + 10, bgcolor: 'rgba(255,255,255,.45)' }}>
        <Stack direction="row" spacing={1.5} alignItems="center"
               sx={{ bgcolor: '#fff', px: 3, py: 1.75, borderRadius: 2, boxShadow: 6 }}>
          <CircularProgress size={26} />
          <Typography color="text.secondary" fontWeight={500}>Cargando…</Typography>
        </Stack>
      </Backdrop>

      <Snackbar
        key={mensaje?.clave}
        open={Boolean(mensaje)}
        autoHideDuration={mensaje?.tipo === 'error' ? 5000 : 3500}
        onClose={(_, motivo) => motivo !== 'clickaway' && setMensaje(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ bottom: { xs: 72, md: 24 } }}
      >
        {mensaje ? (
          <Alert variant="filled" severity={mensaje.tipo} onClose={() => setMensaje(null)} sx={{ width: '100%' }}>
            {mensaje.texto}
          </Alert>
        ) : undefined}
      </Snackbar>
    </UiContext.Provider>
  );
}

export const useUi = () => useContext(UiContext);
