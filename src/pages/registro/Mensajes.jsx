/* =====================================================================
   Mensajes — Bandeja de entrada (pantalla simulada)
   ===================================================================== */
import { Avatar, Box, Chip, Divider, List, ListItem, ListItemAvatar, ListItemText, Paper, Typography } from '@mui/material';
import { iniciales } from '../../lib/utilidades.js';
import { EncabezadoPagina } from '../../components/AvisoPartes.jsx';

const MENSAJES = [
  { de: 'Registro Académico', asunto: 'Proceso de matrícula del próximo período', texto: 'Recuerde revisar su historial académico antes de matricular.', cuando: 'Hace 2 días' },
  { de: 'Coordinación de Sistemas', asunto: 'Feria de proyectos', texto: 'Los equipos deben revisar la sección de Avisos e inscribirse en la feria.', cuando: 'Hace 4 días' },
  { de: 'Tesorería', asunto: 'Estado de cuenta actualizado', texto: 'Su estado de cuenta fue actualizado. Puede consultarlo en el menú lateral.', cuando: 'Hace 1 semana' }
];

export default function Mensajes() {
  return (
    <Box sx={{ maxWidth: '56rem', mx: 'auto', px: { xs: 2, sm: 3 }, py: { xs: 3, sm: 4 } }}>
      <EncabezadoPagina titulo="Mensajes" subtitulo="Bandeja de entrada">
        <Chip label="Datos simulados" sx={{ bgcolor: '#FFF4D6', color: '#7A5600', fontWeight: 500 }} />
      </EncabezadoPagina>

      <Paper elevation={1} sx={{ borderRadius: 2.5 }}>
        <List disablePadding>
          {MENSAJES.map((m, i) => (
            <Box key={m.asunto}>
              {i > 0 && <Divider component="li" />}
              <ListItem alignItems="flex-start" sx={{ py: 2 }}
                        secondaryAction={<Typography variant="caption" color="text.secondary">{m.cuando}</Typography>}>
                <ListItemAvatar>
                  <Avatar sx={{ bgcolor: '#E8EFFC', color: 'primary.main', fontWeight: 700, fontSize: 15 }}>{iniciales(m.de)}</Avatar>
                </ListItemAvatar>
                <ListItemText
                  sx={{ pr: 9 }}
                  primary={<Typography fontWeight={700}>{m.de}</Typography>}
                  secondary={
                    <>
                      <Typography component="span" display="block" color="primary" fontWeight={500}>{m.asunto}</Typography>
                      {m.texto}
                    </>
                  }
                />
              </ListItem>
            </Box>
          ))}
        </List>
      </Paper>
    </Box>
  );
}
