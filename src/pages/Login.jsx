/* =====================================================================
   Login — Pantalla de inicio de sesión (igual al login del portal UNICAH)
   Valida con la función iniciar_sesion de Supabase.
   ===================================================================== */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import TopBarPortal from '../components/TopBarPortal.jsx';
import Icono from '../components/Iconos.jsx';
import { BannerInstalar, BotonInstalar, useInstalar } from '../components/InstalarApp.jsx';
import { useSesion } from '../context/SesionContext.jsx';
import { useUi } from '../context/UiContext.jsx';

export default function Login() {
  const { iniciar } = useSesion();
  const { notificar } = useUi();
  const navigate = useNavigate();
  const { puedeInstalar, instalar } = useInstalar();

  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [verPassword, setVerPassword] = useState(false);
  const [errores, setErrores] = useState({});      // "Requerido" por campo
  const [mensaje, setMensaje] = useState('');       // error general
  const [enviando, setEnviando] = useState(false);
  const refUsuario = useRef(null);
  const refPassword = useRef(null);

  useEffect(() => {
    document.title = 'UNICAH - Universidad Católica de Honduras';
    // Solo en computadora: en celular abrir el teclado de golpe tapa la pantalla
    if (window.matchMedia('(min-width: 768px)').matches) refUsuario.current?.focus();
  }, []);

  const noDisponible = () => notificar('No disponible en el prototipo', 'info');

  async function enviar(e) {
    e.preventDefault();
    const cuenta = usuario.trim();
    const nuevosErrores = {
      usuario: cuenta ? '' : 'Requerido',
      password: password ? '' : 'Requerido'
    };
    setErrores(nuevosErrores);
    setMensaje('');
    if (nuevosErrores.usuario) return refUsuario.current?.focus();
    if (nuevosErrores.password) return refPassword.current?.focus();

    setEnviando(true);
    try {
      const u = await iniciar(cuenta, password);
      notificar(`Bienvenido, ${u.nombre}`, 'success');
      navigate('/portal', { replace: true });
    } catch (err) {
      setMensaje(err.message === 'Credenciales incorrectas'
        ? 'Usuario o contraseña incorrectos.'
        : err.message);
      setPassword('');
      refPassword.current?.focus();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="pagina-portal">
      <TopBarPortal
        onLogo={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        opciones={[
          ...(puedeInstalar ? [{ texto: 'Instalar app (pantalla de inicio)', accion: instalar }] : []),
          { texto: 'Regresar a UNICAH.EDU', accion: noDisponible },
          { texto: '¿Olvide mi contraseña?', accion: noDisponible }
        ]}
      />

      <div className="loginc">
        <div className="loginc-l">
          <div className="loginc-l-img">
            <img src="./assets/logo-unicah.png" alt="Universidad Católica de Honduras" />
          </div>

          <form className="loginc-l-form" onSubmit={enviar} noValidate>
            <div className="loginc-l-form-inpgroup">
              <label className="titulo" htmlFor="UsrUsr">Usuario:</label>
              <input
                id="UsrUsr" ref={refUsuario} type="text" inputMode="numeric" autoComplete="username"
                value={usuario} maxLength={150}
                onChange={(e) => { setUsuario(e.target.value); setErrores((x) => ({ ...x, usuario: '' })); }}
              />
              {errores.usuario && <label className="error" htmlFor="UsrUsr">{errores.usuario}</label>}
            </div>

            <div className="loginc-l-form-inpgroup con-ojo">
              <label className="titulo" htmlFor="UsrPwd">Contraseña:</label>
              <input
                id="UsrPwd" ref={refPassword} type={verPassword ? 'text' : 'password'}
                autoComplete="current-password" value={password} maxLength={150}
                onChange={(e) => { setPassword(e.target.value); setErrores((x) => ({ ...x, password: '' })); }}
              />
              <button type="button" className="btn-ojo" onClick={() => setVerPassword((v) => !v)}
                      aria-label={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      title={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                <Icono nombre={verPassword ? 'visibility_off' : 'visibility'} sx={{ fontSize: 20 }} />
              </button>
              {errores.password && <label className="error" htmlFor="UsrPwd">{errores.password}</label>}
            </div>

            <div className="mensajesform" role="alert">{mensaje}</div>

            <button className="loginc-l-form-enviar" type="submit" disabled={enviando}>
              {enviando ? 'Ingresando…' : 'Ingresar'}
            </button>
          </form>

          <button type="button" className="loginc-recoverybtn" onClick={noDisponible}>
            ¿Olvide mi contraseña?
          </button>

          {/* Instalar como app en el celular (con el logo de la UNICAH) */}
          <div className="loginc-instalar">
            <BotonInstalar />
          </div>
        </div>
      </div>

      <div className="pie">
        Universidad Católica de Honduras ® {new Date().getFullYear()}
        <small>Prototipo académico · Proyecto KOFE</small>
      </div>

      <BannerInstalar />
    </div>
  );
}
