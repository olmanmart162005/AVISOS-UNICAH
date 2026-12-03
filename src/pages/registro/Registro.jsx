/* =====================================================================
   Registro — Asignaturas matriculadas (pantalla simulada)
   ===================================================================== */
import {
  Box, Chip, Grid, Paper, Table, TableBody, TableCell, TableContainer, TableFooter, TableHead, TableRow, Typography
} from '@mui/material';
import { useSesion } from '../../context/SesionContext.jsx';
import { EncabezadoPagina } from '../../components/AvisoPartes.jsx';

const ASIGNATURAS = [
  { codigo: 'IS-410', nombre: 'Gestión de Proyectos Informáticos', seccion: '0901', horario: 'Lun / Mié 18:00 – 19:40', aula: 'B-204', uv: 4 },
  { codigo: 'IS-305', nombre: 'Bases de Datos II', seccion: '0902', horario: 'Mar / Jue 18:00 – 19:40', aula: 'Lab. 3', uv: 4 },
  { codigo: 'IS-402', nombre: 'Ingeniería de Software II', seccion: '0903', horario: 'Lun / Mié 19:50 – 21:30', aula: 'B-206', uv: 4 },
  { codigo: 'MAT-220', nombre: 'Estadística II', seccion: '0904', horario: 'Mar / Jue 19:50 – 21:30', aula: 'A-105', uv: 4 },
  { codigo: 'TEO-201', nombre: 'Doctrina Social de la Iglesia', seccion: '0905', horario: 'Sáb 08:00 – 11:20', aula: 'C-101', uv: 3 }
];

export default function Registro() {
  const { usuario } = useSesion();
  const totalUV = ASIGNATURAS.reduce((t, a) => t + a.uv, 0);
  const datos = [
    ['Estudiante', usuario.nombre],
    ['Número de cuenta', usuario.cuenta || '—'],
    ['Carrera', 'Ingeniería en Ciencias de la Computación'],
    ['Período', `III Período ${new Date().getFullYear()}`]
  ];

  return (
    <Box sx={{ maxWidth: '64rem', mx: 'auto', px: { xs: 2, sm: 3 }, py: { xs: 3, sm: 4 } }}>
      <EncabezadoPagina titulo="Registro · Matrícula" subtitulo="Asignaturas matriculadas del período actual">
        <Chip label="Datos simulados" sx={{ bgcolor: '#FFF4D6', color: '#7A5600', fontWeight: 500 }} />
      </EncabezadoPagina>

      <Paper elevation={1} sx={{ p: 2.5, mb: 2.5, borderRadius: 2.5 }}>
        <Grid container spacing={2}>
          {datos.map(([etiqueta, valor]) => (
            <Grid item xs={12} sm={6} md={3} key={etiqueta}>
              <Typography variant="caption" color="text.secondary" textTransform="uppercase">{etiqueta}</Typography>
              <Typography fontWeight={500}>{valor}</Typography>
            </Grid>
          ))}
        </Grid>
      </Paper>

      <TableContainer component={Paper} elevation={1} sx={{ borderRadius: 2.5 }}>
        <Table size="medium">
          <TableHead>
            <TableRow sx={{ '& th': { bgcolor: '#F4F6FA', color: 'text.secondary', fontWeight: 500, whiteSpace: 'nowrap' } }}>
              <TableCell>Código</TableCell>
              <TableCell>Asignatura</TableCell>
              <TableCell>Sección</TableCell>
              <TableCell>Horario</TableCell>
              <TableCell>Aula</TableCell>
              <TableCell align="right">UV</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {ASIGNATURAS.map((a) => (
              <TableRow key={a.codigo} hover>
                <TableCell sx={{ color: 'primary.main', fontWeight: 500 }}>{a.codigo}</TableCell>
                <TableCell>{a.nombre}</TableCell>
                <TableCell>{a.seccion}</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{a.horario}</TableCell>
                <TableCell>{a.aula}</TableCell>
                <TableCell align="right">{a.uv}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow sx={{ '& td': { fontWeight: 700, color: 'text.primary', fontSize: '0.875rem' } }}>
              <TableCell colSpan={5}>Total de unidades valorativas</TableCell>
              <TableCell align="right">{totalUV}</TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </TableContainer>
    </Box>
  );
}
