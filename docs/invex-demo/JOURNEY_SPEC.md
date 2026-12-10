# INVEX · Customer Journeys (configuración en consola, EU1)

Tres journeys, un evento cada uno. Los pasos intermedios solo actualizan el CDP. El repositorio no crea journeys,
plantillas ni agentes: esto es lo que hay que configurar. Datos de cada evento y del perfil: `EVENTS_CONTRACT.md`.

Variables del **perfil**: `nombre_invex`, `email_invex`, `celular_invex`, `producto_de_interes` (nombre de la tarjeta, para textos), `producto_interes_invex` (código, para condiciones),
`paso_actual_invex`, `step`, `step_name` (paso actual), `pasos_totales_invex`, `estatus_solicitud_invex`, `Folio`, `Origen`.

## 1. OTP por email

> De cara al cliente: en producción es una **conexión API** (el banco envía el código desde su sistema). En la demo lo
> simulamos con un journey para que el código llegue de verdad al correo.

- **Entrada:** evento `invex_otp_requested`. Reentrada **sin límite** (cada reenvío del código es una entrada nueva).
- **Flujo:** Email inmediato, sin esperas.
- **Email** (a `email_invex`):
  - Asunto: «{nombre_invex}, tu código de verificación INVEX»
  - Cuerpo: «Tu código para continuar tu solicitud de {producto_de_interes} es **{otp_code}**. Vence en 10 minutos.
    Si no fuiste tú, ignora este correo.»
- Plan B si el correo tarda o cae en spam: el código también se ve en el panel del presentador.

## 2. Cliente que abandona (recuperación)

- **Entrada:** evento `invex_application_abandoned`. Filtro opcional: `Origen = demo_invex_solicitud_tdc` (perfil).
- **Reentrada:** permitida (en la demo se repite); para ensayos, sin límite o 1 cada 5 minutos.
- **Salida (dos condiciones):** si llega `invex_application_completed` **o** `invex_application_rejected` (solicitud
  rechazada en la validación crediticia: ya no tiene sentido invitarla a continuar).
- Variables del evento: `step`, `step_name` (paso donde se quedó), `product_url` (página de la tarjeta elegida) y,
  si está en el esquema, `resume_url` (vuelve al paso pendiente de la demo).

```
invex_application_abandoned
  → Email
  → Espera → ¿finalizó? sí → fin
  → WhatsApp (plantilla con botón)
  → Espera → ¿finalizó? sí → fin
  → Llamada de voz IA
  → Espera → ¿finalizó? sí → fin
  → Push
```

| Espera | Demo | Producción (orientativo) |
|---|---|---|
| Email → WhatsApp | 1 min | 2–4 h |
| WhatsApp → Voz | 2 min | 24 h |
| Voz → Push | 1 min | 48 h |

**Email** — Asunto «{nombre_invex}, tu {producto_de_interes} te espera». Cuerpo: «Te quedaste en {step_name}.
Guardamos tus datos: termínala en un par de minutos.» Botón «Continuar mi solicitud» → `{resume_url}` (o
`{product_url}`); enlace secundario «Ver la tarjeta» → `{product_url}`.

**WhatsApp** (plantilla aprobada por Meta; pedirla con tiempo):
«Hola {{nombre_invex}}, tu solicitud de {{producto_de_interes}} quedó en {{step_name}}. Retómala donde la dejaste,
ya guardamos tus datos.» Botones: **Continuar mi solicitud** (URL `{{resume_url}}` o `{{product_url}}`) y **Hablar
con un asesor**.

**Llamada de voz IA** — «Hola {nombre_invex}, te llamo de INVEX. Vimos que tu solicitud de
{producto_de_interes} se quedó en {step_name}. ¿Te reenvío el enlace por WhatsApp para que la termines en dos
minutos?». El resultado puede guardarse en `resultado_llamada_ia_invex`.

**Push** — Título «{nombre_invex}, retoma tu solicitud», texto «Te falta {step_name}», URL `{resume_url}` (o
`{product_url}`). Solo llega al navegador donde se aceptaron notificaciones.

UTM opcional por canal: añadir `&utm_source=indigitall&utm_medium=<email|whatsapp|voz|push>&utm_campaign=invex_recovery`
a `resume_url`.

## 3. Cliente que finaliza

- **Entrada:** evento `invex_application_completed` (sin condiciones: solo se envía al terminar).
- **Flujo:** WhatsApp (o email) de bienvenida inmediato.
- **WhatsApp / Email:** «¡Felicidades {nombre_invex}! Tu {producto_de_interes} está preaprobada. Tu folio es
  {Folio}. Un asesor te contactará para concluir la contratación.» Botón **Conoce tu tarjeta** → `{product_url}`.
- Variables: `nombre_invex`, `producto_de_interes`, `Folio` (perfil; en pantalla `INVX-DEMO-{Folio}`) y
  `product_url` (evento).
- Este mismo evento es la salida del journey 2.

## 4. Cliente rechazado (opcional · configuración propuesta)

> Propuesta para la demo; no está configurado en la consola. Sin este journey, el evento igual cumple su función
> principal: sacar al cliente del journey 2.

- **Entrada:** evento `invex_application_rejected` (solo se envía cuando el presentador simula el rechazo del paso 3).
- **Flujo:** un solo mensaje, por email o WhatsApp, unos minutos después. Sin push ni voz.
- **Mensaje (neutro, sin motivos):** «Hola {nombre_invex}, gracias por tu interés en la {producto_de_interes}. Por
  ahora no podemos aprobarla. Un asesor puede orientarte sobre otras opciones.» Botón opcional **Conoce otras
  tarjetas** → `https://www.invex.com` o `{product_url}`.
- **Nunca** en el mensaje: motivos, puntuaciones ni datos de buró (la demo no los tiene ni los envía).
- Variables: `nombre_invex`, `producto_de_interes` (perfil) y `product_url` (evento).
