/* =====================================================================
   InstalarApp — Opción "Instalar app / Agregar a pantalla de inicio"
   · useInstalar(): función para abrir la instalación desde cualquier menú
   · <BannerInstalar/>: aviso inferior en celular con el logo de la UNICAH
   · <DialogoIOS/>: pasos para iPhone (Compartir → Agregar a inicio)
   ===================================================================== */
import { createContext, useCallback, useContext, useState } from 'react';
import {
  Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Paper, Stack, Typography
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import IosShareIcon from '@mui/icons-material/IosShare';
import AddBoxOutlinedIcon from '@mui/icons-material/AddBoxOutlined';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import { instalarApp, usePwa } from '../lib/pwa.js';
import { useUi } from '../context/UiContext.jsx';

const InstalarContext = createContext(null);
const CLAVE_BANNER = 'avisos_unicah_banner_instalar_cerrado';

export function InstalarProvider({ children }) {
  const pwa = usePwa();
  const { notificar } = useUi();
  const [dialogo, setDialogo] = useState(false);

  /* Instala con el diálogo nativo o muestra los pasos manuales */
  const instalar = useCallback(async () => {
    if (pwa.nativo) {
      const ok = await instalarApp();
      if (ok) notificar('¡Listo! La app se agregó a tu pantalla de inicio.', 'success');
    } else {
      setDialogo(true);
    }
  }, [pwa.nativo, notificar]);

  return (
    <InstalarContext.Provider value={{ ...pwa, instalar }}>
      {children}
      <DialogoInstrucciones abierto={dialogo} cerrar={() => setDialogo(false)} ios={pwa.ios} />
    </InstalarContext.Provider>
  );
}

export const useInstalar = () => useContext(InstalarContext);

/* Pasos manuales (iPhone, o navegadores sin botón nativo) */
function DialogoInstrucciones({ abierto, cerrar, ios }) {
  const pasos = ios
    ? [
        [<IosShareIcon key="i" color="primary" />, <>Toca el botón <b>Compartir</b> en la barra de Safari.</>],
        [<AddBoxOutlinedIcon key="i" color="primary" />, <>Elige <b>“Agregar a pantalla de inicio”</b>.</>],
        [<Box key="i" component="img" src="./icons/icon-192.png" alt="" sx={{ width: 26, height: 26, borderRadius: 1 }} />,
          <>Toca <b>Agregar</b>. Aparecerá el ícono de la UNICAH en tu inicio.</>]
      ]
    : [
        [<MoreVertIcon key="i" color="primary" />, <>Abre el menú del navegador (<b>⋮</b>).</>],
        [<AddBoxOutlinedIcon key="i" color="primary" />, <>Elige <b>“Instalar app”</b> o <b>“Agregar a pantalla de inicio”</b>.</>],
        [<Box key="i" component="img" src="./icons/icon-192.png" alt="" sx={{ width: 26, height: 26, borderRadius: 1 }} />,
          <>Confirma. Aparecerá el ícono de la UNICAH en tu inicio.</>]
      ];

  return (
    <Dialog open={abierto} onClose={cerrar} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Box component="img" src="./icons/icon-192.png" alt="" sx={{ width: 40, height: 40, borderRadius: 2, boxShadow: 1 }} />
        Instalar Avisos UNICAH
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 0.5 }}>
          {pasos.map(([icono, texto], i) => (
            <Stack key={i} direction="row" spacing={1.5} alignItems="center">
              <Box sx={{ width: 30, display: 'flex', justifyContent: 'center' }}>{icono}</Box>
              <Typography variant="body2">{texto}</Typography>
            </Stack>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions><Button onClick={cerrar}>Entendido</Button></DialogActions>
    </Dialog>
  );
}

/* Botón para el login y otras pantallas */
export function BotonInstalar({ sx }) {
  const { puedeInstalar, instalar } = useInstalar();
  if (!puedeInstalar) return null;
  return (
    <Button variant="outlined" onClick={instalar} sx={{ borderRadius: 999, textTransform: 'none', gap: 1, ...sx }}>
      <Box component="img" src="./icons/icon-192.png" alt="" sx={{ width: 22, height: 22, borderRadius: 0.75 }} />
      Instalar app en tu celular
    </Button>
  );
}

/* Aviso inferior en celular (se puede cerrar y no vuelve a salir) */
export function BannerInstalar() {
  const { puedeInstalar, instalar } = useInstalar();
  const [cerrado, setCerrado] = useState(() => localStorage.getItem(CLAVE_BANNER) === '1');
  if (!puedeInstalar || cerrado) return null;

  const cerrar = () => { localStorage.setItem(CLAVE_BANNER, '1'); setCerrado(true); };
  return (
    <Paper elevation={8} role="dialog" aria-label="Instalar aplicación"
           sx={{
             position: 'fixed', zIndex: 1200, left: 12, right: 12,
             bottom: 'calc(12px + env(safe-area-inset-bottom))',
             display: { xs: 'flex', md: 'none' }, alignItems: 'center', gap: 1.5, p: 1.5, borderRadius: 3
           }}>
      <Box component="img" src="./icons/icon-192.png" alt="" sx={{ width: 46, height: 46, borderRadius: 2, boxShadow: 1, flexShrink: 0 }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography fontWeight={700} fontSize={15} lineHeight={1.2}>Avisos UNICAH</Typography>
        <Typography variant="body2" color="text.secondary" lineHeight={1.25}>Agrégala a tu pantalla de inicio</Typography>
      </Box>
      <Button variant="contained" size="small" onClick={() => { cerrar(); instalar(); }}>Instalar</Button>
      <IconButton size="small" onClick={cerrar} aria-label="Cerrar"><CloseIcon fontSize="small" /></IconButton>
    </Paper>
  );
}
