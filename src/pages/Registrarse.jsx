/* =====================================================================
   Registrarse — Crear una cuenta (Supabase Auth)
   · Validaciones en vivo de cada campo (mismas reglas que la base).
   · Foto de perfil opcional (JPG/PNG/WEBP), con vista previa.
   · Campus obligatorio: el estudiante solo verá las actividades de su campus.
   · Supabase envía un correo de confirmación con el servidor SMTP
     configurado; la cuenta se activa al abrir el enlace.
   ===================================================================== */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import {
  Alert, Avatar, Box, Button, IconButton, InputAdornment, Link, Paper, Stack, TextField, Typography
} from '@mui/material';
import PhotoCameraIcon from '@mui/icons-material/PhotoCamera';
import DeleteIcon from '@mui/icons-material/Delete';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import MarkEmailReadIcon from '@mui/icons-material/MarkEmailRead';
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';
import TopBarPortal from '../components/TopBarPortal.jsx';
import SelectorCampus from '../components/SelectorCampus.jsx';
import { useSesion } from '../context/SesionContext.jsx';
import { useUi } from '../context/UiContext.jsx';
import * as Api from '../lib/api.js';
import {
  reglasPassword, TIPOS_IMAGEN, validarConfirmacion, validarCorreo, validarCuenta, revisarImagen,
  validarNombre, validarPassword
} from '../lib/validaciones.js';
import { iniciales } from '../lib/utilidades.js';

const VACIO = { nombre: '', cuenta: '', campus_id: '', correo: '', password: '', confirmar: '' };

function validarTodo(f) {
  return {
    nombre: validarNombre(f.nombre),
    cuenta: validarCuenta(f.cuenta),
    campus_id: f.campus_id ? '' : 'Elige tu campus',
    correo: validarCorreo(f.correo),
    password: validarPassword(f.password),
    confirmar: validarConfirmacion(f.password, f.confirmar)
  };
}

export default function Registrarse() {
  const navigate = useNavigate();
  const { registrar } = useSesion();
  const { notificar } = useUi();

  const [f, setF] = useState(VACIO);
  const [tocados, setTocados] = useState({});
  const [foto, setFoto] = useState(null);           // File
  const [errorFoto, setErrorFoto] = useState('');
  const [verPassword, setVerPassword] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [enviadoA, setEnviadoA] = useState('');      // correo al que se mandó la confirmación
  const refFoto = useRef(null);

  useEffect(() => { document.title = 'Crear cuenta · UNICAH'; }, []);

  const errores = useMemo(() => validarTodo(f), [f]);
  const vistaPrevia = useMemo(() => (foto ? URL.createObjectURL(foto) : ''), [foto]);
  useEffect(() => () => { if (vistaPrevia) URL.revokeObjectURL(vistaPrevia); }, [vistaPrevia]);

  const cambiar = (campo) => (e) => {
    // El número de cuenta solo acepta dígitos
    const valor = campo === 'cuenta' ? e.target.value.replace(/\D/g, '').slice(0, 13) : e.target.value;
    setF((x) => ({ ...x, [campo]: valor }));
  };
  const tocar = (campo) => () => setTocados((t) => ({ ...t, [campo]: true }));
  const error = (campo) => (tocados[campo] ? errores[campo] : '');

  async function elegirFoto(e) {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    const err = await revisarImagen(archivo);
    setErrorFoto(err);
    setFoto(err ? null : archivo);       // una foto inválida no se guarda
  }

  function quitarFoto() {
    setFoto(null);
    setErrorFoto('');
  }

  async function enviar(e) {
    e.preventDefault();
    setMensaje('');
    setTocados({ nombre: true, cuenta: true, campus_id: true, correo: true, password: true, confirmar: true });
    if (Object.values(errores).some(Boolean) || errorFoto) {
      setMensaje(errorFoto && !Object.values(errores).some(Boolean)
        ? `Foto: ${errorFoto}. Elige otra o quítala.`
        : 'Revisa los campos marcados en rojo.');
      return;
    }

    setEnviando(true);
    try {
      if (!(await Api.cuentaDisponible(f.cuenta))) {
        setMensaje('Ese número de cuenta ya tiene una cuenta registrada.');
        return;
      }
      const r = await registrar({ ...f, foto });
      if (r.requiereConfirmacion) {
        setEnviadoA(f.correo.trim().toLowerCase());
      } else {
        notificar('Cuenta creada. ¡Bienvenido!', 'success');
        navigate('/portal', { replace: true });
      }
    } catch (err) {
      setMensaje(err.message);
    } finally {
      setEnviando(false);
    }
  }

  async function reenviar() {
    try {
      await Api.reenviarConfirmacion(enviadoA);
      notificar('Correo reenviado', 'success');
    } catch (err) {
      notificar(err.message, 'error');
    }
  }

  return (
    <div className="pagina-portal">
      <TopBarPortal
        onLogo={() => navigate('/login')}
        opciones={[{ texto: 'Iniciar sesión', accion: () => navigate('/login') }]}
      />

      <Box sx={{ maxWidth: 520, mx: 'auto', px: 2, py: { xs: 3, sm: 5 } }}>
        <Paper elevation={2} sx={{ p: { xs: 2.5, sm: 4 }, borderRadius: 3 }}>
          {enviadoA ? (
            /* ---------- Correo de confirmación enviado ---------- */
            <Stack spacing={2} alignItems="center" textAlign="center">
              <MarkEmailReadIcon color="primary" sx={{ fontSize: 64 }} />
              <Typography variant="h5" fontWeight={700}>Revisa tu correo</Typography>
              <Typography color="text.secondary">
                Enviamos un enlace de confirmación a <b>{enviadoA}</b>. Ábrelo para activar tu cuenta
                y luego inicia sesión. Si no lo ves, revisa la carpeta de spam.
              </Typography>
              {foto && (
                <Alert severity="info" sx={{ textAlign: 'left' }}>
                  Tu foto se guardará automáticamente la primera vez que inicies sesión en este dispositivo.
                </Alert>
              )}
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ width: '100%' }}>
                <Button fullWidth variant="outlined" onClick={reenviar}>Reenviar correo</Button>
                <Button fullWidth variant="contained" onClick={() => navigate('/login')}>Ir a iniciar sesión</Button>
              </Stack>
            </Stack>
          ) : (
            /* ---------- Formulario ---------- */
            <Box component="form" onSubmit={enviar} noValidate>
              <Typography variant="h5" component="h1" fontWeight={700} color="primary">Crear cuenta</Typography>
              <Typography color="text.secondary" sx={{ mb: 3 }}>Avisos UNICAH · Proyecto KOFE</Typography>

              {/* Foto de perfil */}
              <Stack direction="row" spacing={2} alignItems="center" sx={{ mb: 3 }}>
                <Avatar src={vistaPrevia || undefined} sx={{ width: 80, height: 80, bgcolor: 'primary.main', fontSize: 28 }}>
                  {iniciales(f.nombre)}
                </Avatar>
                <Stack spacing={0.5}>
                  <Stack direction="row" spacing={1}>
                    <Button variant="outlined" size="small" startIcon={<PhotoCameraIcon />} onClick={() => refFoto.current?.click()}>
                      {foto ? 'Cambiar foto' : 'Agregar foto'}
                    </Button>
                    {(foto || errorFoto) && (
                      <IconButton size="small" aria-label="Quitar foto" onClick={quitarFoto}><DeleteIcon /></IconButton>
                    )}
                  </Stack>
                  <Typography variant="caption" color={errorFoto ? 'error' : 'text.secondary'}>
                    {errorFoto || 'Opcional · JPG, PNG o WEBP · máx. 5 MB'}
                  </Typography>
                </Stack>
                <input ref={refFoto} type="file" hidden accept={TIPOS_IMAGEN.join(',')} onChange={elegirFoto} />
              </Stack>

              <Stack spacing={2}>
                <TextField label="Nombre completo" required value={f.nombre} onChange={cambiar('nombre')} onBlur={tocar('nombre')}
                           error={Boolean(error('nombre'))} helperText={error('nombre') || ' '} autoComplete="name"
                           inputProps={{ maxLength: 80 }} />
                <TextField label="Número de cuenta" required value={f.cuenta} onChange={cambiar('cuenta')} onBlur={tocar('cuenta')}
                           error={Boolean(error('cuenta'))} helperText={error('cuenta') || 'Solo números (8 a 13 dígitos)'}
                           inputProps={{ inputMode: 'numeric', maxLength: 13 }} />
                <SelectorCampus id="campus-registro" label="Campus" required value={f.campus_id}
                                onChange={(v) => { setF((x) => ({ ...x, campus_id: v })); setTocados((t) => ({ ...t, campus_id: true })); }}
                                onBlur={tocar('campus_id')} error={error('campus_id')}
                                helperText="Verás las actividades de tu campus" />
                <TextField label="Correo electrónico" required type="email" value={f.correo} onChange={cambiar('correo')}
                           onBlur={tocar('correo')} error={Boolean(error('correo'))}
                           helperText={error('correo') || 'Te enviaremos un enlace para confirmarlo'} autoComplete="email"
                           inputProps={{ maxLength: 254, autoCapitalize: 'none', spellCheck: false }} />
                <TextField label="Contraseña" required type={verPassword ? 'text' : 'password'} value={f.password}
                           onChange={cambiar('password')} onBlur={tocar('password')} error={Boolean(error('password'))}
                           helperText={error('password') || ' '} autoComplete="new-password" inputProps={{ maxLength: 72 }}
                           InputProps={{
                             endAdornment: (
                               <InputAdornment position="end">
                                 <IconButton onClick={() => setVerPassword((v) => !v)} edge="end"
                                             aria-label={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                                   {verPassword ? <VisibilityOff /> : <Visibility />}
                                 </IconButton>
                               </InputAdornment>
                             )
                           }} />

                {/* Requisitos de la contraseña (se marcan al cumplirse) */}
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 0.5, mt: -1 }}>
                  {reglasPassword(f.password).map((r) => (
                    <Stack key={r.texto} direction="row" spacing={0.75} alignItems="center"
                           color={r.ok ? 'success.main' : 'text.secondary'}>
                      {r.ok ? <CheckCircleIcon sx={{ fontSize: 16 }} /> : <RadioButtonUncheckedIcon sx={{ fontSize: 16 }} />}
                      <Typography variant="caption">{r.texto}</Typography>
                    </Stack>
                  ))}
                </Box>

                <TextField label="Confirmar contraseña" required type={verPassword ? 'text' : 'password'} value={f.confirmar}
                           onChange={cambiar('confirmar')} onBlur={tocar('confirmar')} error={Boolean(error('confirmar'))}
                           helperText={error('confirmar') || ' '} autoComplete="new-password" inputProps={{ maxLength: 72 }} />
              </Stack>

              {mensaje && <Alert severity="error" sx={{ mt: 1 }}>{mensaje}</Alert>}

              <Button type="submit" fullWidth variant="contained" size="large" disabled={enviando} sx={{ mt: 2.5, py: 1.4 }}>
                {enviando ? 'Creando cuenta…' : 'Crear cuenta'}
              </Button>

              <Typography variant="body2" textAlign="center" sx={{ mt: 2 }}>
                ¿Ya tienes cuenta? <Link component={RouterLink} to="/login" fontWeight={700}>Inicia sesión</Link>
              </Typography>
            </Box>
          )}
        </Paper>
      </Box>

      <div className="pie">
        Universidad Católica de Honduras ® {new Date().getFullYear()}
        <small>Prototipo académico · Proyecto KOFE</small>
      </div>
    </div>
  );
}
