/* =====================================================================
   Moderar — Panel del Moderador
   · Aprueba las actividades que crea o edita el Administrador
     (al aprobarlas se publican y se avisa a los estudiantes).
   · Corrige el contenido (título, descripción, fecha, imagen…).
   · Retira publicaciones con un motivo que ve el Administrador.
   Todas las acciones se validan otra vez en la base (moderar_aviso()).
   ===================================================================== */
import { useMemo, useState } from 'react';
import {
  Alert, Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle,
  InputAdornment, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography, useMediaQuery
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import EditIcon from '@mui/icons-material/Edit';
import RemoveCircleIcon from '@mui/icons-material/RemoveCircle';
import VisibilityIcon from '@mui/icons-material/Visibility';
import SearchIcon from '@mui/icons-material/Search';
import { useAvisos } from '../../context/AvisosContext.jsx';
import { useSesion } from '../../context/SesionContext.jsx';
import { useUi } from '../../context/UiContext.jsx';
import * as Api from '../../lib/api.js';
import { colorSeguro, fmtFecha, fmtFechaLarga, fmtHora, normalizar } from '../../lib/utilidades.js';
import { ChipCategoria, EncabezadoPagina, EstadoDatos, Vacio } from '../../components/AvisoPartes.jsx';
import { ChipModeracion, FormularioAviso, NotaModeracion } from './Administrar.jsx';

const SUBTITULOS = {
  pendientes: 'Revisa lo que envió el administrador antes de que lo vean los estudiantes',
  publicadas: 'Actividades visibles para los estudiantes',
  retiradas: 'Publicaciones que retiraste (el administrador ve el motivo)',
  todas: 'Todas las actividades'
};

export default function Moderar() {
  const { todos: lista0, refrescar, manejarError } = useAvisos();
  const { usuario } = useSesion();
  // El moderador de un campus solo modera las actividades de su campus
  const todos = useMemo(() => lista0.filter((a) => a.gestionable !== false), [lista0]);
  const { notificar, conCarga } = useUi();
  const [filtro, setFiltro] = useState('pendientes');
  const [texto, setTexto] = useState('');
  const [viendo, setViendo] = useState(null);         // aviso en vista previa
  const [corrigiendo, setCorrigiendo] = useState(null);
  const [accion, setAccion] = useState(null);         // { aviso, tipo: 'aprobar' | 'retirar' }

  const conteo = useMemo(() => ({
    pendientes: todos.filter((a) => a.estado === 'pendiente' && !a.finalizado).length,
    publicadas: todos.filter((a) => a.estado === 'aprobado' && !a.finalizado).length,
    retiradas: todos.filter((a) => a.estado === 'retirado').length,
    todas: todos.length
  }), [todos]);

  const lista = useMemo(() => {
    const t = normalizar(texto.trim());
    return todos.filter((a) => {
      // Las terminadas ya no se revisan (siguen en "Todas")
      if (filtro === 'pendientes' && (a.estado !== 'pendiente' || a.finalizado)) return false;
      if (filtro === 'publicadas' && (a.estado !== 'aprobado' || a.finalizado)) return false;
      if (filtro === 'retiradas' && a.estado !== 'retirado') return false;
      return !t || normalizar(`${a.titulo} ${a.descripcion} ${a.lugar} ${a.organizador} ${a.categoria} ${a.campus || ''}`).includes(t);
    });
  }, [todos, filtro, texto]);

  async function confirmarAccion(nota) {
    const { aviso: a, tipo } = accion;
    try {
      const mensaje = await conCarga(() => Api.moderarAviso(a.id, tipo, nota));
      setAccion(null);
      setViendo(null);
      // Al aprobar (y si el admin no la ocultó) se avisa a los estudiantes
      if (tipo === 'aprobar' && a.activo && !a.finalizado) {
        Api.enviarCorreoAviso('nuevo_aviso', a.id);
        Api.enviarPush('nuevo_aviso', a.id);
      }
      notificar(tipo === 'aprobar' && !a.activo ? `${mensaje}. El administrador la tiene oculta por ahora.` : mensaje, 'success');
      await refrescar();
    } catch (e) {
      manejarError(e);
    }
  }

  return (
    <Box sx={{ maxWidth: '68rem', mx: 'auto', px: { xs: 2, sm: 3 }, py: { xs: 3, sm: 4 } }}>
      <EncabezadoPagina titulo={usuario?.campus ? `Moderación · Campus ${usuario.campus}` : 'Moderación de publicaciones'}
                        subtitulo={SUBTITULOS[filtro]} />

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
        <ToggleButtonGroup size="small" exclusive color="primary" value={filtro}
                           onChange={(_, v) => v && setFiltro(v)} sx={{ flexWrap: 'wrap' }}>
          <ToggleButton value="pendientes">Pendientes ({conteo.pendientes})</ToggleButton>
          <ToggleButton value="publicadas">Publicadas ({conteo.publicadas})</ToggleButton>
          <ToggleButton value="retiradas">Retiradas ({conteo.retiradas})</ToggleButton>
          <ToggleButton value="todas">Todas ({conteo.todas})</ToggleButton>
        </ToggleButtonGroup>
        <TextField size="small" placeholder="Buscar…" value={texto} onChange={(e) => setTexto(e.target.value)}
                   sx={{ flex: 1 }} inputProps={{ 'aria-label': 'Buscar publicaciones' }}
                   InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }} />
      </Stack>

      <EstadoDatos>
        {lista.length === 0 ? (
          <Vacio icono="event_note"
                 titulo={filtro === 'pendientes' ? 'No hay publicaciones pendientes' : 'No hay publicaciones en esta vista'}
                 texto={filtro === 'pendientes' ? 'Cuando el administrador cree o edite una actividad, aparecerá aquí.' : undefined} />
        ) : (
          <Stack spacing={1.5}>
            {lista.map((a) => (
              <Card key={a.id} elevation={1} sx={{ p: 2, borderLeft: `5px solid ${colorSeguro(a.color)}` }}>
                <Stack spacing={0.75}>
                  <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                    <ChipCategoria aviso={a} />
                    <ChipModeracion aviso={a} />
                    {a.estado === 'aprobado' && <Chip size="small" color="success" variant="outlined" label="Publicada" />}
                    {a.finalizado && <Chip size="small" label="Finalizada" />}
                    {!a.activo && <Chip size="small" color="warning" label="Oculta por el admin" />}
                  </Stack>
                  <Typography fontWeight={700}>{a.titulo}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {fmtFecha(a.fecha)} · {fmtHora(a.hora)}{a.hora_fin ? `–${fmtHora(a.hora_fin)}` : ''}
                    {a.campus ? ` · Campus ${a.campus}` : ' · Todos los campus'}{a.lugar ? ` · ${a.lugar}` : ''}{a.organizador ? ` · ${a.organizador}` : ''}
                  </Typography>
                  <Typography variant="body2" sx={{
                    display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', whiteSpace: 'pre-line'
                  }}>
                    {a.descripcion}
                  </Typography>
                  <NotaModeracion aviso={a} />
                </Stack>
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap justifyContent="flex-end" sx={{ mt: 1.5 }}>
                  <Button size="small" startIcon={<VisibilityIcon />} onClick={() => setViendo(a)}>Ver completa</Button>
                  <Button size="small" startIcon={<EditIcon />} onClick={() => setCorrigiendo(a)}>Corregir</Button>
                  {a.estado !== 'retirado' && (
                    <Button size="small" color="error" startIcon={<RemoveCircleIcon />}
                            onClick={() => setAccion({ aviso: a, tipo: 'retirar' })}>
                      {a.estado === 'pendiente' ? 'Rechazar' : 'Retirar'}
                    </Button>
                  )}
                  {a.estado !== 'aprobado' && (
                    <Button size="small" variant="contained" color="success" startIcon={<CheckCircleIcon />}
                            onClick={() => setAccion({ aviso: a, tipo: 'aprobar' })}>
                      Aprobar
                    </Button>
                  )}
                </Stack>
              </Card>
            ))}
          </Stack>
        )}
      </EstadoDatos>

      {viendo && (
        <VistaPrevia aviso={todos.find((x) => x.id === viendo.id) || viendo} onCerrar={() => setViendo(null)}
                     onCorregir={(a) => { setViendo(null); setCorrigiendo(a); }}
                     onAccion={(a, tipo) => setAccion({ aviso: a, tipo })} />
      )}

      {corrigiendo && (
        <FormularioAviso moderador aviso={todos.find((x) => x.id === corrigiendo.id) || corrigiendo}
                         onCerrar={() => setCorrigiendo(null)} />
      )}

      {accion && <DialogoAccion accion={accion} onCerrar={() => setAccion(null)} onConfirmar={confirmarAccion} />}
    </Box>
  );
}

/* Vista previa completa, tal como la verán los estudiantes */
function VistaPrevia({ aviso: a, onCerrar, onCorregir, onAccion }) {
  const theme = useTheme();
  const pantallaCompleta = useMediaQuery(theme.breakpoints.down('sm'));
  return (
    <Dialog open onClose={onCerrar} fullScreen={pantallaCompleta} maxWidth="sm" fullWidth scroll="paper">
      <DialogTitle>Vista previa</DialogTitle>
      <DialogContent dividers sx={{ p: 0 }}>
        {a.imagen_url && (
          <Box sx={{ bgcolor: '#ECEDEF', display: 'flex', justifyContent: 'center' }}>
            <Box component="img" src={a.imagen_url} alt={a.titulo} sx={{ maxWidth: '100%', maxHeight: 320, objectFit: 'contain' }} />
          </Box>
        )}
        <Stack spacing={1.5} sx={{ p: { xs: 2.5, sm: 3 } }}>
          <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
            <ChipCategoria aviso={a} />
            <ChipModeracion aviso={a} />
          </Stack>
          <Typography variant="h6" component="h3" fontWeight={700}>{a.titulo}</Typography>
          <Typography variant="body2" color="text.secondary">
            {fmtFechaLarga(a.fecha)} · {fmtHora(a.hora)}{a.hora_fin ? ` a ${fmtHora(a.hora_fin)}` : ''}
          </Typography>
          <Typography variant="body2">
            <strong>Campus:</strong>{' '}
            {a.campus
              ? `${a.campus} · ${a.campus_ciudad}${a.campus_direccion ? ` · ${a.campus_direccion}` : ''}`
              : 'Todos los campus (aviso general)'}
          </Typography>
          {a.lugar && <Typography variant="body2"><strong>Lugar:</strong> {a.lugar}</Typography>}
          {a.organizador && <Typography variant="body2"><strong>Organiza:</strong> {a.organizador}</Typography>}
          <Typography variant="body2">
            <strong>Inscripción:</strong>{' '}
            {a.permite_inscripcion ? `sí · ${a.cupo ? `cupo ${a.cupo}` : 'sin límite'} · ${a.inscritos} inscrito(s)` : 'no (aviso informativo)'}
          </Typography>
          <Typography sx={{ whiteSpace: 'pre-line' }}>{a.descripcion}</Typography>
          <NotaModeracion aviso={a} />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2, flexWrap: 'wrap', gap: 1 }}>
        <Button onClick={onCerrar}>Cerrar</Button>
        <Button startIcon={<EditIcon />} onClick={() => onCorregir(a)}>Corregir</Button>
        {a.estado !== 'retirado' && (
          <Button color="error" startIcon={<RemoveCircleIcon />} onClick={() => onAccion(a, 'retirar')}>
            {a.estado === 'pendiente' ? 'Rechazar' : 'Retirar'}
          </Button>
        )}
        {a.estado !== 'aprobado' && (
          <Button variant="contained" color="success" startIcon={<CheckCircleIcon />} onClick={() => onAccion(a, 'aprobar')}>
            Aprobar
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

/* Confirmación de aprobar (nota opcional) o retirar (motivo obligatorio) */
function DialogoAccion({ accion: { aviso: a, tipo }, onCerrar, onConfirmar }) {
  const [nota, setNota] = useState('');
  const [enviado, setEnviado] = useState(false);
  const retirar = tipo === 'retirar';
  const error = retirar && nota.trim().length < 5 ? 'Escribe el motivo (mínimo 5 caracteres)' : '';

  return (
    <Dialog open onClose={onCerrar} maxWidth="xs" fullWidth>
      <DialogTitle>{retirar ? (a.estado === 'pendiente' ? 'Rechazar publicación' : 'Retirar publicación') : 'Aprobar publicación'}</DialogTitle>
      <DialogContent>
        <Alert severity={retirar ? 'warning' : 'success'} sx={{ mb: 2 }}>
          {retirar
            ? `“${a.titulo}” dejará de verse para los estudiantes. El administrador verá el motivo.`
            : `“${a.titulo}” se publicará y los estudiantes recibirán una notificación.`}
        </Alert>
        <TextField fullWidth multiline minRows={2} maxRows={6} autoFocus
                   label={retirar ? 'Motivo' : 'Nota para el administrador (opcional)'}
                   value={nota} onChange={(e) => setNota(e.target.value)} inputProps={{ maxLength: 500 }}
                   error={enviado && Boolean(error)} helperText={(enviado && error) || `${nota.trim().length}/500`} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar}>Cancelar</Button>
        <Button variant="contained" color={retirar ? 'error' : 'success'}
                onClick={() => { setEnviado(true); if (!error) onConfirmar(nota); }}>
          {retirar ? (a.estado === 'pendiente' ? 'Rechazar' : 'Retirar') : 'Aprobar y publicar'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
