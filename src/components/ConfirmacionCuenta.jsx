/* =====================================================================
   ConfirmacionCuenta — Pantalla al volver del enlace del correo
   · "confirmado": cuenta activada (si Supabase ya abrió la sesión, entra
     directo al portal; si no, lleva a iniciar sesión).
   · "enlace-invalido": el enlace expiró o ya se usó.
   Se muestra encima de cualquier ruta (SesionContext.evento).
   ===================================================================== */
import { Box, Button, Dialog, Stack, Typography } from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import { useNavigate } from 'react-router-dom';
import { useSesion } from '../context/SesionContext.jsx';
import { COLORES } from '../theme.js';

export default function ConfirmacionCuenta() {
  const { evento, limpiarEvento, usuario } = useSesion();
  const navigate = useNavigate();
  if (evento !== 'confirmado' && evento !== 'enlace-invalido') return null;

  const ok = evento === 'confirmado';
  const continuar = () => {
    limpiarEvento();
    navigate(ok && usuario ? '/portal' : '/login', { replace: true });
  };
  const primerNombre = usuario?.nombre?.split(' ')[0];

  return (
    <Dialog open fullScreen PaperProps={{ sx: { bgcolor: '#F3F6FB' } }}>
      <Box sx={{ bgcolor: COLORES.azul, py: 2.5, display: 'flex', justifyContent: 'center' }}>
        <Box component="img" src="./assets/logo-unicah-barra-transparente.png" alt="UNICAH"
             sx={{ height: 44, maxWidth: '80%', objectFit: 'contain' }} />
      </Box>

      <Stack alignItems="center" justifyContent="center" sx={{ flex: 1, px: 3, py: 5 }}>
        <Stack alignItems="center" spacing={2.5} sx={{
          bgcolor: '#fff', borderRadius: 4, boxShadow: '0 10px 40px rgba(0, 40, 110, .12)',
          px: { xs: 3, sm: 5 }, py: { xs: 4, sm: 5 }, maxWidth: 440, width: '100%', textAlign: 'center'
        }}>
          <Box sx={{
            width: 96, height: 96, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
            bgcolor: ok ? '#E7F5EC' : '#FDECEC', color: ok ? 'success.main' : 'error.main',
            animation: 'aparecer .45s ease-out',
            '@keyframes aparecer': { from: { transform: 'scale(.6)', opacity: 0 }, to: { transform: 'scale(1)', opacity: 1 } }
          }}>
            {ok ? <CheckCircleRoundedIcon sx={{ fontSize: 64 }} /> : <ErrorOutlineRoundedIcon sx={{ fontSize: 64 }} />}
          </Box>

          <Typography variant="h5" fontWeight={800} color={ok ? 'primary' : 'error'}>
            {ok ? '¡Cuenta confirmada!' : 'Enlace no válido'}
          </Typography>

          <Typography color="text.secondary">
            {ok
              ? (usuario
                ? `Bienvenido${primerNombre ? `, ${primerNombre}` : ''}. Tu correo quedó verificado y ya puedes usar Avisos UNICAH.`
                : 'Tu correo quedó verificado. Ya puedes iniciar sesión con tu correo y contraseña.')
              : 'El enlace de confirmación expiró o ya fue usado. Inicia sesión y, si tu cuenta aún no está confirmada, podrás pedir un correo nuevo.'}
          </Typography>

          <Button fullWidth size="large" variant="contained" color={ok ? 'primary' : 'error'} onClick={continuar}
                  sx={{ borderRadius: 3, py: 1.4, fontWeight: 700 }}>
            {ok && usuario ? 'Comenzar' : 'Ir a iniciar sesión'}
          </Button>
        </Stack>

        <Typography variant="caption" color="text.secondary" sx={{ mt: 3 }}>
          Universidad Católica de Honduras · Proyecto KOFE
        </Typography>
      </Stack>
    </Dialog>
  );
}
