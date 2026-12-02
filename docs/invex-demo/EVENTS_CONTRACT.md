# INVEX · Contrato de eventos y atributos (implementado)

Demo: `demos/invex-solicitud-tdc/` · SDK Web 4.18.1 · proyecto EU1 (mismo App Key que `cdp-lead-capture`).
Los ejemplos de esta página son **salidas reales del simulador** (`sdk-simulator.js`) ejecutando `js/step-flow.js`
con una persona ficticia. `eventId` es un UUID por envío.

## 1. Secuencia

| Momento | Llamadas al SDK (en orden; cada una espera su callback) |
|---|---|
| Paso 1, al validar el OTP | `unlink(PUSH)` solo si en este navegador se vinculó antes **otro** email → `link(email, Channel.PUSH)` → `assignOrUpdateValueToCustomerFields({...})` → `sendCustomerCustomEvent("invex_step_completed", data, eventId, eventAt)` |
| Paso 2 | (`assignOrUpdateValueToCustomerFields` de paso si `cdp.stepFields`) → `invex_step_completed` |
| Paso 3 | (ídem) → `invex_step_completed` |
| Paso 4 | (ídem) → `invex_application_completed` |
| Panel: «Simular abandono ahora» | (ídem con `estado_solicitud: "abandonada"`) → `invex_application_abandoned` con el **último paso completado** |
| Panel: «Marcar como completada» | → `invex_application_completed` (caso iPhone) |

- Si una llamada falla o no responde en `flow.operationTimeoutMs` (10 s), no se ejecuta la siguiente y la UI no avanza
  ni muestra éxito. Reintentar el mismo envío reutiliza el mismo `eventId`.
- Retoma en el mismo navegador o en otro dispositivo: antes del siguiente evento se vuelve a ejecutar `link(email, PUSH)`.
- El abandono no se envía sin identidad (paso 1 completo) ni después de completar la solicitud.
- El bloque CURP pertenece al paso 1 pero es **local**: el evento del paso 1 sale al validar el OTP (es lo que permite
  recuperar a quien abandona justo después de dar sus datos de contacto).

## 2. Atributos CDP (existentes)

Escritos una vez, en el paso 1:

```json
{
  "name": "María Pérez López",
  "email": "maria.demo@example.com",
  "Phone": 525512345678,
  "Country_code": 52,
  "producto_de_interes": "Tarjeta de Crédito HILTON HONORS INVEX",
  "Origen": "demo_invex_solicitud_tdc"
}
```

`email` es también el External ID (sin prefijo). `Phone` y `Country_code` son Number.

### Atributos de paso (`cdp.stepFields`, desactivado por defecto)

Solo con `"cdp": { "stepFields": true }` en `invex.config.json` **y** después de crearlos en la consola:

| Atributo | Tipo | Valores |
|---|---|---|
| `ultimo_paso` | Number | 1 · 2 · 3 · 4 |
| `estado_solicitud` | String | `en_curso` · `abandonada` · `completada` |
| `url_retoma` | String | `resume_url` del paso pendiente |

Ejemplo real (paso 1 con `stepFields: true`): los seis atributos anteriores + `"ultimo_paso": 1, "estado_solicitud":
"en_curso", "url_retoma": "https://mjrivera682.github.io/static-web-page/demos/invex-solicitud-tdc/?r=eyJ2IjoxLCJz…"`.

## 3. Datos del evento (todos los eventos)

Ejemplo real — `invex_application_abandoned` tras completar el paso 1:

```json
{
  "name": "María Pérez López",
  "phone": "+525512345678",
  "product": "Tarjeta de Crédito HILTON HONORS INVEX",
  "session_id": "6f1c2a9e-4b7d-4c1e-9a3f-2d5b8e7c1a04",
  "step": 1,
  "step_name": "informacion_personal",
  "next_step_name": "domicilio",
  "resume_url": "https://mjrivera682.github.io/static-web-page/demos/invex-solicitud-tdc/?r=eyJ2IjoxLCJzIjoiNmYxYzJhOWUtNGI3ZC00YzFlLTlhM2YtMmQ1YjhlN2MxYTA0IiwicCI6MiwibiI6Ik1hcsOtYSJ9",
  "Origen": "demo_invex_solicitud_tdc"
}
```

| `step` | `step_name` | `next_step_name` | Retoma (`p` del token) |
|---|---|---|---|
| 1 | `informacion_personal` | `domicilio` | 2 |
| 2 | `domicilio` | `validacion_crediticia` | 3 |
| 3 | `validacion_crediticia` | `confirmacion` | 4 |
| 4 (`invex_application_completed`) | `confirmacion` | `null` | 4 |

`step` es siempre el **último paso completado**. `phone` es String E.164 con `+`.

**Nunca** viajan (ni en eventos, ni en el CDP, ni en la URL): CURP, RFC, homoclave, sexo, nacionalidad, lugar de
nacimiento, estado civil, ocupación, teléfono de casa, domicilio, firma ni OTP. Hay una prueba que lo verifica
(`tests/unit/invex-step-flow.test.mjs`).

## 4. URL de retoma

`resume_url = <página>?r=<token>`, con `token = base64url({"v":1,"s":"<session_id>","p":<paso pendiente>,"n":"<primer nombre>"})`.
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
