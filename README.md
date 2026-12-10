# Avisos UNICAH · Proyecto KOFE

Prototipo académico de Gestión de Proyectos Informáticos (UNICAH).
Módulo de **avisos, inscripciones y recordatorios**, con roles de **Administrador** y **Moderador**,
**notificaciones** (en la app, push y por correo) y **campus**, integrado a una réplica del flujo del portal estudiantil:

**Login → Portal (Menú principal) → Registro Matrícula → Redirección → App de Registro → Avisos**

## Tecnología
- **React 18 + Vite** (frontend)
- **Material UI** (el mismo framework de diseño que usa registro.app.unicah.net)
- **Supabase** (Auth + PostgreSQL + funciones RPC + Row Level Security + Storage + Realtime + Edge Functions)
- **Web Push** (claves VAPID) para notificaciones con la app cerrada y **Brevo** para los correos

## Estructura
```
db/queries.sql              Todo lo de la base de datos (correr en Supabase → SQL Editor)
supabase/migrations/        Cambios de la base por partes (correo, push, moderador, campus)
supabase/functions/         Edge Functions: notificar-correo (Brevo) y notificar-push (Web Push)
supabase/templates/         Plantilla en español del correo de confirmación de cuenta
public/assets/              Logos y banner de la UNICAH
src/config.js               URL y clave pública de Supabase (único lugar)
src/lib/api.js              Todas las llamadas a Supabase
src/lib/utilidades.js       Fechas, textos, cupos
src/context/                Sesión, mensajes/carga y datos de avisos
src/components/             Barra del portal, layout de Registro, tarjetas, modal, recordatorios
src/pages/                  Login, Portal, Redirección
src/pages/registro/         Inicio, Registro, Avisos, Mis inscripciones, Mensajes, Estado de cuenta,
                            Mi perfil, Administrar (solo admin) y Moderar (solo moderador)
src/styles/global.css       Estilos del login/portal (basados en el main.css del portal)
_version-html-anterior/     Primera versión en HTML/JS puro (solo referencia)
```

## Cómo probar
1. En Supabase → **SQL Editor**, pegar todo `db/queries.sql` y dar **Run**
   (crea tablas, validaciones, seguridad RLS, buckets de fotos, Realtime, roles, campus y datos de prueba).
   Si la base ya existía, basta con correr en orden los archivos de `supabase/migrations/`:
   `…_notificaciones_correo.sql`, `…_notificaciones_push.sql`, `…_moderador.sql`, `…_campus.sql`,
   `…_campus_estudiante.sql`, `…_personal_por_campus.sql`, `…_campus_confirmado.sql`,
   `…_moderador_con_campus.sql`, `…_nombre_con_letras.sql`,
   `…_corregir_campus_al_confirmar.sql` y `…_retiro_automatico.sql`
   (todos se pueden volver a ejecutar sin problema).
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
   | Administrador general (todos los campus) | `admin@kofe.test`  | `Admin#2026` |
   | Moderador general (todos los campus) | `moderador@kofe.test` | `Mod#2026` |
   | Administrador de un campus | `admin.<campus>@kofe.test` | `Admin#2026` |
   | Moderador de un campus | `mod.<campus>@kofe.test` | `Mod#2026` |
   | Estudiante · Sagrado Corazón (Tegucigalpa) | `olman@kofe.test`, `fabio@kofe.test`, `kenny@kofe.test`, `eduar@kofe.test` | `Kofe#2026` |
   | Estudiante · San Pedro y San Pablo (SPS) | `ana@kofe.test`, `luis@kofe.test` | `Kofe#2026` |
   | Estudiante · San Isidro (La Ceiba) | `maria@kofe.test` | `Kofe#2026` |
   | Estudiante · Dios Espíritu Santo (Choluteca) | `jose@kofe.test` | `Kofe#2026` |
   | Estudiante · Jesús Sacramentado (Siguatepeque) | `daniela@kofe.test` | `Kofe#2026` |
   | Estudiante · Santiago Apóstol (Danlí) | `carlos@kofe.test` | `Kofe#2026` |
   | Estudiante · Santa Rosa de Lima (Santa Rosa de Copán) | `sofia@kofe.test` | `Kofe#2026` |
   | Estudiante · Santa Clara (Juticalpa) | `andrea@kofe.test` | `Kofe#2026` |

   `<campus>` = `sagrado` (Sagrado Corazón), `sanjose`, `sps` (San Pedro y San Pablo),
   `siguatepeque` (Jesús Sacramentado), `olanchito` (San Jorge), `ceiba` (San Isidro),
   `santarosa` (Santa Rosa de Lima), `juticalpa` (Santa Clara), `tabor` (El Tabor),
   `danli` (Santiago Apóstol), `trujillo` (San Juan Bautista), `choluteca` (Dios Espíritu Santo).
   Ejemplo: `admin.sps@kofe.test` / `Admin#2026`.

   Los datos de prueba incluyen actividades en casi todos los campus, avisos para todos los campus,
   dos actividades **pendientes** y una **retirada** (para probar la moderación), inscripciones y recordatorios.

   Para volver administrador a cualquier cuenta (solo desde el SQL Editor):
   `update public.perfiles set rol = 'Administrador' where correo = 'correo@ejemplo.com';`
   Los moderadores se asignan desde la app (*Administrar → Usuarios y roles*).

   **Sesión por pestaña:** en el navegador cada pestaña tiene su propia sesión, así que se puede
   abrir el Administrador en una y el Moderador en otra para ver los cambios en tiempo real.
   La sesión se conserva al recargar y se cierra al cerrar la pestaña. La app instalada
   (pantalla de inicio) mantiene la sesión entre aperturas.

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
- Plantilla en español lista en `supabase/templates/confirmar-cuenta.html`: pegarla en
  *Authentication → Emails → Templates → Confirm signup* (asunto: *Confirma tu cuenta · Avisos UNICAH*).
- **Importante:** la *Site URL* de *Authentication → URL Configuration* debe ser la de la app publicada;
  si se deja la de ejemplo (`http://localhost:3000`), el enlace del correo no abre.
- Al tocar el enlace, la app muestra la pantalla **“¡Cuenta confirmada!”** (o “Enlace no válido”
  si ya expiró).

Si el usuario elige foto y debe confirmar el correo, la foto se guarda en el dispositivo y se sube
sola en su primer inicio de sesión. Las fotos se recortan a 256×256 y se re-codifican (se borran
metadatos como la ubicación GPS).

## Roles: Administrador y Moderador
| Rol | Qué hace |
|-----|----------|
| **Estudiante** | Ve las actividades aprobadas, se inscribe y activa recordatorios. |
| **Administrador** | Crea, edita, oculta/muestra y elimina actividades, sube su imagen, ve los inscritos y asigna moderadores (*Administrar → Usuarios y roles*). |
| **Moderador** | Revisa las publicaciones: las **aprueba**, las **corrige** o las **retira** (con motivo). Menú **Moderación**, con contador de pendientes. Recibe una **notificación push** (aunque tenga la app cerrada) cada vez que el Administrador crea o edita una actividad de su campus. Las actividades en revisión cuya hora ya pasó se **retiran solas**. |

Flujo de una publicación:
1. El Administrador crea o edita una actividad → queda **En revisión** (los estudiantes no la ven).
2. El Moderador la revisa en *Moderación*: puede verla tal como la verán los estudiantes, corregirla,
   **aprobarla** (se publica y se notifica a los estudiantes) o **rechazarla/retirarla** con un motivo.
3. El Administrador ve el estado (*En revisión*, *Retirada* + motivo) en su panel.

La base de datos verifica el rol en cada acción (`es_admin()`, `es_moderador()`, `moderar_aviso()`),
así que no basta con modificar la app para saltarse la restricción. Desde la app nadie puede volverse
Administrador ni cambiar su propio rol.

## Campus
Cada actividad indica en qué **campus** de la UNICAH se realiza (12 campus, con ciudad, dirección y
teléfono en la tabla `campus`). El campo es obligatorio en el formulario y va antes de *Lugar*
(que queda para el sitio exacto, por ejemplo “Auditorio principal”). El campus se muestra en las
tarjetas y en el detalle. El Administrador también puede elegir **“Todos los campus”** para avisos
generales (por ejemplo, el pago de matrícula).

**Campus del estudiante:** al **crear la cuenta** el estudiante elige su campus (obligatorio) y desde
entonces **solo ve las actividades de su campus** y los avisos para todos los campus. La base de datos
aplica el filtro (`listar_avisos`, inscripción, recordatorios y Realtime), no solo la pantalla.
- Al entrar, la app le pide **confirmar** el campus registrado en la base (o elegirlo si no tiene).
  Si el registrado no es el suyo, en ese momento puede elegir otro (**No es mi campus**); sus
  inscripciones de actividades de otro campus se cancelan.
  Después de confirmarlo **ya no lo puede cambiar** (ni desde la app ni llamando a la base), así sus
  inscripciones nunca quedan en otro campus. Si quedó mal, se corrige en el SQL Editor (ver
  `…_campus_confirmado.sql`).
- A las cuentas que aún no tienen campus, la app se lo pide al entrar.
- **Personal por campus:** cada campus tiene su Administrador y su Moderador. Solo manejan las
  actividades de **su** campus (crear, editar, ocultar, eliminar, aprobar, retirar, ver inscritos);
  el formulario les deja el campus fijo. Ven los avisos generales, pero no los pueden modificar.
  El Administrador de campus solo ve y asigna moderadores entre los usuarios de su campus.
  Solo se puede hacer moderador a un usuario **con campus** (será moderador de ese campus).
- El Administrador y el Moderador **generales** (sin campus) manejan todos los campus y los avisos
  para “Todos los campus”, y tienen el filtro por campus en *Avisos*.
- El campus del personal no se cambia desde la app (lo asigna la administración general en la base).
- La notificación de “actividad nueva” solo les llega a los estudiantes de ese campus.

## Actividades finalizadas
Una actividad **finaliza** cuando pasa su fecha + hora de fin (sin hora de fin, al terminar el día),
siempre en hora de Honduras. Al finalizar sale de *Próximas*, aparece en el filtro **Finalizadas**
marcada como “Ya pasó”, y la base ya no permite inscribirse, cancelar ni activar recordatorios.
El cambio ocurre solo, incluso con la app abierta (se recalcula cada 30 s).

## Notificaciones
Botón **Activar notificaciones** (campana, menú del avatar o *Mi perfil*). Se notifica:
- cuando un moderador **aprueba** una actividad nueva;
- las actividades de **hoy y mañana** donde estás inscrito o con recordatorio (entre 6:00 y 22:00);
- cuando una de ellas **empieza en menos de 1 hora**.

**Push (con la app cerrada):** el servidor las envía con *Web Push* desde la Edge Function
`notificar-push`; cada dispositivo queda registrado en `push_suscripciones`. En iPhone requieren la
app instalada (iOS 16.4+). Configuración en Supabase:
1. Correr `supabase/migrations/…_notificaciones_push.sql`.
2. Crear la función `notificar-push` (*Verify JWT* desactivado) con los secretos
   `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:…`) y `CRON_SECRET`.
   La clave pública también está en `src/config.js`; la **privada nunca va en el código**.
3. Ejecutar una vez el `cron.schedule` comentado al final de esa migración (revisa cada 10 min).

**Correo (Brevo):** Edge Function `notificar-correo` (nueva actividad, comprobante de inscripción y
recordatorio diario por `pg_cron`). Cada usuario puede desactivarlo en *Mi perfil*.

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
`npm run build` genera la carpeta `dist/`. Dos formas:
- **Manual:** arrastrar la carpeta `dist/` en *Deploys* (hay que repetirlo en cada cambio).
- **Automática (recomendada):** *Site configuration → Build & deploy → Link repository* → GitHub →
  rama `main`. El archivo `netlify.toml` ya tiene la configuración; cada cambio en `main` se publica solo.

Después de publicar, recargar con `Ctrl + Shift + R` (la app guarda archivos para funcionar sin internet).

## Seguridad
- Autenticación con **Supabase Auth** (contraseñas con bcrypt, tokens JWT que se renuevan solos).
  En el navegador no se guarda la contraseña.
- Todas las funciones toman al usuario del token (`auth.uid()`): nadie puede actuar en nombre de otro.
- **RLS** en todas las tablas; sin sesión solo se pueden leer las categorías.
- El rol se asigna solo desde la base: registrarse siempre crea *Estudiante*, aunque se manipule la petición.
- Validaciones dobles: en los formularios y con `CHECK`/funciones en la base.
- Storage: cada usuario solo escribe en su carpeta de `avatars`; solo administradores y moderadores
  suben imágenes de actividades; máximo 2 MB / 5 MB y solo JPG, PNG o WEBP.
- Las tablas de notificaciones (`push_suscripciones` y bitácoras) solo las lee el servidor
  (`service_role`); la app usa funciones RPC.
- `src/config.js` solo tiene la clave **publicable**; nunca colocar la `service_role`.
