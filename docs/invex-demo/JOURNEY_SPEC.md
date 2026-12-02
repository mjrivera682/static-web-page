# INVEX · Customer Journey de recuperación (configuración en consola, EU1)

Lo que hay que configurar en indigitall para la demo. El repositorio no crea journeys, plantillas ni agentes.

## 1. Disparador

- **Entrada:** evento `invex_application_abandoned`.
- **Filtro:** campo de contacto `Origen = demo_invex_solicitud_tdc` (perfil CDP).
- **Reentrada:** permitir reentrada por cliente (en la demo se repite) con un límite de frecuencia razonable; para
  ensayos, sin límite o 1 por 5 minutos.
- **Salida:** si llega `invex_application_completed` para el mismo cliente, salir del journey (condición de salida o
  rama "¿completó?" antes de cada canal).

Variables:
- **Del perfil (CDP):** `nombre_invex`, `celular_invex`, `email_invex`, `producto_interes_invex`, `paso_actual_invex`,
  `pasos_totales_invex`, `estatus_solicitud_invex`, `Origen`.
- **Del evento:** `step`, `step_name`, `next_step_name`, `resume_url`, `session_id`.

Antes de cada canal, la rama "¿completó?" puede mirar `estatus_solicitud_invex = completada` en el perfil (además
de la condición de salida por `invex_application_completed`).

## 2. Flujo

```
invex_application_abandoned (perfil Origen = demo_invex_solicitud_tdc)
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

**Email** — asunto «{nombre_invex}, tu {producto_interes_invex} te espera». Botón «Continuar mi solicitud» →
`{resume_url}&utm_source=indigitall&utm_medium=email&utm_campaign=invex_recovery`.
Plan B si el dominio corporativo bloquea: ver `DEMO_RUNBOOK.md`.

**WhatsApp** (plantilla de utilidad/marketing aprobada):
- Variables: `nombre_invex` y `producto_interes_invex` (perfil); `next_step_name` y `resume_url` (evento).
- Texto orientativo: «Hola {{nombre_invex}}, tu solicitud de {{producto_interes_invex}} quedó en {{next_step_name}}. Puedes retomarla
  donde la dejaste.»
- Botones: **«Continuar mi solicitud»** (URL dinámica: `{resume_url}&utm_source=indigitall&utm_medium=whatsapp&utm_campaign=invex_recovery`)
  y **«Hablar con un asesor»**.
- `next_step_name` llega como código (`domicilio`, `validacion_crediticia`, `confirmacion`): mapearlo a texto en la
  plantilla o usar una variable de texto por paso si la consola lo permite.

**Llamada de voz IA** — variables `nombre_invex`, `producto_interes_invex`, `paso_actual_invex` (perfil), `next_step_name` y `resume_url` (evento). El resultado puede guardarse en `resultado_llamada_ia_invex`. El agente menciona el paso
pendiente («te quedaste en datos de domicilio») y ofrece reenviar el enlace por WhatsApp. El nombre del producto llega
completo («Tarjeta de Crédito HILTON HONORS INVEX»): revisar pronunciación (pendiente aparte).

**Push** — título «{nombre_invex}, retoma tu solicitud», URL `{resume_url}&utm_source=indigitall&utm_medium=push&utm_campaign=invex_recovery`.
Solo llega al navegador donde se aceptaron notificaciones.

## 4. URL por paso

`resume_url` ya lleva el paso pendiente dentro del token (`p`), así que **cada abandono trae su propio enlace**: el
mismo campo sirve para todos los pasos. El journey solo añade los `utm_*` del canal.

## 5. Estado en el perfil

La web escribe en el CDP el estado de la solicitud en cada paso (`paso_actual_invex`, `estatus_solicitud_invex`,
`Folio`, ver `EVENTS_CONTRACT.md` §2): sirve para segmentar (p. ej. abandonadas en Domicilio:
`estatus_solicitud_invex = abandonada` y `paso_actual_invex = 2`) y para las ramas del journey. La URL de retoma no
tiene campo en el perfil: llega solo en el evento de abandono.
