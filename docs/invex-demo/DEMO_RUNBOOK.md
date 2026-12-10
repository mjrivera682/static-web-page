# INVEX · Runbook de la demo con la dirección

URL: https://mjrivera682.github.io/static-web-page/demos/invex-solicitud-tdc/
Presentador: añadir `?presenter=1` (o `Ctrl+Shift+P`). Ensayo sin envíos: `?mode=dry-run&presenter=1`.

## 1. Antes de la sesión (día previo)

1. Los tres journeys activos según `JOURNEY_SPEC.md` (OTP por email, abandono con esperas cortas, finaliza).
2. Plantilla de WhatsApp aprobada y agente de voz con `nombre_invex`, `producto_de_interes` (perfil) y `step_name`, `product_url`, `resume_url` (evento).
3. Ensayo completo en `?mode=dry-run&presenter=1`: recorrido 1→4, abandono tras el paso 1 y apertura de la
   `resume_url` («Copiar resume_url» en el panel; añadir `&mode=dry-run` para seguir en simulación).
4. Ensayo real con un correo y un celular internos: abandono tras el paso 1 → verificar email, WhatsApp, llamada y
   push; abrir el enlace del WhatsApp en el celular → aterriza en Domicilio.
5. Navegador de la sesión: Chrome o Edge de escritorio, ventana normal (no incógnito), notificaciones permitidas
   para `mjrivera682.github.io`. Si hubo pruebas previas: panel → «Reset sesión».

## 2. Guion (≈10 min)

| # | Quién | Qué | Qué se ve |
|---|---|---|---|
| 1 | Presentador | Abre la URL con `?presenter=1` y explica el contexto | Micrositio HILTON HONORS INVEX, banner «Entorno de demostración» |
| 2 | Directora | «Iniciar demo INVEX» → **Permitir** notificaciones | Paso 1 activo |
| 3 | Directora | Nombre, apellidos, **su celular y su correo** (dos veces), acepta aviso y autorización de contacto | «Correo verificado…» en verde |
| 4 | Directora | «Siguiente» → le llega el **código por email** (journey OTP) y lo introduce | Bloque CURP. En el panel: `identify → setFields → invex_otp_requested → setFields (paso 2)`. Si el email tarda, el código también está en el panel |
| 5 | Presentador | Explica: «ya está en la CDP; ahora se va» → **«Simular abandono ahora»** (o dejar la página 90 s sin tocar, o cerrarla) | Panel: «Abandono enviado: quedó en el paso 2 (Domicilio)» |
| 6 | — | Esperar las etapas del journey | Email (≈1 min) → WhatsApp → llamada de voz IA («te quedaste en domicilio») → push |
| 7 | Directora | Abre «Continuar mi solicitud» del WhatsApp en su celular | «Hola {nombre}, retomemos donde te quedaste», paso 1 en ✓, pide opt-in y confirmar correo, aterriza en **Domicilio** |
| 8 | Directora | Termina los pasos 2 y 3 (CP del catálogo, p. ej. 06700) y firma | «Preaprobada» → folio `INVX-DEMO-…` → `invex_application_completed` (sale del journey de abandono y entra al de finalización) |

Punto de conversación: el consentimiento de contacto se pidió en el **paso 1** (en el formulario real está en el
paso 3) porque sin él no hay base legal para contactar a quien abandona.

Abandono automático: tras el paso 1, la página envía el abandono sola si pasan 90 s sin actividad o si se cierra /
se sale con «atrás» (una vez por paso; la cuenta atrás se ve en el panel). Durante la explicación, mover el ratón o
hacer scroll basta para que no salte antes de tiempo.

### Guion alternativo: rechazo crediticio

Para mostrar que la solicitud rechazada sale del journey de recuperación (y, si está configurado, entra al de
cliente rechazado):

| # | Quién | Qué | Qué se ve |
|---|---|---|---|
| 1 | — | Igual que los pasos 1–7 del guion principal | Paso 3 (Validación crediticia) pendiente |
| 2 | Presentador | Panel → **«Simular rechazo crediticio»** (solo se habilita con el paso 3 pendiente) | Botón en ciruela: «La próxima validación saldrá rechazada» |
| 3 | Directora | Firma, acepta las casillas y pulsa «Siguiente» | Mismo spinner → «Gracias por tu solicitud», paso 3 con ✕, sin folio. Panel: `setFields → invex_application_rejected → setFields` |
| 4 | Presentador | Explica: «la solicitud está cerrada: aunque se vaya, no recibe recuperación» | El abandono automático queda inactivo; «Simular abandono» y «Marcar como completada» deshabilitados |
| 5 | — | (Opcional) Esperar el journey 4 | Mensaje neutro de cliente rechazado |

- Para desarmar el rechazo antes de enviar el paso 3, pulsar el botón otra vez.
- Resultado simulado: no se consulta ningún buró y no se envían motivos.
- Al terminar, «Reset sesión» abre una solicitud nueva.
- Límite: si ya se le envió una `resume_url` por un abandono anterior, ese enlace todavía abre la solicitud.

## 3. Plan B

**El correo corporativo bloquea el email** (ya pasó): usar un correo personal de la directora o uno de demostración
del equipo y mostrar el email en la pantalla del presentador; WhatsApp y voz no dependen del correo.

**iPhone / Safari**: Web Push solo funciona si el sitio está instalado como app (PWA), así que el opt-in y `link()`
fallan en el celular. La página ofrece «Continuar en modo visual»: la directora termina el recorrido sin envíos y el
presentador pulsa **«Marcar como completada»** en su panel (en el escritorio donde ella hizo el paso 1) para enviar
`invex_application_completed` y cerrar el journey.

**Notificaciones bloqueadas en el navegador**: la pantalla de inicio muestra cómo restablecerlas; o seguir en modo
visual y lanzar el abandono desde otra sesión ya identificada.

**Sin conexión o error de envío**: la UI no avanza y muestra el error; reintentar el botón (mismo `eventId`). Para
mostrar la experiencia sin envíos, `?mode=dry-run`.

## 4. Después

Panel → «Reset sesión» (unlink, limpia `sessionStorage`, nueva sesión). Los datos introducidos quedan en el proyecto de
demostración de indigitall; purgarlos si se usaron datos reales.
