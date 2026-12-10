/* =====================================================================
   AvisoPartes — Componentes reutilizables del módulo de Avisos
     ChipCategoria · BarraCupo · AvisoCard · EncabezadoPagina · EstadoDatos
   ===================================================================== */
import {
  Box, Button, Card, CardActionArea, CardContent, CardMedia, Chip, CircularProgress,
  LinearProgress, Stack, Typography
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import EventIcon from '@mui/icons-material/Event';
import ScheduleIcon from '@mui/icons-material/Schedule';
import PlaceIcon from '@mui/icons-material/Place';
import ApartmentIcon from '@mui/icons-material/Apartment';
import PersonIcon from '@mui/icons-material/Person';
import GroupsIcon from '@mui/icons-material/Groups';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import CloudOffIcon from '@mui/icons-material/CloudOff';
import HistoryIcon from '@mui/icons-material/History';
import RefreshIcon from '@mui/icons-material/Refresh';
import { useAvisos } from '../context/AvisosContext.jsx';
import Icono from './Iconos.jsx';
import { colorSeguro, estadoCupo, fmtFecha, fmtHora, iconoCategoria } from '../lib/utilidades.js';

/* Etiqueta de categoría con su color */
export function ChipCategoria({ aviso, size = 'small' }) {
  const color = colorSeguro(aviso.color);
  return (
    <Chip
      size={size}
      icon={<Icono nombre={iconoCategoria(aviso.categoria)} sx={{ fontSize: '16px !important', color: `${color} !important` }} />}
      label={aviso.categoria}
      sx={{ bgcolor: alpha(color, 0.12), color, fontWeight: 700, alignSelf: 'flex-start' }}
    />
  );
}

/* Barra de cupo: inscritos / cupo */
export function BarraCupo({ aviso, cupoLlenoForzado = false }) {
  const c = estadoCupo(aviso, cupoLlenoForzado);

  if (c.tipo === 'informativo' || c.tipo === 'libre') {
    return (
      <Stack direction="row" spacing={1} alignItems="center"
             sx={{ bgcolor: '#F4F6FA', borderRadius: 1.5, px: 1.5, py: 1, color: 'text.secondary' }}>
        {c.tipo === 'informativo' ? <InfoOutlinedIcon fontSize="small" /> : <GroupsIcon fontSize="small" />}
        <Typography variant="body2">
          {c.tipo === 'informativo' ? 'Aviso informativo' : `${aviso.inscritos} inscrito(s) · Sin límite de cupo`}
        </Typography>
      </Stack>
    );
  }

  const color = c.tipo === 'lleno' ? 'error' : c.tipo === 'casi' ? 'warning' : 'success';
  const nota = c.tipo === 'lleno' ? 'Cupo lleno'
    : c.tipo === 'casi' ? `¡Últimos ${c.disponibles} espacio(s)!`
    : `${c.disponibles} espacios disponibles`;

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.5 }}>
        <Stack direction="row" spacing={0.5} alignItems="center" color="text.secondary">
          <GroupsIcon sx={{ fontSize: 18 }} />
          <Typography variant="body2">Cupo</Typography>
        </Stack>
        <Typography variant="body2" fontWeight={700} color={c.tipo === 'lleno' ? 'error.main' : 'text.primary'}>
          {aviso.inscritos}/{aviso.cupo}
        </Typography>
      </Stack>
      <LinearProgress variant="determinate" value={c.pct} color={color}
                      sx={{ height: 8, borderRadius: 4, bgcolor: '#E6E9EE' }}
                      aria-label={`Cupo: ${aviso.inscritos} de ${aviso.cupo}`} />
      <Typography variant="caption" fontWeight={500} color={`${color}.main`}>{nota}</Typography>
    </Box>
  );
}

/* Línea con ícono para fecha, hora, lugar y organizador */
function Dato({ icono, children }) {
  return (
    <Stack direction="row" spacing={0.75} alignItems="flex-start" color="text.secondary">
      <Box sx={{ color: '#8A919B', display: 'flex', mt: '1px', '& svg': { fontSize: 18 } }}>{icono}</Box>
      <Typography variant="body2">{children}</Typography>
    </Stack>
  );
}

/* Tarjeta de aviso */
export function AvisoCard({ aviso }) {
  const { abrirAviso, cupoLleno } = useAvisos();
  const color = colorSeguro(aviso.color);

  return (
    <Card elevation={1} sx={{
      height: '100%', display: 'flex', flexDirection: 'column', textAlign: 'left',
      transition: 'transform .15s, box-shadow .15s',
      borderBottom: aviso.leido || aviso.finalizado ? 'none' : '3px solid #004CBE',
      // Actividad finalizada: en gris
      ...(aviso.finalizado && { bgcolor: '#FAFAFA', '& .imagen-aviso': { filter: 'grayscale(1)', opacity: 0.75 } }),
      '&:hover': { transform: 'translateY(-3px)', boxShadow: 6 }
    }}>
      <CardActionArea onClick={() => abrirAviso(aviso.id)}
                      sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start' }}
                      aria-label={`Ver aviso: ${aviso.titulo}`}>
        <Box sx={{ position: 'relative' }} className="imagen-aviso">
          {aviso.imagen_url ? (
            <CardMedia component="img" height="150" image={aviso.imagen_url} alt=""
                       sx={{ objectFit: 'cover', objectPosition: 'top' }} />
          ) : (
            <Box sx={{
              height: 150, display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: `linear-gradient(135deg, ${color}, ${alpha(color, 0.75)})`, color: 'rgba(255,255,255,.92)'
            }}>
              <Icono nombre={iconoCategoria(aviso.categoria)} sx={{ fontSize: 64 }} />
            </Box>
          )}
          {!aviso.leido && !aviso.finalizado && (
            <Chip label="Nuevo" color="error" size="small"
                  sx={{ position: 'absolute', top: 10, right: 10, fontWeight: 700 }} />
          )}
        </Box>
        {aviso.finalizado && (
          <Chip icon={<HistoryIcon />} label="Ya pasó · Finalizada" size="small"
                sx={{ position: 'absolute', top: 10, left: 10, fontWeight: 700, bgcolor: 'rgba(33,33,33,.85)', color: '#fff',
                      '& .MuiChip-icon': { color: '#fff' } }} />
        )}

        <CardContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, flex: 1, width: '100%' }}>
          <ChipCategoria aviso={aviso} />
          <Typography variant="subtitle1" component="h3" fontWeight={700} lineHeight={1.3}>
            {aviso.titulo}
          </Typography>
          <Stack spacing={0.5}>
            <Dato icono={<EventIcon />}>{fmtFecha(aviso.fecha)}</Dato>
            <Dato icono={<ScheduleIcon />}>{fmtHora(aviso.hora)}</Dato>
            <Dato icono={<ApartmentIcon />}>{aviso.campus ? `Campus ${aviso.campus} · ${aviso.campus_ciudad}` : 'Todos los campus'}</Dato>
            {aviso.lugar && <Dato icono={<PlaceIcon />}>{aviso.lugar}</Dato>}
            {aviso.organizador && <Dato icono={<PersonIcon />}>{aviso.organizador}</Dato>}
          </Stack>
          <Box sx={{ mt: 'auto' }}>
            {aviso.finalizado ? (
              <Stack direction="row" spacing={1} alignItems="center"
                     sx={{ bgcolor: '#EEEEEE', borderRadius: 1.5, px: 1.5, py: 1, color: 'text.secondary' }}>
                <HistoryIcon fontSize="small" />
                <Typography variant="body2">
                  Actividad finalizada{aviso.permite_inscripcion ? ` · ${aviso.inscritos} participante(s)` : ''}
                </Typography>
              </Stack>
            ) : (
              <BarraCupo aviso={aviso} cupoLlenoForzado={cupoLleno.has(aviso.id)} />
            )}
          </Box>
          {(aviso.inscrito || aviso.recordatorio) && (
            <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
              {aviso.inscrito && <Chip size="small" color="success" variant="outlined" icon={<CheckCircleIcon />} label="Inscrito" />}
              {aviso.recordatorio && <Chip size="small" color="primary" variant="outlined" icon={<NotificationsActiveIcon />} label="Recordatorio" />}
            </Stack>
          )}
        </CardContent>
      </CardActionArea>
    </Card>
  );
}

/* Encabezado de página (título, subtítulo y acciones) */
export function EncabezadoPagina({ titulo, subtitulo, children }) {
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between"
           alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={1.5} sx={{ mb: 2.5 }}>
      <Box>
        <Typography variant="h5" component="h2" fontWeight={700} color="primary">{titulo}</Typography>
        {subtitulo && <Typography color="text.secondary">{subtitulo}</Typography>}
      </Box>
      {children}
    </Stack>
  );
}

/* Muestra carga / error de conexión; si todo está bien, muestra el contenido */
export function EstadoDatos({ children }) {
  const { estadoCarga, cargar } = useAvisos();
  if (estadoCarga === 'cargando') {
    return (
      <Stack alignItems="center" spacing={2} sx={{ py: 8, color: 'text.secondary' }}>
        <CircularProgress />
        <Typography>Cargando información…</Typography>
      </Stack>
    );
  }
  if (estadoCarga === 'error') {
    return (
      <Stack alignItems="center" spacing={1.5} sx={{ py: 8, textAlign: 'center', color: 'text.secondary' }}>
        <CloudOffIcon sx={{ fontSize: 60, color: '#B8C1CF' }} />
        <Typography variant="h6" color="text.primary">No se pudo cargar la información</Typography>
        <Typography maxWidth={420}>
          Revisa tu conexión a internet o que db/queries.sql se haya ejecutado en Supabase.
        </Typography>
        <Button variant="contained" startIcon={<RefreshIcon />} onClick={cargar}>Reintentar</Button>
      </Stack>
    );
  }
  return children;
}

/* Mensaje de "lista vacía" */
export function Vacio({ icono, titulo, texto, children }) {
  return (
    <Stack alignItems="center" spacing={1.25} sx={{ py: 7, px: 2, textAlign: 'center', color: 'text.secondary', width: '100%' }}>
      <Icono nombre={icono} sx={{ fontSize: 58, color: '#B8C1CF' }} />
      <Typography variant="h6" color="text.primary">{titulo}</Typography>
      {texto && <Typography maxWidth={420}>{texto}</Typography>}
      {children}
    </Stack>
  );
}
