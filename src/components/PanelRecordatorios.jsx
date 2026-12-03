/* =====================================================================
   PanelRecordatorios — Panel de la campana con los avisos de HOY y MAÑANA
   (inscrito o con recordatorio activado). Formato: "Hoy 18:00 – Conferencia…"
   ===================================================================== */
import { Box, List, ListItemButton, Popover, Stack, Typography } from '@mui/material';
import AlarmIcon from '@mui/icons-material/Alarm';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import { useAvisos } from '../context/AvisosContext.jsx';
import BotonNotificaciones from './BotonNotificaciones.jsx';
import { colorSeguro, fmtHora } from '../lib/utilidades.js';

export default function PanelRecordatorios({ anchorEl, open, onClose }) {
  const { recordatorios, abrirAviso } = useAvisos();

  return (
    <Popover
      open={open}
      anchorEl={anchorEl}
      onClose={onClose}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      slotProps={{ paper: { sx: { width: 'min(92vw, 370px)', mt: 1, borderRadius: 2 } } }}
    >
      <Stack direction="row" spacing={1} alignItems="center" sx={{ px: 2, py: 1.5, bgcolor: '#E8EFFC', color: 'primary.main' }}>
        <AlarmIcon />
        <Typography fontWeight={700}>Recordatorios</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ ml: 'auto !important' }}>Hoy y mañana</Typography>
      </Stack>

      {/* Si aún no activó las notificaciones del sistema, se ofrece aquí */}
      <Box sx={{ px: 2, pt: 1.5, '&:empty': { display: 'none' } }}>
        <BotonNotificaciones compacto />
      </Box>

      {recordatorios.length === 0 ? (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ p: 2, color: 'text.secondary' }}>
          <NotificationsNoneIcon />
          <Typography variant="body2">No tienes recordatorios para hoy ni mañana.</Typography>
        </Stack>
      ) : (
        <List dense sx={{ p: 0.75, maxHeight: 360, overflowY: 'auto' }}>
          {recordatorios.map((r) => (
            <ListItemButton
              key={r.aviso_id}
              onClick={() => { onClose(); abrirAviso(r.aviso_id); }}
              sx={{ borderLeft: `4px solid ${colorSeguro(r.color)}`, borderRadius: 1, mb: 0.5, display: 'block', py: 1 }}
            >
              <Typography fontWeight={500} lineHeight={1.35}>
                <Box component="span" sx={{ fontWeight: 700, color: r.cuando === 'Hoy' ? 'error.main' : 'primary.main' }}>
                  {r.cuando}{r.hora ? ` ${fmtHora(r.hora)}` : ''}
                </Box>
                {' – '}{r.titulo}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {r.lugar ? `${r.lugar} · ` : ''}{r.motivo === 'Inscrito' ? 'Estás inscrito' : 'Recordatorio activado'}
              </Typography>
            </ListItemButton>
          ))}
        </List>
      )}
    </Popover>
  );
}
