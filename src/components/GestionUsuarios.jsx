/* =====================================================================
   GestionUsuarios — Pestaña "Usuarios y roles" del Administrador
   · Lista a todos los usuarios con su rol.
   · Permite hacer Moderador a un estudiante o quitarle el rol.
   · Los administradores no se pueden cambiar desde la app (la base de
     datos también lo impide en cambiar_rol()).
   El cambio aplica cuando esa persona vuelve a entrar a la app.
   ===================================================================== */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Avatar, Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogContentText,
  DialogTitle, InputAdornment, Stack, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import GavelIcon from '@mui/icons-material/Gavel';
import PersonOffIcon from '@mui/icons-material/PersonOff';
import * as Api from '../lib/api.js';
import { useUi } from '../context/UiContext.jsx';
import { useSesion } from '../context/SesionContext.jsx';
import { iniciales, normalizar } from '../lib/utilidades.js';
import { EncabezadoPagina, Vacio } from './AvisoPartes.jsx';

const COLOR_ROL = { Administrador: 'primary', Moderador: 'secondary', Estudiante: 'default' };

export default function GestionUsuarios() {
  const { usuario: yo } = useSesion();
  const { notificar, conCarga } = useUi();
  const [usuarios, setUsuarios] = useState(null);     // null = cargando
  const [error, setError] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [texto, setTexto] = useState('');
  const [confirmar, setConfirmar] = useState(null);   // { u, rol }

  const cargar = useCallback(async () => {
    setError('');
    try {
      setUsuarios(await conCarga(() => Api.listarUsuarios()));
    } catch (e) {
      setError(e.message);
      setUsuarios([]);
    }
  }, [conCarga]);

  useEffect(() => { cargar(); }, [cargar]);

  const conteo = useMemo(() => ({
    todos: usuarios?.length || 0,
    Moderador: usuarios?.filter((u) => u.rol === 'Moderador').length || 0,
    Estudiante: usuarios?.filter((u) => u.rol === 'Estudiante').length || 0
  }), [usuarios]);

  const lista = useMemo(() => {
    const t = normalizar(texto.trim());
    return (usuarios || []).filter((u) =>
      (filtro === 'todos' || u.rol === filtro)
      && (!t || normalizar(`${u.nombre} ${u.correo} ${u.cuenta || ''} ${u.campus || ''} ${u.campus_ciudad || ''}`).includes(t)));
  }, [usuarios, filtro, texto]);

  async function aplicar() {
    const { u, rol } = confirmar;
    setConfirmar(null);
    try {
      await conCarga(() => Api.cambiarRol(u.id, rol));
      notificar(rol === 'Moderador' ? `${u.nombre} ahora es Moderador` : `${u.nombre} ya no es Moderador`, 'success');
      setUsuarios((l) => l.map((x) => (x.id === u.id ? { ...x, rol } : x)));
    } catch (e) {
      notificar(e.message, 'error');
    }
  }

  return (
    <>
      <EncabezadoPagina titulo="Usuarios y roles"
                        subtitulo={yo?.campus
                          ? `Usuarios del campus ${yo.campus}: asigna moderadores para tu campus`
                          : 'Asigna moderadores: aprueban, corrigen o retiran las publicaciones del campus del usuario'} />

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
        <ToggleButtonGroup size="small" exclusive color="primary" value={filtro}
                           onChange={(_, v) => v && setFiltro(v)} sx={{ flexWrap: 'wrap' }}>
          <ToggleButton value="todos">Todos ({conteo.todos})</ToggleButton>
          <ToggleButton value="Moderador">Moderadores ({conteo.Moderador})</ToggleButton>
          <ToggleButton value="Estudiante">Estudiantes ({conteo.Estudiante})</ToggleButton>
        </ToggleButtonGroup>
        <TextField size="small" placeholder="Buscar por nombre, correo, cuenta o campus…" value={texto}
                   onChange={(e) => setTexto(e.target.value)} sx={{ flex: 1 }}
                   inputProps={{ 'aria-label': 'Buscar usuarios' }}
                   InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }} />
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }} action={<Button onClick={cargar}>Reintentar</Button>}>{error}</Alert>}

      {usuarios && lista.length === 0 && !error && <Vacio icono="groups" titulo="No hay usuarios en esta vista" />}

      <Stack spacing={1.25}>
        {lista.map((u) => {
          const esYo = u.id === yo?.id;
          return (
            <Card key={u.id} elevation={1} sx={{
              p: 1.75, display: 'flex', gap: 1.5, alignItems: { sm: 'center' }, flexDirection: { xs: 'column', sm: 'row' }
            }}>
              <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flex: 1, minWidth: 0 }}>
                <Avatar src={u.foto_url || undefined} sx={{ bgcolor: 'primary.main' }}>{iniciales(u.nombre)}</Avatar>
                <Box sx={{ minWidth: 0 }}>
                  <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography fontWeight={700} noWrap>{u.nombre}{esYo ? ' (tú)' : ''}</Typography>
                    <Chip size="small" label={u.rol} color={COLOR_ROL[u.rol] || 'default'} />
                  </Stack>
                  <Typography variant="body2" color="text.secondary" noWrap>
                    {u.cuenta ? `Cuenta ${u.cuenta} · ` : ''}{u.correo}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" noWrap display="block">
                    {u.campus ? `Campus ${u.campus} · ${u.campus_ciudad}` : (u.rol === 'Estudiante' ? 'Sin campus elegido' : 'Todos los campus')}
                  </Typography>
                </Box>
              </Stack>
              {u.rol === 'Estudiante' && (
                // Sin campus quedaría como moderador general: primero debe tener campus
                <Tooltip title={u.campus_id ? '' : 'Este usuario todavía no tiene campus'}>
                  <Box component="span" sx={{ alignSelf: { xs: 'flex-end', sm: 'center' } }}>
                    <Button variant="outlined" startIcon={<GavelIcon />} disabled={!u.campus_id}
                            onClick={() => setConfirmar({ u, rol: 'Moderador' })}>
                      Hacer moderador
                    </Button>
                  </Box>
                </Tooltip>
              )}
              {u.rol === 'Moderador' && (
                <Button color="error" startIcon={<PersonOffIcon />} sx={{ alignSelf: { xs: 'flex-end', sm: 'center' } }}
                        onClick={() => setConfirmar({ u, rol: 'Estudiante' })}>
                  Quitar moderador
                </Button>
              )}
            </Card>
          );
        })}
      </Stack>

      <Dialog open={Boolean(confirmar)} onClose={() => setConfirmar(null)} maxWidth="xs">
        <DialogTitle>{confirmar?.rol === 'Moderador' ? 'Asignar moderador' : 'Quitar moderador'}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {confirmar?.rol === 'Moderador'
              ? `${confirmar?.u.nombre} podrá aprobar, corregir y retirar publicaciones del campus ${confirmar?.u.campus}.`
              : `${confirmar?.u.nombre} volverá a ser estudiante y ya no podrá moderar.`}
            {' '}El cambio aplica la próxima vez que entre a la app.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmar(null)}>Cancelar</Button>
          <Button variant="contained" color={confirmar?.rol === 'Moderador' ? 'primary' : 'error'} onClick={aplicar}>
            Confirmar
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
