# INVEX · Contrato CDP y eventos (implementado)

Demo: `demos/invex-solicitud-tdc/` · SDK Web 4.18.1 · proyecto EU1 (mismo App Key que `cdp-lead-capture`).

**Regla:** el avance de la solicitud vive en el **CDP** (campos de contacto que ya existen, con su tipo actual). Solo
hay **cuatro eventos**: tres activan journeys y el cuarto, `invex_application_rejected`, cierra la solicitud (saca del
journey de recuperación y, opcionalmente, activa uno de cliente rechazado). Los pasos intermedios no generan eventos.

| Journey | Evento | Cuándo |
|---|---|---|
| OTP por email | `invex_otp_requested` | Al enviar (o reenviar) el código |
| Cliente que abandona | `invex_application_abandoned` | Inactividad, salida o botón del panel, con el OTP validado y sin terminar |
| Cliente que finaliza | `invex_application_completed` | Al confirmar la solicitud (paso 4) |
| Cliente rechazado (opcional) · salida del abandono | `invex_application_rejected` | Botón **Rechazar** del paso 3 (resultado simulado de la validación crediticia) |

## 0. Producto (lo elige la clienta al iniciar)

La tarjeta elegida viaja en el perfil (`producto_de_interes` = nombre, `producto_interes_invex` = código), en `product_url` de los
eventos y en el enlace de retoma (`k` del token). Una vez completado el paso 1 ya no se puede cambiar.

| `producto_interes_invex` (código) | `producto_de_interes` (nombre) | `product_url` |
|---|---|---|
| `TDC_SAMS_CLUB` | Tarjeta de Crédito SAM'S CLUB INVEX | `https://sitios.invex.com/solicitud-digital/tramite/paso1/vO3yblub60NTgJnsXpVYtg/mvBTmcsHopuvikzG7zqdew/GADS_SAMS_CON_SEARCH_GEN_PND` |
| `TDC_HILTON_HONORS` | Tarjeta de Crédito HILTON HONORS INVEX | `https://sitios.invex.com/solicitud-digital/tramite/paso1/oGhHx7ozavyOwzF3_LDesg/mvBTmcsHopuvikzG7zqdew/GADS_HILGEN_CON_SEARCH_GEN_PND` |
| `TDC_VOYAGE` | Tarjeta de Crédito VOYAGE INVEX | `https://sitios.invex.com/solicitud-digital/tramite/paso1/Zwcf8cXHscGi7v66BDjsyg/mvBTmcsHopuvikzG7zqdew/GADS_VY_CON_SEARCH_VIAJES_PND` |

Catálogo en `invex.config.json` → `products` (por defecto: `defaultProduct`, Hilton).

## 1. Secuencia

| Momento | Llamadas al SDK (en orden; cada una espera su callback) |
|---|---|
| Paso 1, «Siguiente» con los datos de contacto | `unlink(PUSH)` solo si en este navegador se vinculó antes **otro** email → `link(email, Channel.PUSH)` → `assignOrUpdateValueToCustomerFields(perfil, paso 1)` → **`invex_otp_requested`** |
| «Enviar nuevamente el código» | **`invex_otp_requested`** (código nuevo; máx. 4 envíos) |
| OTP validado (paso 1 completo) | `assignOrUpdateValueToCustomerFields(paso 2)` |
| Paso 2 | `assignOrUpdateValueToCustomerFields(paso 3)` |
| Paso 3 **Aprobar** (preaprobación) | `assignOrUpdateValueToCustomerFields(paso 4, aceptada)` |
| Paso 4 | `assignOrUpdateValueToCustomerFields(Folio)` → **`invex_application_completed`** |
| **Abandono** (automático o desde el panel) | **`invex_application_abandoned`** (el perfil ya tiene `paso_actual_invex` = paso pendiente) |
| Paso 3 **Rechazar** | `assignOrUpdateValueToCustomerFields(paso 3, rechazada)` → **`invex_application_rejected`** → `assignOrUpdateValueToCustomerFields(step 3)` |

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
- **Resultado del paso 3:** la pantalla ofrece **Aprobar** y **Rechazar** (simulación; Enter = Aprobar).
- **Rechazo** (estado terminal): «Rechazar» **no** escribe `aceptada`. Después de
  `invex_application_rejected` la solicitud queda cerrada: no hay abandono (ni por inactividad ni por `pagehide`), ni
  pasos, ni «Marcar como completada»; la página limpia `sessionStorage`. «Reset sesión» abre una solicitud nueva.
  Límite de la demo: una `resume_url` enviada **antes** del rechazo sigue abriendo la solicitud (no hay backend que
  recuerde el rechazo).
- El bloque CURP pertenece al paso 1 pero es **local**.

## 2. Perfil CDP (campos que ya existen; no se crea ni se cambia ninguno)

| Campo | Tipo en consola | Contacto | OTP ok | Paso 2 | Paso 3 | Paso 4 | Rechazo |
|---|---|---|---|---|---|---|---|
| `name` | String | nombre completo | | | | |
| `email` | String | email (también External ID) | | | | |
| `Phone` | Number | 525512345678 | | | | |
| `Country_code` | Number | 52 | | | | |
| `producto_de_interes` | String | nombre de la tarjeta («Tarjeta de Crédito SAM'S CLUB INVEX») | | | | |
| `Origen` | String | `demo_invex_solicitud_tdc` | | | | |
| `nombre_invex` | String | primer nombre («María») | | | | |
| `email_invex` | String | email (destino del OTP) | | | | |
| `celular_invex` | String | `+525512345678` | | | | |
| `producto_interes_invex` | String | código de la tarjeta (`TDC_SAMS_CLUB`) | | | | |
| `pasos_totales_invex` | String | `"4"` | | | | |
| `paso_actual_invex` | String | `"1"` | `"2"` | `"3"` | `"4"` | `"4"` | `"3"` |
| `step` | Number | `1` | `2` | `3` | `4` | `4` | `3` |
| `step_name` | String | `Información personal` | `Domicilio` | `Validación crediticia` | `Confirmación` | `Confirmación` | `Validación crediticia` |
| `estatus_solicitud_invex` | String | `en proceso` | `en proceso` | `en proceso` | `aceptada` | `aceptada` | `rechazada` |
| `Folio` | Number | | | | | `482913` | |

- `paso_actual_invex`, `step` y `step_name` son el paso **pendiente** (donde está ahora la clienta): los mismos
  valores que `step` / `step_name` del evento de abandono. Se actualizan en cada avance, sin eventos.
- `step` / `step_name` van en su **propia** escritura, justo después de la del estado (en el paso 4, después del
  evento). Si la consola las rechaza, el error queda en el panel de debug pero no frena el perfil ni los eventos.
- `estatus_solicitud_invex` usa los valores de su descripción en la consola (`en proceso`, `aceptada`, `rechazada`).
  `rechazada` solo aparece si se pulsa «Rechazar» en el paso 3.
- Las filas sin valor en «Rechazo» no cambian: el perfil conserva lo que tenía con el paso 3 pendiente.
- `Folio` no se borra al empezar otra solicitud con el mismo email: los journeys no deben decidir por `Folio`, sino
  por el evento `invex_application_completed`.

## 3. Eventos (esquemas para «Event types» en la consola)

Retención sugerida: 30 días. Todos los campos se envían siempre: se pueden marcar como *Required*.

**`invex_otp_requested`** (journey OTP)

| Field | Type |
|---|---|
| `application_id` | Text |
| `otp_code` | Text |

`{"application_id":"6f1c2a9e-4b7d-4c1e-9a3f-2d5b8e7c1a04","otp_code":"908172"}`

**`invex_application_abandoned`** (journey de recuperación)

| Field | Type |
|---|---|
| `step` | Number |
| `step_name` | Text |
| `product_url` | Text |
| `resume_url` | Text (opcional) |

```json
{
  "step": 2,
  "step_name": "Domicilio",
  "product_url": "https://sitios.invex.com/solicitud-digital/tramite/paso1/vO3yblub60NTgJnsXpVYtg/mvBTmcsHopuvikzG7zqdew/GADS_SAMS_CON_SEARCH_GEN_PND",
  "resume_url": "https://mjrivera682.github.io/static-web-page/demos/invex-solicitud-tdc/?r=…"
}
```

`step` y `step_name` son el paso **donde se quedó** (pendiente). `resume_url` lleva de vuelta a ese paso en la demo;
si el esquema no lo incluye, la consola lo descarta y los mensajes usan solo `product_url`.

**`invex_application_completed`** (journey de cliente que finaliza)

| Field | Type |
|---|---|
| `step` | Number |
| `step_name` | Text |
| `product_url` | Text |

`{"step":4,"step_name":"Confirmación","product_url":"https://sitios.invex.com/…/GADS_HILGEN_CON_SEARCH_GEN_PND"}`

**`invex_application_rejected`** (salida del journey de abandono · journey opcional de cliente rechazado)

| Field | Type |
|---|---|
| `step` | Number |
| `step_name` | Text |
| `product_url` | Text |

`{"step":3,"step_name":"Validación crediticia","product_url":"https://sitios.invex.com/…/GADS_HILGEN_CON_SEARCH_GEN_PND"}`

Mismo esquema que `invex_application_completed`. **Prohibido** en este evento, en el CDP y en la URL: motivos del
rechazo, puntuaciones, datos de buró, CURP, RFC y firma (hay una prueba que lo verifica). Sin `resume_url`: la
solicitud está cerrada.

| `step` | `step_name` | Abandono posible |
|---|---|---|
| 2 | Domicilio | sí (paso 1 completo) |
| 3 | Validación crediticia | sí |
| 4 | Confirmación | sí (pendiente) · también en `invex_application_completed` |

`step_name` es el nombre que el cliente ve en el stepper: las plantillas y el agente de voz lo usan tal cual. El
nombre de la tarjeta está en el perfil (`producto_de_interes`), su código en `producto_interes_invex` y el folio en `Folio`.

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
