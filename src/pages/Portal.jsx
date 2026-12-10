/* =====================================================================
   Portal — Menú principal (simulado, igual al portal de la UNICAH)
   Solo "Registro Matrícula" funciona; las demás muestran un aviso.
   ===================================================================== */
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import TopBarPortal from '../components/TopBarPortal.jsx';
import Icono from '../components/Iconos.jsx';
import { BannerInstalar, useInstalar } from '../components/InstalarApp.jsx';
import { useSesion } from '../context/SesionContext.jsx';
import { useUi } from '../context/UiContext.jsx';
import { iniciales } from '../lib/utilidades.js';

/* Las 9 aplicaciones del portal (ícono de Material Icons Outlined) */
const APLICACIONES = [
  { nombre: 'Aula Virtual', icono: 'videocam' },
  { nombre: 'Biblioteca Digital McGrawHill', icono: 'menu_book' },
  { nombre: 'Biblioteca Hinari', icono: 'menu_book' },
  { nombre: 'Scopus', icono: 'auto_stories' },
  { nombre: 'Registro\nMatrícula', icono: 'space_dashboard', activa: true },
  { nombre: 'Dignidad Humana', icono: 'diversity_1' },
  { nombre: 'Servicios Académicos', icono: 'co_present' },
  { nombre: 'Moodle 2024 (Nuevo)', icono: 'school_outlined' },
  { nombre: 'Moodle ICB', icono: 'school_outlined' }
];

export default function Portal() {
  const { usuario, cerrar } = useSesion();
  const { notificar } = useUi();
  const navigate = useNavigate();
  const { puedeInstalar, instalar } = useInstalar();

  useEffect(() => { document.title = 'UNICAH - Universidad Católica de Honduras'; }, []);

  const noDisponible = () => notificar('No disponible en el prototipo', 'info');
  const salir = async () => { await cerrar(); navigate('/login', { replace: true }); };

  return (
    <div className="pagina-portal">
      <TopBarPortal
        nombre={usuario.nombre}
        onLogo={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        opciones={[
          { texto: 'Registro Matrícula', accion: () => navigate('/redireccion') },
          ...(puedeInstalar ? [{ texto: 'Instalar app (pantalla de inicio)', accion: instalar }] : []),
          { texto: 'Cerrar sesión', accion: salir }
        ]}
      />

      <main className="maincontapp">
        <div className="maincontapp-barsup">
          {/* Celular: igual al portal móvil ("Bienvenido"); tablet/computadora: "Menú principal" */}
          <div>
            <h1>
              <span className="solo-movil">Bienvenido</span>
              <span className="solo-escritorio">Menú principal</span>
            </h1>
            <p>
              <span className="solo-movil">Seleccione el sistema al que desea acceder.</span>
              <span className="solo-escritorio">Seleccione la aplicación a la que desea ingresar.</span>
            </p>
          </div>
          <div className="maincontapp-barsup-perfil">
            <span className="maincontapp-barsup-perfil-img">
              {usuario.foto_url
                ? <img src={usuario.foto_url} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                : iniciales(usuario.nombre)}
            </span>
            <span>
              <span className="maincontapp-barsup-perfil-bienve">Bienvenido(a)</span>
              <span className="maincontapp-barsup-perfil-nombre">{usuario.nombre}</span>
            </span>
          </div>
        </div>

        <div className="maincontapp-gapps">
          {APLICACIONES.map((app) => (
            <button
              key={app.nombre}
              type="button"
              className={`maincontapp-gapps-app ${app.activa ? 'resaltado' : ''}`}
              onClick={app.activa ? () => navigate('/redireccion') : noDisponible}
            >
              <Icono nombre={app.icono} className="maincontapp-gapps-app-icon" />
              <span className="maincontapp-gapps-app-btn" style={{ whiteSpace: 'pre-line' }}>{app.nombre}</span>
            </button>
          ))}
        </div>

        <section className="maincontapp-seccion">
          <h2>Matrícula</h2>
          <img src="./assets/banner-cancelacion-periodo.jpeg" alt="Aviso: Cancelación de período" />
        </section>
      </main>

      <div className="pie">
        Universidad Católica de Honduras ® {new Date().getFullYear()}
        <small>Prototipo académico · Proyecto KOFE</small>
      </div>

      <BannerInstalar />
    </div>
  );
}
