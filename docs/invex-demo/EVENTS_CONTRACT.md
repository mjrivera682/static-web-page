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
| Paso 4 | `assignOrUpdateValueToCustomerFields(estado + Folio)` → `invex_application_completed` |
| Panel: «Simular abandono ahora» | `assignOrUpdateValueToCustomerFields(estatus abandonada)` → `invex_application_abandoned` |
| Panel: «Marcar como completada» | igual que el paso 4 (caso iPhone) |

- Si una llamada falla o no responde en `flow.operationTimeoutMs` (10 s), no se ejecuta la siguiente y la UI no avanza
  ni muestra éxito. Reintentar el mismo envío reutiliza el mismo `eventId`.
- Retoma en el mismo navegador o en otro dispositivo: antes de la siguiente escritura se vuelve a ejecutar `link(email, PUSH)`.
- El abandono no se envía sin identidad (paso 1 completo) ni después de completar la solicitud.
- El bloque CURP pertenece al paso 1 pero es **local**.

## 2. Campos CDP (todos existen ya en el proyecto; no se crea ninguno)

| Campo | Tipo esperado | Paso 1 | Paso 2 | Paso 3 | Paso 4 | Abandono |
|---|---|---|---|---|---|---|
| `name` | Text | nombre completo | | | | |
| `email` | Text | email (también External ID) | | | | |
| `Phone` | Number | 525512345678 | | | | |
| `Country_code` | Number | 52 | | | | |
| `producto_de_interes` | Text | producto | | | | |
| `Origen` | Text | `demo_invex_solicitud_tdc` | | | | |
| `nombre_invex` | Text | primer nombre («María») | | | | |
| `email_invex` | Text | email | | | | |
| `celular_invex` | Text | `+525512345678` (E.164) | | | | |
| `producto_interes_invex` | Text | producto | | | | |
| `pasos_totales_invex` | Number | 4 | | | | |
| `paso_actual_invex` | Number | 2 | 3 | 4 | 4 | (sin cambio) 2–4 |
| `estatus_solicitud_invex` | Text | `en_curso` | `en_curso` | `preaprobada` | `completada` | `abandonada` |
| `Folio` | Text | | | | `INVX-DEMO-042317` | |

- `paso_actual_invex` es el paso **en el que está** el cliente (el pendiente): tras el paso 1 vale 2 (Domicilio).
- Si algún campo tiene otro tipo en la consola, cámbialo al de esta tabla (`Phone`/`Country_code`/`paso_*` Number).
- La web **no** escribe `elegible_garantizada_invex`, `motivo_rechazo_categoria_invex` ni `resultado_llamada_ia_invex`
  (quedan para el journey / agente de voz), ni `Telefono` ni `First-Name`.

## 3. Eventos (esquemas para «Event types» en la consola)

Retención sugerida: 30 días. Todos los campos se envían siempre: se pueden marcar como *Required*.

**`invex_step_completed`** — Name: `INVEX paso completado`

| Field | Type | Required |
|---|---|---|
| `session_id` | Text | ✓ |
| `step` | Number | ✓ |
| `step_name` | Text | ✓ |

Ejemplo: `{"session_id":"6f1c2a9e-4b7d-4c1e-9a3f-2d5b8e7c1a04","step":1,"step_name":"informacion_personal"}`

**`invex_application_abandoned`** — Name: `INVEX solicitud abandonada` (dispara el journey)

| Field | Type | Required |
|---|---|---|
| `session_id` | Text | ✓ |
| `step` | Number | ✓ |
| `step_name` | Text | ✓ |
| `next_step_name` | Text | ✓ |
| `resume_url` | Text | ✓ |

Ejemplo (tras el paso 1):

```json
{
  "session_id": "6f1c2a9e-4b7d-4c1e-9a3f-2d5b8e7c1a04",
  "step": 1,
  "step_name": "informacion_personal",
  "next_step_name": "domicilio",
  "resume_url": "https://mjrivera682.github.io/static-web-page/demos/invex-solicitud-tdc/?r=eyJ2IjoxLCJzIjoiNmYxYzJhOWUtNGI3ZC00YzFlLTlhM2YtMmQ1YjhlN2MxYTA0IiwicCI6MiwibiI6Ik1hcsOtYSJ9"
}
```

**`invex_application_completed`** — Name: `INVEX solicitud completada` (salida del journey)

| Field | Type | Required |
|---|---|---|
| `session_id` | Text | ✓ |
| `folio` | Text | ✓ |

Ejemplo: `{"session_id":"6f1c2a9e-4b7d-4c1e-9a3f-2d5b8e7c1a04","folio":"INVX-DEMO-042317"}`

| `step` | `step_name` | `next_step_name` (abandono) | Retoma (`p` del token) |
|---|---|---|---|
| 1 | `informacion_personal` | `domicilio` | 2 |
| 2 | `domicilio` | `validacion_crediticia` | 3 |
| 3 | `validacion_crediticia` | `confirmacion` | 4 |

`step` es siempre el **último paso completado**. Nombre, teléfono, producto y Origen ya no viajan en los eventos:
el journey los toma del perfil (`nombre_invex`, `celular_invex`, `producto_interes_invex`, `Origen`).

**Nunca** viajan (ni en eventos, ni en el CDP, ni en la URL): CURP, RFC, homoclave, sexo, nacionalidad, lugar de
nacimiento, estado civil, ocupación, teléfono de casa, domicilio, firma ni OTP. Hay una prueba que lo verifica
(`tests/unit/invex-step-flow.test.mjs`).

## 4. URL de retoma

`resume_url = <página>?r=<token>` (solo en `invex_application_abandoned`; el copiado del panel usa el mismo formato), con `token = base64url({"v":1,"s":"<session_id>","p":<paso pendiente>,"n":"<primer nombre>"})`.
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
