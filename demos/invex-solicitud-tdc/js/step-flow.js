// Per-step reporting to indigitall for the INVEX application. Same guarantees as the
// shared runLeadFlow (each call waits for its callback, a failure stops the chain, no
// success without confirmation) but multi-step: runLeadFlow is single-submit and its
// 120 s cooldown would block the per-step updates.
//
// The state of the application lives in the CDP (existing contact fields, console types:
// paso_* String, Folio Number). Only three events, one per journey:
//
//   Contact data ("Siguiente"): [unlink if another email] → link(email, PUSH) → setFields(profile, paso 1)
//   OTP sent / resent:          invex_otp_requested          → OTP journey (email with the code)
//   OTP validated, steps 2-3:   setFields(paso_actual_invex, estatus) → setFields(step, step_name)   (CDP only)
//   Step 4:                     setFields(state + Folio) → invex_application_completed → finished journey
//   Abandon (auto or panel):    invex_application_abandoned  → recovery journey
//
// Completed / abandoned payload: { step, step_name, product_url } (+ resume_url on abandonment).
// On abandonment, step is the PENDING step (same as paso_actual_invex).
//
// Never sent: CURP, RFC, signature, address. The OTP travels only in invex_otp_requested
// (it is a demo code; in production the code is delivered by the bank's own API).

import { FlowError } from '../../../shared/js/lead-flow.js';
import { generateSubmissionId } from '../../../shared/js/guard.js';
import { STEP_NAMES, encodeResumeToken, buildResumeUrl, safeFirstName } from './resume-token.js';

export { STEP_NAMES };

/** Readable step names sent in events (what the customer sees in the stepper; templates and voice use them as is). */
export const STEP_LABELS = Object.freeze({
  1: 'Información personal', 2: 'Domicilio', 3: 'Validación crediticia', 4: 'Confirmación',
});

/** Values of estatus_solicitud_invex, as described in the console: en proceso, aceptada, rechazada. */
export const STATUS = Object.freeze({ inProgress: 'en proceso', accepted: 'aceptada', rejected: 'rechazada' });

/** Demo folio: a 6-digit number (CDP field Folio is Number), shown as INVX-DEMO-<n>. */
export const makeFolio = () => 100000 + Math.floor(Math.random() * 900000);
export const folioLabel = (n) => `INVX-DEMO-${n}`;

/**
 * @param {object} p
 * @param {object} p.config        invex.config.json
 * @param {object} p.client        createIndigitallClient(...)
 * @param {object} p.diag          createDiagnostics(...)
 * @param {object} p.identityStore createIdentityStore(...) (hash of the last linked email)
 * @param {string} p.sessionId
 * @param {string} p.pageUrl       base URL of the demo page (for resume_url)
 * @param {() => Date} [p.now]
 * @param {boolean} [p.simulated]  dry-run
 */
export function createStepFlow({ config, client, diag, identityStore, sessionId, pageUrl, now = () => new Date(), simulated = false }) {
  const pendingIds = new Map(); // "eventCode:step" → eventId, reused when the same send is retried
  let person = null;            // { name, firstName, email, phoneE164, phoneDigits, countryCode }
  let identified = false;
  let lastStep = 0;

  const resumeUrl = (pendingStep) => buildResumeUrl(pageUrl, encodeResumeToken({
    sessionId, pendingStep: Math.min(Math.max(pendingStep, 1), 4), firstName: person?.firstName, productCode: config.productCode,
  }));

  /** Event payloads: lean, per event (schemas in docs/invex-demo/EVENTS_CONTRACT.md). */
  function eventData(eventCode, step, extra = {}) {
    if (eventCode === config.events.otp) return { application_id: sessionId, otp_code: extra.otpCode };
    const base = { step, step_name: STEP_LABELS[step] ?? null, product_url: config.productUrl };
    // resume_url: link back to the pending step of this demo (dropped by the console if not in the schema).
    if (eventCode === config.events.abandoned) return { ...base, resume_url: resumeUrl(step) };
    return base;
  }

  async function run(stepName, payload, fn) {
    try {
      return await diag.step(stepName, payload, fn);
    } catch (err) {
      throw new FlowError(stepName, err);
    }
  }

  async function send(eventCode, step, extra = {}) {
    const key = `${eventCode}:${step}:${extra.otpCode ?? ''}`;
    if (!pendingIds.has(key)) pendingIds.set(key, generateSubmissionId());
    const eventId = pendingIds.get(key);
    const eventAt = now().toISOString();
    const data = eventData(eventCode, step, extra);
    await run(`event ${eventCode}`, { eventCode, data, eventId, eventAt },
      () => client.sendEvent(eventCode, eventId, eventAt, data));
    pendingIds.delete(key);
    // Readable summary for the presenter (no personal data: codes and step names only).
    diag.info(eventCode === config.events.otp
      ? `${eventCode} · código enviado por email (journey OTP)`
      : `${eventCode} · step ${step} (${STEP_NAMES[step]})`);
    diag.set({ lastConfirmation: simulated ? 'SIMULATED (dry-run)' : 'ACCEPTED_BY_API', event: `${eventCode} · step ${step}` });
    return { eventCode, eventId, data };
  }

  /** Current (pending) step in the CDP: step (Number) + step_name (Text), same values as the abandonment event. */
  const progress = (n) => ({ step: n, step_name: STEP_LABELS[n] });

  /** Writes the application state to existing CDP contact fields (always before the event). */
  async function writeState(fields) {
    await run('setFields', fields, () => client.setFields(fields));
  }

  /**
   * step / step_name go in their OWN write, after the state write (and after the event on step 4).
   * Best-effort: if the console rejects them, the error shows in the debug panel but never blocks
   * the profile write or the journey events.
   */
  async function writeProgress(n) {
    const fields = progress(n);
    try {
      await run('setFields progress', fields, () => client.setFields(fields));
    } catch {
      diag.info(`step/step_name no se guardaron (paso ${n}); los eventos siguen igual`);
    }
  }

  /** Re-link in a new page of the same session (resume in the same browser). */
  async function ensureIdentity() {
    if (identified) return;
    if (!person?.email) throw new FlowError('identify', Object.assign(new Error('No identity in this session'), { code: 'NO_IDENTITY' }));
    await run('identify', { externalId: person.email, channel: client.channelName }, () => client.identify(person.email));
    identified = true;
  }

  return {
    get identified() { return identified; },
    get lastStep() { return lastStep; },
    get person() { return person; },
    resumeUrl,
    eventData,

    /** Restore what a resumed session already knows (no SDK call). */
    restore({ person: p, lastStep: s }) {
      if (p) person = { ...p, firstName: safeFirstName(p.firstName ?? p.name) };
      if (Number.isInteger(s)) lastStep = s;
    },

    /** Contact data entered ("Siguiente" in step 1): identify and write the CDP profile, before the OTP. */
    async identifyContact(p) {
      if (client.pushEnabled && !client.deviceId) {
        throw new FlowError('device', Object.assign(new Error('Device not registered'), { code: 'DEVICE_NOT_REGISTERED' }));
      }
      person = { ...p, firstName: safeFirstName(p.firstName ?? p.name) };
      const fingerprint = identityStore ? await identityStore.fingerprint(person.email) : null;
      const previous = identityStore?.previous();
      if (previous && previous !== fingerprint) {
        try {
          await run('unlinkPrevious', { channel: client.channelName }, () => client.reset());
        } catch {
          diag.info('Previous customer could not be unlinked; continuing with link()');
        }
        identityStore.forget();
      }
      await run('identify', { externalId: person.email, channel: client.channelName }, () => client.identify(person.email));
      identified = true;
      identityStore?.remember(fingerprint);

      await writeState({
        name: person.name,
        email: person.email,
        Phone: Number(person.phoneDigits),
        Country_code: Number(person.countryCode),
        producto_de_interes: config.product,
        Origen: config.origen,
        nombre_invex: person.firstName,
        email_invex: person.email,
        celular_invex: person.phoneE164,
        producto_interes_invex: config.productCode, // code (TDC_SAMS_CLUB…) for journey conditions
        pasos_totales_invex: '4',
        paso_actual_invex: '1',
        estatus_solicitud_invex: STATUS.inProgress,
      });
      await writeProgress(1);
    },

    /** OTP generated (first send or resend): the OTP journey emails it to email_invex. */
    async requestOtp(otpCode) {
      await ensureIdentity();
      return send(config.events.otp, 1, { otpCode });
    },

    /** OTP validated: step 1 completed (CDP only). */
    async completeStep1() {
      await ensureIdentity();
      await writeState({ paso_actual_invex: '2', estatus_solicitud_invex: STATUS.inProgress });
      lastStep = 1;
      await writeProgress(2);
    },

    /** Steps 2 and 3 (CDP only). */
    async completeStep(step) {
      if (![2, 3].includes(step)) throw new Error('completeStep is for steps 2 and 3');
      await ensureIdentity();
      await writeState({ paso_actual_invex: String(step + 1), estatus_solicitud_invex: step === 3 ? STATUS.accepted : STATUS.inProgress });
      lastStep = step;
      await writeProgress(step + 1);
    },

    /** Step 4: application completed (also used by the presenter for the iPhone case). */
    async complete({ folio = makeFolio() } = {}) {
      await ensureIdentity();
      await writeState({ paso_actual_invex: '4', estatus_solicitud_invex: STATUS.accepted, Folio: folio });
      const r = await send(config.events.completed, 4);
      lastStep = 4;
      await writeProgress(4);
      return { ...r, folio };
    },

    /** Abandonment (auto or presenter): reports the pending step. Needs a validated OTP. */
    async abandon() {
      if (!identified || lastStep < 1) {
        throw new FlowError('abandon', Object.assign(new Error('Complete step 1 first'), { code: 'NO_IDENTITY' }));
      }
      if (lastStep >= 4) throw new FlowError('abandon', Object.assign(new Error('Application already completed'), { code: 'COMPLETED' }));
      return send(config.events.abandoned, lastStep + 1);
    },
  };
}
