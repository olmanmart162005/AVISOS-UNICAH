/* =====================================================================
   App.jsx — Rutas de la aplicación
   Flujo: #/login → #/portal → #/redireccion → #/registro/main → #/registro/avisos
   ===================================================================== */
import { Navigate, Route, Routes } from 'react-router-dom';
import { useSesion } from './context/SesionContext.jsx';
import Login from './pages/Login.jsx';
import Portal from './pages/Portal.jsx';
import Redireccion from './pages/Redireccion.jsx';
import RegistroLayout from './components/RegistroLayout.jsx';
import Inicio from './pages/registro/Inicio.jsx';
import Registro from './pages/registro/Registro.jsx';
import Avisos from './pages/registro/Avisos.jsx';
import MisInscripciones from './pages/registro/MisInscripciones.jsx';
import Mensajes from './pages/registro/Mensajes.jsx';
import EstadoCuenta from './pages/registro/EstadoCuenta.jsx';

/* Protege las rutas: sin sesión → login */
function ConSesion({ children }) {
  const { usuario } = useSesion();
  return usuario ? children : <Navigate to="/login" replace />;
}

export default function App() {
  const { usuario } = useSesion();
  return (
    <Routes>
      {/* Si ya hay sesión guardada, entra directo al portal */}
      <Route path="/login" element={usuario ? <Navigate to="/portal" replace /> : <Login />} />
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
        <Route path="*" element={<Navigate to="main" replace />} />
      </Route>

      <Route path="*" element={<Navigate to={usuario ? '/portal' : '/login'} replace />} />
    </Routes>
  );
}
