# Demos indigitall en GitHub Pages — v1.1 (In-Web, en desarrollo)

Demostraciones comerciales que integran el **SDK Web de indigitall 4.18.1** directamente desde el
navegador: HTML, CSS y JavaScript nativo, sin backend, sin build y sin dependencias de ejecución.
Lo que está en `main` es lo que publica GitHub Pages.

- Portal: https://mjrivera682.github.io/static-web-page/
- CDP Lead Capture: https://mjrivera682.github.io/static-web-page/demos/cdp-lead-capture/

## Arquitectura

```
Navegador (GitHub Pages)
  demos/<slug>/index.html + demo.config.json     ← solo configuración de la demo
        │
  shared/js/demo-runtime.js                      ← punto de entrada común
  ├─ push-optin.js        opt-in Web Push (gesto del usuario)
  ├─ indigitall-client.js único módulo que llama al SDK (Promesas + timeouts)
  ├─ lead-flow.js         secuencia: identificar → atributos CDP → evento
  ├─ normalize.js         validación, teléfono E.164, mapeo CDP tipado
  ├─ countries.js         países, indicativos, validación nacional, banderas SVG
  ├─ guard.js             anti doble envío, cooldown, honeypot
  ├─ diagnostics.js       panel ?debug=1 con datos enmascarados
  └─ reset.js             acciones de reinicio y limpieza acotada
        │
  indigitall/sdk.min.js + indigitall/worker.min.js (4.18.1, única copia)
        │  HTTPS, App Key público
  device-api.indigitall.com (EU1) → CDP → Customer Journey → Voice AI → WhatsApp
```

La llamada y el WhatsApp los ejecuta el Customer Journey en indigitall; el repositorio no los gestiona.

## Estructura

```
index.html                      portal de demos
indigitall/                     SDK Web 4.18.1 (sdk.min.js, worker.min.js): única distribución
shared/js/, shared/css/         núcleo compartido (nada específico de una demo)
demos/cdp-lead-capture/         demo: index.html + demo.config.json
demos/_template/                plantilla para nuevas demos (no se publica: Jekyll ignora "_")
tests/unit/                     pruebas (node --test), también en CI
.github/workflows/ci.yml        CI: pruebas en cada push y PR
Dominos_…(2).html               demo autónoma sin SDK
src/, dist/                     páginas antiguas (2025) congeladas por compatibilidad de URL; no cargan el SDK
docs/phase1/                    auditoría y diseño iniciales (histórico, no describe v1.0)
```

## Flujo y contratos reales del SDK 4.18.1

Las firmas se tomaron del código de `indigitall/sdk.min.js`; en dos casos difieren de la documentación.

| Paso | Llamada | Notas |
|---|---|---|
| 1. Opt-in | `Notification.requestPermission()` en el clic de «Activar notificaciones» | Firefox/Safari solo muestran el aviso con gesto del usuario. Si ya está concedido no se vuelve a pedir. |
| 2. Inicialización y registro | `indigitall.init({ appKey, workerPath: "/static-web-page/indigitall/worker.min.js", onInitialized, onError })` | Listo solo cuando `onInitialized(permissions, device)` trae `deviceId`. Una sola inicialización por página. |
| 3. Identificación | `indigitall.link(email, indigitall.Channel.PUSH, ok, err)` | `Channel.NONE` devuelve `DISABLED_CHANNEL` en 4.18.1; exige permiso concedido. |
| 4. Atributos CDP | `indigitall.assignOrUpdateValueToCustomerFields({...}, ok, err)` | Siempre un objeto (un string provoca un error de parseo en el SDK). |
| 5. Evento | `indigitall.sendCustomerCustomEvent("lead_submitted", data, eventId, eventAt, ok, err)` | Orden real del SDK (la documentación muestra eventId/eventAt antes de data). Solo tras el éxito del paso 4. |

Cada paso espera su callback; si uno falla (o no responde en `operationTimeoutMs`) no se ejecuta el
siguiente y no se muestra éxito. **No hay lectura de verificación** (`verifyProfile: "off"`), ni Server Key,
ni API privada: los atributos se comprueban en la consola de indigitall.

Cambio de usuario en el mismo navegador: antes de `link` con otro email se hace `unlink(Channel.PUSH)`
(la demo guarda solo un hash SHA-256 del email anterior).

### Esquema CDP (atributos existentes, no se crean nuevos)

| Atributo | Tipo | Valor (ejemplo Colombia) |
|---|---|---|
| `name` | String | `Carlos García` |
| `email` | String | `carlos@example.com` (también External ID, sin prefijo) |
| `Phone` | Number | `573001234567` (internacional completo, sin `+`) |
| `Country_code` | Number | `57` |
| `producto_de_interes` | String | `Plan Hogar` |
| `Origen` | String | `demo_cdp_lead_capture` (flag de los contactos de esta demo) |

### Evento `lead_submitted`

```json
{ "name": "Carlos García", "phone": "+573001234567", "product": "Plan Hogar", "Origen": "demo_cdp_lead_capture" }
```

`phone` es String E.164 con `+`. `eventId` es un UUID por envío (se reutiliza si se reintenta el mismo
envío) y `eventAt` la fecha ISO 8601.

### Teléfono

Selector de país (Colombia por defecto; México, Perú, Chile, Estados Unidos, Ecuador, Honduras, España)
con bandera SVG integrada e indicativo, y número nacional aparte. Validación por país, normalización
E.164, sin duplicar el indicativo (`+57…`, `0057…`, `57…`), prefijo nacional `0` eliminado y rechazo de
números internacionales de otro país.

## Modalidad In-Web (v1.1)

La demo tiene dos pestañas que convergen en la misma CDP y el mismo Customer Journey:

| Pestaña | Formulario | `Origen` |
|---|---|---|
| Formulario SDK | HTML propio (`demo.config.json` → `fields`) | `demo_cdp_lead_capture` |
| Formulario In-Web | Diseñado en la consola de indigitall y pintado por el SDK | `demo_inweb_lead_capture` |

**Librería:** `indigitall/sdk.min.js` 4.18.1 ya incluye el módulo In-App/In-Web (`indigitall.InApp`, con
`showInAppWithCallback`). La distribución independiente `indigitall-web-inapp_v4.18.0.zip` (`inapp.min.js`)
contiene el mismo módulo en una versión anterior y, cargada encima, reemplazaría `window.indigitall.InApp`; por
eso no se incluye. Una sola distribución, una sola inicialización, un solo Service Worker.

**Contrato efectivo (código de 4.18.1):**

- `indigitall.InApp.showInAppWithCallback({ appKey, inAppCode, viewId[, urlInAppApi][, profile] }, callbacks)`.
- Campaña: `GET https://device-api.indigitall.com/v2/inapp/campaign/{inAppCode}` (EU1; `urlInAppApi: null`).
- `didFormSubmit(inApp, data)`: `data` es un objeto plano `{ idDelCampoEnConsola: valor }`; texto, número,
  select y radio dan string; checkbox da un **array** de valores marcados; los campos vacíos no aparecen.
- El SDK valida obligatorios y tipos y llama `didFormError(inApp, errorList)`. También envía las estadísticas del
  formulario (`/inapp/event/form`).
- Los campos marcados **«enviar al cliente» en la consola se escriben solos en la CDP sin tipos**
  (`PUT /customer/field`): no usar esa opción, el Lead Flow escribe los atributos normalizados.
- Identidad compartida: `InApp.logIn` usa el mismo `externalId` que `link()`, así que no se llama.
- Si no hay Device ID, el módulo In-App crea un dispositivo propio y luego el registro push crearía otro; por eso
  la campaña se pide **después del opt-in y del registro del dispositivo** (el visitante sigue siendo anónimo).

**Flujo:** `didFormSubmit` → `inweb-form-adapter` → mismo `runLeadFlow` (validación, teléfono E.164, `link`,
atributos, `lead_submitted`) con `staticAttributes` de `inweb`. `didClicked` nunca inicia el flujo.

**Configuración (`demo.config.json` → `inweb`):** `inAppCode` (por defecto `demo_inweb_lead_capture`), `viewId`
(`inweb-lead-container`), `width`/`height` (iguales al esquema), `urlInAppApi` (null en EU1), `profile`,
`autoLoad`, `defaultCountry`, `staticAttributes.Origen` y `fieldMapping` (`campo de la demo → id del campo en la
consola`). Con `?debug=1&inweb-code=OTRO_CODIGO` se prueba otro código sin desplegar. `?tab=inweb` abre la pestaña.

**Pruebas sin consola:** `?mode=dry-run&debug=1` pinta un marcador de campaña simulada (no el formulario real) con
botones para simular envío y clic; `&simulate-inweb=notfound|error` simula los estados de error.

### Configurar la campaña en la consola

1. **Esquema In-Web** `DEMO_InWeb_Lead_Capture`, código `demo_inweb_lead_capture`, tamaño **400 × 600 px** (si
   se cambia, actualizar `inweb.width/height`).
2. **Campaña** `DEMO_InWeb_Llamame` sobre ese esquema, con un formulario cuyos campos tengan estos **id**:
   - `name` (texto, obligatorio) · `email` (texto, obligatorio; In-Web no tiene tipo email, la demo lo valida)
   - `country` (select, obligatorio) con valores **CO, MX, PE, CL, US, EC, HN, ES** (texto visible libre)
   - `phone` (texto, obligatorio; acepta número nacional o internacional con +)
   - `product` (select, obligatorio) con valores exactamente **Plan Hogar, Plan Móvil, Plan Empresas**
   - `consent` (checkbox, obligatorio) con el texto de consentimiento de llamada y WhatsApp
   - Sin la opción «enviar al cliente» en ningún campo.
   Si se usan otros id, cambiar `inweb.fieldMapping`; si no se usa `country`, el teléfono debe llevar +indicativo
   (o se aplica `defaultCountry`).
3. **Botón de envío:** acción de tipo *enviar formulario* (no URL ni cerrar), para que dispare `didFormSubmit`.
4. **Frecuencia para pruebas:** sin límite de impresiones ni de clics, sin «no volver a mostrar», sin tiempo de
   visualización, fechas de vigencia que cubran las pruebas. Para la demo comercial, límites razonables.
5. **Publicación y segmentación:** campaña activa, plataforma Web, sin perfiles ni topics (visitante anónimo).
   El dominio `https://mjrivera682.github.io` debe estar permitido en el proyecto.

## Crear una nueva demo

1. Copia `demos/_template/` a `demos/<slug>/` (sin guion bajo inicial, para que se publique).
2. En `demo.config.json` cambia `slug`, `title`, textos, `fields`, `cdpMapping` (atributos existentes y su
   tipo: `string` | `number` | `boolean`; el teléfono expone `phone.e164`, `phone.digits`,
   `phone.countryCode`), `staticAttributes` (flag de origen) y `event` (`name` y `data` como `{ key, from }`).
3. Deja `"mode": "dry-run"` hasta tener el App Key; para publicar usa `"mode": "live"` con
   `indigitall.pushMode: "enabled"` (obligatorio para identificar con el SDK 4.18.1).
4. Ejecuta `node --test "tests/unit/*.test.mjs"`: valida todas las configuraciones de `demos/`.
5. No copies el SDK: todas las demos usan `/indigitall/`. El núcleo (`shared/`) no se modifica por demo.

## Diagnóstico y recuperación

- `?debug=1`: panel con etapas (SDK cargado → inicializado → dispositivo → identificación → escritura CDP →
  evento), permiso, Service Worker, Device ID y External ID enmascarados, y errores originales del SDK.
- `?mode=dry-run`: simulador local, no se envía nada a indigitall
  (`&simulate-permission=granted|denied|dismissed|blocked|already-granted`, `&simulate-fail=<método SDK>`).
- Acciones del panel:
  1. **Nueva sesión de cliente**: `unlink(Channel.PUSH)` + identidad y cooldown de la demo; conserva el dispositivo.
  2. **Reiniciar integración SDK**: además suscripción push, Service Worker de `/static-web-page/indigitall/`,
     `indigitall.repository.*`, `indigitall.session.storage*`, IndexedDB `indigitall.indexedDB` y `demo.<slug>.*`.
  3. **Restablecer permisos**: instrucciones por navegador (JavaScript no puede revocar el permiso).
- Automático: si el SDK guardó estado de **otro App Key** (clave antigua u otra demo del mismo dominio), ese
  estado se limpia antes de `init`; si no, el SDK 4.18.1 seguiría usando la clave anterior.
- Errores habituales: `REGISTRATION_FAILED` con 403 → App Key, instancia, dominios permitidos o filtro de IP
  en la consola; `PUSH_PERMISSION_DENIED` → acción 3; `DISABLED_CHANNEL` → push desactivado en la config.

## Pruebas

- **Unitarias y simuladas** (`node --test`, también en CI): validación y normalización por país, mapeo CDP
  tipado, orden de llamadas y firmas reales del SDK, permisos (concedido, pendiente, denegado, descartado),
  errores de registro, escritura CDP y evento, timeouts, reintento con el mismo `eventId`, doble envío, mismo
  usuario, cambio de usuario, recarga, acciones de reinicio y cambio de App Key. El simulador reproduce el
  comportamiento del SDK 4.18.1 y nunca hace llamadas de red.
- **Navegador (URL pública, `?mode=dry-run`)**: formulario, selector de país, estados del opt-in y acciones
  de reinicio, sin llamadas a indigitall.
- **Reales**: en Chrome con permiso concedido contra el proyecto EU1 (registro, identificación, CDP, evento y
  WhatsApp recibido). No se automatizan para no disparar comunicaciones.

## Seguridad

- El App Key del SDK Web es público por diseño. No hay Server Key ni credenciales privadas en el repositorio.
- Las protecciones del formulario (cooldown 120 s, honeypot, bloqueo de doble envío) reducen ruido pero no
  son seguridad: el freno real contra abusos está en el Customer Journey (filtro `Origen`, límites de frecuencia).
- No se piden contraseñas ni ubicación; el permiso de notificaciones solo tras el clic de opt-in.
- El panel de diagnóstico solo aparece con `?debug=1` y enmascara email, teléfono, nombre y Device ID.

## Limitaciones conocidas y deuda técnica

- **Sin permiso de notificaciones no hay identificación**: el SDK 4.18.1 no permite `link` sin push.
- **iPhone/Safari no probados**: en iOS, Web Push solo funciona con la página añadida a la pantalla de inicio.
- **Caché de GitHub Pages (10 min)**: tras un despliegue, un navegador puede combinar módulos JS nuevos y
  antiguos durante hasta 10 minutos. `demo.config.json` siempre se pide sin caché. Mitigación: recargar sin
  caché tras publicar; solución futura: versionar las rutas de los módulos.
- **Estado del SDK por dominio**: `mjrivera682.github.io` es compartido; dos demos con App Keys distintos en
  el mismo navegador se reinician mutuamente (limpieza automática). Una demo por dominio lo evitaría.
- **`localhost`** es otro origen y no está en los dominios permitidos: en local usar `?mode=dry-run`.
- **Pestañas simultáneas**: el bloqueo de doble envío es por pestaña; el cooldown sí se comparte.
- **Páginas antiguas `src/` y `dist/`**: implementación de 2025 (no carga el SDK); candidatas a eliminarse
  con autorización.
- **`docs/phase1/`** describe el diseño inicial, no v1.0.
- **In-Web sin validar en real**: el formato de `didFormSubmit` se derivó del código de 4.18.1; falta observarlo con
  la campaña real. Las pruebas usan fixtures con esa forma, no un payload capturado.
- **In-Web necesita opt-in previo** (ver arriba). En móviles estrechos el contenedor de 400 px se desplaza en
  horizontal porque el formulario se diseña con tamaño fijo en la consola.

## Demo INVEX — Solicitud de Tarjeta de Crédito

Micrositio en `demos/invex-solicitud-tdc/` que replica la solicitud de 4 pasos de INVEX (información personal,
domicilio, validación crediticia, confirmación) y reporta cada avance a indigitall con el mismo SDK 4.18.1 y el mismo
proyecto EU1. Es una demo aislada: reutiliza `shared/js/` por `import` sin modificarlo y tiene su propia
configuración (`invex.config.json`, validada por `js/invex-config.js`, no por `shared/js/config.js`).

- URL: `…/demos/invex-solicitud-tdc/` · panel del presentador: `?presenter=1` o `Ctrl+Shift+P` · ensayo:
  `?mode=dry-run&presenter=1`.
- Al iniciar, la clienta elige la tarjeta (Sam's Club, Hilton Honors o Voyage); el producto y su `product_url` viajan
  en el perfil, los eventos y el enlace de retoma.
- Tres journeys: OTP por email (`invex_otp_requested`), cliente que abandona (`invex_application_abandoned`, que la
  página envía sola tras 90 s sin actividad o al salir; también desde el panel) y cliente que finaliza
  (`invex_application_completed`). Solo esos tres eventos: el avance de cada paso se escribe en campos CDP que ya
  existen, con sus tipos actuales (`paso_actual_invex`, `estatus_solicitud_invex`, `Folio`, `*_invex`).
- Retoma por paso sin backend: `?r=<token>` (sesión, paso pendiente, primer nombre y tarjeta; sin email ni teléfono).
- CURP, RFC, domicilio, firma y OTP no salen del navegador. El OTP y el buró son simulados.
- Documentación: `docs/invex-demo/EVENTS_CONTRACT.md` (contrato real), `JOURNEY_SPEC.md` (consola) y
  `DEMO_RUNBOOK.md` (guion, plan B, caso iPhone).
- Logo e imágenes de las tarjetas: añadir `assets/logo.svg` y `assets/card-sams.png`, `assets/card-hilton.png`,
  `assets/card-voyage.png`; mientras falten se usan placeholders con los colores de cada tarjeta.
- Pruebas: `tests/unit/invex-*.test.mjs`.
