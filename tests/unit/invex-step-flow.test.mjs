import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSdkSimulator } from '../../shared/js/sdk-simulator.js';
import { createIndigitallClient } from '../../shared/js/indigitall-client.js';
import { createDiagnostics } from '../../shared/js/diagnostics.js';
import { createIdentityStore, FlowError } from '../../shared/js/lead-flow.js';
import { createStepFlow } from '../../demos/invex-solicitud-tdc/js/step-flow.js';
import { decodeResumeToken } from '../../demos/invex-solicitud-tdc/js/resume-token.js';

const config = JSON.parse(readFileSync(new URL('../../demos/invex-solicitud-tdc/invex.config.json', import.meta.url), 'utf8'));
const PAGE = 'https://mjrivera682.github.io/static-web-page/demos/invex-solicitud-tdc/';
const SID = '6f1c2a9e-4b7d-4c1e-9a3f-2d5b8e7c1a04';
const NOW = () => new Date('2026-12-02T15:00:00.000Z');
// Fictitious person; CURP/RFC/address below must never reach the SDK.
const PERSON = {
  name: 'María Pérez López', firstName: 'María', email: 'maria.demo@example.com',
  phoneE164: '+525512345678', phoneDigits: '525512345678', countryCode: '52',
};
const SENSITIVE = ['TOIL900415MDFRBC00', 'TOIL900415', 'Calle Falsa', '06700', 'Roma Norte', '908172'];

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

async function setup({ simOpts = {}, cfg = config, storage = memoryStorage() } = {}) {
  const sim = createSdkSimulator({ latencyMs: 1, ...simOpts });
  const client = createIndigitallClient({
    getSdk: () => sim, settings: { ...cfg.indigitall, workerPath: '/static-web-page/indigitall/worker.min.js' }, timeoutMs: 200,
  });
  await client.init();
  const diag = createDiagnostics({ enabled: true });
  const identityStore = createIdentityStore({ scope: 'invex-test', storage });
  const flow = createStepFlow({ config: cfg, client, diag, identityStore, sessionId: SID, pageUrl: PAGE, now: NOW, simulated: true });
  return { sim, client, flow, diag, identityStore };
}
const methods = (sim) => sim.calls.map((c) => c.method);
const events = (sim) => sim.calls.filter((c) => c.method === 'sendCustomerCustomEvent');

test('step 1: link(email, PUSH) → setFields (existing CDP attributes) → invex_step_completed', async () => {
  const { sim, flow } = await setup();
  await flow.completeStep1(PERSON);
  assert.deepEqual(methods(sim), ['init', 'link', 'assignOrUpdateValueToCustomerFields', 'sendCustomerCustomEvent']);
  assert.deepEqual(sim.calls[1].args, ['maria.demo@example.com', 'push']);
  assert.deepEqual(sim.calls[2].args[0], {
    name: 'María Pérez López', email: 'maria.demo@example.com', Phone: 525512345678, Country_code: 52,
    producto_de_interes: 'Tarjeta de Crédito HILTON HONORS INVEX', Origen: 'demo_invex_solicitud_tdc',
  });
  const [code, data, eventId, eventAt] = events(sim)[0].args;
  assert.equal(code, 'invex_step_completed');
  assert.match(eventId, /^[0-9a-f-]{32,36}$/);
  assert.equal(eventAt, '2026-12-02T15:00:00.000Z');
  assert.deepEqual(Object.keys(data), ['name', 'phone', 'product', 'session_id', 'step', 'step_name', 'next_step_name', 'resume_url', 'Origen']);
  assert.equal(data.step, 1);
  assert.equal(data.step_name, 'informacion_personal');
  assert.equal(data.next_step_name, 'domicilio');
  assert.equal(data.phone, '+525512345678');
  assert.equal(flow.identified, true);
});

test('resume_url of step 1 lands on Domicilio (pending step 2) and carries no PII', async () => {
  const { sim, flow } = await setup();
  await flow.completeStep1(PERSON);
  const url = new URL(events(sim)[0].args[1].resume_url);
  assert.equal(`${url.origin}${url.pathname}`, PAGE);
  assert.deepEqual([...url.searchParams.keys()], ['r']);
  assert.deepEqual(decodeResumeToken(url.searchParams.get('r')), { sessionId: SID, pendingStep: 2, firstName: 'María' });
  assert.ok(!url.toString().includes('example.com') && !url.toString().includes('5512345678'));
});

test('steps 2, 3 and completion: one event each, in order, with the right step names', async () => {
  const { sim, flow } = await setup();
  await flow.completeStep1(PERSON);
  await flow.completeStep(2);
  await flow.completeStep(3);
  await flow.complete();
  const ev = events(sim).map((c) => [c.args[0], c.args[1].step, c.args[1].step_name, c.args[1].next_step_name]);
  assert.deepEqual(ev, [
    ['invex_step_completed', 1, 'informacion_personal', 'domicilio'],
    ['invex_step_completed', 2, 'domicilio', 'validacion_crediticia'],
    ['invex_step_completed', 3, 'validacion_crediticia', 'confirmacion'],
    ['invex_application_completed', 4, 'confirmacion', null],
  ]);
  assert.equal(methods(sim).filter((m) => m === 'assignOrUpdateValueToCustomerFields').length, 1, 'stepFields off: only step 1 writes CDP');
});

test('abandonment after step 1 → step 1, next domicilio, resume on Domicilio', async () => {
  const { sim, flow } = await setup();
  await flow.completeStep1(PERSON);
  const r = await flow.abandon();
  assert.equal(r.eventCode, 'invex_application_abandoned');
  assert.equal(r.data.step, 1);
  assert.equal(r.data.next_step_name, 'domicilio');
  assert.equal(decodeResumeToken(new URL(r.data.resume_url).searchParams.get('r')).pendingStep, 2);
  assert.equal(events(sim).at(-1).args[0], 'invex_application_abandoned');
});

test('no abandonment without identity, nor after completion', async () => {
  const { sim, flow } = await setup();
  await assert.rejects(flow.abandon(), (e) => e instanceof FlowError && e.code === 'NO_IDENTITY');
  assert.equal(events(sim).length, 0);
  await flow.completeStep1(PERSON);
  await flow.complete();
  await assert.rejects(flow.abandon(), (e) => e.code === 'COMPLETED');
});

for (const failing of ['link', 'assignOrUpdateValueToCustomerFields']) {
  test(`${failing} fails → chain stops, no event, no identity`, async () => {
    const { sim, flow } = await setup({ simOpts: { fail: { [failing]: { errorMessage: 'x' } } } });
    await assert.rejects(flow.completeStep1(PERSON), FlowError);
    assert.equal(events(sim).length, 0);
    assert.equal(flow.lastStep, 0);
  });
}

test('event failure → no step progress; a retry reuses the same eventId', async () => {
  const { sim, flow } = await setup({ simOpts: { fail: { sendCustomerCustomEvent: { errorMessage: 'x' } } } });
  await assert.rejects(flow.completeStep1(PERSON), (e) => e.step === 'event invex_step_completed');
  assert.equal(flow.lastStep, 0);
  await assert.rejects(flow.completeStep(2));
  const ids = events(sim).map((c) => c.args[2]);
  assert.equal(ids[0], events(sim)[0].args[2]);
  // Retrying step 1's event: same eventId as the first attempt.
  await assert.rejects(flow.completeStep1(PERSON));
  const step1Ids = events(sim).filter((c) => c.args[1].step === 1).map((c) => c.args[2]);
  assert.equal(step1Ids[0], step1Ids.at(-1));
});

test('device not registered → nothing is sent', async () => {
  const sim = createSdkSimulator({ latencyMs: 1, permission: 'denied' });
  const client = createIndigitallClient({ getSdk: () => sim, settings: { ...config.indigitall, workerPath: '/w.js' }, timeoutMs: 100 });
  await assert.rejects(client.init());
  const flow = createStepFlow({ config, client, diag: createDiagnostics({ enabled: true }), sessionId: SID, pageUrl: PAGE });
  await assert.rejects(flow.completeStep1(PERSON), (e) => e.code === 'DEVICE_NOT_REGISTERED');
  assert.ok(!sim.calls.some((c) => c.method === 'link'));
});

test('another email in the same browser: unlink(PUSH) before link', async () => {
  const storage = memoryStorage();
  const first = await setup({ storage });
  await first.flow.completeStep1(PERSON);
  const second = await setup({ storage });
  await second.flow.completeStep1({ ...PERSON, email: 'otra.demo@example.com' });
  assert.deepEqual(methods(second.sim).slice(1, 3), ['unlink', 'link']);
});

test('resumed page (same browser): steps re-link before the next event', async () => {
  const { sim, flow } = await setup();
  flow.restore({ person: PERSON, lastStep: 1 });
  await flow.completeStep(2);
  assert.deepEqual(methods(sim).slice(1), ['link', 'sendCustomerCustomEvent']);
});

test('cdp.stepFields on: ultimo_paso / estado_solicitud / url_retoma per step and on abandonment', async () => {
  const cfg = structuredClone(config);
  cfg.cdp.stepFields = true;
  const { sim, flow } = await setup({ cfg });
  await flow.completeStep1(PERSON);
  await flow.completeStep(2);
  await flow.abandon();
  const writes = sim.calls.filter((c) => c.method === 'assignOrUpdateValueToCustomerFields').map((c) => c.args[0]);
  assert.equal(writes[0].ultimo_paso, 1);
  assert.equal(writes[1].ultimo_paso, 2);
  assert.equal(writes[1].estado_solicitud, 'en_curso');
  assert.equal(writes[2].estado_solicitud, 'abandonada');
  assert.equal(decodeResumeToken(new URL(writes[2].url_retoma).searchParams.get('r')).pendingStep, 3);
});

test('nothing sensitive (CURP, RFC, address, OTP) ever reaches the SDK', async () => {
  const { sim, flow } = await setup();
  await flow.completeStep1(PERSON);
  await flow.completeStep(2);
  await flow.completeStep(3);
  await flow.abandon().catch(() => {});
  await flow.complete();
  const sent = JSON.stringify(sim.calls.map((c) => c.args));
  for (const s of SENSITIVE) assert.ok(!sent.includes(s), `leaked ${s}`);
  // Keys of every object sent (CDP fields and event data): none may name sensitive data.
  const keys = sim.calls.flatMap((c) => c.args.filter((a) => a && typeof a === 'object').flatMap((a) => Object.keys(a)));
  assert.ok(keys.length > 0);
  for (const k of keys) assert.ok(!/curp|rfc|calle|colonia|domicilio_|address|firma|signature|otp/i.test(k), `sensitive key ${k}`);
});
