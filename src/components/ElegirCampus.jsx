/* =====================================================================
   ElegirCampus — Se muestra a un ESTUDIANTE al entrar:
   · Si ya tiene campus en la base y no lo ha confirmado: le pide
     CONFIRMARLO. Si no es el suyo, puede elegir otro en ese momento.
   · Si no tiene campus: lo elige una sola vez.
   Después de confirmar o elegir, el campus ya no se puede cambiar desde
   la app (la base de datos tampoco lo permite).
   ===================================================================== */
import { useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import ApartmentIcon from '@mui/icons-material/Apartment';
import { useSesion } from '../context/SesionContext.jsx';
import { useUi } from '../context/UiContext.jsx';
import SelectorCampus, { useCampus } from './SelectorCampus.jsx';

export default function ElegirCampus() {
  const { usuario, esPersonal, cambiarCampus, confirmarCampus } = useSesion();
  const { notificar, conCarga } = useUi();
  const campus = useCampus();
  const [valor, setValor] = useState('');
  const [error, setError] = useState('');
  const [despues, setDespues] = useState(false);
  const [corrigiendo, setCorrigiendo] = useState(false);   // "No es mi campus"

  if (!usuario || esPersonal || despues) return null;
  const tieneCampus = Boolean(usuario.campus_id);
  if (tieneCampus && usuario.campus_confirmado !== false) return null;   // ya confirmado
  if (!tieneCampus && !campus.length) return null;                       // lista aún cargando

  // Mostrar la lista: si no tiene campus o si dijo que el registrado no es el suyo
  const eligiendo = !tieneCampus || corrigiendo;

  async function confirmar() {
    try {
      await conCarga(() => confirmarCampus());
      notificar(`Campus confirmado: ${usuario.campus}`, 'success');
    } catch (e) {
      setError(e.message);
    }
  }

  async function elegir() {
    const k = campus.find((x) => String(x.id) === valor);
    if (!k) { setError('Elige tu campus'); return; }
    try {
      await conCarga(() => cambiarCampus(k));
      notificar(`Campus confirmado: ${k.nombre}. Verás las actividades de ese campus.`, 'success');
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <Dialog open maxWidth="xs" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <ApartmentIcon color="primary" />
        {!tieneCampus ? '¿En qué campus estudias?' : corrigiendo ? 'Elige tu campus' : 'Confirma tu campus'}
      </DialogTitle>
      <DialogContent>
        {!eligiendo ? (
          <>
            <Typography color="text.secondary" sx={{ mb: 2 }}>Tu cuenta está registrada en este campus:</Typography>
            <Box sx={{ p: 2, borderRadius: 2, bgcolor: 'action.hover', mb: 2 }}>
              <Typography variant="h6" fontWeight={700}>{usuario.campus}</Typography>
              <Typography color="text.secondary">{usuario.campus_ciudad}</Typography>
            </Box>
            <Alert severity="warning">
              Una vez confirmado <b>no lo podrás cambiar</b>. Si no es tu campus, elige <b>No es mi campus</b>.
            </Alert>
          </>
        ) : (
          <>
            <Typography color="text.secondary" sx={{ mb: 2 }}>
              {corrigiendo
                ? `Ahora estás registrado en ${usuario.campus}. Elige el campus donde estudias:`
                : 'Elige tu campus para ver solo las actividades que te corresponden.'}
            </Typography>
            <SelectorCampus id="campus-primer-ingreso" required value={valor}
                            onChange={(v) => { setValor(v); setError(''); }} />
            <Alert severity="warning" sx={{ mt: 1 }}>
              Revisa bien: después de guardarlo <b>no lo podrás cambiar</b>.
              {corrigiendo && ' Si estabas inscrito en actividades de otro campus, esas inscripciones se cancelarán.'}
            </Alert>
          </>
        )}
        {error && <Alert severity="error" sx={{ mt: 1.5 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, flexWrap: 'wrap', gap: 1 }}>
        {!eligiendo && (
          <>
            <Button onClick={() => setDespues(true)}>Más tarde</Button>
            <Button color="inherit" onClick={() => { setCorrigiendo(true); setError(''); }}>No es mi campus</Button>
            <Button variant="contained" onClick={confirmar}>Sí, es mi campus</Button>
          </>
        )}
        {eligiendo && (
          <>
            {corrigiendo
              ? <Button onClick={() => { setCorrigiendo(false); setValor(''); setError(''); }}>Volver</Button>
              : <Button onClick={() => setDespues(true)}>Más tarde</Button>}
            <Button variant="contained" disabled={!valor} onClick={elegir}>Guardar campus</Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}
