# Avisos UNICAH · Proyecto KOFE

Prototipo académico de Gestión de Proyectos Informáticos (UNICAH).
Módulo de **avisos, inscripciones y recordatorios**, integrado a una réplica del flujo del portal estudiantil:

**Login → Portal (Menú principal) → Registro Matrícula → Redirección → App de Registro → Avisos**

## Tecnología
- **React 18 + Vite** (frontend)
- **Material UI** (el mismo framework de diseño que usa registro.app.unicah.net)
- **Supabase** (Auth + PostgreSQL + funciones RPC + Row Level Security + Storage + Realtime)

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
1. En Supabase → **SQL Editor**, pegar todo `db/queries.sql` y dar **Run**
   (crea tablas, validaciones, seguridad RLS, buckets de fotos, Realtime y datos de prueba).
2. En Supabase → **Authentication → URL Configuration**:
   - *Site URL*: la dirección de la app (ej. `http://localhost:5173` o la de Netlify).
   - *Redirect URLs*: agregar `http://localhost:5173/**` y `https://TU-SITIO.netlify.app/**`.
3. En una terminal dentro de la carpeta:
   ```
   npm install
   npm run dev
   ```
4. Usuarios de prueba (ya confirmados):

   | Rol           | Correo             | Contraseña  |
   |---------------|--------------------|-------------|
   | Administrador | `admin@kofe.test`  | `Admin#2026` |
   | Estudiante    | `olman@kofe.test`  | `Kofe#2026`  |
   | Estudiante    | `fabio@kofe.test`, `kenny@kofe.test`, `eduar@kofe.test` | `Kofe#2026` |

   Para volver administrador a cualquier cuenta (solo desde el SQL Editor):
   `update public.perfiles set rol = 'Administrador' where correo = 'correo@ejemplo.com';`

## Crear cuenta y correo de confirmación (servidor SMTP)
La pantalla **Crear cuenta** pide nombre, número de cuenta, correo, contraseña segura y foto (opcional).
Supabase Auth envía el correo de confirmación:
- **Sin configurar nada** usa el servidor de pruebas de Supabase (muy pocos correos por hora).
- **Para uso real** configurar un SMTP en *Authentication → Emails → SMTP Settings*, por ejemplo:

  | Servicio | Host | Puerto | Usuario | Contraseña |
  |----------|------|--------|---------|------------|
  | Gmail (con verificación en 2 pasos) | `smtp.gmail.com` | 465 | tu correo Gmail | *Contraseña de aplicación* (myaccount.google.com/apppasswords) |
  | Brevo (gratis 300/día) | `smtp-relay.brevo.com` | 587 | usuario SMTP de Brevo | clave SMTP de Brevo |
  | Resend | `smtp.resend.com` | 465 | `resend` | API key de Resend |

- Recomendado en *Authentication → Providers → Email*: **Confirm email** activado y
  *Minimum password length* = 8 con *letras, números y símbolos* (la app ya lo valida).
- La plantilla del correo se puede traducir en *Authentication → Emails → Templates*.

Si el usuario elige foto y debe confirmar el correo, la foto se guarda en el dispositivo y se sube
sola en su primer inicio de sesión. Las fotos se recortan a 256×256 y se re-codifican (se borran
metadatos como la ubicación GPS).

## Administrador
El menú **Administrar** (solo visible para el rol *Administrador*) permite crear, editar,
ocultar/publicar y eliminar actividades, subir su imagen y ver la lista de inscritos.
La base de datos vuelve a verificar el rol en cada acción (`es_admin()`), así que no basta con
modificar la app para saltarse la restricción.

## Actividades finalizadas
Una actividad **finaliza** cuando pasa su fecha + hora de fin (sin hora de fin, al terminar el día),
siempre en hora de Honduras. Al finalizar sale de *Próximas*, aparece en el filtro **Finalizadas**
marcada como “Ya pasó”, y la base ya no permite inscribirse, cancelar ni activar recordatorios.
El cambio ocurre solo, incluso con la app abierta (se recalcula cada 30 s).

## Notificaciones
Botón **Activar notificaciones** (campana, menú del avatar o *Mi perfil*). Se notifica:
- cuando un administrador publica una actividad nueva (Supabase Realtime, al instante);
- las actividades de hoy y mañana donde estás inscrito o con recordatorio;
- cuando una de ellas empieza en menos de 1 hora.

Funcionan con la app abierta o en segundo plano. En iPhone requieren la app instalada (iOS 16.4+).
Para recibirlas con la app totalmente cerrada haría falta *Web Push* con un servidor (Edge Function +
claves VAPID), que queda como siguiente paso.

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

## Seguridad
- Autenticación con **Supabase Auth** (contraseñas con bcrypt, tokens JWT que se renuevan solos).
  En el navegador no se guarda la contraseña.
- Todas las funciones toman al usuario del token (`auth.uid()`): nadie puede actuar en nombre de otro.
- **RLS** en todas las tablas; sin sesión solo se pueden leer las categorías.
- El rol se asigna solo desde la base: registrarse siempre crea *Estudiante*, aunque se manipule la petición.
- Validaciones dobles: en los formularios y con `CHECK`/funciones en la base.
- Storage: cada usuario solo escribe en su carpeta de `avatars`; solo administradores suben imágenes
  de actividades; máximo 2 MB / 5 MB y solo JPG, PNG o WEBP.
- `src/config.js` solo tiene la clave **publicable**; nunca colocar la `service_role`.
