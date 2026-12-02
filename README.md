# Machu Picchu Peru Tours — frontend

Astro 7 con Tailwind CSS 4 mediante el plugin oficial de Vite. El hero y los
títulos principales usan Bricolage Grotesque. El contenido y los controles usan
Outfit. La portada usa el peso 300 para títulos y descripciones. Ambas fuentes
se sirven localmente desde Fontsource.

La escala tipográfica y la paleta de marca se definen en
`src/styles/global.css`. `--text-h1` a `--text-h6`, `--text-hero` y
`--text-number` usan `clamp()`. Los párrafos usan `--text-body` (15 px) y los
controles `--text-control` (16 px). Metadatos y etiquetas usan `--text-small`
(14 px) o `--text-caption` (12 px). Estos cuatro tamaños son fijos en móvil y
escritorio.

La paleta y sus mezclas usan OKLCH. Los componentes usan `--color-primary` y
`--color-primary-dark` para botones y enlaces, `--color-gold` y
`--color-gold-dark` para acentos, y `--color-danger`
y `--color-danger-dark` para errores. `--color-ink`, `--color-muted`,
`--color-paper` y `--color-border` definen los neutros del sitio.

## Desarrollo

```sh
bun install
bun run dev --background
```

Vista previa: <http://localhost:4321>. Para gestionar el servidor usa
`bunx astro dev status`, `bunx astro dev logs` y `bunx astro dev stop`.

```sh
bun run check
bun test
bun run build
```

## Portada y navegación

El hero de portada usa la fotografía y las nubes de `src/assets` con variantes
optimizadas por Astro. El título y el texto se leen de Home en Strapi cuando está
publicado y disponible. El H1 está en el catálogo bajo el hero. El menú se
vuelve blanco al desplazarse con CSS y usa desplegables nativos.

Tours agrupa las categorías y Destinations agrupa los destinos de Strapi. Las
subpáginas muestran el contenido editorial de la entrada y sus tours asociados.
El catálogo completo está en `/tours/` y los detalles en `/tours/[slug]/`.
La franja de escritorio, el botón móvil y la página Contact usan el mismo
WhatsApp definido en `src/lib/site-content.ts`. `SITE_CONTACT_EMAIL` es opcional.

## Detalle de tour

Cada tour publicado tiene hero con su imagen destacada, itinerario desplegable, hoteles y tarifas,
servicios, información y preguntas, según los campos que contenga la API.
El aside comienza con la tarifa de habitación doble de **3 estrellas** y permite
elegir las demás categorías y acomodaciones entregadas por la API. El precio
cambia con la selección, sin sumar el precio base del tour.

El formulario de reserva tiene dos pasos dentro del mismo aside: preferencias
(categoría de hotel, acomodación, viajeros y fecha) y contacto (nombre, correo,
teléfono y mensaje opcionales). Se puede volver al primer paso sin perder datos.
El envío crea una solicitud por correo; no confirma disponibilidad ni una reserva.
Los campos de preferencias se agrupan en dos columnas. El segundo paso utiliza
un resumen compacto y mantiene teléfono y mensaje dentro de un desplegable
opcional, para reducir la altura sin reducir el tamaño de los campos de entrada.

## Solicitudes por Resend

Configura las variables privadas del servidor en `.env` o en tu hosting:

```dotenv
RESEND_API_KEY=
CONTACT_FROM_EMAIL=
CONTACT_TO_EMAIL=
```

El remitente debe pertenecer a un dominio verificado en Resend. El destinatario
es el correo del equipo de reservas. El correo del visitante se usa como
`reply_to`, nunca como remitente. La única excepción como destinatario es la
copia del libro de reclamaciones, que la ley exige enviar al consumidor. No uses
el prefijo `PUBLIC_`.

Los tres formularios comparten `src/lib/forms/form-api.ts` (validación, origen,
límite de intentos, idempotencia y envío a Resend):

- `POST /api/bookings`: solicitudes de reserva (ver abajo).
- `POST /api/contact`: formulario de `/contact/` en tres pasos (datos de
  contacto y país; viajeros, categoría de hotel, fecha estimada y presupuesto;
  mensaje). Envía un correo al equipo (`CONTACT_TO_EMAIL`) con el visitante
  como `reply_to`.
- `POST /api/complaints`: libro de reclamaciones virtual en tres pasos (`/complaints-book/`,
  Ley N.° 29571 y D.S. N.° 011-2011-PCM). Genera un código `CB-AAAAMMDD-XXXXXX`
  estable ante reintentos, envía el registro al equipo (`CONTACT_TO_EMAIL`)
  y una copia al consumidor. Si solo falla la copia, responde éxito con
  `copySent: false` y la página pide guardar el código. El plazo de respuesta
  es de 30 días calendario, y los registros deben conservarse al menos dos años
  en el buzón.

El mapa de Google de `/contact/` solo carga al pulsar "Show map", para no enviar
datos ni recibir cookies de Google antes de que el visitante lo pida.

`POST /api/bookings` valida los datos y vuelve a consultar el tour publicado en
Strapi. El título, la moneda, los hoteles y la tarifa que se incluyen en el
correo se obtienen del servidor. La fila se verifica por `rateId` y categoría,
porque puede haber varias filas con la misma categoría. Si la fila cambió al
publicar, se solicita recargar la página con HTTP 409.

Incluye validación de origen, límite de tamaño, campo antispam y límite de
intentos por dirección e instancia de servidor. Los reintentos del mismo envío
usan una clave de idempotencia de Resend. Solo se muestra éxito cuando Resend
devuelve un identificador. Sin configuración el endpoint responde HTTP 503 y
el formulario conserva los datos; no simula un envío correcto.

Las pruebas usan un proveedor simulado: `bun test` no envía correos reales.

## Datos de Strapi

Las fichas y los datos de los listados se consultan desde la API de Strapi. Los
textos del CMS se mantienen en su idioma original, incluidos los hoteles. Los
metadatos de las páginas estáticas se editan en `src/lib/static-page-seo.ts`.

Los títulos del tour, duración, categorías, imágenes, bloques, días, hoteles,
tarifas, moneda, preguntas y SEO proceden exclusivamente de la respuesta de la
API. No se añaden ubicaciones, beneficios, hoteles, precios ni frases
promocionales. Los encabezados escritos dentro de los bloques se respetan tal
como llegan del CMS, sin sustituir los que se hayan borrado.

Solo las etiquetas de interfaz (Overview, Itinerary, botones, nombres de campos
y Single/Double/Triple) se definen en el frontend. El número de días y las
estrellas se derivan de sus datos. Las secciones sin contenido y sus enlaces se
ocultan; sin tarifa de 3 estrellas se ocultan el aside y el planificador.
`whyChooseThisPackage` y `thingsToCarry` contienen solo el cuerpo: sus títulos
de sección se definen en el frontend y aparecen únicamente cuando hay contenido.

Crea `.env` a partir de `.env.example` y configura `STRAPI_URL` (en desarrollo,
`http://127.0.0.1:1337`). Usa un `STRAPI_API_TOKEN` con permisos de lectura si la
API no es pública. Para completar el menú y las páginas editoriales, el
frontend necesita acceso a Tour, Category, Destination y Blog. El token se usa
en el servidor y durante la compilación.

El adaptador `src/lib/tours.ts` consulta `GET /api/tours` y filtra por categoría o
destino cuando corresponde. Aprovecha el populate del backend. Los errores de
configuración o conexión se muestran explícitamente. Las secciones editoriales
sin acceso de lectura quedan vacías hasta que la API las expone.

Las páginas del tour siguen siendo estáticas: después de publicar cambios en
Strapi, vuelve a compilar el frontend para incorporarlos. En desarrollo, publica
y recarga la página. El endpoint de reservas es dinámico y consulta las tarifas
vigentes en cada envío.

## Despliegue en Cloudflare Workers

El sitio usa `@astrojs/cloudflare`. Las páginas se generan como HTML estático al
compilar y los endpoints de formularios (`/api/*`) se ejecutan en el Worker.
La configuración del Worker está en `wrangler.jsonc` (`nodejs_compat` es
necesario para `node:crypto` y para que `process.env` reciba las variables).
Las imágenes se optimizan al compilar, sin binding de Cloudflare Images.

```sh
bun run build      # compila en dist/
bun run preview    # prueba el Worker compilado en local (workerd)
bun run deploy     # compila y publica con wrangler (requiere `wrangler login`)
```

En local, `bun run dev` y `bun run preview` leen `.env`.

### Variables

Hay dos momentos distintos:

- **Compilación** (Workers Builds → Settings → Build → Variables and secrets, o
  tu `.env` si publicas desde tu equipo): `SITE_URL`, `STRAPI_URL` y, si la API no
  es pública, `STRAPI_API_TOKEN`. Las páginas se generan con estos valores.
- **Ejecución** (Worker → Settings → Variables and Secrets): lo que usan los
  formularios y la consulta de tarifas de `/api/bookings`.

| Variable | Compilación | Ejecución | Tipo |
| --- | --- | --- | --- |
| `SITE_URL` | sí | — | texto, p. ej. `https://machupicchuand.com` |
| `STRAPI_URL` | sí | sí | texto |
| `STRAPI_API_TOKEN` | si no es pública | si no es pública | secreto |
| `RESEND_API_KEY` | — | sí | secreto |
| `CONTACT_FROM_EMAIL` | — | sí | texto (remitente de un dominio verificado en Resend) |
| `CONTACT_TO_EMAIL` | — | sí | texto (bandeja que recibe los tres formularios) |
| `SITE_CONTACT_EMAIL` | opcional | opcional | texto |

Carga los secretos con `bunx wrangler secret put RESEND_API_KEY` (y
`STRAPI_API_TOKEN` si aplica). `keep_vars: true` conserva las variables de texto
creadas en el panel en cada despliegue; también puedes declararlas en `vars`
dentro de `wrangler.jsonc`.

Publicar desde tu equipo con `.env` incrusta sus valores en el Worker compilado:
los valores de ejecución del panel siguen teniendo prioridad, pero para producción
es preferible compilar en Workers Builds sin secretos de Resend en el entorno de
compilación.

El dominio se asigna en `routes` de `wrangler.jsonc` (comentado) o en el panel
(Worker → Settings → Domains & Routes). Astro solo acepta el host de `SITE_URL`
además de `localhost` y `127.0.0.1`, y la validación de origen de los formularios
depende de él. El límite de intentos de los formularios vive en memoria de cada
instancia del Worker: es una barrera básica, no un límite global.

Para regenerar el sitio al publicar en Strapi, consulta
`backend/docs/strapi-cloudflare-deploy-hook.md` (adapta el nombre del Worker).

## Componentes

- `TourPage.astro`: composición del detalle de tour.
- `RichText.astro`: bloques nativos de Strapi, incluidas tablas, sin HTML crudo.
- `HotelRates.astro`: tabla de hoteles y acomodaciones.
- `TripPlanner.astro`: reserva en dos pasos y envío al endpoint.
- `lib/bookings.ts` y `pages/api/bookings.ts`: validación y correo con Resend.
- `Layout.astro` y `styles/global.css`: estructura, fuentes y tema Tailwind.

La captura original en `public` se conserva como referencia de diseño.
