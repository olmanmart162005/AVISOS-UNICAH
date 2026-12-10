/* =====================================================================
   ElegirCampus — Se muestra a un ESTUDIANTE que todavía no tiene campus
   (cuentas creadas antes de que existiera el campo). Hasta elegirlo ve
   todas las actividades; al elegirlo solo verá las de su campus.
   ===================================================================== */
import { useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import ApartmentIcon from '@mui/icons-material/Apartment';
import { useSesion } from '../context/SesionContext.jsx';
import { useUi } from '../context/UiContext.jsx';
import SelectorCampus, { useCampus } from './SelectorCampus.jsx';

export default function ElegirCampus() {
  const { usuario, esPersonal, cambiarCampus } = useSesion();
  const { notificar, conCarga } = useUi();
  const campus = useCampus();
  const [valor, setValor] = useState('');
  const [error, setError] = useState('');
  const [despues, setDespues] = useState(false);

  // Solo estudiantes sin campus (y solo si hay campus para elegir)
  if (!usuario || esPersonal || usuario.campus_id || despues || !campus.length) return null;

  async function guardar() {
    const k = campus.find((x) => String(x.id) === valor);
    if (!k) { setError('Elige tu campus'); return; }
    try {
      await conCarga(() => cambiarCampus(k));
      notificar(`Listo: verás las actividades del campus ${k.nombre}`, 'success');
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <Dialog open maxWidth="xs" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <ApartmentIcon color="primary" /> ¿En qué campus estudias?
      </DialogTitle>
      <DialogContent>
        <Typography color="text.secondary" sx={{ mb: 2 }}>
          Elige tu campus para ver solo las actividades que te corresponden. Puedes cambiarlo después en <b>Mi perfil</b>.
        </Typography>
        <SelectorCampus id="campus-primer-ingreso" required value={valor}
                        onChange={(v) => { setValor(v); setError(''); }} error={error} />
        <Alert severity="info" sx={{ mt: 1 }}>También verás los avisos generales para todos los campus.</Alert>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={() => setDespues(true)}>Más tarde</Button>
        <Button variant="contained" onClick={guardar}>Guardar</Button>
      </DialogActions>
    </Dialog>
  );
}
