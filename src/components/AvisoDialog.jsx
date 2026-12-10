/* =====================================================================
   AvisoDialog — Modal con el detalle del aviso
   Al abrirse, el aviso se marca como leído (AvisosContext.abrirAviso).
   Botones: Inscribirme / Cancelar inscripción y Activar / Quitar recordatorio.
   ===================================================================== */
import { useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle,
  IconButton, Stack, Typography, useMediaQuery
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import EventIcon from '@mui/icons-material/Event';
import ScheduleIcon from '@mui/icons-material/Schedule';
import PlaceIcon from '@mui/icons-material/Place';
import ApartmentIcon from '@mui/icons-material/Apartment';
import PersonIcon from '@mui/icons-material/Person';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import EventBusyIcon from '@mui/icons-material/EventBusy';
import BlockIcon from '@mui/icons-material/Block';
import HistoryIcon from '@mui/icons-material/History';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import NotificationsOffIcon from '@mui/icons-material/NotificationsOff';
import { useAvisos } from '../context/AvisosContext.jsx';
import Icono from './Iconos.jsx';
import { colorSeguro, estadoCupo, fmtFechaLarga, fmtHora, iconoCategoria } from '../lib/utilidades.js';
import { BarraCupo, ChipCategoria } from './AvisoPartes.jsx';

function Detalle({ icono, etiqueta, valor, extra }) {
  return (
    <Stack direction="row" spacing={1.25} alignItems="flex-start">
      <Box sx={{ color: 'primary.main', bgcolor: '#E8EFFC', borderRadius: 2, p: 0.75, display: 'flex' }}>{icono}</Box>
      <Box>
        <Typography variant="caption" color="text.secondary" display="block">{etiqueta}</Typography>
        <Typography variant="body2" fontWeight={500}>{valor}</Typography>
        {extra && <Typography variant="caption" color="text.secondary" display="block">{extra}</Typography>}
      </Box>
    </Stack>
  );
}

export default function AvisoDialog() {
  const theme = useTheme();
  const pantallaCompleta = useMediaQuery(theme.breakpoints.down('sm'));
  const { avisoAbierto: a, cerrarAviso, inscribirse, cancelarInscripcion, alternarRecordatorio, cupoLleno } = useAvisos();
  const [confirmar, setConfirmar] = useState(false);

  if (!a) return null;

  const color = colorSeguro(a.color);
  const lleno = estadoCupo(a, cupoLleno.has(a.id)).tipo === 'lleno';
  const finalizado = a.finalizado;   // calculado con fecha + hora de fin (hora de Honduras)

  /* Botón de inscripción según el estado del aviso */
  let botonInscripcion = null;
  if (a.permite_inscripcion) {
    if (finalizado) {
      botonInscripcion = <Button fullWidth variant="contained" disabled startIcon={<HistoryIcon />}>Actividad finalizada</Button>;
    } else if (a.inscrito) {
      botonInscripcion = (
        <Button fullWidth variant="outlined" color="error" startIcon={<EventBusyIcon />} onClick={() => setConfirmar(true)}>
          Cancelar inscripción
        </Button>
      );
    } else if (lleno) {
      botonInscripcion = <Button fullWidth variant="contained" disabled startIcon={<BlockIcon />}>Cupo lleno</Button>;
    } else {
      botonInscripcion = (
        <Button fullWidth variant="contained" startIcon={<HowToRegIcon />} onClick={() => inscribirse(a.id)}>
          Inscribirme
        </Button>
      );
    }
  }

  return (
    <>
      <Dialog open onClose={cerrarAviso} fullScreen={pantallaCompleta} maxWidth="sm" fullWidth scroll="paper"
              aria-labelledby="titulo-aviso">
        <IconButton onClick={cerrarAviso} aria-label="Cerrar"
                    sx={{ position: 'absolute', right: 10, top: 10, zIndex: 2, bgcolor: 'rgba(0,0,0,.45)', color: '#fff',
                          '&:hover': { bgcolor: 'rgba(0,0,0,.65)' } }}>
          <CloseIcon />
        </IconButton>

        <DialogContent sx={{ p: 0 }}>
          {a.imagen_url ? (
            <Box sx={{ bgcolor: '#ECEDEF', display: 'flex', justifyContent: 'center' }}>
              <Box component="img" src={a.imagen_url} alt={a.titulo} sx={{ maxWidth: '100%', maxHeight: 420, objectFit: 'contain' }} />
            </Box>
          ) : (
            <Box sx={{
              height: 160, display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: `linear-gradient(135deg, ${color}, ${alpha(color, 0.75)})`, color: 'rgba(255,255,255,.92)'
            }}>
              <Icono nombre={iconoCategoria(a.categoria)} sx={{ fontSize: 72 }} />
            </Box>
          )}

          <Stack spacing={2} sx={{ p: { xs: 2.5, sm: 3 } }}>
            <ChipCategoria aviso={a} />
            <Typography id="titulo-aviso" variant="h5" component="h2" fontWeight={700}>{a.titulo}</Typography>

            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
              <Detalle icono={<EventIcon fontSize="small" />} etiqueta="Fecha" valor={fmtFechaLarga(a.fecha)} />
              <Detalle icono={<ScheduleIcon fontSize="small" />} etiqueta="Hora"
                       valor={`${fmtHora(a.hora)}${a.hora_fin ? ` a ${fmtHora(a.hora_fin)}` : ''}`} />
              <Detalle icono={<ApartmentIcon fontSize="small" />} etiqueta="Campus"
                       valor={a.campus ? `${a.campus} · ${a.campus_ciudad}` : 'Todos los campus'}
                       extra={a.campus
                         ? [a.campus_direccion, a.campus_telefono && `Tel. ${a.campus_telefono}`].filter(Boolean).join(' · ')
                         : 'Aviso general para toda la universidad'} />
              {a.lugar && <Detalle icono={<PlaceIcon fontSize="small" />} etiqueta="Lugar" valor={a.lugar} />}
              {a.organizador && <Detalle icono={<PersonIcon fontSize="small" />} etiqueta="Organiza" valor={a.organizador} />}
            </Box>

            <Typography color="text.secondary" sx={{ whiteSpace: 'pre-line' }}>{a.descripcion}</Typography>

            {finalizado ? (
              <Alert severity="info" icon={<HistoryIcon />}>
                Esta actividad ya pasó y está finalizada.
                {a.inscrito ? ' Estuviste inscrito.' : ''}
              </Alert>
            ) : (
              <BarraCupo aviso={a} cupoLlenoForzado={cupoLleno.has(a.id)} />
            )}

            {a.inscrito && !finalizado && <Alert severity="success">Estás inscrito en esta actividad.</Alert>}
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: { xs: 2.5, sm: 3 }, pb: 2.5, pt: 1.5, gap: 1, flexDirection: { xs: 'column', sm: 'row' },
                             '& > :not(style) ~ :not(style)': { ml: { xs: 0, sm: 1 } } }}>
          {botonInscripcion}
          <Button fullWidth variant="outlined"
                  startIcon={a.recordatorio ? <NotificationsOffIcon /> : <NotificationsActiveIcon />}
                  disabled={finalizado && !a.recordatorio}
                  onClick={() => alternarRecordatorio(a.id)}>
            {a.recordatorio ? 'Quitar recordatorio' : 'Activar recordatorio'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Confirmación para cancelar la inscripción */}
      <Dialog open={confirmar} onClose={() => setConfirmar(false)} maxWidth="xs">
        <DialogTitle>Cancelar inscripción</DialogTitle>
        <DialogContent>
          <DialogContentText>¿Deseas cancelar tu inscripción en “{a.titulo}”?</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmar(false)}>No</Button>
          <Button color="error" variant="contained"
                  onClick={() => { setConfirmar(false); cancelarInscripcion(a.id); }}>
            Sí, cancelar
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
