/* =====================================================================
   app.js — Lógica de pantallas
   Avisos UNICAH · Prototipo académico · Proyecto KOFE

   Navegación por "hash" (#/login, #/portal, #/redireccion, #/app/avisos…)
   para que funcione en Live Server o Netlify sin configurar el servidor.

   Índice:
     1. Utilidades
     2. Sesión, carga y mensajes
     3. Estado de la aplicación
     4. Navegación (router)
     5. Login
     6. Portal y redirección
     7. App de Registro: carga de datos e indicadores
     8. Vistas (Inicio, Registro, Avisos, Mis inscripciones, Mensajes, Estado de cuenta)
     9. Modal de detalle del aviso y acciones
    10. Panel de recordatorios y menús
    11. Eventos globales
   ===================================================================== */
'use strict';

/* =====================================================================
   1. UTILIDADES
   ===================================================================== */
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

/* Escapa texto antes de insertarlo como HTML (evita inyección de código) */
function esc(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

/* Solo se aceptan colores hexadecimales que vengan de la base de datos */
function colorSeguro(color) {
  return /^#[0-9a-f]{3,8}$/i.test(color || '') ? color : '#0047BB';
}

/* Quita tildes y pasa a minúsculas para que la búsqueda sea flexible */
function normalizar(texto) {
  return String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/* Ícono de Material Icons */
function ic(nombre, extra = '') {
  return `<span class="material-icons ${extra}" aria-hidden="true">${nombre}</span>`;
}

/* --- Fechas --- */
// "2026-12-01" → Date local (sin desfase de zona horaria)
function parseFecha(f) {
  const [y, m, d] = String(f).split('-').map(Number);
  return new Date(y, m - 1, d);
}
function hoy() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
function diasDesdeHoy(f) {
  return Math.round((parseFecha(f) - hoy()) / 86400000);
}
function fmtFecha(f) {
  const texto = parseFecha(f).toLocaleDateString('es-HN', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
  });
  const dif = diasDesdeHoy(f);
  if (dif === 0) return `Hoy · ${texto}`;
  if (dif === 1) return `Mañana · ${texto}`;
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
function fmtFechaLarga(f) {
  const t = parseFecha(f).toLocaleDateString('es-HN', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
// "18:00:00" → "18:00"
function fmtHora(h) {
  if (!h) return 'Todo el día';
  const [hh, mm] = String(h).split(':');
  return `${hh}:${mm}`;
}
function mesCorto(f) {
  return parseFecha(f).toLocaleDateString('es-HN', { month: 'short' }).replace('.', '').toUpperCase();
}

function iniciales(nombre) {
  return String(nombre || '')
    .split(/\s+/).filter(Boolean).slice(0, 2)
    .map((p) => p[0].toUpperCase()).join('') || '?';
}

const ICONOS_CATEGORIA = {
  'Académico': 'school',
  'Deportivo': 'sports_soccer',
  'Estudiantil': 'groups',
  'Pastoral': 'church',
  'Institucional': 'account_balance'
};
const iconoCategoria = (nombre) => ICONOS_CATEGORIA[nombre] || 'campaign';


/* =====================================================================
   2. SESIÓN, INDICADOR DE CARGA Y MENSAJES
   ===================================================================== */

/* Solo se guarda id, cuenta, nombre y rol. NUNCA la contraseña. */
const Sesion = {
  CLAVE: 'avisos_unicah_sesion',
  obtener() {
    try {
      const s = JSON.parse(localStorage.getItem(this.CLAVE));
      return s && s.id && s.nombre ? s : null;
    } catch {
      return null;
    }
  },
  guardar(u) {
    localStorage.setItem(this.CLAVE, JSON.stringify({
      id: u.id, cuenta: u.cuenta, nombre: u.nombre, rol: u.rol
    }));
  },
  cerrar() {
    localStorage.removeItem(this.CLAVE);
  }
};

/* Indicador de carga con contador (soporta varias llamadas a la vez) */
const Loader = {
  pendientes: 0,
  mostrar() {
    this.pendientes++;
    $('#loader').hidden = false;
  },
  ocultar() {
    this.pendientes = Math.max(0, this.pendientes - 1);
    if (this.pendientes === 0) $('#loader').hidden = true;
  }
};

/* Ejecuta una función async mostrando el indicador de carga */
async function conCarga(fn) {
  Loader.mostrar();
  try {
    return await fn();
  } finally {
    Loader.ocultar();
  }
}

/* Mensaje emergente: tipo = info | success | error | warning */
function toast(mensaje, tipo = 'info') {
  const iconos = { info: 'info', success: 'check_circle', error: 'error', warning: 'warning' };
  const el = document.createElement('div');
  el.className = `toast toast-${tipo}`;
  el.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
  el.innerHTML = `${ic(iconos[tipo] || 'info')}<span>${esc(mensaje)}</span>`;
  $('#toasts').appendChild(el);
  requestAnimationFrame(() => el.classList.add('visible'));
  setTimeout(() => {
    el.classList.remove('visible');
    setTimeout(() => el.remove(), 300);
  }, tipo === 'error' ? 5000 : 3500);
}

/* Manejo común de errores de la API */
function manejarError(e) {
  const msg = (e && e.message) || 'Ocurrió un error inesperado.';
  if (msg === 'Usuario no válido') {
    toast('Tu sesión ya no es válida. Vuelve a iniciar sesión.', 'error');
    salir();
    return;
  }
  toast(msg, 'error');
}


/* =====================================================================
   3. ESTADO DE LA APLICACIÓN (en memoria)
   ===================================================================== */
function estadoInicial() {
  return {
    avisos: [],            // resultado de listar_avisos
    categorias: [],        // tabla categorias
    recordatorios: [],     // resultado de mis_recordatorios
    cargado: false,
    cargaEnCurso: null,
    panelMostrado: false,  // el panel de recordatorios se abre solo una vez por sesión
    vistaActual: 'inicio',
    avisoAbiertoId: null,
    cupoLleno: new Set(),  // avisos donde la BD respondió "Cupo lleno"
    filtros: { texto: '', categoria: '', fecha: 'todas', noLeidos: false }
  };
}
let estado = estadoInicial();
let timerRedireccion = null;


/* =====================================================================
   4. NAVEGACIÓN (ROUTER POR HASH)
   ===================================================================== */
function navegar(ruta) {
  if (location.hash === `#/${ruta}`) router();
  else location.hash = `#/${ruta}`;
}

function reemplazarRuta(ruta) {
  history.replaceState(null, '', `#/${ruta}`);
}

function mostrarPantalla(nombre) {
  $$('.screen').forEach((s) => { s.hidden = s.id !== `screen-${nombre}`; });
  cerrarMenus();
  window.scrollTo(0, 0);
}

function router() {
  let ruta = location.hash.replace(/^#\/?/, '');
  const sesion = Sesion.obtener();

  clearTimeout(timerRedireccion);
  cerrarModal();

  // Sin sesión → siempre al login
  if (!sesion) {
    if (ruta !== 'login') reemplazarRuta('login');
    mostrarLogin();
    return;
  }

  // Con sesión guardada → entra directo al portal
  if (ruta === '' || ruta === 'login') {
    ruta = 'portal';
    reemplazarRuta(ruta);
  }

  if (ruta === 'portal') return mostrarPortal();
  if (ruta === 'redireccion') return mostrarRedireccion();
  if (ruta.startsWith('app')) return mostrarApp(ruta.split('/')[1] || 'inicio');

  reemplazarRuta('portal');
  mostrarPortal();
}

function salir() {
  Sesion.cerrar();
  estado = estadoInicial();
  cerrarModal();
  navegar('login');
}


/* =====================================================================
   5. LOGIN
   ===================================================================== */
function mostrarLogin() {
  document.title = 'Iniciar sesión · Avisos UNICAH';
  mostrarPantalla('login');
  setTimeout(() => $('#login-cuenta').focus(), 50);
}

function mostrarErrorLogin(mensaje) {
  const el = $('#login-error');
  el.textContent = mensaje;
  el.hidden = false;
}

async function enviarLogin(ev) {
  ev.preventDefault();
  const cuenta = $('#login-cuenta').value.trim();
  const password = $('#login-password').value;
  $('#login-error').hidden = true;

  if (!cuenta || !password) {
    mostrarErrorLogin('Ingrese su número de cuenta y su contraseña.');
    (!cuenta ? $('#login-cuenta') : $('#login-password')).focus();
    return;
  }

  const btn = $('#btn-ingresar');
  btn.disabled = true;
  btn.textContent = 'Ingresando…';
  try {
    const usuario = await conCarga(() => Api.iniciarSesion(cuenta, password));
    Sesion.guardar(usuario);
    estado = estadoInicial();
    $('#form-login').reset();
    toast(`Bienvenido, ${usuario.nombre}`, 'success');
    navegar('portal');
  } catch (e) {
    mostrarErrorLogin(e.message === 'Credenciales incorrectas'
      ? 'Número de cuenta o contraseña incorrectos.'
      : e.message);
    $('#login-password').value = '';
    $('#login-password').focus();
  } finally {
    btn.disabled = false;
    btn.textContent = 'Ingresar';
  }
}

function alternarPassword(boton) {
  const input = $('#login-password');
  const visible = input.type === 'text';
  input.type = visible ? 'password' : 'text';
  boton.querySelector('.material-icons').textContent = visible ? 'visibility' : 'visibility_off';
  boton.setAttribute('aria-label', visible ? 'Mostrar contraseña' : 'Ocultar contraseña');
}


/* =====================================================================
   6. PORTAL Y REDIRECCIÓN (simulados)
   ===================================================================== */
function mostrarPortal() {
  const s = Sesion.obtener();
  document.title = 'UNICAH - Universidad Católica de Honduras · Prototipo';
  $('#portal-nombre').textContent = s.nombre.toUpperCase();
  mostrarPantalla('portal');
}

function mostrarRedireccion() {
  document.title = 'Registro Matrícula · Redirigiendo…';
  mostrarPantalla('redireccion');

  // Reinicia la animación de la barra de progreso
  const barra = $('#redir-barra');
  barra.classList.remove('animar');
  void barra.offsetWidth;
  barra.classList.add('animar');

  timerRedireccion = setTimeout(() => navegar('app/inicio'), 2500);
}


/* =====================================================================
   7. APP DE REGISTRO: CARGA DE DATOS E INDICADORES
   ===================================================================== */
const VISTAS = {
  inicio:        { titulo: 'Inicio',            render: vistaInicio },
  registro:      { titulo: 'Registro',          render: vistaRegistro },
  avisos:        { titulo: 'Avisos',            render: vistaAvisos, despues: iniciarFiltros },
  inscripciones: { titulo: 'Mis inscripciones', render: vistaInscripciones },
  mensajes:      { titulo: 'Mensajes',          render: vistaMensajes },
  estado:        { titulo: 'Estado de cuenta',  render: vistaEstadoCuenta }
};

async function mostrarApp(vista) {
  if (!VISTAS[vista]) {
    vista = 'inicio';
    reemplazarRuta('app/inicio');
  }
  const s = Sesion.obtener();
  estado.vistaActual = vista;

  mostrarPantalla('app');
  cerrarSidebar();
  $('#app-titulo').textContent = VISTAS[vista].titulo;
  document.title = `${VISTAS[vista].titulo} · Registro UNICAH`;
  $('#avatar').textContent = iniciales(s.nombre);
  $('#menu-usuario-nombre').textContent = s.nombre;
  $('#menu-usuario-cuenta').textContent = `Cuenta ${s.cuenta} · ${s.rol}`;
  $$('.sidebar-link').forEach((a) => a.classList.toggle('activo', a.dataset.vista === vista));

  // Primera vez: se cargan avisos, categorías y recordatorios desde Supabase
  if (!estado.cargado) {
    $('#app-content').innerHTML = '<div class="vacio"><div class="spinner"></div><p>Cargando información…</p></div>';
    const ok = await asegurarDatos();
    if (!Sesion.obtener() || estado.vistaActual !== vista) return; // el usuario salió o cambió de vista
    if (!ok) {
      $('#app-content').innerHTML = vistaErrorConexion();
      return;
    }
  }

  renderVista();
  $('#app-content').focus({ preventScroll: true });

  // Al entrar a la app se muestra el panel de recordatorios (si hay)
  if (!estado.panelMostrado) {
    estado.panelMostrado = true;
    if (estado.recordatorios.length) {
      abrirPanel();
      toast(`Tienes ${estado.recordatorios.length} recordatorio(s) para hoy y mañana`, 'info');
    }
  }
}

function asegurarDatos() {
  if (estado.cargado) return Promise.resolve(true);
  if (!estado.cargaEnCurso) {
    estado.cargaEnCurso = cargarDatos().finally(() => { estado.cargaEnCurso = null; });
  }
  return estado.cargaEnCurso;
}

async function cargarDatos() {
  const s = Sesion.obtener();
  try {
    const [avisos, categorias, recordatorios] = await conCarga(() => Promise.all([
      Api.listarAvisos(s.id),
      Api.listarCategorias(),
      Api.misRecordatorios(s.id)
    ]));
    estado.avisos = avisos;
    estado.categorias = categorias;
    estado.recordatorios = recordatorios;
    estado.cargado = true;
    actualizarIndicadores();
    return true;
  } catch (e) {
    manejarError(e);
    return false;
  }
}

/* Vuelve a consultar avisos y recordatorios después de una acción */
async function refrescar() {
  const s = Sesion.obtener();
  if (!s) return;
  try {
    const [avisos, recordatorios] = await conCarga(() => Promise.all([
      Api.listarAvisos(s.id),
      Api.misRecordatorios(s.id)
    ]));
    estado.avisos = avisos;
    estado.recordatorios = recordatorios;
    estado.cargado = true;
  } catch (e) {
    manejarError(e);
  }
  renderParcial();
}

/* Contador de no leídos (menú y botón AVISOS) y punto rojo de la campana */
function actualizarIndicadores() {
  const noLeidos = estado.avisos.filter((a) => !a.leido).length;
  $$('.badge-noleidos').forEach((b) => {
    b.textContent = noLeidos > 99 ? '99+' : String(noLeidos);
    b.hidden = noLeidos === 0;
    b.title = `${noLeidos} aviso(s) sin leer`;
  });
  $('#campana-punto').hidden = estado.recordatorios.length === 0;
  $('#btn-campana').setAttribute('aria-label',
    `Recordatorios (${estado.recordatorios.length} pendientes)`);
  renderPanel();
}

/* Dibuja la vista actual completa */
function renderVista() {
  const v = VISTAS[estado.vistaActual];
  $('#app-content').innerHTML = v.render();
  if (v.despues) v.despues();
  actualizarIndicadores();
}

/* Redibuja solo lo necesario (mantiene el foco en los filtros) */
function renderParcial() {
  if ($('#screen-app').hidden || !estado.cargado) return;
  if (estado.vistaActual === 'avisos' && $('#avisos-grid')) renderGridAvisos();
  else renderVista();
  if (!$('#modal').hidden) renderModal();
  actualizarIndicadores();
}


/* =====================================================================
   8. VISTAS
   ===================================================================== */

/* ---------- Componentes reutilizables ---------- */
function vacio(icono, titulo, texto = '', extra = '') {
  return `
    <div class="vacio">
      ${ic(icono, 'vacio-icono')}
      <h3>${esc(titulo)}</h3>
      ${texto ? `<p>${esc(texto)}</p>` : ''}
      ${extra}
    </div>`;
}

function vistaErrorConexion() {
  return vacio('cloud_off', 'No se pudo cargar la información',
    'Revisa tu conexión a internet o que db/queries.sql se haya ejecutado en Supabase.',
    `<button class="btn btn-primary" data-action="reintentar">${ic('refresh')} Reintentar</button>`);
}

function chipCategoria(a) {
  return `<span class="chip" style="--cat:${colorSeguro(a.color)}">${ic(iconoCategoria(a.categoria))}${esc(a.categoria)}</span>`;
}

/* Barra de cupo: inscritos / cupo */
function barraCupo(a) {
  if (!a.permite_inscripcion) {
    return `<div class="cupo cupo-info">${ic('info')} Aviso informativo</div>`;
  }
  if (a.cupo == null) {
    return `<div class="cupo cupo-info">${ic('groups')} ${a.inscritos} inscrito(s) · Sin límite de cupo</div>`;
  }
  const lleno = a.inscritos >= a.cupo || estado.cupoLleno.has(a.id);
  const pct = Math.min(100, Math.round((a.inscritos / a.cupo) * 100));
  const clase = lleno ? 'lleno' : pct >= 75 ? 'casi' : '';
  const nota = lleno ? 'Cupo lleno'
    : pct >= 75 ? `¡Últimos ${a.cupo - a.inscritos} espacio(s)!`
    : `${a.cupo - a.inscritos} espacios disponibles`;
  return `
    <div class="cupo ${clase}">
      <div class="cupo-texto"><span>${ic('groups')} Cupo</span><strong>${a.inscritos}/${a.cupo}</strong></div>
      <div class="barra" role="progressbar" aria-valuemin="0" aria-valuemax="${a.cupo}" aria-valuenow="${a.inscritos}">
        <div style="width:${pct}%"></div>
      </div>
      <small>${nota}</small>
    </div>`;
}

/* Tarjeta de aviso */
function tarjetaAviso(a) {
  const color = colorSeguro(a.color);
  const media = a.imagen_url
    ? `<img src="${esc(a.imagen_url)}" alt="" loading="lazy">`
    : ic(iconoCategoria(a.categoria), 'media-icono');
  return `
    <article class="aviso-card ${a.leido ? '' : 'no-leido'}" data-action="abrir-aviso" data-id="${a.id}"
             tabindex="0" role="button" aria-label="Ver aviso: ${esc(a.titulo)}">
      <div class="aviso-media" style="--cat:${color}">
        ${media}
        ${a.leido ? '' : '<span class="pill-nuevo">Nuevo</span>'}
      </div>
      <div class="aviso-cuerpo">
        ${chipCategoria(a)}
        <h3>${esc(a.titulo)}</h3>
        <ul class="aviso-meta">
          <li>${ic('event')}${esc(fmtFecha(a.fecha))}</li>
          <li>${ic('schedule')}${esc(fmtHora(a.hora))}</li>
          ${a.lugar ? `<li>${ic('place')}${esc(a.lugar)}</li>` : ''}
          ${a.organizador ? `<li>${ic('person')}${esc(a.organizador)}</li>` : ''}
        </ul>
        ${barraCupo(a)}
        ${(a.inscrito || a.recordatorio) ? `
          <div class="aviso-tags">
            ${a.inscrito ? `<span class="tag tag-ok">${ic('check_circle')}Inscrito</span>` : ''}
            ${a.recordatorio ? `<span class="tag">${ic('notifications_active')}Recordatorio</span>` : ''}
          </div>` : ''}
      </div>
    </article>`;
}

/* ---------- Inicio ---------- */
function vistaInicio() {
  const proximos = estado.avisos.filter((a) => diasDesdeHoy(a.fecha) >= 0).slice(0, 3);
  const avisoBanner = estado.avisos.find((a) => a.imagen_url);
  const atributosBanner = avisoBanner
    ? `data-action="abrir-aviso" data-id="${avisoBanner.id}" role="button" tabindex="0" title="Ver aviso"`
    : '';
  return `
    <div class="inicio">
      <p class="accesos-titulo">ACCESOS RÁPIDOS</p>
      <div class="accesos">
        <a class="btn btn-primary" href="#/app/registro">REGISTRO</a>
        <button class="btn btn-primary" data-action="no-disponible">GESTIONES</button>
        <a class="btn btn-primary" href="#/app/avisos">AVISOS <span class="badge badge-noleidos" hidden></span></a>
      </div>

      <figure class="banner" ${atributosBanner}>
        <img src="assets/banner-cancelacion-periodo.jpeg" alt="Aviso: Cancelación de período">
      </figure>

      <section class="seccion">
        <div class="seccion-header">
          <h2>${ic('campaign')} Próximos avisos</h2>
          <a class="link" href="#/app/avisos">Ver todos ${ic('arrow_forward')}</a>
        </div>
        <div class="avisos-grid">
          ${proximos.length ? proximos.map(tarjetaAviso).join('')
            : vacio('event_busy', 'No hay avisos próximos')}
        </div>
      </section>
    </div>`;
}

/* ---------- Registro (simulado) ---------- */
const ASIGNATURAS = [
  ['IS-410', 'Gestión de Proyectos Informáticos', '0901', 'Lun / Mié 18:00 – 19:40', 'B-204', 4],
  ['IS-305', 'Bases de Datos II', '0902', 'Mar / Jue 18:00 – 19:40', 'Lab. 3', 4],
  ['IS-402', 'Ingeniería de Software II', '0903', 'Lun / Mié 19:50 – 21:30', 'B-206', 4],
  ['MAT-220', 'Estadística II', '0904', 'Mar / Jue 19:50 – 21:30', 'A-105', 4],
  ['TEO-201', 'Doctrina Social de la Iglesia', '0905', 'Sáb 08:00 – 11:20', 'C-101', 3]
];

function vistaRegistro() {
  const s = Sesion.obtener();
  const totalUV = ASIGNATURAS.reduce((t, a) => t + a[5], 0);
  return `
    <div class="pagina-header">
      <div><h1>Registro · Matrícula</h1><p>III Período académico ${new Date().getFullYear()}</p></div>
      <span class="etiqueta-sim">Datos simulados</span>
    </div>
    <div class="tarjeta">
      <div class="datos-alumno">
        <div><small>Estudiante</small><strong>${esc(s.nombre)}</strong></div>
        <div><small>Número de cuenta</small><strong>${esc(s.cuenta)}</strong></div>
        <div><small>Carrera</small><strong>Ingeniería en Ciencias de la Computación</strong></div>
        <div><small>Campus</small><strong>Sagrado Corazón de Jesús</strong></div>
      </div>
    </div>
    <div class="tarjeta">
      <h3 class="tarjeta-titulo">${ic('menu_book')} Asignaturas matriculadas</h3>
      <div class="tabla-wrap">
        <table class="tabla">
          <thead><tr><th>Código</th><th>Asignatura</th><th>Sección</th><th>Horario</th><th>Aula</th><th>UV</th></tr></thead>
          <tbody>
            ${ASIGNATURAS.map((a) => `
              <tr><td>${a[0]}</td><td>${a[1]}</td><td>${a[2]}</td><td>${a[3]}</td><td>${a[4]}</td><td>${a[5]}</td></tr>`).join('')}
          </tbody>
          <tfoot><tr><td colspan="5">Total de unidades valorativas</td><td>${totalUV}</td></tr></tfoot>
        </table>
      </div>
    </div>`;
}

/* ---------- Avisos (desde Supabase) ---------- */
function vistaAvisos() {
  const f = estado.filtros;
  const opciones = estado.categorias.map((c) =>
    `<option value="${c.id}" ${String(c.id) === f.categoria ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('');
  return `
    <div class="pagina-header">
      <div><h1>Avisos</h1><p>Actividades y comunicados de la universidad</p></div>
      <button class="btn btn-secundario" data-action="refrescar">${ic('refresh')} Actualizar</button>
    </div>

    <div class="filtros tarjeta">
      <label class="filtro-busqueda">
        ${ic('search')}
        <input id="f-texto" type="search" placeholder="Buscar por título, lugar u organizador…"
               value="${esc(f.texto)}" aria-label="Buscar avisos">
      </label>
      <select id="f-categoria" aria-label="Filtrar por categoría">
        <option value="">Todas las categorías</option>${opciones}
      </select>
      <select id="f-fecha" aria-label="Filtrar por fecha">
        <option value="todas" ${f.fecha === 'todas' ? 'selected' : ''}>Todas las fechas</option>
        <option value="semana" ${f.fecha === 'semana' ? 'selected' : ''}>Esta semana</option>
        <option value="mes" ${f.fecha === 'mes' ? 'selected' : ''}>Este mes</option>
      </select>
      <label class="filtro-check">
        <input id="f-noleidos" type="checkbox" ${f.noLeidos ? 'checked' : ''}> Solo no leídos
      </label>
    </div>

    <p id="avisos-conteo" class="conteo"></p>
    <div id="avisos-grid" class="avisos-grid"></div>`;
}

function iniciarFiltros() {
  const f = estado.filtros;
  $('#f-texto').addEventListener('input', (e) => { f.texto = e.target.value; renderGridAvisos(); });
  $('#f-categoria').addEventListener('change', (e) => { f.categoria = e.target.value; renderGridAvisos(); });
  $('#f-fecha').addEventListener('change', (e) => { f.fecha = e.target.value; renderGridAvisos(); });
  $('#f-noleidos').addEventListener('change', (e) => { f.noLeidos = e.target.checked; renderGridAvisos(); });
  renderGridAvisos();
}

function filtrarAvisos() {
  const f = estado.filtros;
  const texto = normalizar(f.texto.trim());
  const h = hoy();
  // Semana actual: de lunes a domingo
  const lunes = new Date(h);
  lunes.setDate(h.getDate() - ((h.getDay() + 6) % 7));
  const domingo = new Date(lunes);
  domingo.setDate(lunes.getDate() + 6);

  return estado.avisos.filter((a) => {
    if (texto) {
      const campos = normalizar([a.titulo, a.descripcion, a.lugar, a.organizador, a.categoria].join(' '));
      if (!campos.includes(texto)) return false;
    }
    if (f.categoria && String(a.categoria_id) !== f.categoria) return false;
    if (f.noLeidos && a.leido) return false;
    const d = parseFecha(a.fecha);
    if (f.fecha === 'semana' && (d < lunes || d > domingo)) return false;
    if (f.fecha === 'mes' && (d.getMonth() !== h.getMonth() || d.getFullYear() !== h.getFullYear())) return false;
    return true;
  });
}

function renderGridAvisos() {
  const lista = filtrarAvisos();
  const total = estado.avisos.length;
  $('#avisos-conteo').textContent = lista.length === total
    ? `${total} aviso(s)`
    : `Mostrando ${lista.length} de ${total} aviso(s)`;
  $('#avisos-grid').innerHTML = lista.length
    ? lista.map(tarjetaAviso).join('')
    : vacio('search_off', 'No hay avisos con esos filtros',
        'Prueba con otra búsqueda o limpia los filtros.',
        `<button class="btn btn-secundario" data-action="limpiar-filtros">${ic('filter_alt_off')} Limpiar filtros</button>`);
}

/* ---------- Mis inscripciones ---------- */
function vistaInscripciones() {
  const lista = estado.avisos.filter((a) => a.inscrito);
  const items = lista.map((a) => `
    <div class="insc-item">
      <div class="fecha-bloque" style="--cat:${colorSeguro(a.color)}">
        <span class="dia">${parseFecha(a.fecha).getDate()}</span>
        <span class="mes">${mesCorto(a.fecha)}</span>
      </div>
      <div class="insc-info">
        ${chipCategoria(a)}
        <h3>${esc(a.titulo)}</h3>
        <p>${ic('schedule')}${esc(fmtFecha(a.fecha))} · ${esc(fmtHora(a.hora))}</p>
        ${a.lugar ? `<p>${ic('place')}${esc(a.lugar)}</p>` : ''}
      </div>
      <div class="insc-acciones">
        <button class="btn btn-secundario" data-action="abrir-aviso" data-id="${a.id}">${ic('visibility')} Ver detalle</button>
        <button class="btn btn-peligro" data-action="cancelar-inscripcion" data-id="${a.id}">${ic('event_busy')} Cancelar</button>
      </div>
    </div>`).join('');

  return `
    <div class="pagina-header">
      <div><h1>Mis inscripciones</h1><p>Actividades en las que estás inscrito</p></div>
    </div>
    ${lista.length
      ? `<div class="lista-insc">${items}</div>`
      : vacio('event_note', 'Aún no tienes inscripciones',
          'Explora los avisos e inscríbete en las actividades que te interesen.',
          `<a class="btn btn-primary" href="#/app/avisos">${ic('campaign')} Ver avisos</a>`)}`;
}

/* ---------- Mensajes (simulado) ---------- */
function vistaMensajes() {
  const mensajes = [
    ['Registro Académico', 'Proceso de matrícula del próximo período', 'Recuerde revisar su historial académico antes de matricular.', 'Hace 2 días'],
    ['Coordinación de Sistemas', 'Feria de proyectos', 'Los equipos deben registrar el nombre de su proyecto en la plataforma de avisos.', 'Hace 4 días'],
    ['Tesorería', 'Estado de cuenta actualizado', 'Su estado de cuenta fue actualizado. Puede consultarlo en el menú lateral.', 'Hace 1 semana']
  ];
  return `
    <div class="pagina-header">
      <div><h1>Mensajes</h1><p>Bandeja de entrada</p></div>
      <span class="etiqueta-sim">Datos simulados</span>
    </div>
    <div class="tarjeta lista-mensajes">
      ${mensajes.map(([de, asunto, texto, cuando]) => `
        <div class="mensaje">
          <span class="avatar avatar-chico">${iniciales(de)}</span>
          <div class="mensaje-info">
            <div class="mensaje-top"><strong>${de}</strong><small>${cuando}</small></div>
            <span class="mensaje-asunto">${asunto}</span>
            <p>${texto}</p>
          </div>
        </div>`).join('')}
    </div>`;
}

/* ---------- Estado de cuenta (simulado) ---------- */
function vistaEstadoCuenta() {
  const cargos = [
    ['Matrícula III Período', 3200.00, true],
    ['Cuota 1 · Colegiatura', 4850.00, true],
    ['Cuota 2 · Colegiatura', 4850.00, true],
    ['Cuota 3 · Colegiatura', 4850.00, false],
    ['Laboratorio de computación', 650.00, false]
  ];
  const lps = (n) => `L ${n.toLocaleString('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const total = cargos.reduce((t, c) => t + c[1], 0);
  const pagado = cargos.filter((c) => c[2]).reduce((t, c) => t + c[1], 0);
  return `
    <div class="pagina-header">
      <div><h1>Estado de cuenta</h1><p>III Período académico ${new Date().getFullYear()}</p></div>
      <span class="etiqueta-sim">Datos simulados</span>
    </div>
    <div class="resumen-cuenta">
      <div class="tarjeta"><small>Total de cargos</small><strong>${lps(total)}</strong></div>
      <div class="tarjeta"><small>Pagado</small><strong class="txt-verde">${lps(pagado)}</strong></div>
      <div class="tarjeta"><small>Saldo pendiente</small><strong class="txt-rojo">${lps(total - pagado)}</strong></div>
    </div>
    <div class="tarjeta">
      <div class="tabla-wrap">
        <table class="tabla">
          <thead><tr><th>Concepto</th><th>Monto</th><th>Estado</th></tr></thead>
          <tbody>
            ${cargos.map(([c, m, p]) => `
              <tr><td>${c}</td><td>${lps(m)}</td>
              <td><span class="tag ${p ? 'tag-ok' : 'tag-pend'}">${p ? 'Pagado' : 'Pendiente'}</span></td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
}


/* =====================================================================
   9. MODAL DE DETALLE DEL AVISO Y ACCIONES
   ===================================================================== */
function buscarAviso(id) {
  return estado.avisos.find((a) => a.id === id);
}

function abrirAviso(id) {
  const a = buscarAviso(id);
  if (!a) return;
  estado.avisoAbiertoId = id;
  renderModal();
  $('#modal').hidden = false;
  document.body.classList.add('sin-scroll');
  $('#modal-cerrar').focus();

  // Marcar como leído (optimista: el contador baja de inmediato)
  if (!a.leido) {
    a.leido = true;
    renderParcial();
    const s = Sesion.obtener();
    Api.marcarLeido(s.id, id).catch((e) => {
      a.leido = false;
      renderParcial();
      manejarError(e);
    });
  }
}

function cerrarModal() {
  const modal = $('#modal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  document.body.classList.remove('sin-scroll');
  estado.avisoAbiertoId = null;
}

function renderModal() {
  const a = buscarAviso(estado.avisoAbiertoId);
  if (!a) { cerrarModal(); return; }
  const color = colorSeguro(a.color);
  const lleno = a.cupo != null && (a.inscritos >= a.cupo || estado.cupoLleno.has(a.id));
  const pasado = diasDesdeHoy(a.fecha) < 0;

  // Botón de inscripción según el estado del aviso
  let btnInscripcion = '';
  if (a.permite_inscripcion) {
    if (a.inscrito) {
      btnInscripcion = `<button class="btn btn-peligro" data-action="cancelar-inscripcion" data-id="${a.id}">${ic('event_busy')} Cancelar inscripción</button>`;
    } else if (pasado) {
      btnInscripcion = `<button class="btn btn-primary" disabled>${ic('history')} Actividad finalizada</button>`;
    } else if (lleno) {
      btnInscripcion = `<button class="btn btn-primary" disabled>${ic('block')} Cupo lleno</button>`;
    } else {
      btnInscripcion = `<button class="btn btn-primary" data-action="inscribirse" data-id="${a.id}">${ic('how_to_reg')} Inscribirme</button>`;
    }
  }
  const btnRecordatorio = a.recordatorio
    ? `<button class="btn btn-secundario" data-action="alternar-recordatorio" data-id="${a.id}">${ic('notifications_off')} Quitar recordatorio</button>`
    : `<button class="btn btn-secundario" data-action="alternar-recordatorio" data-id="${a.id}">${ic('notifications_active')} Activar recordatorio</button>`;

  $('#modal-cuerpo').innerHTML = `
    <div class="modal-media ${a.imagen_url ? 'con-imagen' : ''}" style="--cat:${color}">
      ${a.imagen_url
        ? `<img src="${esc(a.imagen_url)}" alt="${esc(a.titulo)}">`
        : ic(iconoCategoria(a.categoria), 'media-icono')}
    </div>
    <div class="modal-contenido">
      ${chipCategoria(a)}
      <h2 id="modal-titulo">${esc(a.titulo)}</h2>
      <ul class="detalle-lista">
        <li>${ic('event')}<div><small>Fecha</small>${esc(fmtFechaLarga(a.fecha))}</div></li>
        <li>${ic('schedule')}<div><small>Hora</small>${esc(fmtHora(a.hora))}</div></li>
        ${a.lugar ? `<li>${ic('place')}<div><small>Lugar</small>${esc(a.lugar)}</div></li>` : ''}
        ${a.organizador ? `<li>${ic('person')}<div><small>Organiza</small>${esc(a.organizador)}</div></li>` : ''}
      </ul>
      <p class="modal-descripcion">${esc(a.descripcion)}</p>
      ${barraCupo(a)}
      ${a.inscrito ? `<p class="aviso-ok">${ic('check_circle')} Estás inscrito en esta actividad.</p>` : ''}
      <div class="modal-acciones">
        ${btnInscripcion}
        ${btnRecordatorio}
      </div>
    </div>`;
}

async function inscribirse(id) {
  const s = Sesion.obtener();
  const a = buscarAviso(id);
  try {
    const r = await conCarga(() => Api.inscribirse(s.id, id));
    const pronto = a && diasDesdeHoy(a.fecha) <= 1;
    toast(pronto
      ? `${r.mensaje}. Aparecerá en tus recordatorios.`
      : `${r.mensaje} en "${a ? a.titulo : 'la actividad'}".`, 'success');
  } catch (e) {
    if (e.message === 'Cupo lleno') {
      estado.cupoLleno.add(id); // desactiva el botón aunque falle la recarga
      toast('Cupo lleno: ya no hay espacios disponibles para esta actividad.', 'error');
    } else {
      manejarError(e);
    }
  }
  await refrescar();
}

async function cancelarInscripcion(id) {
  const a = buscarAviso(id);
  if (!confirm(`¿Deseas cancelar tu inscripción en "${a ? a.titulo : 'esta actividad'}"?`)) return;
  const s = Sesion.obtener();
  try {
    const r = await conCarga(() => Api.cancelarInscripcion(s.id, id));
    estado.cupoLleno.delete(id);
    toast(r.mensaje, r.ok ? 'success' : 'info');
  } catch (e) {
    manejarError(e);
  }
  await refrescar();
}

async function alternarRecordatorio(id) {
  const s = Sesion.obtener();
  try {
    const activo = await conCarga(() => Api.alternarRecordatorio(s.id, id));
    toast(activo ? 'Recordatorio activado' : 'Recordatorio quitado', activo ? 'success' : 'info');
  } catch (e) {
    manejarError(e);
  }
  await refrescar();
}


/* =====================================================================
   10. PANEL DE RECORDATORIOS, MENÚS Y MENÚ LATERAL
   ===================================================================== */
function renderPanel() {
  const lista = $('#panel-lista');
  if (!lista) return;
  if (!estado.recordatorios.length) {
    lista.innerHTML = `<p class="panel-vacio">${ic('notifications_none')}No tienes recordatorios para hoy ni mañana.</p>`;
    return;
  }
  lista.innerHTML = estado.recordatorios.map((r) => `
    <button class="rec-item" data-action="abrir-aviso" data-id="${r.aviso_id}" style="--cat:${colorSeguro(r.color)}">
      <span class="rec-titulo">
        <span class="rec-cuando ${r.cuando === 'Hoy' ? 'hoy' : ''}">${esc(r.cuando)}${r.hora ? ' ' + fmtHora(r.hora) : ''}</span>
        – ${esc(r.titulo)}
      </span>
      <small>${r.lugar ? esc(r.lugar) + ' · ' : ''}${r.motivo === 'Inscrito' ? 'Estás inscrito' : 'Recordatorio activado'}</small>
    </button>`).join('');
}

function abrirPanel() {
  cerrarMenus();
  renderPanel();
  $('#panel-recordatorios').hidden = false;
}

function alternarDropdown(id) {
  const el = $(id);
  const abrir = el.hidden;
  cerrarMenus();
  if (abrir) {
    if (id === '#panel-recordatorios') renderPanel();
    el.hidden = false;
  }
}

function cerrarMenus() {
  $$('.dropdown').forEach((d) => { d.hidden = true; });
}

function cerrarSidebar() {
  $('#sidebar').classList.remove('abierto');
  $('#sidebar-overlay').hidden = true;
}

function alternarSidebar() {
  const abierto = $('#sidebar').classList.toggle('abierto');
  $('#sidebar-overlay').hidden = !abierto;
}


/* =====================================================================
   11. EVENTOS GLOBALES
   ===================================================================== */

/* Un solo manejador de clics para todos los elementos con data-action */
document.addEventListener('click', (ev) => {
  // Clic fuera del cuadro del modal → cerrar
  if (ev.target.id === 'modal') { cerrarModal(); return; }

  const el = ev.target.closest('[data-action]');
  if (!ev.target.closest('.dropdown-wrap')) cerrarMenus();
  if (!el) return;

  const id = Number(el.dataset.id);
  switch (el.dataset.action) {
    case 'toggle-password':      alternarPassword(el); break;
    case 'no-disponible':        toast('No disponible en el prototipo', 'info'); break;
    case 'registro-matricula':   navegar('redireccion'); break;
    case 'acceder-registro':     clearTimeout(timerRedireccion); navegar('app/inicio'); break;
    case 'salir':                salir(); break;
    case 'abrir-aviso':          cerrarMenus(); abrirAviso(id); break;
    case 'cerrar-modal':         cerrarModal(); break;
    case 'inscribirse':          inscribirse(id); break;
    case 'cancelar-inscripcion': cancelarInscripcion(id); break;
    case 'alternar-recordatorio':alternarRecordatorio(id); break;
    case 'refrescar':            refrescar(); break;
    case 'reintentar':           estado.cargado = false; mostrarApp(estado.vistaActual); break;
    case 'limpiar-filtros':
      estado.filtros = { texto: '', categoria: '', fecha: 'todas', noLeidos: false };
      renderVista();
      break;
    case 'toggle-panel':         alternarDropdown('#panel-recordatorios'); break;
    case 'toggle-menu-usuario':  alternarDropdown('#menu-usuario'); break;
    case 'toggle-menu-portal':   alternarDropdown('#menu-portal'); break;
    case 'toggle-sidebar':       alternarSidebar(); break;
  }
});

/* Teclado: Enter/Espacio en tarjetas y Escape para cerrar */
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    cerrarModal();
    cerrarMenus();
    cerrarSidebar();
    return;
  }
  const el = ev.target.closest && ev.target.closest('[data-action][tabindex]');
  if (el && el.tagName !== 'BUTTON' && el.tagName !== 'A' && (ev.key === 'Enter' || ev.key === ' ')) {
    ev.preventDefault();
    el.click();
  }
});

/* Aviso si se pierde la conexión */
window.addEventListener('offline', () => toast('Sin conexión a internet. Los cambios no se guardarán.', 'warning'));
window.addEventListener('online', () => toast('Conexión restablecida', 'success'));

/* Arranque */
$('#form-login').addEventListener('submit', enviarLogin);
window.addEventListener('hashchange', router);
router();
