/* Punto de entrada de la aplicación React */
import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { CssBaseline, ThemeProvider } from '@mui/material';
import theme from './theme.js';
import { UiProvider } from './context/UiContext.jsx';
import { SesionProvider } from './context/SesionContext.jsx';
import { InstalarProvider } from './components/InstalarApp.jsx';
import { iniciarPWA } from './lib/pwa.js';
import App from './App.jsx';
import './styles/global.css';

// App instalable: service worker + captura del aviso de instalación
iniciarPWA();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {/* HashRouter: rutas tipo #/registro/avisos (funciona en Netlify sin configurar el servidor) */}
      <HashRouter>
        <UiProvider>
          <InstalarProvider>
            <SesionProvider>
              <App />
            </SesionProvider>
          </InstalarProvider>
        </UiProvider>
      </HashRouter>
    </ThemeProvider>
  </React.StrictMode>
);
