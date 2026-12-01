/* =====================================================================
   Estado de cuenta — Cargos y pagos (pantalla simulada)
   ===================================================================== */
import {
  Box, Chip, Grid, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography
} from '@mui/material';
import { EncabezadoPagina } from '../../components/AvisoPartes.jsx';

const CARGOS = [
  { concepto: 'Matrícula III Período', monto: 3200, pagado: true },
  { concepto: 'Cuota 1 · Colegiatura', monto: 4850, pagado: true },
  { concepto: 'Cuota 2 · Colegiatura', monto: 4850, pagado: true },
  { concepto: 'Cuota 3 · Colegiatura', monto: 4850, pagado: false },
  { concepto: 'Laboratorio de computación', monto: 650, pagado: false }
];

const lempiras = (n) => `L ${n.toLocaleString('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function EstadoCuenta() {
  const total = CARGOS.reduce((t, c) => t + c.monto, 0);
  const pagado = CARGOS.filter((c) => c.pagado).reduce((t, c) => t + c.monto, 0);
  const resumen = [
    ['Total de cargos', lempiras(total), 'text.primary'],
    ['Pagado', lempiras(pagado), 'success.main'],
    ['Saldo pendiente', lempiras(total - pagado), 'error.main']
  ];

  return (
    <Box sx={{ maxWidth: '56rem', mx: 'auto', px: { xs: 2, sm: 3 }, py: { xs: 3, sm: 4 } }}>
      <EncabezadoPagina titulo="Estado de cuenta" subtitulo={`III Período académico ${new Date().getFullYear()}`}>
        <Chip label="Datos simulados" sx={{ bgcolor: '#FFF4D6', color: '#7A5600', fontWeight: 500 }} />
      </EncabezadoPagina>

      <Grid container spacing={2} sx={{ mb: 2.5 }}>
        {resumen.map(([etiqueta, valor, color]) => (
          <Grid item xs={12} sm={4} key={etiqueta}>
            <Paper elevation={1} sx={{ p: 2.5, borderRadius: 2.5 }}>
              <Typography variant="caption" color="text.secondary" textTransform="uppercase">{etiqueta}</Typography>
              <Typography variant="h5" fontWeight={700} color={color}>{valor}</Typography>
            </Paper>
          </Grid>
        ))}
      </Grid>

      <TableContainer component={Paper} elevation={1} sx={{ borderRadius: 2.5 }}>
        <Table>
          <TableHead>
            <TableRow sx={{ '& th': { bgcolor: '#F4F6FA', color: 'text.secondary', fontWeight: 500 } }}>
              <TableCell>Concepto</TableCell>
              <TableCell align="right">Monto</TableCell>
              <TableCell align="center">Estado</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {CARGOS.map((c) => (
              <TableRow key={c.concepto} hover>
                <TableCell>{c.concepto}</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{lempiras(c.monto)}</TableCell>
                <TableCell align="center">
                  <Chip size="small" label={c.pagado ? 'Pagado' : 'Pendiente'} color={c.pagado ? 'success' : 'error'} variant="outlined" />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
}
