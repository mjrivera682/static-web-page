// Per-step reporting to indigitall for the INVEX application. Same guarantees as the
// shared runLeadFlow (each call waits for its callback, a failure stops the chain, no
// success without confirmation) but multi-event: runLeadFlow is single-submit and its
// 120 s cooldown would block the per-step events.
//
//   Step 1 (after OTP): [unlink if another email] → link(email, PUSH) → setFields → event
//   Steps 2-3:          [setFields if cdp.stepFields] → event invex_step_completed
//   Step 4:             [setFields if cdp.stepFields] → event invex_application_completed
//   Abandon (panel):    [setFields if cdp.stepFields] → event invex_application_abandoned
//
// Never sent: CURP, RFC, signature, address, OTP. Only the fields built below.

import { FlowError } from '../../../shared/js/lead-flow.js';
import { generateSubmissionId } from '../../../shared/js/guard.js';
import { STEP_NAMES, encodeResumeToken, buildResumeUrl, safeFirstName } from './resume-token.js';

export { STEP_NAMES };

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

  /** Event payload: the same keys for every event (see docs/invex-demo/EVENTS_CONTRACT.md). */
  function eventData(step) {
    return {
      name: person.name,
      phone: person.phoneE164,
      product: config.product,
      session_id: sessionId,
      step,
      step_name: STEP_NAMES[step] ?? null,
      next_step_name: STEP_NAMES[step + 1] ?? null,
      resume_url: resumeUrl(step + 1),
      Origen: config.origen,
    };
  }

  async function run(stepName, payload, fn) {
    try {
      return await diag.step(stepName, payload, fn);
    } catch (err) {
      throw new FlowError(stepName, err);
    }
  }

  async function send(eventCode, step) {
    const key = `${eventCode}:${step}`;
    if (!pendingIds.has(key)) pendingIds.set(key, generateSubmissionId());
    const eventId = pendingIds.get(key);
    const eventAt = now().toISOString();
    const data = eventData(step);
    await run(`event ${eventCode}`, { eventCode, data, eventId, eventAt },
      () => client.sendEvent(eventCode, eventId, eventAt, data));
    pendingIds.delete(key);
    // Readable summary for the presenter (no personal data: codes and step names only).
    diag.info(`${eventCode} · step ${step} (${data.step_name}) → next ${data.next_step_name ?? '—'}`);
    diag.set({ lastConfirmation: simulated ? 'SIMULATED (dry-run)' : 'ACCEPTED_BY_API', event: `${eventCode} · step ${step}` });
    return { eventCode, eventId, data };
  }

  async function stepFields(fields) {
    if (!config.cdp.stepFields) return;
    await run('setFields (step)', fields, () => client.setFields(fields));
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
      };
      if (config.cdp.stepFields) Object.assign(fields, { ultimo_paso: 1, estado_solicitud: 'en_curso', url_retoma: resumeUrl(2) });
      await run('setFields', fields, () => client.setFields(fields));
      const r = await send(config.events.step, 1);
      lastStep = 1;
      return r;
    },

    /** Steps 2 and 3. */
    async completeStep(step) {
      if (![2, 3].includes(step)) throw new Error('completeStep is for steps 2 and 3');
      await ensureIdentity();
      await stepFields({ ultimo_paso: step, estado_solicitud: 'en_curso', url_retoma: resumeUrl(step + 1) });
      const r = await send(config.events.step, step);
      lastStep = step;
      return r;
    },

    /** Step 4: application completed (also used by the presenter for the iPhone case). */
    async complete() {
      await ensureIdentity();
      await stepFields({ ultimo_paso: 4, estado_solicitud: 'completada', url_retoma: resumeUrl(4) });
      const r = await send(config.events.completed, 4);
      lastStep = 4;
      return r;
    },

    /** Presenter: simulated abandonment at the last completed step. Needs an identity. */
    async abandon() {
      if (!identified || lastStep < 1) {
        throw new FlowError('abandon', Object.assign(new Error('Complete step 1 first'), { code: 'NO_IDENTITY' }));
      }
      if (lastStep >= 4) throw new FlowError('abandon', Object.assign(new Error('Application already completed'), { code: 'COMPLETED' }));
      await stepFields({ ultimo_paso: lastStep, estado_solicitud: 'abandonada', url_retoma: resumeUrl(lastStep + 1) });
      return send(config.events.abandoned, lastStep);
    },
  };
}
