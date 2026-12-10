/* =====================================================================
   Perfil — Foto, nombre, campus y notificaciones del usuario
   La cuenta, el correo y el rol solo se muestran (no se pueden cambiar
   desde la app; la base de datos tampoco lo permite).
   ===================================================================== */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Avatar, Box, Button, Chip, Divider, FormControlLabel, IconButton, Paper, Stack, Switch, TextField, Typography
} from '@mui/material';
import PhotoCameraIcon from '@mui/icons-material/PhotoCamera';
import DeleteIcon from '@mui/icons-material/Delete';
import SaveIcon from '@mui/icons-material/Save';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import { useSesion } from '../../context/SesionContext.jsx';
import { useUi } from '../../context/UiContext.jsx';
import { TIPOS_IMAGEN, revisarImagen, validarNombre } from '../../lib/validaciones.js';
import { iniciales } from '../../lib/utilidades.js';
import { EncabezadoPagina } from '../../components/AvisoPartes.jsx';
import BotonNotificaciones from '../../components/BotonNotificaciones.jsx';
import ApartmentIcon from '@mui/icons-material/Apartment';

function Fila({ etiqueta, valor }) {
  return (
    <Stack direction="row" justifyContent="space-between" spacing={2} sx={{ py: 1 }}>
      <Typography color="text.secondary">{etiqueta}</Typography>
      <Typography component="div" fontWeight={500} sx={{ textAlign: 'right', wordBreak: 'break-word' }}>{valor}</Typography>
    </Stack>
  );
}

export default function Perfil() {
  const { usuario, actualizarPerfil, esPersonal } = useSesion();
  const { notificar, conCarga } = useUi();
  const [nombre, setNombre] = useState(usuario.nombre);
  const [foto, setFoto] = useState(null);
  const [quitarFoto, setQuitarFoto] = useState(false);
  const [errorFoto, setErrorFoto] = useState('');
  const [tocado, setTocado] = useState(false);
  const [guardandoCorreo, setGuardandoCorreo] = useState(false);
  const refFoto = useRef(null);
  const notifCorreo = usuario.notif_correo ?? true;

  const errorNombre = validarNombre(nombre);
  const vistaPrevia = useMemo(() => (foto ? URL.createObjectURL(foto) : ''), [foto]);
  useEffect(() => () => { if (vistaPrevia) URL.revokeObjectURL(vistaPrevia); }, [vistaPrevia]);

  const fotoMostrada = vistaPrevia || (quitarFoto ? '' : usuario.foto_url) || undefined;
  const hayCambios = foto || quitarFoto || nombre.trim().replace(/\s+/g, ' ') !== usuario.nombre;

  async function elegirFoto(e) {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    const err = await revisarImagen(archivo);
    setErrorFoto(err);
    if (err) setFoto(null);              // una foto inválida no se guarda
    else { setFoto(archivo); setQuitarFoto(false); }
  }

  async function guardar() {
    setTocado(true);
    if (errorNombre) return;
    if (errorFoto) { notificar(`Foto: ${errorFoto}. Elige otra o quítala.`, 'error'); return; }
    try {
      await conCarga(() => actualizarPerfil({ nombre, foto, quitarFoto }));
      setFoto(null);
      setQuitarFoto(false);
      notificar('Perfil actualizado', 'success');
    } catch (e) {
      notificar(e.message, 'error');
    }
  }

  async function alternarCorreo(e) {
    const activo = e.target.checked;
    setGuardandoCorreo(true);
    try {
      await actualizarPerfil({ nombre: usuario.nombre, notifCorreo: activo });
      notificar(activo ? 'Notificaciones por correo activadas' : 'Notificaciones por correo desactivadas', activo ? 'success' : 'info');
    } catch (err) {
      notificar(err.message, 'error');
    } finally {
      setGuardandoCorreo(false);
    }
  }

  return (
    <Box sx={{ maxWidth: '40rem', mx: 'auto', px: { xs: 2, sm: 3 }, py: { xs: 3, sm: 4 } }}>
      <EncabezadoPagina titulo="Mi perfil" subtitulo="Tu foto, tus datos y tus notificaciones" />

      <Paper elevation={1} sx={{ p: { xs: 2.5, sm: 3 }, borderRadius: 2.5 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2.5} alignItems="center">
          <Avatar src={fotoMostrada} sx={{ width: 112, height: 112, fontSize: 40, bgcolor: 'primary.main' }}>
            {iniciales(nombre)}
          </Avatar>
          <Stack spacing={1} alignItems={{ xs: 'center', sm: 'flex-start' }}>
            <Stack direction="row" spacing={1}>
              <Button variant="outlined" startIcon={<PhotoCameraIcon />} onClick={() => refFoto.current?.click()}>
                Cambiar foto
              </Button>
              {(foto || errorFoto || (usuario.foto_url && !quitarFoto)) && (
                <IconButton aria-label="Quitar foto"
                            onClick={() => { setFoto(null); setErrorFoto(''); setQuitarFoto(Boolean(usuario.foto_url)); }}>
                  <DeleteIcon />
                </IconButton>
              )}
            </Stack>
            <Typography variant="caption" color={errorFoto ? 'error' : 'text.secondary'}>
              {errorFoto || 'JPG, PNG o WEBP · máx. 5 MB · se recorta cuadrada'}
            </Typography>
            <input ref={refFoto} type="file" hidden accept={TIPOS_IMAGEN.join(',')} onChange={elegirFoto} />
          </Stack>
        </Stack>

        <TextField fullWidth label="Nombre completo" value={nombre} sx={{ mt: 3 }}
                   onChange={(e) => setNombre(e.target.value)} onBlur={() => setTocado(true)}
                   error={tocado && Boolean(errorNombre)} helperText={(tocado && errorNombre) || ' '}
                   inputProps={{ maxLength: 80 }} />

        <Divider sx={{ my: 1 }} />
        <Fila etiqueta="Correo" valor={usuario.correo} />
        {usuario.cuenta && <Fila etiqueta="Número de cuenta" valor={usuario.cuenta} />}
        <Fila etiqueta="Rol" valor={<Chip size="small" label={usuario.rol}
              color={usuario.rol === 'Administrador' ? 'secondary' : 'primary'} variant="outlined" />} />

        <Button fullWidth variant="contained" size="large" startIcon={<SaveIcon />} sx={{ mt: 2 }}
                disabled={!hayCambios} onClick={guardar}>
          Guardar cambios
        </Button>
      </Paper>

      <Paper elevation={1} sx={{ p: { xs: 2.5, sm: 3 }, borderRadius: 2.5, mt: 2.5 }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
          <ApartmentIcon color="primary" />
          <Typography variant="h6" fontWeight={700}>Mi campus</Typography>
        </Stack>
        <Typography color="text.secondary" sx={{ mb: 2 }}>
          {!esPersonal
            ? 'Solo ves las actividades de tu campus y los avisos generales para todos los campus.'
            : usuario.campus
              ? `Eres ${usuario.rol.toLowerCase()} del campus ${usuario.campus} · ${usuario.campus_ciudad}: solo manejas las actividades de ese campus.`
              : `Eres ${usuario.rol.toLowerCase()} general: manejas las actividades de todos los campus.`}
        </Typography>
        {/* El campus no se cambia desde la app: el estudiante lo confirma una vez al entrar */}
        {!esPersonal && (
          <>
            <Fila etiqueta="Campus" valor={usuario.campus ? `${usuario.campus} · ${usuario.campus_ciudad}` : 'Sin elegir'} />
            <Alert severity="info" sx={{ mt: 1 }}>
              {usuario.campus
                ? 'El campus no se puede cambiar. Si es incorrecto, comunícate con la administración.'
                : 'Elige tu campus en la ventana que aparece al entrar a la app.'}
            </Alert>
          </>
        )}
      </Paper>

      <Paper elevation={1} sx={{ p: { xs: 2.5, sm: 3 }, borderRadius: 2.5, mt: 2.5 }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
          <NotificationsActiveIcon color="primary" />
          <Typography variant="h6" fontWeight={700}>Notificaciones</Typography>
        </Stack>
        <Typography color="text.secondary" sx={{ mb: 2 }}>
          Recibe un aviso en tu celular o computadora cuando se publique una actividad nueva y cuando
          una actividad en la que estás inscrito (o con recordatorio) sea hoy, mañana o esté por empezar.
        </Typography>
        <FormControlLabel
          sx={{ mb: 1.5, display: 'flex' }}
          control={<Switch checked={notifCorreo} disabled={guardandoCorreo} onChange={alternarCorreo} />}
          label="Recibir avisos, confirmaciones y recordatorios por correo"
        />
        <BotonNotificaciones />
        <Alert severity="info" sx={{ mt: 2 }}>
          En iPhone las notificaciones solo funcionan con la app instalada en la pantalla de inicio (iOS 16.4 o superior).
        </Alert>
      </Paper>
    </Box>
  );
}
