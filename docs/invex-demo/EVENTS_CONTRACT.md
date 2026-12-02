# INVEX · Contrato CDP y eventos (implementado)

Demo: `demos/invex-solicitud-tdc/` · SDK Web 4.18.1 · proyecto EU1 (mismo App Key que `cdp-lead-capture`).

**Regla:** el estado de la solicitud vive en el **CDP** (campos de contacto que ya existen). Los eventos solo
marcan el momento (para disparar o cerrar el journey) y llevan lo que el perfil no puede guardar: `resume_url`.
En cada paso se escribe primero el CDP y después se envía el evento, así el journey siempre lee el perfil al día.

## 1. Secuencia

| Momento | Llamadas al SDK (en orden; cada una espera su callback) |
|---|---|
| Paso 1, al validar el OTP | `unlink(PUSH)` solo si en este navegador se vinculó antes **otro** email → `link(email, Channel.PUSH)` → `assignOrUpdateValueToCustomerFields(perfil + estado)` → `invex_step_completed` |
| Paso 2 | `assignOrUpdateValueToCustomerFields(estado)` → `invex_step_completed` |
| Paso 3 | `assignOrUpdateValueToCustomerFields(estado)` → `invex_step_completed` |
| Paso 4 | `assignOrUpdateValueToCustomerFields(estado + Folio)` → `invex_step_completed` con `step: 4` (solicitud completada) |
| **Abandono** (automático o desde el panel) | `invex_application_abandoned` (el perfil ya tiene `paso_actual_invex` = paso pendiente) |
| Panel: «Marcar como completada» | igual que el paso 4 (caso iPhone) |

- Si una llamada falla o no responde en `flow.operationTimeoutMs` (10 s), no se ejecuta la siguiente y la UI no avanza
  ni muestra éxito. Reintentar el mismo envío reutiliza el mismo `eventId`.
- Retoma en el mismo navegador o en otro dispositivo: antes de la siguiente escritura se vuelve a ejecutar `link(email, PUSH)`.
- **Cuándo se envía el abandono** (lo envía la página; el journey no lo detecta por sí mismo), con el paso 1
  completo y la solicitud sin terminar, **una sola vez por paso pendiente**:
  - **Inactividad:** `abandon.inactivitySeconds` (90 s) sin tocar, escribir ni hacer scroll en la página. El panel del
    presentador muestra la cuenta atrás.
  - **Salida:** al cerrar la pestaña, recargar o salir con «atrás» (`pagehide`, `abandon.onPageExit`). Es *best
    effort*: al cerrar, el navegador puede cortar el envío; la inactividad cubre la pestaña que se queda abierta.
  - **Panel:** «Simular abandono ahora», para lanzarlo en el momento exacto de la demo.
  - Si el cliente sigue y completa el siguiente paso, la detección se rearma para ese paso. No se envía sin identidad,
    después de completar la solicitud ni en modo visual.
- El bloque CURP pertenece al paso 1 pero es **local**.

## 2. Campos CDP (los que ya existen, con su tipo actual en la consola; no se crea ni se cambia ninguno)

| Campo | Tipo en consola | Paso 1 | Paso 2 | Paso 3 | Paso 4 |
|---|---|---|---|---|---|
| `name` | String | nombre completo | | | |
| `email` | String | email (también External ID) | | | |
| `Phone` | Number | 525512345678 | | | |
| `Country_code` | Number | 52 | | | |
| `producto_de_interes` | String | producto | | | |
| `Origen` | String | `demo_invex_solicitud_tdc` | | | |
| `nombre_invex` | String | primer nombre («María») | | | |
| `email_invex` | String | email | | | |
| `celular_invex` | String | `+525512345678` | | | |
| `producto_interes_invex` | String | producto | | | |
| `pasos_totales_invex` | String | `"4"` | | | |
| `paso_actual_invex` | String | `"2"` | `"3"` | `"4"` | `"4"` |
| `estatus_solicitud_invex` | String | `en proceso` | `en proceso` | `aceptada` | `aceptada` |
| `Folio` | Number | | | | `482913` |

- `paso_actual_invex` es el paso **pendiente** («paso de abandono»): si el cliente se va tras el paso 1, queda en `"2"`
  (Domicilio). El abandono no reescribe el perfil: ya está al día.
- `estatus_solicitud_invex` usa los valores de su descripción en la consola (`en proceso`, `aceptada`, `rechazada`);
  la demo siempre preaprueba, así que `rechazada` no se usa.
- La solicitud terminada se reconoce por `Folio` con valor (en pantalla se muestra `INVX-DEMO-482913`).
- La web no escribe `elegible_garantizada_invex`, `motivo_rechazo_categoria_invex`, `resultado_llamada_ia_invex`,
  `Telefono` ni `First-Name`.

## 3. Eventos (esquemas para «Event types» en la consola)

Dos eventos. La solicitud completada es `invex_step_completed` con `step = 4` (no hay evento aparte); el folio va al
perfil (`Folio`). Retención sugerida: 30 días. Todos los campos se envían siempre: se pueden marcar como *Required*.

| Field | Type | `invex_step_completed` | `invex_application_abandoned` |
|---|---|---|---|
| `application_id` | Text | ✓ | ✓ |
| `product_code` | Text | ✓ | ✓ |
| `product_name` | Text | ✓ | ✓ |
| `step` | Number | ✓ | ✓ |
| `step_name` | Text | ✓ | ✓ |
| `next_step_name` | Text | | ✓ |
| `resume_url` | Text | | ✓ |

- `application_id`: identificador de la solicitud (UUID; el mismo en toda la solicitud y dentro del token de retoma).
- `product_code`: `TDC_HILTON_HONORS` (`productCode` en `invex.config.json`); distingue esta tarjeta de otros
  productos en filtros y journeys. `product_name`: nombre comercial completo.

Ejemplo `invex_step_completed` (paso 1; el paso 4 es igual con `"step":4,"step_name":"confirmacion"`):

```json
{"application_id":"6f1c2a9e-4b7d-4c1e-9a3f-2d5b8e7c1a04","product_code":"TDC_HILTON_HONORS","product_name":"Tarjeta de Crédito HILTON HONORS INVEX","step":1,"step_name":"informacion_personal"}
```

Ejemplo `invex_application_abandoned` (tras el paso 1; dispara el journey):

```json
{
  "application_id": "6f1c2a9e-4b7d-4c1e-9a3f-2d5b8e7c1a04",
  "product_code": "TDC_HILTON_HONORS",
  "product_name": "Tarjeta de Crédito HILTON HONORS INVEX",
  "step": 1,
  "step_name": "informacion_personal",
  "next_step_name": "domicilio",
  "resume_url": "https://mjrivera682.github.io/static-web-page/demos/invex-solicitud-tdc/?r=eyJ2IjoxLCJzIjoiNmYxYzJhOWUtNGI3ZC00YzFlLTlhM2YtMmQ1YjhlN2MxYTA0IiwicCI6MiwibiI6Ik1hcsOtYSJ9"
}
```

| `step` | `step_name` | `next_step_name` (abandono) | Retoma (`p` del token) |
|---|---|---|---|
| 1 | `informacion_personal` | `domicilio` | 2 |
| 2 | `domicilio` | `validacion_crediticia` | 3 |
| 3 | `validacion_crediticia` | `confirmacion` | 4 |
| 4 (solicitud completada) | `confirmacion` | — | — |

`step` es siempre el **último paso completado**. Nombre, teléfono y correo no viajan en los eventos: el journey los
toma del perfil (`nombre_invex`, `celular_invex`, `email_invex`).

**Nunca** viajan (ni en eventos, ni en el CDP, ni en la URL): CURP, RFC, homoclave, sexo, nacionalidad, lugar de
nacimiento, estado civil, ocupación, teléfono de casa, domicilio, firma ni OTP. Hay una prueba que lo verifica
(`tests/unit/invex-step-flow.test.mjs`).

## 4. URL de retoma

`resume_url = <página>?r=<token>` (solo en `invex_application_abandoned`; el copiado del panel usa el mismo formato), con `token = base64url({"v":1,"s":"<application_id>","p":<paso pendiente>,"n":"<primer nombre>"})`.
El token decodificado del ejemplo es `{"v":1,"s":"6f1c2a9e-…","p":2,"n":"María"}`: sin email ni teléfono. El decodificador
rechaza tokens con cualquier otra clave.

Variantes por canal (las arma el Journey añadiendo parámetros, ver `JOURNEY_SPEC.md`):
`…?r=<token>&utm_source=indigitall&utm_medium=<email|whatsapp|voz|push>&utm_campaign=invex_recovery`.

Al abrirla: saludo «Hola {n}, retomemos donde te quedaste», pasos previos en ✓ y aterrizaje en el paso pendiente tras
el botón «Continuar mi solicitud» (opt-in). Mismo navegador: los datos se restauran de `sessionStorage`
(`demo.invex-solicitud-tdc.*`). Otro dispositivo: se piden correo y celular antes de enviar eventos.

## 5. Almacenamiento en el navegador

| Dónde | Clave | Contenido |
|---|---|---|
| `sessionStorage` | `demo.invex-solicitud-tdc.session` | session_id, último paso, nombre, email y teléfono (para retomar en la misma pestaña) |
| `sessionStorage` | `demo.invex-solicitud-tdc.form` | valores del formulario (sin firma ni OTP) |
| `localStorage` | `demo.invex-solicitud-tdc.linkedIdentity` | solo un SHA-256 del email vinculado |
| `localStorage` | `demo.invex-solicitud-tdc.presenterContact` | celular y correo del presentador para «Rellenar» (opcional; solo si los guarda en el panel; «Borrar» los elimina) |
| `localStorage` | `demo.invex-solicitud-tdc.presenterMinimized` | `1`/`0`: si el panel del presentador está minimizado (sin datos personales) |

`sessionStorage` se borra con «Reset sesión» y al completar la solicitud.
