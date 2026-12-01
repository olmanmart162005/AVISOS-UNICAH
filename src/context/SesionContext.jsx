/* =====================================================================
   SesionContext — Sesión del usuario
   En localStorage se guarda SOLO { id, cuenta, nombre, rol }.
   La contraseña nunca se guarda.
   ===================================================================== */
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import * as Api from '../lib/api.js';

const CLAVE = 'avisos_unicah_sesion';
const SesionContext = createContext(null);

function leerSesion() {
  try {
    const s = JSON.parse(localStorage.getItem(CLAVE));
    return s && s.id && s.nombre ? s : null;
  } catch {
    return null;
  }
}

export function SesionProvider({ children }) {
  const [usuario, setUsuario] = useState(leerSesion);

  const iniciar = useCallback(async (cuenta, password) => {
    const u = await Api.iniciarSesion(cuenta, password);
    const sesion = { id: u.id, cuenta: u.cuenta, nombre: u.nombre, rol: u.rol };
    localStorage.setItem(CLAVE, JSON.stringify(sesion));
    setUsuario(sesion);
    return sesion;
  }, []);

  const cerrar = useCallback(() => {
    localStorage.removeItem(CLAVE);
    setUsuario(null);
  }, []);

  const valor = useMemo(() => ({ usuario, iniciar, cerrar }), [usuario, iniciar, cerrar]);
  return <SesionContext.Provider value={valor}>{children}</SesionContext.Provider>;
}

export const useSesion = () => useContext(SesionContext);
