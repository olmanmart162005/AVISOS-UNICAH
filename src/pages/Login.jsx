/* =====================================================================
   Login — Pantalla de inicio de sesión (igual al login del portal UNICAH)
   Inicia sesión con Supabase Auth (correo + contraseña).
   ===================================================================== */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import TopBarPortal from '../components/TopBarPortal.jsx';
import Icono from '../components/Iconos.jsx';
import { BannerInstalar, BotonInstalar, useInstalar } from '../components/InstalarApp.jsx';
import { useSesion } from '../context/SesionContext.jsx';
import { useUi } from '../context/UiContext.jsx';
import { reenviarConfirmacion } from '../lib/api.js';
import { validarCorreo } from '../lib/validaciones.js';

export default function Login() {
  const { iniciar, evento, limpiarEvento } = useSesion();
  const { notificar } = useUi();
  const navigate = useNavigate();
  const { puedeInstalar, instalar } = useInstalar();

  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [verPassword, setVerPassword] = useState(false);
  const [errores, setErrores] = useState({});      // "Requerido" por campo
  const [mensaje, setMensaje] = useState('');       // error general
  const [enviando, setEnviando] = useState(false);
  const [sinConfirmar, setSinConfirmar] = useState(false); // muestra "Reenviar correo"
  const [info, setInfo] = useState('');
  const refUsuario = useRef(null);
  const refPassword = useRef(null);

  useEffect(() => {
    document.title = 'UNICAH - Universidad Católica de Honduras';
    // Solo en computadora: en celular abrir el teclado de golpe tapa la pantalla
    if (window.matchMedia('(min-width: 768px)').matches) refUsuario.current?.focus();
  }, []);

  // Al volver del enlace del correo de confirmación
  useEffect(() => {
    if (evento === 'confirmado') setInfo('¡Correo confirmado! Ya puedes iniciar sesión.');
    if (evento === 'enlace-invalido') setMensaje('El enlace de confirmación no es válido o ya expiró. Inicia sesión para pedir uno nuevo.');
    if (evento) limpiarEvento();
  }, [evento, limpiarEvento]);

  async function reenviar() {
    try {
      await reenviarConfirmacion(usuario);
      setSinConfirmar(false);
      setMensaje('');
      setInfo(`Te enviamos un nuevo correo de confirmación a ${usuario.trim()}.`);
    } catch (err) {
      setMensaje(err.message);
    }
  }

  const noDisponible = () => notificar('No disponible en el prototipo', 'info');

  async function enviar(e) {
    e.preventDefault();
    const correo = usuario.trim();
    const nuevosErrores = {
      usuario: correo ? validarCorreo(correo) : 'Requerido',
      password: password ? '' : 'Requerido'
    };
    setErrores(nuevosErrores);
    setMensaje('');
    setInfo('');
    setSinConfirmar(false);
    if (nuevosErrores.usuario) return refUsuario.current?.focus();
    if (nuevosErrores.password) return refPassword.current?.focus();

    setEnviando(true);
    try {
      const u = await iniciar(correo, password);
      notificar(`Bienvenido, ${u.nombre}`, 'success');
      navigate('/portal', { replace: true });
    } catch (err) {
      setMensaje(err.message);
      setSinConfirmar(/confirmar tu correo/i.test(err.message));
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
              <label className="titulo" htmlFor="UsrUsr">Correo electrónico:</label>
              <input
                id="UsrUsr" ref={refUsuario} type="email" inputMode="email" autoComplete="username"
                value={usuario} maxLength={254} autoCapitalize="none" spellCheck={false}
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
            {info && <div className="mensajesform ok" role="status">{info}</div>}
            {sinConfirmar && (
              <button type="button" className="loginc-recoverybtn" onClick={reenviar}>
                Reenviar correo de confirmación
              </button>
            )}

            <button className="loginc-l-form-enviar" type="submit" disabled={enviando}>
              {enviando ? 'Ingresando…' : 'Ingresar'}
            </button>
          </form>

          <button type="button" className="loginc-recoverybtn" onClick={noDisponible}>
            ¿Olvide mi contraseña?
          </button>

          <p className="loginc-crear">
            ¿No tienes cuenta? <Link to="/registrarse">Crear una cuenta</Link>
          </p>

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
