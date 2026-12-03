/* =====================================================================
   Mis inscripciones — Actividades donde el usuario está inscrito
   Separadas en "Próximas" y "Finalizadas" (las que ya pasaron).
   ===================================================================== */
import { useState } from 'react';
import { Chip, ToggleButton, ToggleButtonGroup } from '@mui/material';
import HistoryIcon from '@mui/icons-material/History';
import { useNavigate } from 'react-router-dom';
import {
  Box, Button, Card, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Stack, Typography
} from '@mui/material';
import VisibilityIcon from '@mui/icons-material/Visibility';
import EventBusyIcon from '@mui/icons-material/EventBusy';
import ScheduleIcon from '@mui/icons-material/Schedule';
import PlaceIcon from '@mui/icons-material/Place';
import CampaignIcon from '@mui/icons-material/Campaign';
import { useAvisos } from '../../context/AvisosContext.jsx';
import { colorSeguro, fmtFecha, fmtHora, mesCorto, parseFecha } from '../../lib/utilidades.js';
import { ChipCategoria, EncabezadoPagina, EstadoDatos, Vacio } from '../../components/AvisoPartes.jsx';

export default function MisInscripciones() {
  const navigate = useNavigate();
  const { avisos, abrirAviso, cancelarInscripcion } = useAvisos();
  const [porCancelar, setPorCancelar] = useState(null);
  const [vista, setVista] = useState('proximas');
  const inscritas = avisos.filter((a) => a.inscrito);
  const proximas = inscritas.filter((a) => !a.finalizado);
  const pasadas = inscritas.filter((a) => a.finalizado).sort((x, y) => y.fecha.localeCompare(x.fecha));
  const lista = vista === 'proximas' ? proximas : pasadas;

  return (
    <Box sx={{ maxWidth: '60rem', mx: 'auto', px: { xs: 2, sm: 3 }, py: { xs: 3, sm: 4 } }}>
      <EncabezadoPagina titulo="Mis inscripciones" subtitulo="Actividades en las que estás inscrito" />

      <ToggleButtonGroup size="small" exclusive color="primary" value={vista} onChange={(_, v) => v && setVista(v)} sx={{ mb: 2 }}>
        <ToggleButton value="proximas">Próximas ({proximas.length})</ToggleButton>
        <ToggleButton value="pasadas">Finalizadas ({pasadas.length})</ToggleButton>
      </ToggleButtonGroup>

      <EstadoDatos>
        {lista.length === 0 && vista === 'pasadas' ? (
          <Vacio icono="event_note" titulo="No tienes actividades finalizadas" />
        ) : lista.length === 0 ? (
          <Vacio icono="event_note" titulo="Aún no tienes inscripciones"
                 texto="Explora los avisos e inscríbete en las actividades que te interesen.">
            <Button variant="contained" startIcon={<CampaignIcon />} onClick={() => navigate('/registro/avisos')}>
              Ver avisos
            </Button>
          </Vacio>
        ) : (
          <Stack spacing={1.5}>
            {lista.map((a) => (
              <Card key={a.id} elevation={1}
                    sx={{ p: 2, display: 'flex', gap: 2, alignItems: 'center', flexWrap: { xs: 'wrap', sm: 'nowrap' },
                          ...(a.finalizado && { bgcolor: '#FAFAFA' }) }}>
                {/* Bloque de fecha con el color de la categoría */}
                <Box sx={{
                  width: 68, height: 72, flexShrink: 0, borderRadius: 2, color: '#fff',
                  bgcolor: a.finalizado ? '#9E9E9E' : colorSeguro(a.color),
                  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center'
                }}>
                  <Typography fontSize={26} fontWeight={700} lineHeight={1}>{parseFecha(a.fecha).getDate()}</Typography>
                  <Typography variant="caption" fontWeight={500} letterSpacing=".06em">{mesCorto(a.fecha)}</Typography>
                </Box>

                <Stack spacing={0.5} sx={{ flex: 1, minWidth: 0 }}>
                  <Stack direction="row" spacing={0.75}>
                    <ChipCategoria aviso={a} />
                    {a.finalizado && <Chip size="small" icon={<HistoryIcon />} label="Finalizada" />}
                  </Stack>
                  <Typography fontWeight={700}>{a.titulo}</Typography>
                  <Stack direction="row" spacing={0.5} alignItems="center" color="text.secondary">
                    <ScheduleIcon sx={{ fontSize: 16 }} />
                    <Typography variant="body2">{fmtFecha(a.fecha)} · {fmtHora(a.hora)}</Typography>
                  </Stack>
                  {a.lugar && (
                    <Stack direction="row" spacing={0.5} alignItems="center" color="text.secondary">
                      <PlaceIcon sx={{ fontSize: 16 }} />
                      <Typography variant="body2">{a.lugar}</Typography>
                    </Stack>
                  )}
                </Stack>

                <Stack direction={{ xs: 'row', sm: 'column', md: 'row' }} spacing={1} sx={{ width: { xs: '100%', sm: 'auto' } }}>
                  <Button fullWidth variant="outlined" startIcon={<VisibilityIcon />} onClick={() => abrirAviso(a.id)}>
                    Detalle
                  </Button>
                  {!a.finalizado && (
                    <Button fullWidth variant="outlined" color="error" startIcon={<EventBusyIcon />} onClick={() => setPorCancelar(a)}>
                      Cancelar
                    </Button>
                  )}
                </Stack>
              </Card>
            ))}
          </Stack>
        )}
      </EstadoDatos>

      {/* Confirmación */}
      <Dialog open={Boolean(porCancelar)} onClose={() => setPorCancelar(null)} maxWidth="xs">
        <DialogTitle>Cancelar inscripción</DialogTitle>
        <DialogContent>
          <DialogContentText>¿Deseas cancelar tu inscripción en “{porCancelar?.titulo}”?</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPorCancelar(null)}>No</Button>
          <Button color="error" variant="contained"
                  onClick={() => { const id = porCancelar.id; setPorCancelar(null); cancelarInscripcion(id); }}>
            Sí, cancelar
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
