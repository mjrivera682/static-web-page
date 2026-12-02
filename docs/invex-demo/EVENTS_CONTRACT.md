# INVEX · Contrato CDP y eventos (implementado)

Demo: `demos/invex-solicitud-tdc/` · SDK Web 4.18.1 · proyecto EU1 (mismo App Key que `cdp-lead-capture`).

**Regla:** el estado de la solicitud vive en el **CDP** (campos de contacto que ya existen, con su tipo actual). Los
eventos solo marcan los momentos que arrancan los tres journeys (ver `JOURNEY_SPEC.md`):

| Journey | Evento que lo dispara |
|---|---|
| 1. OTP por email | `invex_otp_requested` |
| 2. Cliente que abandona | `invex_application_abandoned` |
| 3. Cliente que finaliza | `invex_step_completed` con `step = 4` |

En cada paso se escribe primero el CDP y después se envía el evento, así el journey siempre lee el perfil al día.

## 0. Producto (lo elige la clienta al iniciar)

En la pantalla de inicio la clienta elige la tarjeta. El producto viaja en el perfil (`producto_de_interes`,
`producto_interes_invex`), en los eventos (`product_code`, `product_name`, `product_url`) y en el enlace de retoma
(`k` del token), así que la retoma abre la misma tarjeta. Una vez completado el paso 1, la tarjeta ya no se puede cambiar.

| `product_code` | `product_name` | `product_url` (sitio real de INVEX) |
|---|---|---|
| `TDC_SAMS_CLUB` | Tarjeta de Crédito SAM'S CLUB INVEX | `https://sitios.invex.com/solicitud-digital/tramite/paso1/vO3yblub60NTgJnsXpVYtg/mvBTmcsHopuvikzG7zqdew/GADS_SAMS_CON_SEARCH_GEN_PND` |
| `TDC_HILTON_HONORS` | Tarjeta de Crédito HILTON HONORS INVEX | `https://sitios.invex.com/solicitud-digital/tramite/paso1/oGhHx7ozavyOwzF3_LDesg/mvBTmcsHopuvikzG7zqdew/GADS_HILGEN_CON_SEARCH_GEN_PND` |
| `TDC_VOYAGE` | Tarjeta de Crédito VOYAGE INVEX | `https://sitios.invex.com/solicitud-digital/tramite/paso1/Zwcf8cXHscGi7v66BDjsyg/mvBTmcsHopuvikzG7zqdew/GADS_VY_CON_SEARCH_VIAJES_PND` |

Catálogo en `invex.config.json` → `products` (por defecto: `defaultProduct`, Hilton).

## 1. Secuencia

| Momento | Llamadas al SDK (en orden; cada una espera su callback) |
|---|---|
| Paso 1, «Siguiente» con los datos de contacto | `unlink(PUSH)` solo si en este navegador se vinculó antes **otro** email → `link(email, Channel.PUSH)` → `assignOrUpdateValueToCustomerFields(perfil, paso 1)` → `invex_otp_requested` |
| «Enviar nuevamente el código» | `invex_otp_requested` (código nuevo; máx. 4 envíos) |
| OTP validado (paso 1 completo) | `assignOrUpdateValueToCustomerFields(paso 2)` → `invex_step_completed` (step 1) |
| Paso 2 | `assignOrUpdateValueToCustomerFields(paso 3)` → `invex_step_completed` (step 2) |
| Paso 3 (preaprobación) | `assignOrUpdateValueToCustomerFields(paso 4, aceptada)` → `invex_step_completed` (step 3) |
| Paso 4 | `assignOrUpdateValueToCustomerFields(Folio)` → `invex_step_completed` (step 4 = **solicitud finalizada**) |
| **Abandono** (automático o desde el panel) | `invex_application_abandoned` (el perfil ya tiene `paso_actual_invex` = paso pendiente) |

- Si una llamada falla o no responde en `flow.operationTimeoutMs` (10 s), no se ejecuta la siguiente y la UI no avanza
  ni muestra éxito. Reintentar el mismo envío reutiliza el mismo `eventId`.
- Retoma en el mismo navegador o en otro dispositivo: antes de la siguiente escritura se vuelve a ejecutar `link(email, PUSH)`.
- **Cuándo se envía el abandono** (lo envía la página; el journey no lo detecta por sí mismo), con el OTP validado y
  la solicitud sin terminar, **una sola vez por paso pendiente**:
  - **Inactividad:** `abandon.inactivitySeconds` (90 s) sin tocar, escribir ni hacer scroll. El panel del presentador
    muestra la cuenta atrás.
  - **Salida:** al cerrar la pestaña, recargar o salir con «atrás» (`pagehide`, `abandon.onPageExit`). Es *best
    effort*: al cerrar, el navegador puede cortar el envío; la inactividad cubre la pestaña que se queda abierta.
  - **Panel:** «Simular abandono ahora», para lanzarlo en el momento exacto de la demo.
  - Si el cliente sigue y completa el siguiente paso, la detección se rearma para ese paso. No se envía sin OTP
    validado, después de completar la solicitud ni en modo visual.
- El bloque CURP pertenece al paso 1 pero es **local**.

## 2. Perfil CDP (campos que ya existen; no se crea ni se cambia ninguno)

| Campo | Tipo en consola | Contacto | OTP ok | Paso 2 | Paso 3 | Paso 4 |
|---|---|---|---|---|---|---|
| `name` | String | nombre completo | | | | |
| `email` | String | email (también External ID) | | | | |
| `Phone` | Number | 525512345678 | | | | |
| `Country_code` | Number | 52 | | | | |
| `producto_de_interes` | String | producto | | | | |
| `Origen` | String | `demo_invex_solicitud_tdc` | | | | |
| `nombre_invex` | String | primer nombre («María») | | | | |
| `email_invex` | String | email (destino del OTP) | | | | |
| `celular_invex` | String | `+525512345678` | | | | |
| `producto_interes_invex` | String | producto | | | | |
| `pasos_totales_invex` | String | `"4"` | | | | |
| `paso_actual_invex` | String | `"1"` | `"2"` | `"3"` | `"4"` | `"4"` |
| `estatus_solicitud_invex` | String | `en proceso` | `en proceso` | `en proceso` | `aceptada` | `aceptada` |
| `Folio` | Number | | | | | `482913` |

- `paso_actual_invex` es el paso **pendiente** («paso de abandono»).
- `estatus_solicitud_invex` usa los valores de su descripción en la consola (`en proceso`, `aceptada`, `rechazada`);
  la demo siempre preaprueba, así que `rechazada` no se usa.
- `Folio` no se borra al empezar otra solicitud con el mismo email: los journeys no deben decidir por `Folio`, sino
  por el evento de paso 4.
- La web no escribe `elegible_garantizada_invex`, `motivo_rechazo_categoria_invex`, `resultado_llamada_ia_invex`,
  `Telefono` ni `First-Name`.

## 3. Eventos (esquemas para «Event types» en la consola)

Retención sugerida: 30 días. Todos los campos se envían siempre: se pueden marcar como *Required*.

**`invex_otp_requested`** (nuevo; journey OTP)

| Field | Type |
|---|---|
| `application_id` | Text |
| `otp_code` | Text |

`{"application_id":"6f1c2a9e-4b7d-4c1e-9a3f-2d5b8e7c1a04","otp_code":"908172"}`

**`invex_step_completed`** (pasos 1–4; el 4 dispara el journey de cliente que finaliza)

| Field | Type |
|---|---|
| `application_id` | Text |
| `product_code` | Text |
| `product_name` | Text |
| `product_url` | Text (**nuevo**) |
| `step` | Number |
| `step_name` | Text |

`{"application_id":"6f1c…","product_code":"TDC_HILTON_HONORS","product_name":"Tarjeta de Crédito HILTON HONORS INVEX","product_url":"https://sitios.invex.com/…/GADS_HILGEN_CON_SEARCH_GEN_PND","step":4,"step_name":"Confirmación"}`

**`invex_application_abandoned`** (journey de recuperación)

| Field | Type |
|---|---|
| `step` | Number |
| `step_name` | Text |
| `next_step_name` | Text |
| `resume_url` | Text |
| `product_url` | Text (**nuevo**) |
| `product_name` | Text (recomendado: el email y el WhatsApp nombran la tarjeta elegida) |

(La página también envía `application_id` y `product_code`; si el esquema no los tiene, la consola los ignora.)

```json
{
  "step": 1,
  "step_name": "Información personal",
  "next_step_name": "Domicilio",
  "resume_url": "https://mjrivera682.github.io/static-web-page/demos/invex-solicitud-tdc/?r=…",
  "product_name": "Tarjeta de Crédito HILTON HONORS INVEX",
  "product_url": "https://sitios.invex.com/…/GADS_HILGEN_CON_SEARCH_GEN_PND"
}
```

| `step` | `step_name` | `next_step_name` (abandono) | Retoma (`p` del token) |
|---|---|---|---|
| 1 | Información personal | Domicilio | 2 |
| 2 | Domicilio | Validación crediticia | 3 |
| 3 | Validación crediticia | Confirmación | 4 |
| 4 (solicitud finalizada) | Confirmación | — | — |

`step_name` y `next_step_name` son los nombres que el cliente ve en el stepper: las plantillas y el agente de voz los
usan tal cual, sin mapeos en el journey. `step` es siempre el **último paso completado**.

**Nunca** viajan (ni en eventos, ni en el CDP, ni en la URL): CURP, RFC, homoclave, sexo, nacionalidad, lugar de
nacimiento, estado civil, ocupación, teléfono de casa, domicilio ni firma. El OTP viaja **solo** en
`invex_otp_requested` (es un código de demo; en producción lo entrega la API del banco). Hay una prueba que lo
verifica (`tests/unit/invex-step-flow.test.mjs`).

## 4. URL de retoma

El token lleva `v`, `s` (sesión), `p` (paso pendiente), `n` (primer nombre) y `k` (código de producto). Ningún dato personal más.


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
