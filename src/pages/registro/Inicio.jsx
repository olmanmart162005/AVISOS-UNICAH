/* =====================================================================
   Inicio — Página principal de la app de Registro
   (igual a registro.app.unicah.net/#/main + sección "Próximos avisos")
   ===================================================================== */
import { useNavigate } from 'react-router-dom';
import {
  Badge, Box, Button, Card, CardActionArea, CardContent, CardMedia, Grid, Stack, Typography
} from '@mui/material';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CampaignIcon from '@mui/icons-material/Campaign';
import { useAvisos } from '../../context/AvisosContext.jsx';
import { useUi } from '../../context/UiContext.jsx';
import { diasDesdeHoy } from '../../lib/utilidades.js';
import { AvisoCard, EstadoDatos, Vacio } from '../../components/AvisoPartes.jsx';

export default function Inicio() {
  const navigate = useNavigate();
  const { notificar } = useUi();
  const { avisos, noLeidos, abrirAviso } = useAvisos();

  const proximos = avisos.filter((a) => diasDesdeHoy(a.fecha) >= 0).slice(0, 3);
  const avisoBanner = avisos.find((a) => a.imagen_url);

  return (
    <Box sx={{ maxWidth: '64rem', mx: 'auto', px: { xs: 2, sm: 4 }, pt: { xs: 3, sm: 5 }, pb: 4, textAlign: 'center' }}>
      {/* ---------- Accesos rápidos ---------- */}
      <Box sx={{ maxWidth: '40rem', mx: 'auto' }}>
        <Typography variant="overline" display="block" gutterBottom sx={{ fontSize: '.8rem', letterSpacing: '.08em' }}>
          Accesos rápidos
        </Typography>
        <Stack direction="row" spacing={2} justifyContent="center" flexWrap="wrap" useFlexGap>
          <Button variant="contained" onClick={() => navigate('/registro/registro')}>Registro</Button>
          <Button variant="contained" onClick={() => notificar('No disponible en el prototipo', 'info')}>Gestiones</Button>
          <Badge badgeContent={noLeidos} color="error">
            <Button variant="contained" onClick={() => navigate('/registro/avisos')}>Avisos</Button>
          </Badge>
        </Stack>

        {/* ---------- Banner (de la carpeta del proyecto) ---------- */}
        <Card elevation={1} sx={{ mt: 4, textAlign: 'left' }}>
          <CardActionArea onClick={() => (avisoBanner ? abrirAviso(avisoBanner.id) : navigate('/registro/avisos'))}>
            <CardMedia component="img" image="./assets/banner-cancelacion-periodo.jpeg" alt="Cancelación de período" />
            <CardContent>
              <Typography variant="h5" gutterBottom>Bienvenido a la plataforma UNICAH</Typography>
              <Typography variant="body2" color="text.secondary">
                En nombre de la comunidad de la Universidad Católica de Honduras “Nuestra Señora Reina de la Paz”
                le damos la bienvenida a nuestra plataforma de Registro. Revise la sección de Avisos para conocer
                las actividades y comunicados de la universidad.
              </Typography>
            </CardContent>
          </CardActionArea>
        </Card>
      </Box>

      {/* ---------- Próximos avisos ---------- */}
      <Box sx={{ mt: 5, textAlign: 'left' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <CampaignIcon color="primary" />
            <Typography variant="h6" fontWeight={700}>Próximos avisos</Typography>
          </Stack>
          <Button endIcon={<ArrowForwardIcon />} onClick={() => navigate('/registro/avisos')}>Ver todos</Button>
        </Stack>

        <EstadoDatos>
          {proximos.length ? (
            <Grid container spacing={2.5}>
              {proximos.map((a) => (
                <Grid item xs={12} sm={6} md={4} key={a.id}><AvisoCard aviso={a} /></Grid>
              ))}
            </Grid>
          ) : (
            <Vacio icono="event_busy" titulo="No hay avisos próximos" />
          )}
        </EstadoDatos>
      </Box>

      <Typography variant="caption" display="block" sx={{ mt: 5 }} color="text.secondary">
        Unicah © {new Date().getFullYear()} · Prototipo académico · Proyecto KOFE
      </Typography>
    </Box>
  );
}
