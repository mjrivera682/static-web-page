// Per-step reporting to indigitall for the INVEX application. Same guarantees as the
// shared runLeadFlow (each call waits for its callback, a failure stops the chain, no
// success without confirmation) but multi-step: runLeadFlow is single-submit and its
// 120 s cooldown would block the per-step updates.
//
// The state of the application lives in the CDP (existing contact fields, see CDP_FIELDS);
// events only mark the moment and carry what the profile cannot hold (resume_url).
//
// Types follow the console as it is (paso_* are String, Folio is Number); no field is created.
//
//   Step 1 (after OTP): [unlink if another email] → link(email, PUSH) → setFields(profile + state) → invex_step_completed
//   Steps 2-3:          setFields(state) → invex_step_completed
//   Step 4:             setFields(state + Folio) → invex_application_completed
//   Abandon (panel):    invex_application_abandoned (paso_actual_invex already holds the pending step)
//
// Never sent: CURP, RFC, signature, address, OTP. Only the fields built below.

import { FlowError } from '../../../shared/js/lead-flow.js';
import { generateSubmissionId } from '../../../shared/js/guard.js';
import { STEP_NAMES, encodeResumeToken, buildResumeUrl, safeFirstName } from './resume-token.js';

export { STEP_NAMES };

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
    sessionId, pendingStep: Math.min(Math.max(pendingStep, 1), 4), firstName: person?.firstName,
  }));

  /** Event payloads: lean, per event (schemas in docs/invex-demo/EVENTS_CONTRACT.md). */
  function eventData(eventCode, step, extra = {}) {
    const base = {
      application_id: sessionId,
      product_code: config.productCode,
      product_name: config.product,
      step,
      step_name: STEP_NAMES[step] ?? null,
    };
    if (eventCode === config.events.abandoned) {
      return { ...base, next_step_name: STEP_NAMES[step + 1] ?? null, resume_url: resumeUrl(step + 1) };
    }
    if (eventCode === config.events.completed) return { ...base, folio: folioLabel(extra.folio), result: 'preaprobada' };
    return base;
  }

  async function run(stepName, payload, fn) {
    try {
      return await diag.step(stepName, payload, fn);
    } catch (err) {
      throw new FlowError(stepName, err);
    }
  }

  async function send(eventCode, step, extra) {
    const key = `${eventCode}:${step}`;
    if (!pendingIds.has(key)) pendingIds.set(key, generateSubmissionId());
    const eventId = pendingIds.get(key);
    const eventAt = now().toISOString();
    const data = eventData(eventCode, step, extra);
    await run(`event ${eventCode}`, { eventCode, data, eventId, eventAt },
      () => client.sendEvent(eventCode, eventId, eventAt, data));
    pendingIds.delete(key);
    // Readable summary for the presenter (no personal data: codes and step names only).
    diag.info(`${eventCode} · step ${step} (${STEP_NAMES[step]}) → next ${STEP_NAMES[step + 1] ?? '—'}`);
    diag.set({ lastConfirmation: simulated ? 'SIMULATED (dry-run)' : 'ACCEPTED_BY_API', event: `${eventCode} · step ${step}` });
    return { eventCode, eventId, data };
  }

  /** Writes the application state to existing CDP contact fields (always before the event). */
  async function writeState(fields) {
    await run('setFields', fields, () => client.setFields(fields));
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

    /** Step 1, right after the OTP: identify, write the CDP profile, report the step. */
    async completeStep1(p) {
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

      const fields = {
        name: person.name,
        email: person.email,
        Phone: Number(person.phoneDigits),
        Country_code: Number(person.countryCode),
        producto_de_interes: config.product,
        Origen: config.origen,
        nombre_invex: person.firstName,
        email_invex: person.email,
        celular_invex: person.phoneE164,
        producto_interes_invex: config.product,
        pasos_totales_invex: '4',
        paso_actual_invex: '2',
        estatus_solicitud_invex: STATUS.inProgress,
      };
      await writeState(fields);
      const r = await send(config.events.step, 1);
      lastStep = 1;
      return r;
    },

    /** Steps 2 and 3. */
    async completeStep(step) {
      if (![2, 3].includes(step)) throw new Error('completeStep is for steps 2 and 3');
      await ensureIdentity();
      await writeState({ paso_actual_invex: String(step + 1), estatus_solicitud_invex: step === 3 ? STATUS.accepted : STATUS.inProgress });
      const r = await send(config.events.step, step);
      lastStep = step;
      return r;
    },

    /** Step 4: application completed (also used by the presenter for the iPhone case). */
    async complete({ folio = makeFolio() } = {}) {
      await ensureIdentity();
      await writeState({ paso_actual_invex: '4', estatus_solicitud_invex: STATUS.accepted, Folio: folio });
      const r = await send(config.events.completed, 4, { folio });
      lastStep = 4;
      return { ...r, folio };
    },

    /** Presenter: simulated abandonment at the last completed step. Needs an identity. */
    async abandon() {
      if (!identified || lastStep < 1) {
        throw new FlowError('abandon', Object.assign(new Error('Complete step 1 first'), { code: 'NO_IDENTITY' }));
      }
      if (lastStep >= 4) throw new FlowError('abandon', Object.assign(new Error('Application already completed'), { code: 'COMPLETED' }));
      return send(config.events.abandoned, lastStep);
    },
  };
}
