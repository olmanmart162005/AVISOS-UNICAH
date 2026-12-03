/* =====================================================================
   BotonNotificaciones — Pide permiso para las notificaciones del sistema
   y muestra el estado actual (activadas / bloqueadas / no soportadas).
   ===================================================================== */
import { Alert, Button } from '@mui/material';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import { useUi } from '../context/UiContext.jsx';
import { notificarSistema, pedirPermiso, usePermisoNotificaciones } from '../lib/notificaciones.js';

export default function BotonNotificaciones({ compacto = false }) {
  const estado = usePermisoNotificaciones();
  const { notificar } = useUi();

  async function activar() {
    const r = await pedirPermiso();
    if (r === 'granted') {
      notificar('Notificaciones activadas', 'success');
      notificarSistema(null, 'Avisos UNICAH', { cuerpo: '¡Listo! Así se verán tus avisos y recordatorios.' });
    } else if (r === 'denied') {
      notificar('Bloqueaste las notificaciones. Puedes activarlas en la configuración del navegador.', 'warning');
    }
  }

  if (estado === 'unsupported') {
    return compacto ? null : <Alert severity="warning">Este navegador no admite notificaciones.</Alert>;
  }
  if (estado === 'granted') {
    return compacto ? null : <Alert severity="success">Las notificaciones están activadas en este dispositivo.</Alert>;
  }
  if (estado === 'denied') {
    return compacto ? null : (
      <Alert severity="warning">
        Las notificaciones están bloqueadas. Actívalas en la configuración del sitio (ícono del candado junto a la dirección).
      </Alert>
    );
  }
  return (
    <Button fullWidth={!compacto} size={compacto ? 'small' : 'medium'} variant="contained"
            startIcon={<NotificationsActiveIcon />} onClick={activar}>
      Activar notificaciones
    </Button>
  );
}
