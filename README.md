# Avisos UNICAH · Proyecto KOFE

Prototipo académico de Gestión de Proyectos Informáticos (UNICAH).
Módulo de **avisos, inscripciones y recordatorios**, integrado a una réplica del flujo del portal estudiantil:

**Login → Portal (Menú principal) → Registro Matrícula → Redirección → App de Registro → Avisos**

## Tecnología
- **React 18 + Vite** (frontend)
- **Material UI** (el mismo framework de diseño que usa registro.app.unicah.net)
- **Supabase** (PostgreSQL + funciones RPC + Row Level Security)

## Estructura
```
db/queries.sql              Todo lo de la base de datos (correr en Supabase → SQL Editor)
public/assets/              Logos y banner de la UNICAH
src/config.js               URL y clave pública de Supabase (único lugar)
src/lib/api.js              Todas las llamadas a Supabase
src/lib/utilidades.js       Fechas, textos, cupos
src/context/                Sesión, mensajes/carga y datos de avisos
src/components/             Barra del portal, layout de Registro, tarjetas, modal, recordatorios
src/pages/                  Login, Portal, Redirección
src/pages/registro/         Inicio, Registro, Avisos, Mis inscripciones, Mensajes, Estado de cuenta
src/styles/global.css       Estilos del login/portal (basados en el main.css del portal)
_version-html-anterior/     Primera versión en HTML/JS puro (solo referencia)
```

## Cómo probar
1. En Supabase → **SQL Editor**, pegar todo `db/queries.sql` y dar **Run**.
2. En una terminal dentro de la carpeta:
   ```
   npm install
   npm run dev
   ```
   Se abre http://localhost:5173
3. Entrar con **20260001 / kofe2026** (también 20260002, 20260003, 20260004).
4. Recorrer: Login → Registro Matrícula → Redirección → Avisos → inscribirse en el
   *Torneo de fútbol sala* → abrir la campana y ver "Mañana 15:00 – Torneo…".
   El *Taller de primeros auxilios* está lleno a propósito para ver "Cupo lleno".

## Instalar en el celular (PWA)
La app es instalable y se abre como una aplicación normal, con el escudo de la UNICAH como ícono.
- **Android (Chrome/Edge):** botón **“Instalar app en tu celular”** en el login, el aviso inferior
  **“Agrégala a tu pantalla de inicio”**, o la opción **Instalar app** del menú ☰ / avatar / menú lateral.
- **iPhone (Safari):** las mismas opciones muestran los pasos: *Compartir → Agregar a pantalla de inicio*.
- Para instalar desde un celular la app debe estar publicada con **HTTPS** (por ejemplo, en Netlify).
  En la computadora funciona con `npm run build` + `npm run preview`.

Archivos: `public/manifest.webmanifest`, `public/sw.js`, `public/icons/`, `src/lib/pwa.js`,
`src/components/InstalarApp.jsx`.

## Diseño mobile first
Los estilos base son para celular y se amplían con `min-width` para tablet y computadora.
En celular la app de Registro usa barra inferior, menú lateral deslizable y el logo en la barra
superior para volver al Inicio; respeta el “notch” cuando está instalada.

## Publicar en Netlify
`npm run build` genera la carpeta `dist/`. En Netlify se puede arrastrar `dist/`
o conectar el repositorio (el archivo `netlify.toml` ya tiene la configuración).

## Nota de seguridad (para el informe)
El inicio de sesión con tabla propia es solo para el prototipo. En producción se usaría
la autenticación institucional de la UNICAH y las funciones tomarían el usuario del
token de sesión en lugar de recibirlo desde el navegador. En el navegador solo se
guarda la sesión (id, cuenta, nombre, rol), nunca la contraseña.
