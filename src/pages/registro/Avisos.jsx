/* =====================================================================
   Avisos — Centro del módulo (todo desde Supabase)
   Filtros: estado (próximas / finalizadas / todas), búsqueda por texto,
   categoría, fecha y "solo no leídos".
   Las actividades cuya fecha ya pasó salen de "Próximas" y quedan en
   "Finalizadas", marcadas como tales.
   ===================================================================== */
import { useMemo, useState } from 'react';
import {
  Box, Button, FormControl, FormControlLabel, Grid, InputAdornment, InputLabel, MenuItem, Paper,
  Select, Switch, TextField, ToggleButton, ToggleButtonGroup, Typography
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import RefreshIcon from '@mui/icons-material/Refresh';
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff';
import { useAvisos } from '../../context/AvisosContext.jsx';
import { useSesion } from '../../context/SesionContext.jsx';
import { hoy, normalizar, parseFecha } from '../../lib/utilidades.js';
import { AvisoCard, EncabezadoPagina, EstadoDatos, Vacio } from '../../components/AvisoPartes.jsx';

const FILTROS_INICIALES = { estado: 'proximas', texto: '', categoria: '', campus: '', fecha: 'todas', noLeidos: false };

export default function Avisos() {
  const { avisos, categorias, campus, refrescar } = useAvisos();
  const { usuario } = useSesion();
  // Quien tiene campus ya recibe solo lo suyo: el filtro es para el personal general
  const verFiltroCampus = !usuario?.campus_id;
  const [f, setF] = useState(FILTROS_INICIALES);
  const cambiar = (campo, valor) => setF((x) => ({ ...x, [campo]: valor }));

  /* Aplica los filtros */
  const lista = useMemo(() => {
    const texto = normalizar(f.texto.trim());
    const h = hoy();
    const lunes = new Date(h);
    lunes.setDate(h.getDate() - ((h.getDay() + 6) % 7)); // semana de lunes a domingo
    const domingo = new Date(lunes);
    domingo.setDate(lunes.getDate() + 6);

    const filtrados = avisos.filter((a) => {
      if (f.estado === 'proximas' && a.finalizado) return false;
      if (f.estado === 'finalizadas' && !a.finalizado) return false;
      if (texto) {
        const campos = normalizar([a.titulo, a.descripcion, a.lugar, a.organizador, a.categoria, a.campus, a.campus_ciudad].join(' '));
        if (!campos.includes(texto)) return false;
      }
      if (f.categoria && String(a.categoria_id) !== f.categoria) return false;
      // Los avisos para todos los campus (sin campus) aparecen en cualquier filtro
      if (f.campus && a.campus_id != null && String(a.campus_id) !== f.campus) return false;
      if (f.noLeidos && a.leido) return false;
      const d = parseFecha(a.fecha);
      if (f.fecha === 'semana' && (d < lunes || d > domingo)) return false;
      if (f.fecha === 'mes' && (d.getMonth() !== h.getMonth() || d.getFullYear() !== h.getFullYear())) return false;
      return true;
    });
    // Finalizadas: primero la más reciente. Todas: próximas arriba, finalizadas al final.
    if (f.estado === 'finalizadas') return filtrados.sort((x, y) => y.fecha.localeCompare(x.fecha));
    if (f.estado === 'todas') return filtrados.sort((x, y) => Number(x.finalizado) - Number(y.finalizado));
    return filtrados;
  }, [avisos, f]);

  const totalEstado = useMemo(() => ({
    proximas: avisos.filter((a) => !a.finalizado).length,
    finalizadas: avisos.filter((a) => a.finalizado).length,
    todas: avisos.length
  }), [avisos]);
  const base = totalEstado[f.estado];

  return (
    <Box sx={{ maxWidth: '75rem', mx: 'auto', px: { xs: 2, sm: 3 }, py: { xs: 3, sm: 4 } }}>
      <EncabezadoPagina titulo="Avisos"
                        subtitulo={usuario?.campus
                          ? `Actividades del campus ${usuario.campus} y avisos generales`
                          : 'Actividades y comunicados de la universidad'}>
        <Button variant="outlined" startIcon={<RefreshIcon />} onClick={refrescar}>Actualizar</Button>
      </EncabezadoPagina>

      {/* ---------- Filtros ---------- */}
      <Paper elevation={1} sx={{ p: 2, mb: 2, borderRadius: 2.5 }}>
        <Grid container spacing={1.5} alignItems="center">
          <Grid item xs={12}>
            <ToggleButtonGroup size="small" exclusive color="primary" value={f.estado} fullWidth
                               onChange={(_, v) => v && cambiar('estado', v)} aria-label="Estado de la actividad"
                               sx={{ maxWidth: 520 }}>
              <ToggleButton value="proximas">Próximas ({totalEstado.proximas})</ToggleButton>
              <ToggleButton value="finalizadas">Finalizadas ({totalEstado.finalizadas})</ToggleButton>
              <ToggleButton value="todas">Todas ({totalEstado.todas})</ToggleButton>
            </ToggleButtonGroup>
          </Grid>
          <Grid item xs={12} md={verFiltroCampus ? 4 : 8}>
            <TextField
              fullWidth size="small" placeholder="Buscar por título, lugar u organizador…"
              value={f.texto} onChange={(e) => cambiar('texto', e.target.value)}
              inputProps={{ 'aria-label': 'Buscar avisos' }}
              InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }}
            />
          </Grid>
          {verFiltroCampus && (
          <Grid item xs={12} sm={6} md={4}>
            <FormControl fullWidth size="small">
              <InputLabel id="lbl-campus">Campus</InputLabel>
              <Select labelId="lbl-campus" label="Campus" value={f.campus}
                      onChange={(e) => cambiar('campus', e.target.value)}>
                <MenuItem value="">Todos los campus</MenuItem>
                {campus.map((k) => (
                  <MenuItem key={k.id} value={String(k.id)}>{k.nombre} · {k.ciudad}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          )}
          <Grid item xs={12} sm={6} md={4}>
            <FormControl fullWidth size="small">
              <InputLabel id="lbl-cat">Categoría</InputLabel>
              <Select labelId="lbl-cat" label="Categoría" value={f.categoria}
                      onChange={(e) => cambiar('categoria', e.target.value)}>
                <MenuItem value="">Todas las categorías</MenuItem>
                {categorias.map((c) => (
                  <MenuItem key={c.id} value={String(c.id)}>
                    <Box component="span" sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: c.color, mr: 1, display: 'inline-block' }} />
                    {c.nombre}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <ToggleButtonGroup size="small" exclusive color="primary" value={f.fecha}
                               onChange={(_, v) => v && cambiar('fecha', v)} aria-label="Filtrar por fecha">
              <ToggleButton value="todas">Todas</ToggleButton>
              <ToggleButton value="semana">Esta semana</ToggleButton>
              <ToggleButton value="mes">Este mes</ToggleButton>
            </ToggleButtonGroup>
          </Grid>
          <Grid item xs={12}>
            <FormControlLabel
              control={<Switch checked={f.noLeidos} onChange={(e) => cambiar('noLeidos', e.target.checked)} />}
              label="Solo no leídos"
            />
          </Grid>
        </Grid>
      </Paper>

      <EstadoDatos>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          {lista.length === base ? `${base} aviso(s)` : `Mostrando ${lista.length} de ${base} aviso(s)`}
        </Typography>

        {lista.length ? (
          <Grid container spacing={2.5}>
            {lista.map((a) => (
              <Grid item xs={12} sm={6} lg={4} key={a.id}><AvisoCard aviso={a} /></Grid>
            ))}
          </Grid>
        ) : (
          <Vacio icono="search_off" titulo="No hay avisos con esos filtros" texto="Prueba con otra búsqueda o limpia los filtros.">
            <Button variant="outlined" startIcon={<FilterAltOffIcon />} onClick={() => setF(FILTROS_INICIALES)}>
              Limpiar filtros
            </Button>
          </Vacio>
        )}
      </EstadoDatos>
    </Box>
  );
}
