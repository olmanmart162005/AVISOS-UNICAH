/* Tema de Material UI con los colores del portal UNICAH
   (los mismos de registro.app.unicah.net: primario #004CBE) */
import { createTheme } from '@mui/material/styles';

export const COLORES = {
  azul: '#004CBE',
  azulHover: '#0043A7',
  verde: '#1A7E33',       // tarjeta "Registro Matrícula" del portal
  lateral: '#1C1C1C',     // menú lateral de la app de Registro
  lateralActivo: '#333333',
  fondo: '#F5F5F5',
  textoPortal: '#878787'
};

const theme = createTheme({
  palette: {
    primary: { main: COLORES.azul },
    success: { main: '#1E7E34' },
    error: { main: '#D32F2F' },
    background: { default: COLORES.fondo }
  },
  typography: {
    fontFamily: "'Roboto', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif"
  },
  shape: { borderRadius: 6 },
  components: {
    MuiButton: { styleOverrides: { root: { fontWeight: 500 } } },
    MuiCard: { styleOverrides: { root: { borderRadius: 10 } } }
  }
});

export default theme;
