/* =====================================================================
   App.jsx — Rutas de la aplicación
   Flujo: #/login → #/portal → #/redireccion → #/registro/main → #/registro/avisos
   Nuevas: #/registrarse · #/registro/perfil · #/registro/admin (solo administradores)
           #/registro/moderar (solo moderadores)
   ===================================================================== */
import { Navigate, Route, Routes } from 'react-router-dom';
import { CircularProgress, Stack, Typography } from '@mui/material';
import { useSesion } from './context/SesionContext.jsx';
import Login from './pages/Login.jsx';
import Registrarse from './pages/Registrarse.jsx';
import Portal from './pages/Portal.jsx';
import Redireccion from './pages/Redireccion.jsx';
import RegistroLayout from './components/RegistroLayout.jsx';
import Inicio from './pages/registro/Inicio.jsx';
import Registro from './pages/registro/Registro.jsx';
import Avisos from './pages/registro/Avisos.jsx';
import MisInscripciones from './pages/registro/MisInscripciones.jsx';
import Mensajes from './pages/registro/Mensajes.jsx';
import EstadoCuenta from './pages/registro/EstadoCuenta.jsx';
import Perfil from './pages/registro/Perfil.jsx';
import Administrar from './pages/registro/Administrar.jsx';
import Moderar from './pages/registro/Moderar.jsx';
import ConfirmacionCuenta from './components/ConfirmacionCuenta.jsx';

/* Protege las rutas: sin sesión → login */
function ConSesion({ children }) {
  const { usuario } = useSesion();
  return usuario ? children : <Navigate to="/login" replace />;
}

/* Solo administradores (la base de datos también lo verifica en cada acción) */
function SoloAdmin({ children }) {
  const { esAdmin } = useSesion();
  return esAdmin ? children : <Navigate to="/registro/main" replace />;
}

/* Solo moderadores: aprueban, corrigen o retiran publicaciones */
function SoloModerador({ children }) {
  const { esModerador } = useSesion();
  return esModerador ? children : <Navigate to="/registro/main" replace />;
}

export default function App() {
  const { usuario, cargando } = useSesion();

  // Mientras se revisa la sesión guardada no se redirige (evita "parpadeo" al login)
  if (cargando) {
    return (
      <Stack alignItems="center" justifyContent="center" spacing={2} sx={{ minHeight: '100vh', color: 'text.secondary' }}>
        <CircularProgress />
        <Typography>Cargando…</Typography>
      </Stack>
    );
  }

  return (
    <>
    {/* Al volver del enlace del correo de confirmación */}
    <ConfirmacionCuenta />
    <Routes>
      <Route path="/login" element={usuario ? <Navigate to="/portal" replace /> : <Login />} />
      <Route path="/registrarse" element={usuario ? <Navigate to="/portal" replace /> : <Registrarse />} />
      <Route path="/portal" element={<ConSesion><Portal /></ConSesion>} />
      <Route path="/redireccion" element={<ConSesion><Redireccion /></ConSesion>} />

      <Route path="/registro" element={<ConSesion><RegistroLayout /></ConSesion>}>
        <Route index element={<Navigate to="main" replace />} />
        <Route path="main" element={<Inicio />} />
        <Route path="registro" element={<Registro />} />
        <Route path="avisos" element={<Avisos />} />
        <Route path="inscripciones" element={<MisInscripciones />} />
        <Route path="mensajes" element={<Mensajes />} />
        <Route path="estadocuenta" element={<EstadoCuenta />} />
        <Route path="perfil" element={<Perfil />} />
        <Route path="admin" element={<SoloAdmin><Administrar /></SoloAdmin>} />
        <Route path="moderar" element={<SoloModerador><Moderar /></SoloModerador>} />
        <Route path="*" element={<Navigate to="main" replace />} />
      </Route>

      <Route path="*" element={<Navigate to={usuario ? '/portal' : '/login'} replace />} />
    </Routes>
    </>
  );
}
