/* =====================================================================
   TopBarPortal — Barra azul superior del login y del portal
   (logo a la izquierda, nombre del usuario y botón ☰ a la derecha)
   ===================================================================== */
import { useEffect, useRef, useState } from 'react';
import Icono from './Iconos.jsx';

/**
 * @param {string}   nombre   Nombre del usuario (opcional; no se muestra en el login)
 * @param {Array}    opciones [{ texto, accion }] del menú desplegable
 * @param {Function} onLogo   Acción al hacer clic en el logo
 */
export default function TopBarPortal({ nombre, opciones = [], onLogo }) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef(null);

  // Cierra el menú al hacer clic fuera
  useEffect(() => {
    const cerrar = (e) => { if (ref.current && !ref.current.contains(e.target)) setAbierto(false); };
    document.addEventListener('click', cerrar);
    return () => document.removeEventListener('click', cerrar);
  }, []);

  return (
    <header className="top-bar">
      <img className="top-bar-logo" src="./assets/logo-unicah-mini.svg" alt="Logo UNICAH" onClick={onLogo} />
      <div className="user-info-container" ref={ref}>
        {nombre && <span className="user-name">{nombre}</span>}
        {opciones.length > 0 && (
          <>
            <button type="button" className="menu-icon" aria-label="Menú" aria-expanded={abierto}
                    onClick={() => setAbierto((v) => !v)}>
              <Icono nombre="reorder" sx={{ fontSize: 26 }} />
            </button>
            {abierto && (
              <ul className="user-menu" role="menu">
                {opciones.map((o) => (
                  <li key={o.texto} role="none">
                    <button type="button" role="menuitem" onClick={() => { setAbierto(false); o.accion(); }}>
                      {o.texto}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </header>
  );
}
