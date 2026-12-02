# INVEX · Customer Journey de recuperación (configuración en consola, EU1)

Lo que hay que configurar en indigitall para la demo. El repositorio no crea journeys, plantillas ni agentes.

## 1. Disparador

- **Entrada:** evento `invex_application_abandoned`.
- **Filtro:** `Origen = demo_invex_solicitud_tdc` (en el evento; también está en el perfil CDP).
- **Reentrada:** permitir reentrada por cliente (en la demo se repite) con un límite de frecuencia razonable; para
  ensayos, sin límite o 1 por 5 minutos.
- **Salida:** si llega `invex_application_completed` para el mismo cliente, salir del journey (condición de salida o
  rama "¿completó?" antes de cada canal).

Variables disponibles del evento: `name`, `phone`, `product`, `session_id`, `step`, `step_name`, `next_step_name`,
`resume_url`, `Origen`.

## 2. Flujo

```
invex_application_abandoned (Origen = demo_invex_solicitud_tdc)
  → Email
  → Espera
  → ¿invex_application_completed? sí → fin
  → WhatsApp (plantilla con botones)
  → Espera
  → ¿completó? sí → fin
  → Llamada de voz IA
  → Espera
  → ¿completó? sí → fin
  → Push
```

| Espera | Demo | Producción (orientativo) |
|---|---|---|
| Email → WhatsApp | 1 min | 2–4 h |
| WhatsApp → Voz | 2 min | 24 h |
| Voz → Push | 1 min | 48 h |

## 3. Canales

**Email** — asunto «{name}, tu {product} te espera». Botón «Continuar mi solicitud» →
`{resume_url}&utm_source=indigitall&utm_medium=email&utm_campaign=invex_recovery`.
Plan B si el dominio corporativo bloquea: ver `DEMO_RUNBOOK.md`.

**WhatsApp** (plantilla de utilidad/marketing aprobada):
- Variables: `name`, `product`, `next_step_name`, `resume_url`.
- Texto orientativo: «Hola {{name}}, tu solicitud de {{product}} quedó en {{next_step_name}}. Puedes retomarla
  donde la dejaste.»
- Botones: **«Continuar mi solicitud»** (URL dinámica: `{resume_url}&utm_source=indigitall&utm_medium=whatsapp&utm_campaign=invex_recovery`)
  y **«Hablar con un asesor»**.
- `next_step_name` llega como código (`domicilio`, `validacion_crediticia`, `confirmacion`): mapearlo a texto en la
  plantilla o usar una variable de texto por paso si la consola lo permite.

**Llamada de voz IA** — variables `name`, `product`, `next_step_name`, `resume_url`. El agente menciona el paso
pendiente («te quedaste en datos de domicilio») y ofrece reenviar el enlace por WhatsApp. El nombre del producto llega
completo («Tarjeta de Crédito HILTON HONORS INVEX»): revisar pronunciación (pendiente aparte).

**Push** — título «{name}, retoma tu solicitud», URL `{resume_url}&utm_source=indigitall&utm_medium=push&utm_campaign=invex_recovery`.
Solo llega al navegador donde se aceptaron notificaciones.

## 4. URL por paso

`resume_url` ya lleva el paso pendiente dentro del token (`p`), así que **cada abandono trae su propio enlace**: el
mismo campo sirve para todos los pasos. El journey solo añade los `utm_*` del canal.

## 5. Atributos de paso (opcional)

Para segmentar por `ultimo_paso` / `estado_solicitud` o usar `url_retoma` desde el perfil, crear en la consola
`ultimo_paso` (Number), `estado_solicitud` (String) y `url_retoma` (String) y activar `cdp.stepFields: true` en
`demos/invex-solicitud-tdc/invex.config.json`. Mientras tanto, todo viaja en el evento.
