/* =====================================================================
   Redirección — "Usted está siendo redirigido a Registro Matrícula…"
   Redirige sola a los 2.5 segundos con una barra de progreso.
   ===================================================================== */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LinearProgress } from '@mui/material';
import TopBarPortal from '../components/TopBarPortal.jsx';
import { useSesion } from '../context/SesionContext.jsx';

const DURACION = 2500; // milisegundos

export default function Redireccion() {
  const { usuario } = useSesion();
  const navigate = useNavigate();
  const [progreso, setProgreso] = useState(0);

  useEffect(() => {
    document.title = 'Registro Matrícula · Redirigiendo…';
    const inicio = Date.now();
    const intervalo = setInterval(() => {
      setProgreso(Math.min(100, ((Date.now() - inicio) / DURACION) * 100));
    }, 50);
    const temporizador = setTimeout(() => navigate('/registro/main', { replace: true }), DURACION);
    return () => { clearInterval(intervalo); clearTimeout(temporizador); };
  }, [navigate]);

  return (
    <div className="pagina-portal">
      <TopBarPortal nombre={usuario.nombre} onLogo={() => navigate('/portal')} />

      <div className="conregistroa">
        <div className="conregistroa-titulo">Registro Matrícula</div>
        <div className="conregistroa-pdd">
          <div className="conregistroa-img">
            <img src="./assets/logo-unicah-mini.svg" alt="" />
          </div>
          <span className="conregistroa-txt">
            Usted está siendo redirigido a Registro Matrícula, si no carga automáticamente
            haga clic en el siguiente botón.
          </span>
          <div className="conregistroa-progreso">
            <LinearProgress variant="determinate" value={progreso} sx={{ height: 6, borderRadius: 3 }} />
          </div>
          <button type="button" className="conregistroa-btn" onClick={() => navigate('/registro/main', { replace: true })}>
            Acceder
          </button>
          <Link className="conregistroa-btnc1" to="/portal">Regresar al Menú</Link>
        </div>
      </div>

      <div className="pie">Universidad Católica de Honduras ® {new Date().getFullYear()}</div>
    </div>
  );
}
