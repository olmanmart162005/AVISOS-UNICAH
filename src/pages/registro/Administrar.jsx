/* =====================================================================
   Administrar — Panel del administrador
   · Crear, editar, ocultar/publicar y eliminar actividades.
   · Ver la lista de inscritos de cada actividad.
   · Filtros: próximas, en revisión, retiradas, finalizadas, ocultas y búsqueda.
   · Lo que se crea o edita queda PENDIENTE hasta que un Moderador lo apruebe.
   · Pestaña "Usuarios y roles": asignar o quitar el rol de Moderador.
   Todas las acciones se validan otra vez en la base (es_admin()).
   ===================================================================== */
import { useMemo, useRef, useState } from 'react';
import {
  Alert, Box, Button, Card, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogContentText,
  DialogTitle, FormControl, FormControlLabel, FormHelperText, Grid, IconButton, InputAdornment, InputLabel,
  List, ListItem, ListItemText, MenuItem, Select, Stack, Tab, Tabs, TextField, ToggleButton, ToggleButtonGroup,
  Tooltip, Typography, useMediaQuery
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import GroupsIcon from '@mui/icons-material/Groups';
import SearchIcon from '@mui/icons-material/Search';
import ImageIcon from '@mui/icons-material/Image';
import { useAvisos } from '../../context/AvisosContext.jsx';
import { useSesion } from '../../context/SesionContext.jsx';
import { useUi } from '../../context/UiContext.jsx';
import * as Api from '../../lib/api.js';
import { TIPOS_IMAGEN, revisarImagen, validarAviso } from '../../lib/validaciones.js';
import { colorSeguro, fmtFecha, fmtHora, hoyIsoHN, normalizar } from '../../lib/utilidades.js';
import { ChipCategoria, EncabezadoPagina, EstadoDatos, Vacio } from '../../components/AvisoPartes.jsx';
import GestionUsuarios from '../../components/GestionUsuarios.jsx';
import SelectorCampus from '../../components/SelectorCampus.jsx';

/* Chip del estado de moderación (las aprobadas no llevan chip) */
export function ChipModeracion({ aviso: a }) {
  if (a.estado === 'pendiente') return <Chip size="small" color="warning" variant="outlined" label="En revisión" />;
  if (a.estado === 'retirado') return <Chip size="small" color="error" label="Retirada" />;
  return null;
}

/* Nota que dejó el Moderador (motivo del retiro o comentario) */
export function NotaModeracion({ aviso: a }) {
  if (!a.nota_moderacion) return null;
  return (
    <Alert severity={a.estado === 'retirado' ? 'error' : 'info'} sx={{ py: 0, '& .MuiAlert-message': { py: 0.75 } }}>
      <strong>{a.estado === 'retirado' ? 'Motivo del retiro: ' : 'Nota del moderador: '}</strong>{a.nota_moderacion}
    </Alert>
  );
}

const FORM_VACIO = {
  titulo: '', descripcion: '', categoria_id: '', campus_id: '', fecha: '', hora: '', hora_fin: '',
  lugar: '', organizador: '', imagen_url: '', permite_inscripcion: true, cupo: ''
};

const aFormulario = (a) => ({
  titulo: a.titulo, descripcion: a.descripcion, categoria_id: a.categoria_id ? String(a.categoria_id) : '',
  campus_id: a.campus_id ? String(a.campus_id) : 'todos',   // sin campus = todos los campus
  fecha: a.fecha, hora: a.hora ? a.hora.slice(0, 5) : '', hora_fin: a.hora_fin ? a.hora_fin.slice(0, 5) : '',
  lugar: a.lugar || '', organizador: a.organizador || '', imagen_url: a.imagen_url || '',
  permite_inscripcion: a.permite_inscripcion, cupo: a.cupo == null ? '' : String(a.cupo)
});

export default function Administrar() {
  const [pestana, setPestana] = useState('actividades');
  return (
    <Box sx={{ maxWidth: '68rem', mx: 'auto', px: { xs: 2, sm: 3 }, py: { xs: 3, sm: 4 } }}>
      <Tabs value={pestana} onChange={(_, v) => setPestana(v)} variant="scrollable" sx={{ mb: 2 }}>
        <Tab value="actividades" label="Actividades" />
        <Tab value="usuarios" label="Usuarios y roles" />
      </Tabs>
      {pestana === 'actividades' ? <Actividades /> : <GestionUsuarios />}
    </Box>
  );
}

function Actividades() {
  const { todos: lista0, refrescar, manejarError } = useAvisos();
  const { usuario } = useSesion();
  // El personal de un campus solo administra las actividades de su campus
  const todos = useMemo(() => lista0.filter((a) => a.gestionable !== false), [lista0]);
  const { notificar, conCarga } = useUi();
  const [filtro, setFiltro] = useState('proximas');
  const [texto, setTexto] = useState('');
  const [editando, setEditando] = useState(null);       // null | 'nuevo' | aviso
  const [porEliminar, setPorEliminar] = useState(null);
  const [verInscritos, setVerInscritos] = useState(null); // { aviso, lista }

  const conteo = useMemo(() => ({
    proximas: todos.filter((a) => a.activo && !a.finalizado).length,
    pendientes: todos.filter((a) => a.estado === 'pendiente' && !a.finalizado).length,
    retiradas: todos.filter((a) => a.estado === 'retirado').length,
    finalizadas: todos.filter((a) => a.finalizado).length,
    ocultas: todos.filter((a) => !a.activo).length,
    todas: todos.length
  }), [todos]);

  const lista = useMemo(() => {
    const t = normalizar(texto.trim());
    return todos
      .filter((a) => {
        if (filtro === 'proximas' && (!a.activo || a.finalizado)) return false;
        if (filtro === 'finalizadas' && !a.finalizado) return false;
        if (filtro === 'pendientes' && (a.estado !== 'pendiente' || a.finalizado)) return false;
        if (filtro === 'retiradas' && a.estado !== 'retirado') return false;
        if (filtro === 'ocultas' && a.activo) return false;
        return !t || normalizar(`${a.titulo} ${a.lugar} ${a.organizador} ${a.categoria} ${a.campus || ''}`).includes(t);
      })
      // Las finalizadas, de la más reciente a la más antigua
      .sort((x, y) => (filtro === 'finalizadas' ? y.fecha.localeCompare(x.fecha) : 0));
  }, [todos, filtro, texto]);

  async function alternarPublicado(a) {
    try {
      await conCarga(() => Api.cambiarEstadoAviso(a.id, !a.activo));
      // Solo se avisa a los estudiantes si ya está aprobada por moderación
      const aprobada = a.estado === 'aprobado';
      if (!a.activo && aprobada) { Api.enviarCorreoAviso('nuevo_aviso', a.id); Api.enviarPush('nuevo_aviso', a.id); }
      notificar(a.activo ? 'Actividad ocultada'
        : aprobada ? 'Actividad visible para los estudiantes' : 'Se mostrará cuando un moderador la apruebe', 'success');
      await refrescar();
    } catch (e) { manejarError(e); }
  }

  async function eliminar() {
    const a = porEliminar;
    setPorEliminar(null);
    try {
      await conCarga(() => Api.eliminarAviso(a.id));
      notificar('Actividad eliminada', 'success');
      await refrescar();
    } catch (e) { manejarError(e); }
  }

  async function abrirInscritos(a) {
    try {
      const l = await conCarga(() => Api.inscritosAviso(a.id));
      setVerInscritos({ aviso: a, lista: l });
    } catch (e) { manejarError(e); }
  }

  return (
    <>
      <EncabezadoPagina titulo={usuario?.campus ? `Administrar · Campus ${usuario.campus}` : 'Administrar actividades'}
                        subtitulo={usuario?.campus
                          ? 'Actividades de tu campus; el moderador del campus las revisa antes de publicarse'
                          : 'Administración general: todos los campus. Un moderador revisa cada actividad antes de publicarse'}>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditando('nuevo')}>Nueva actividad</Button>
      </EncabezadoPagina>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
        <ToggleButtonGroup size="small" exclusive color="primary" value={filtro}
                           onChange={(_, v) => v && setFiltro(v)} sx={{ flexWrap: 'wrap' }}>
          <ToggleButton value="proximas">Próximas ({conteo.proximas})</ToggleButton>
          <ToggleButton value="pendientes">En revisión ({conteo.pendientes})</ToggleButton>
          <ToggleButton value="retiradas">Retiradas ({conteo.retiradas})</ToggleButton>
          <ToggleButton value="finalizadas">Finalizadas ({conteo.finalizadas})</ToggleButton>
          <ToggleButton value="ocultas">Ocultas ({conteo.ocultas})</ToggleButton>
          <ToggleButton value="todas">Todas ({conteo.todas})</ToggleButton>
        </ToggleButtonGroup>
        <TextField size="small" placeholder="Buscar…" value={texto} onChange={(e) => setTexto(e.target.value)}
                   sx={{ flex: 1 }} inputProps={{ 'aria-label': 'Buscar actividades' }}
                   InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }} />
      </Stack>

      <EstadoDatos>
        {lista.length === 0 ? (
          <Vacio icono="event_note" titulo="No hay actividades en esta vista" />
        ) : (
          <Stack spacing={1.5}>
            {lista.map((a) => (
              <Card key={a.id} elevation={1} sx={{
                p: 2, display: 'flex', gap: 2, alignItems: { sm: 'center' }, flexDirection: { xs: 'column', sm: 'row' },
                borderLeft: `5px solid ${colorSeguro(a.color)}`, opacity: a.activo ? 1 : 0.7
              }}>
                <Stack spacing={0.75} sx={{ flex: 1, minWidth: 0 }}>
                  <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                    <ChipCategoria aviso={a} />
                    {a.finalizado && <Chip size="small" label="Finalizada" />}
                    {!a.activo && <Chip size="small" color="warning" label="Oculta" />}
                    <ChipModeracion aviso={a} />
                  </Stack>
                  <Typography fontWeight={700}>{a.titulo}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {fmtFecha(a.fecha)} · {fmtHora(a.hora)}{a.hora_fin ? `–${fmtHora(a.hora_fin)}` : ''}
                    {a.campus ? ` · Campus ${a.campus}` : ' · Todos los campus'}{a.lugar ? ` · ${a.lugar}` : ''}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {a.permite_inscripcion
                      ? `${a.inscritos} inscrito(s)${a.cupo ? ` de ${a.cupo}` : ' · sin límite'}`
                      : 'Aviso informativo (sin inscripción)'}
                  </Typography>
                  <NotaModeracion aviso={a} />
                </Stack>
                <Stack direction="row" spacing={0.5} sx={{ alignSelf: { xs: 'flex-end', sm: 'center' } }}>
                  {a.permite_inscripcion && (
                    <Tooltip title="Ver inscritos"><IconButton onClick={() => abrirInscritos(a)}><GroupsIcon /></IconButton></Tooltip>
                  )}
                  <Tooltip title="Editar"><IconButton color="primary" onClick={() => setEditando(a)}><EditIcon /></IconButton></Tooltip>
                  <Tooltip title={a.activo ? 'Ocultar' : 'Publicar'}>
                    <IconButton onClick={() => alternarPublicado(a)}>{a.activo ? <VisibilityOffIcon /> : <VisibilityIcon />}</IconButton>
                  </Tooltip>
                  <Tooltip title="Eliminar"><IconButton color="error" onClick={() => setPorEliminar(a)}><DeleteIcon /></IconButton></Tooltip>
                </Stack>
              </Card>
            ))}
          </Stack>
        )}
      </EstadoDatos>

      {editando && (
        <FormularioAviso aviso={editando === 'nuevo' ? null : editando} onCerrar={() => setEditando(null)} />
      )}

      {/* Confirmar eliminación */}
      <Dialog open={Boolean(porEliminar)} onClose={() => setPorEliminar(null)} maxWidth="xs">
        <DialogTitle>Eliminar actividad</DialogTitle>
        <DialogContent>
          <DialogContentText>
            ¿Eliminar “{porEliminar?.titulo}”? También se borrarán sus {porEliminar?.inscritos || 0} inscripción(es)
            y recordatorios. Esta acción no se puede deshacer. Si solo quieres que no se vea, usa “Ocultar”.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPorEliminar(null)}>Cancelar</Button>
          <Button color="error" variant="contained" onClick={eliminar}>Eliminar</Button>
        </DialogActions>
      </Dialog>

      {/* Inscritos */}
      <Dialog open={Boolean(verInscritos)} onClose={() => setVerInscritos(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Inscritos · {verInscritos?.aviso.titulo}</DialogTitle>
        <DialogContent dividers>
          {verInscritos?.lista.length ? (
            <List dense>
              {verInscritos.lista.map((p, i) => (
                <ListItem key={`${p.correo}-${i}`} divider>
                  <ListItemText primary={`${i + 1}. ${p.nombre}`}
                                secondary={`${p.cuenta ? `Cuenta ${p.cuenta} · ` : ''}${p.correo}`} />
                </ListItem>
              ))}
            </List>
          ) : (
            <Typography color="text.secondary">Todavía no hay inscritos.</Typography>
          )}
        </DialogContent>
        <DialogActions><Button onClick={() => setVerInscritos(null)}>Cerrar</Button></DialogActions>
      </Dialog>
    </>
  );
}

/* ---------------- Formulario de crear / editar ----------------
   moderador = true: el Moderador corrige una publicación (no cambia su estado) */
export function FormularioAviso({ aviso, onCerrar, moderador = false }) {
  const theme = useTheme();
  const pantallaCompleta = useMediaQuery(theme.breakpoints.down('sm'));
  const { categorias, refrescar } = useAvisos();
  const { notificar, conCarga } = useUi();
  const { usuario, personalDeCampus } = useSesion();
  const esNuevo = !aviso;
  // El personal de un campus solo publica en su campus (el campus queda fijo)
  const [f, setF] = useState(() => (aviso ? aFormulario(aviso)
    : { ...FORM_VACIO, campus_id: personalDeCampus ? String(usuario.campus_id) : '' }));
  const [enviado, setEnviado] = useState(false);
  const [imagen, setImagen] = useState(null);
  const [errorImagen, setErrorImagen] = useState('');
  const [errorServidor, setErrorServidor] = useState('');
  const refImagen = useRef(null);
  const hoy = hoyIsoHN();

  const errores = validarAviso(f, { esNuevo, hoyIso: hoy });
  const err = (c) => (enviado ? errores[c] : '');
  const cambiar = (campo) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setF((x) => ({ ...x, [campo]: v, ...(campo === 'permite_inscripcion' && !v ? { cupo: '' } : {}) }));
  };

  const vistaImagen = useMemo(() => (imagen ? URL.createObjectURL(imagen) : f.imagen_url), [imagen, f.imagen_url]);

  async function elegirImagen(e) {
    const a = e.target.files?.[0];
    e.target.value = '';
    if (!a) return;
    const er = await revisarImagen(a, 8);
    setErrorImagen(er);
    if (!er) setImagen(a);
  }

  async function guardar() {
    setEnviado(true);
    setErrorServidor('');
    if (Object.keys(errores).length) return;
    if (errorImagen) { setErrorServidor(`Imagen: ${errorImagen}. Elige otra o quítala.`); return; }
    try {
      let idGuardado;
      await conCarga(async () => {
        const imagen_url = imagen ? await Api.subirImagenAviso(imagen) : f.imagen_url;
        idGuardado = await Api.guardarAviso(aviso?.id, { ...f, imagen_url });
      });
      // Los moderadores reciben una notificación push (aunque tengan la app cerrada);
      // los estudiantes la reciben cuando un moderador la aprueba
      if (!moderador && idGuardado) Api.enviarPush('pendiente_moderacion', idGuardado);
      notificar(
        moderador ? 'Corrección guardada'
          : esNuevo ? 'Actividad enviada a moderación. Se publicará cuando un moderador la apruebe.'
            : 'Cambios guardados. La actividad volvió a revisión del moderador.',
        'success'
      );
      await refrescar();
      onCerrar();
    } catch (e) {
      setErrorServidor(e.message);
    }
  }

  return (
    <Dialog open onClose={onCerrar} fullScreen={pantallaCompleta} maxWidth="md" fullWidth scroll="paper">
      <DialogTitle>{moderador ? 'Corregir publicación' : esNuevo ? 'Nueva actividad' : 'Editar actividad'}</DialogTitle>
      <DialogContent dividers>
        {!moderador && (
          <Alert severity="info" sx={{ mb: 2 }}>
            {esNuevo
              ? 'La actividad quedará en revisión: los estudiantes la verán cuando un moderador la apruebe.'
              : 'Al guardar, la actividad vuelve a revisión y deja de verse hasta que un moderador la apruebe.'}
          </Alert>
        )}
        <Grid container spacing={2}>
          <Grid item xs={12}>
            <TextField fullWidth required label="Título" value={f.titulo} onChange={cambiar('titulo')}
                       error={Boolean(err('titulo'))} helperText={err('titulo') || `${f.titulo.trim().length}/120`}
                       inputProps={{ maxLength: 120 }} />
          </Grid>
          <Grid item xs={12}>
            <TextField fullWidth required multiline minRows={3} maxRows={10} label="Descripción" value={f.descripcion}
                       onChange={cambiar('descripcion')} error={Boolean(err('descripcion'))}
                       helperText={err('descripcion') || `${f.descripcion.trim().length}/2000`} inputProps={{ maxLength: 2000 }} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <FormControl fullWidth required error={Boolean(err('categoria_id'))}>
              <InputLabel id="lbl-cat-form">Categoría</InputLabel>
              <Select labelId="lbl-cat-form" label="Categoría" value={f.categoria_id} onChange={cambiar('categoria_id')}>
                {categorias.map((c) => (
                  <MenuItem key={c.id} value={String(c.id)}>
                    <Box component="span" sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: c.color, mr: 1, display: 'inline-block' }} />
                    {c.nombre}
                  </MenuItem>
                ))}
              </Select>
              <FormHelperText>{err('categoria_id') || ' '}</FormHelperText>
            </FormControl>
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth required type="date" label="Fecha" value={f.fecha} onChange={cambiar('fecha')}
                       InputLabelProps={{ shrink: true }} inputProps={{ min: esNuevo ? hoy : undefined }}
                       error={Boolean(err('fecha'))} helperText={err('fecha') || ' '} />
          </Grid>
          <Grid item xs={6}>
            <TextField fullWidth type="time" label="Hora de inicio" value={f.hora} onChange={cambiar('hora')}
                       InputLabelProps={{ shrink: true }} error={Boolean(err('hora'))}
                       helperText={err('hora') || 'Vacío = todo el día'} />
          </Grid>
          <Grid item xs={6}>
            <TextField fullWidth type="time" label="Hora de fin" value={f.hora_fin} onChange={cambiar('hora_fin')}
                       InputLabelProps={{ shrink: true }} error={Boolean(err('hora_fin'))}
                       helperText={err('hora_fin') || 'Al pasar, se marca finalizada'} />
          </Grid>
          <Grid item xs={12}>
            <SelectorCampus id="campus-form" required opcionTodos={!personalDeCampus} value={f.campus_id}
                            disabled={personalDeCampus}
                            onChange={(v) => setF((x) => ({ ...x, campus_id: v }))} error={err('campus_id')}
                            helperText={personalDeCampus
                              ? 'Solo puedes publicar en tu campus'
                              : 'Los estudiantes solo ven las actividades de su campus'} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth label="Lugar" placeholder="Ej.: Auditorio principal" value={f.lugar} onChange={cambiar('lugar')}
                       error={Boolean(err('lugar'))} helperText={err('lugar') || ' '} inputProps={{ maxLength: 150 }} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth label="Organiza" value={f.organizador} onChange={cambiar('organizador')}
                       error={Boolean(err('organizador'))} helperText={err('organizador') || ' '} inputProps={{ maxLength: 120 }} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <FormControlLabel control={<Checkbox checked={f.permite_inscripcion} onChange={cambiar('permite_inscripcion')} />}
                              label="Permite inscripción" />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth type="number" label="Cupo" value={f.cupo} onChange={cambiar('cupo')}
                       disabled={!f.permite_inscripcion} inputProps={{ min: 1, max: 5000, step: 1 }}
                       error={Boolean(err('cupo'))} helperText={err('cupo') || 'Vacío = sin límite'} />
          </Grid>

          {/* Imagen opcional */}
          <Grid item xs={12}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
              {vistaImagen ? (
                <Box component="img" src={vistaImagen} alt="" sx={{ width: 180, height: 100, objectFit: 'cover', borderRadius: 1.5 }} />
              ) : (
                <Box sx={{ width: 180, height: 100, borderRadius: 1.5, bgcolor: '#ECEFF4', display: 'flex',
                           alignItems: 'center', justifyContent: 'center', color: '#9AA4B2' }}>
                  <ImageIcon fontSize="large" />
                </Box>
              )}
              <Stack spacing={0.5}>
                <Stack direction="row" spacing={1}>
                  <Button variant="outlined" startIcon={<ImageIcon />} onClick={() => refImagen.current?.click()}>
                    {vistaImagen ? 'Cambiar imagen' : 'Agregar imagen'}
                  </Button>
                  {(vistaImagen || errorImagen) && (
                    <Button color="error" onClick={() => { setImagen(null); setErrorImagen(''); setF((x) => ({ ...x, imagen_url: '' })); }}>Quitar</Button>
                  )}
                </Stack>
                <Typography variant="caption" color={errorImagen ? 'error' : 'text.secondary'}>
                  {errorImagen || 'Opcional · JPG, PNG o WEBP · máx. 8 MB'}
                </Typography>
              </Stack>
              <input ref={refImagen} type="file" hidden accept={TIPOS_IMAGEN.join(',')} onChange={elegirImagen} />
            </Stack>
          </Grid>
        </Grid>

        {enviado && Object.keys(errores).length > 0 && (
          <Alert severity="error" sx={{ mt: 2 }}>Revisa los campos marcados en rojo.</Alert>
        )}
        {errorServidor && <Alert severity="error" sx={{ mt: 2 }}>{errorServidor}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onCerrar}>Cancelar</Button>
        <Button variant="contained" onClick={guardar}>
          {moderador ? 'Guardar corrección' : esNuevo ? 'Enviar a revisión' : 'Guardar y enviar a revisión'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
