# INVEX · Customer Journeys (configuración en consola, EU1)

Tres journeys. El repositorio no crea journeys, plantillas ni agentes: esto es lo que hay que configurar.
Datos de cada evento y del perfil: `EVENTS_CONTRACT.md`.

Variables del **perfil** (las tres): `nombre_invex`, `email_invex`, `celular_invex`, `producto_interes_invex`,
`paso_actual_invex`, `pasos_totales_invex`, `estatus_solicitud_invex`, `Folio`, `Origen`.

## 1. OTP por email

> De cara al cliente: en producción es una **conexión API** (el banco envía el código desde su sistema). En la demo lo
> simulamos con un journey para que el código llegue de verdad al correo.

- **Entrada:** evento `invex_otp_requested`. Reentrada **sin límite** (cada reenvío del código es una entrada nueva).
- **Flujo:** Email inmediato, sin esperas.
- **Email** (a `email_invex`):
  - Asunto: «{nombre_invex}, tu código de verificación INVEX»
  - Cuerpo: «Tu código para continuar tu solicitud de {producto_interes_invex} es **{otp_code}**. Vence en 10 minutos.
    Si no fuiste tú, ignora este correo.»
- Variables: `otp_code` (evento), `nombre_invex`, `producto_interes_invex` (perfil).
- Plan B si el correo tarda o cae en spam: el código también se ve en el panel del presentador.

## 2. Cliente que abandona (recuperación)

- **Entrada:** evento `invex_application_abandoned`. Filtro opcional: `Origen = demo_invex_solicitud_tdc` (perfil).
- **Reentrada:** permitida (en la demo se repite); para ensayos, sin límite o 1 cada 5 minutos.
- **Salida:** si llega `invex_step_completed` con `step = 4` (terminó la solicitud).
- Variables del evento: `step_name`, `next_step_name`, `resume_url`, `product_name`, `product_url`.
- Dos enlaces en cada mensaje: **Continuar mi solicitud** → `resume_url` (retoma en la demo) y **Ver la tarjeta** →
  `product_url` (página real del producto en sitios.invex.com, según la tarjeta que eligió).

```
invex_application_abandoned
  → Email
  → Espera → ¿finalizó? sí → fin
  → WhatsApp (plantilla con botones)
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

**Email** — Asunto «{nombre_invex}, tu {producto_interes_invex} te espera». Cuerpo: «Te quedaste en
{next_step_name}. Guardamos tus datos: retómala en un par de minutos.» Botón «Continuar mi solicitud» →
`{resume_url}&utm_source=indigitall&utm_medium=email&utm_campaign=invex_recovery`.

**WhatsApp** (plantilla aprobada por Meta; pedirla con tiempo):
«Hola {{nombre_invex}}, tu solicitud de {{producto_interes_invex}} quedó en {{next_step_name}}. Retómala donde la
dejaste, ya guardamos tus datos.» Botones: **Continuar mi solicitud** (URL `{{resume_url}}&utm_source=indigitall&utm_medium=whatsapp&utm_campaign=invex_recovery`)
y **Ver la tarjeta** (URL `{{product_url}}`). Si la plantilla admite un tercer botón: **Hablar con un asesor**.

**Llamada de voz IA** — «Hola {nombre_invex}, te llamo de INVEX. Vimos que tu solicitud de
{producto_interes_invex} se quedó en {next_step_name}. ¿Te reenvío el enlace por WhatsApp para que la termines en dos
minutos?». El resultado puede guardarse en `resultado_llamada_ia_invex`. `next_step_name` ya llega legible
(«Domicilio», «Validación crediticia», «Confirmación»).

**Push** — Título «{nombre_invex}, retoma tu solicitud», texto «Te falta {next_step_name}», URL
`{resume_url}&utm_source=indigitall&utm_medium=push&utm_campaign=invex_recovery`. Solo llega al navegador donde se
aceptaron notificaciones.

Cada abandono trae su propio enlace: `resume_url` lleva el paso pendiente dentro del token; el journey solo añade los
`utm_*` del canal.

## 3. Cliente que finaliza

- **Entrada:** evento `invex_step_completed` con condición `step = 4`.
- **Flujo:** WhatsApp (o email) de bienvenida inmediato.
- **WhatsApp / Email:** «¡Felicidades {nombre_invex}! Tu {producto_interes_invex} está preaprobada. Tu folio es
  {Folio}. Un asesor te contactará para concluir la contratación.»
- Variables: `nombre_invex`, `producto_interes_invex`, `Folio` (perfil; en pantalla se muestra como `INVX-DEMO-{Folio}`)
  y `product_url` (evento) para el botón **Conoce tu tarjeta**.
- Este mismo evento es la salida del journey 2.
