/* =====================================================================
   SelectorCampus — Lista desplegable con los campus de la UNICAH
   · Carga los campus de Supabase una sola vez (se comparten entre pantallas).
   · opcionTodos: agrega "Todos los campus" (valor 'todos') para actividades
     generales del Administrador.
   · value / onChange trabajan con el id como texto ('' = sin elegir).
   ===================================================================== */
import { useEffect, useState } from 'react';
import { Box, FormControl, FormHelperText, InputLabel, MenuItem, Select, Typography } from '@mui/material';
import * as Api from '../lib/api.js';

let cache = null;          // lista ya cargada
let pendiente = null;      // carga en curso

export function cargarCampus() {
  if (cache) return Promise.resolve(cache);
  if (!pendiente) {
    pendiente = Api.listarCampus().then((l) => {
      if (l.length) cache = l;   // si falla (lista vacía) se reintenta la próxima vez
      pendiente = null;
      return l;
    });
  }
  return pendiente;
}

/* Hook: lista de campus (vacía mientras carga) */
export function useCampus() {
  const [lista, setLista] = useState(cache || []);
  useEffect(() => {
    let vigente = true;
    if (!cache) cargarCampus().then((l) => { if (vigente) setLista(l); });
    return () => { vigente = false; };
  }, []);
  return lista;
}

export default function SelectorCampus({
  value, onChange, onBlur, error, helperText, label = 'Campus', required = false,
  opcionTodos = false, size, disabled = false, id = 'selector-campus'
}) {
  const campus = useCampus();

  const textoDe = (v) => {
    if (v === 'todos') return 'Todos los campus';
    const k = campus.find((x) => String(x.id) === String(v));
    return k ? `${k.nombre} · ${k.ciudad}` : '';
  };

  return (
    <FormControl fullWidth required={required} error={Boolean(error)} size={size} disabled={disabled}>
      <InputLabel id={`${id}-lbl`}>{label}</InputLabel>
      <Select labelId={`${id}-lbl`} label={label} value={value ?? ''} renderValue={textoDe}
              onChange={(e) => onChange(e.target.value)} onBlur={onBlur}
              MenuProps={{ PaperProps: { sx: { maxHeight: 420 } } }}>
        {opcionTodos && (
          <MenuItem value="todos">
            <Box>
              <Typography fontWeight={600}>Todos los campus</Typography>
              <Typography variant="caption" color="text.secondary">Aviso general: lo ven los estudiantes de todos los campus</Typography>
            </Box>
          </MenuItem>
        )}
        {campus.map((k) => (
          <MenuItem key={k.id} value={String(k.id)}>
            <Box>
              <Typography>
                {k.nombre} <Typography component="span" color="text.secondary">· {k.ciudad}</Typography>
              </Typography>
              {k.direccion && <Typography variant="caption" color="text.secondary">{k.direccion}</Typography>}
            </Box>
          </MenuItem>
        ))}
      </Select>
      <FormHelperText>
        {error || (campus.length ? helperText : 'Cargando campus… (si no aparecen, revisa la conexión)') || ' '}
      </FormHelperText>
    </FormControl>
  );
}
