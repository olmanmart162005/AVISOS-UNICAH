/* =====================================================================
   RegistroLayout — Estructura de la app de Registro (registro.app.unicah.net)
     · Menú lateral oscuro (#1C1C1C) fijo en computadora y deslizable en celular
     · Barra superior azul con título, campana de recordatorios y avatar
     · Barra de navegación inferior en celular (igual que la app real)
   ===================================================================== */
import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AppBar, Avatar, Badge, BottomNavigation, BottomNavigationAction, Box, Chip, Divider, Drawer,
  IconButton, List, ListItemButton, ListItemIcon, ListItemText, Menu, MenuItem, Paper, Toolbar,
  Tooltip, Typography, useMediaQuery
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import MenuIcon from '@mui/icons-material/Menu';
import HomeIcon from '@mui/icons-material/Home';
import AppRegistrationIcon from '@mui/icons-material/AppRegistration';
import CampaignIcon from '@mui/icons-material/Campaign';
import EventAvailableIcon from '@mui/icons-material/EventAvailable';
import WorkspacePremiumRoundedIcon from '@mui/icons-material/WorkspacePremiumRounded';
import ForumIcon from '@mui/icons-material/Forum';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import SchoolIcon from '@mui/icons-material/School';
import AppsIcon from '@mui/icons-material/Apps';
import PowerSettingsNewIcon from '@mui/icons-material/PowerSettingsNew';
import NotificationsIcon from '@mui/icons-material/Notifications';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import LogoutIcon from '@mui/icons-material/Logout';
import InstallMobileIcon from '@mui/icons-material/InstallMobile';
import AccountCircleIcon from '@mui/icons-material/AccountCircle';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import GavelIcon from '@mui/icons-material/Gavel';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import { activarNotificaciones, suscribirPush, usePermisoNotificaciones } from '../lib/notificaciones.js';
import * as Api from '../lib/api.js';
import { VAPID_PUBLIC_KEY } from '../config.js';
import { useInstalar } from './InstalarApp.jsx';
import { AvisosProvider, useAvisos } from '../context/AvisosContext.jsx';
import { useSesion } from '../context/SesionContext.jsx';
import { useUi } from '../context/UiContext.jsx';
import { iniciales } from '../lib/utilidades.js';
import { COLORES } from '../theme.js';
import AvisoDialog from './AvisoDialog.jsx';
import ElegirCampus from './ElegirCampus.jsx';
import PanelRecordatorios from './PanelRecordatorios.jsx';

export const ANCHO_LATERAL = '20rem';

/* Títulos de cada página (se muestran en la barra superior) */
const TITULOS = {
  main: 'Inicio',
  registro: 'Registro',
  avisos: 'Avisos',
  inscripciones: 'Mis inscripciones',
  mensajes: 'Mensajes',
  estadocuenta: 'Estado de cuenta',
  perfil: 'Mi perfil',
  admin: 'Administrar',
  moderar: 'Moderación'
};

export default function RegistroLayout() {
  // El proveedor de avisos se monta al entrar a la app de Registro
  return (
    <AvisosProvider>
      <Estructura />
    </AvisosProvider>
  );
}

function Estructura() {
  const theme = useTheme();
  const esEscritorio = useMediaQuery(theme.breakpoints.up('md'));
  const navigate = useNavigate();
  const location = useLocation();
  const { usuario, cerrar, esAdmin, esModerador } = useSesion();
  const permisoNotif = usePermisoNotificaciones();
  const { notificar } = useUi();
  const { noLeidos, recordatorios, estadoCarga, pendientes } = useAvisos();
  const { puedeInstalar, instalar } = useInstalar();

  const [lateralAbierto, setLateralAbierto] = useState(false);
  const [menuUsuario, setMenuUsuario] = useState(null);
  const [panelAbierto, setPanelAbierto] = useState(false);
  const refCampana = useRef(null);
  const panelMostrado = useRef(false);

  const seccion = location.pathname.split('/')[2] || 'main';
  const titulo = TITULOS[seccion] || 'Inicio';

  useEffect(() => { document.title = `${titulo} · UNICAH`; }, [titulo]);

  // Al entrar a la app se abre el panel de recordatorios (una vez), si hay
  useEffect(() => {
    if (estadoCarga === 'listo' && !panelMostrado.current) {
      panelMostrado.current = true;
      if (recordatorios.length) {
        setPanelAbierto(true);
        notificar(`Tienes ${recordatorios.length} recordatorio(s) para hoy y mañana`, 'info');
      }
    }
  }, [estadoCarga, recordatorios, notificar]);

  // Con el permiso ya dado, este dispositivo queda suscrito al push del usuario
  // (se renueva en cada entrada por si el navegador cambió la suscripción)
  useEffect(() => {
    if (permisoNotif === 'granted' && usuario) suscribirPush(VAPID_PUBLIC_KEY, Api.guardarSuscripcionPush);
  }, [permisoNotif, usuario]);

  const ir = (ruta) => { setLateralAbierto(false); navigate(ruta); };
  const noDisponible = () => { setLateralAbierto(false); notificar('No disponible en el prototipo', 'info'); };
  const salir = async () => { setMenuUsuario(null); await cerrar(); navigate('/login', { replace: true }); };
  const activarNotificaciones = async () => {
    setMenuUsuario(null);
    const r = await activarNotificaciones(VAPID_PUBLIC_KEY, Api);
    notificar(r === 'granted' ? 'Notificaciones activadas' : 'No se activaron las notificaciones', r === 'granted' ? 'success' : 'warning');
  };

  /* Opciones del menú lateral (mismo orden que la app real + Avisos) */
  const opciones = [
    { texto: 'Inicio', icono: <HomeIcon />, ruta: 'main' },
    { texto: 'Registro', icono: <AppRegistrationIcon />, ruta: 'registro', chip: 'Matrícula' },
    { texto: 'Avisos', icono: <CampaignIcon />, ruta: 'avisos', contador: noLeidos },
    { texto: 'Mis inscripciones', icono: <EventAvailableIcon />, ruta: 'inscripciones' },
    ...(esAdmin ? [{ texto: 'Administrar', icono: <AdminPanelSettingsIcon />, ruta: 'admin', chip: 'Admin' }] : []),
    ...(esModerador ? [{ texto: 'Moderación', icono: <GavelIcon />, ruta: 'moderar', contador: pendientes }] : []),
    { texto: 'Mi perfil', icono: <AccountCircleIcon />, ruta: 'perfil' },
    { texto: 'Credential Hub', icono: <WorkspacePremiumRoundedIcon />, accion: noDisponible },
    { texto: 'Mensajes', icono: <ForumIcon />, ruta: 'mensajes' },
    { texto: 'Estado de cuenta', icono: <ReceiptLongIcon />, ruta: 'estadocuenta' },
    { texto: 'Aula virtual', icono: <SchoolIcon />, accion: noDisponible },
    { texto: 'Menú principal', icono: <AppsIcon />, accion: () => ir('/portal') },
    ...(puedeInstalar
      ? [{ texto: 'Instalar app', icono: <InstallMobileIcon />, accion: () => { setLateralAbierto(false); instalar(); } }]
      : []),
    { texto: 'Salir', icono: <PowerSettingsNewIcon />, accion: salir }
  ];

  const contenidoLateral = (
    <Box sx={{ height: '100%', bgcolor: COLORES.lateral, display: 'flex', flexDirection: 'column',
               pt: 'env(safe-area-inset-top)', pb: 'env(safe-area-inset-bottom)' }}>
      <Box
        component="img"
        src="./assets/logo-unicah-barra.png"
        alt="Unicah"
        onClick={() => ir('/registro/main')}
        sx={{ height: 64, width: '100%', objectFit: 'cover', objectPosition: 'left', cursor: 'pointer', display: 'block' }}
      />
      <List component="nav" sx={{ flex: 1, overflowY: 'auto' }}>
        {opciones.map((o) => (
          <ListItemButton
            key={o.texto}
            selected={o.ruta === seccion}
            onClick={o.ruta ? () => ir(`/registro/${o.ruta}`) : o.accion}
            sx={{
              color: '#fff',
              py: 1.25,
              '&.Mui-selected, &:hover, &.Mui-selected:hover': { bgcolor: COLORES.lateralActivo }
            }}
          >
            <ListItemIcon sx={{ color: '#fff' }}>{o.icono}</ListItemIcon>
            <ListItemText primary={o.texto} />
            {o.chip && <Chip label={o.chip} size="small" sx={{ bgcolor: '#616161', color: '#fff' }} />}
            {o.contador > 0 && (
              <Chip label={o.contador} size="small" color="error" sx={{ fontWeight: 700, minWidth: 28 }} />
            )}
          </ListItemButton>
        ))}
      </List>
      <Typography variant="caption" sx={{ color: '#8c8c8c', px: 2, py: 1.5, borderTop: '1px solid #2e2e2e' }}>
        Prototipo académico · Proyecto KOFE
      </Typography>
    </Box>
  );

  return (
    <Box sx={{ minHeight: '100%', bgcolor: COLORES.fondo }}>
      {/* ---------- Barra superior azul ---------- */}
      <AppBar position="fixed" elevation={4}
              sx={{ width: { md: `calc(100% - ${ANCHO_LATERAL})` }, ml: { md: ANCHO_LATERAL }, pt: 'env(safe-area-inset-top)' }}>
        <Toolbar sx={{ px: { xs: 1, sm: 2 } }}>
          {!esEscritorio && (
            <IconButton color="inherit" edge="start" aria-label="menu" onClick={() => setLateralAbierto(true)} sx={{ mr: 1 }}>
              <MenuIcon />
            </IconButton>
          )}
          {/* En celular: logo de la UNICAH que lleva al Inicio */}
          {!esEscritorio && (
            <Box component="button" type="button" onClick={() => navigate('/registro/main')} aria-label="Ir al inicio"
                 sx={{ border: 0, p: 0, mr: 1.25, bgcolor: '#fff', borderRadius: '10px', width: 36, height: 36,
                       display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
              <Box component="img" src="./icons/icon-192.png" alt="UNICAH" sx={{ width: 32, height: 32 }} />
            </Box>
          )}
          <Typography variant="h6" component="h1" sx={{ flexGrow: 1, fontSize: '1.15rem', fontWeight: 500 }} noWrap>
            {titulo}
          </Typography>

          {/* Campana de recordatorios con punto rojo si hay pendientes */}
          <Tooltip title="Recordatorios">
            <IconButton color="inherit" ref={refCampana} onClick={() => setPanelAbierto((v) => !v)}
                        aria-label={`Recordatorios (${recordatorios.length} pendientes)`}>
              <Badge color="error" variant="dot" invisible={recordatorios.length === 0}
                     sx={{ '& .MuiBadge-dot': { width: 10, height: 10, borderRadius: 5, border: '2px solid #004CBE' } }}>
                <NotificationsIcon />
              </Badge>
            </IconButton>
          </Tooltip>

          {/* Avatar con las iniciales */}
          <IconButton color="inherit" edge="end" aria-label="menú de usuario" onClick={(e) => setMenuUsuario(e.currentTarget)} sx={{ ml: 0.5 }}>
            <Avatar src={usuario.foto_url || undefined} alt={usuario.nombre}
                    sx={{ bgcolor: '#fff', color: 'primary.main', fontWeight: 700, width: 40, height: 40, fontSize: 16 }}>
              {iniciales(usuario.nombre)}
            </Avatar>
            <ArrowDropDownIcon />
          </IconButton>
        </Toolbar>
      </AppBar>

      {/* Menú del avatar */}
      <Menu anchorEl={menuUsuario} open={Boolean(menuUsuario)} onClose={() => setMenuUsuario(null)}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        <Box sx={{ px: 2, py: 1 }}>
          <Typography fontWeight={700}>{usuario.nombre}</Typography>
          <Typography variant="body2" color="text.secondary">
            {usuario.cuenta ? `Cuenta ${usuario.cuenta} · ` : ''}{usuario.rol}
          </Typography>
        </Box>
        <Divider />
        <MenuItem onClick={() => { setMenuUsuario(null); navigate('/registro/perfil'); }}>
          <ListItemIcon><AccountCircleIcon fontSize="small" /></ListItemIcon>Mi perfil
        </MenuItem>
        {esAdmin && (
          <MenuItem onClick={() => { setMenuUsuario(null); navigate('/registro/admin'); }}>
            <ListItemIcon><AdminPanelSettingsIcon fontSize="small" /></ListItemIcon>Administrar actividades
          </MenuItem>
        )}
        {esModerador && (
          <MenuItem onClick={() => { setMenuUsuario(null); navigate('/registro/moderar'); }}>
            <ListItemIcon><GavelIcon fontSize="small" /></ListItemIcon>Moderación{pendientes ? ` (${pendientes})` : ''}
          </MenuItem>
        )}
        {permisoNotif === 'default' && (
          <MenuItem onClick={activarNotificaciones}>
            <ListItemIcon><NotificationsActiveIcon fontSize="small" /></ListItemIcon>Activar notificaciones
          </MenuItem>
        )}
        <MenuItem onClick={() => { setMenuUsuario(null); navigate('/portal'); }}>
          <ListItemIcon><AppsIcon fontSize="small" /></ListItemIcon>Menú principal
        </MenuItem>
        {puedeInstalar && (
          <MenuItem onClick={() => { setMenuUsuario(null); instalar(); }}>
            <ListItemIcon><InstallMobileIcon fontSize="small" /></ListItemIcon>Instalar app
          </MenuItem>
        )}
        <MenuItem onClick={salir}>
          <ListItemIcon><LogoutIcon fontSize="small" /></ListItemIcon>Salir
        </MenuItem>
      </Menu>

      {/* Panel de recordatorios (hoy y mañana) */}
      <PanelRecordatorios anchorEl={refCampana.current} open={panelAbierto && Boolean(refCampana.current)}
                          onClose={() => setPanelAbierto(false)} />

      {/* ---------- Menú lateral ---------- */}
      {esEscritorio ? (
        <Drawer variant="permanent" open
                PaperProps={{ sx: { width: ANCHO_LATERAL, border: 0, boxShadow: '0 -1px 1px #424242bf' } }}>
          {contenidoLateral}
        </Drawer>
      ) : (
        <Drawer variant="temporary" open={lateralAbierto} onClose={() => setLateralAbierto(false)}
                ModalProps={{ keepMounted: true }} PaperProps={{ sx: { width: 'min(85vw, 20rem)', border: 0 } }}>
          {contenidoLateral}
        </Drawer>
      )}

      {/* ---------- Contenido de cada página ---------- */}
      <Box component="main" sx={{
        pl: { md: ANCHO_LATERAL },
        pt: { xs: 'calc(56px + env(safe-area-inset-top))', sm: 'calc(64px + env(safe-area-inset-top))' },
        pb: { xs: 'calc(64px + env(safe-area-inset-bottom))', md: 0 },
        minHeight: '100vh'
      }}>
        <Outlet />
      </Box>

      {/* ---------- Barra inferior en celular (como la app real) ---------- */}
      {!esEscritorio && (
        <Paper elevation={3} sx={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 1100, pb: 'env(safe-area-inset-bottom)' }}>
          <BottomNavigation showLabels value={seccion} onChange={(_, v) => navigate(`/registro/${v}`)}>
            <BottomNavigationAction value="main" label="Inicio" icon={<HomeIcon />} />
            <BottomNavigationAction value="registro" label="Registro" icon={<AppRegistrationIcon />} />
            <BottomNavigationAction value="avisos" label="Avisos"
              icon={<Badge badgeContent={noLeidos} color="error"><CampaignIcon /></Badge>} />
            <BottomNavigationAction value="mensajes" label="Mensajes" icon={<ForumIcon />} />
          </BottomNavigation>
        </Paper>
      )}

      {/* Modal de detalle del aviso */}
      <AvisoDialog />
      {/* Estudiantes sin campus: se les pide elegirlo */}
      <ElegirCampus />
    </Box>
  );
}
