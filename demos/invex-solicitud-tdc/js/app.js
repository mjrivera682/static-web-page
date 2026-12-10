// INVEX demo — page controller. Reuses the shared core (SDK client, opt-in, simulator,
// diagnostics, normalization, identity store, resets) without modifying it.
//
// Start (card choice + user gesture) → permission → indigitall.init → Device ID → step 1 contact →
// identify + CDP profile → invex_otp_requested → OTP ok → CURP block → steps 2-3 (CDP only)
// → simulated pre-approval → step 4 → invex_application_completed. Abandonment → invex_application_abandoned.
// No permission / unsupported browser / iPhone without PWA → visual mode (no SDK calls).

import { createIndigitallClient, loadScript } from '../../../shared/js/indigitall-client.js';
import { browserPermissions, simulatedPermissions } from '../../../shared/js/push-optin.js';
import { createSdkSimulator } from '../../../shared/js/sdk-simulator.js';
import { createDiagnostics, maskId } from '../../../shared/js/diagnostics.js';
import { normalizeEmail, normalizeName, normalizePhone } from '../../../shared/js/normalize.js';
import { COUNTRIES } from '../../../shared/js/countries.js';
import { createGuard, generateSubmissionId } from '../../../shared/js/guard.js';
import { createIdentityStore } from '../../../shared/js/lead-flow.js';
import { resetCustomerSession, resetIfAppKeyChanged, permissionResetInstructions, succeeded } from '../../../shared/js/reset.js';
import { validateInvexConfig, selectProduct } from './invex-config.js';
import { createStepFlow, makeFolio, folioLabel, STEP_LABELS } from './step-flow.js';
import { decodeResumeToken } from './resume-token.js';
import { parseCurp } from './curp.js';
import { lookupCp, isValidCp } from './cp-catalog.js';
import { createOtp } from './otp.js';
import { createSignaturePad } from './signature.js';
import { createPresenterPanel } from './presenter-panel.js';
import { PERSONAS } from './personas.js';
import { createAbandonWatcher } from './abandon-watcher.js';

const SLUG = 'invex-solicitud-tdc';
const KEY_SESSION = `demo.${SLUG}.session`;
const KEY_FORM = `demo.${SLUG}.form`;
const $ = (sel) => document.querySelector(sel);

const ERR = {
  required: 'Este campo es obligatorio.',
  too_long: 'El texto es demasiado largo.',
  invalid_email: 'Introduce un correo válido.',
  email_mismatch: 'Los correos no coinciden.',
  invalid_phone: 'Introduce solo números.',
  invalid_phone_country: 'El número no es válido para el país seleccionado.',
  country_mismatch: 'Ese número es de otro país: cambia el país o escribe el número nacional.',
  unsupported_country: 'Indicativo no disponible.',
  invalid_curp: 'Revisa tu CURP (18 caracteres).',
  invalid_check_digit: 'La CURP no es válida (dígito verificador).',
  invalid_date: 'La fecha de la CURP no es válida.',
  invalid_cp: 'Introduce un código postal de 5 dígitos.',
};

// --- Session storage (same browser only; cleared on reset and on completion) ---------------
const store = {
  read(key) { try { return JSON.parse(sessionStorage.getItem(key) ?? 'null'); } catch { return null; } },
  write(key, value) { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* blocked */ } },
  clear() {
    try {
      for (const k of Object.keys(sessionStorage)) if (k.startsWith(`demo.${SLUG}.`)) sessionStorage.removeItem(k);
    } catch { /* blocked */ }
  },
};

function setError(input, code) {
  const field = input.closest('.invx-field') ?? input.parentElement;
  const p = field?.querySelector('.invx-error');
  if (p) p.textContent = code ? (ERR[code] ?? code) : '';
  input.setAttribute('aria-invalid', code ? 'true' : 'false');
  return !code;
}

function status(text, tone = 'info') {
  const el = $('#status');
  el.textContent = text ?? '';
  el.className = `invx-status${text ? ` invx-status-${tone}` : ''}`;
}

async function main() {
  const params = new URLSearchParams(location.search);
  let config;
  try {
    const res = await fetch(new URL('../invex.config.json', import.meta.url), { cache: 'no-cache' });
    config = await res.json();
  } catch {
    status('No se pudo cargar la configuración de la demo.', 'error');
    return;
  }
  if (params.get('mode') === 'dry-run') config.mode = 'dry-run'; // never upgrades to live
  const problems = validateInvexConfig(config);
  if (problems.length) { status(`Configuración inválida: ${problems.join(' · ')}`, 'error'); return; }

  const dryRun = config.mode === 'dry-run';
  const debug = params.has('debug') && params.get('debug') !== '0';
  const presenterOn = params.get('presenter') === '1' || debug;
  const ind = config.indigitall;
  const sdkUrl = new URL('../../../indigitall/sdk.min.js', import.meta.url).href;
  const workerPath = new URL('../../../indigitall/worker.min.js', import.meta.url).pathname;
  const pageUrl = `${location.origin}${location.pathname}`;

  // Assets: real logo if present in assets/, neutral placeholder otherwise (card: see applyProduct).
  document.querySelectorAll('[data-asset]').forEach((holder) => {
    const img = new Image();
    img.alt = holder.dataset.alt ?? '';
    img.onload = () => { holder.replaceChildren(img); holder.classList.add('invx-has-asset'); };
    img.src = holder.dataset.asset;
  });
  document.querySelectorAll('[data-noop]').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()));

  // --- Presenter panel + diagnostics -------------------------------------------------------
  let panel;
  const diag = createDiagnostics({ enabled: true, onEntry: (entry) => { if (entry) panel?.log(entry); } });
  panel = createPresenterPanel(document, {
    onAbandon: () => abandon(),
    onComplete: () => presenterComplete(),
    onPersona: (p, mine) => fillPersona(p, mine),
    onReset: () => resetSession(),
    onCopy: () => copyResumeUrl(),
  });
  if (presenterOn) panel.show();

  // --- SDK ---------------------------------------------------------------------------------
  let getSdk;
  let permissions;
  if (dryRun) {
    const sp = params.get('simulate-permission') ?? 'granted';
    const initial = sp === 'blocked' ? 'denied' : sp === 'already-granted' ? 'granted' : 'default';
    const answer = sp === 'dismissed' ? 'default' : sp === 'already-granted' ? 'granted' : sp === 'blocked' ? 'denied' : sp;
    const failMethod = params.get('simulate-fail');
    const sim = createSdkSimulator({ permission: initial, fail: failMethod ? { [failMethod]: { errorMessage: 'simulated failure' } } : {} });
    getSdk = () => sim;
    permissions = simulatedPermissions({ initial, answer, sdk: sim });
  } else {
    getSdk = () => window.indigitall;
    permissions = browserPermissions();
  }
  const client = createIndigitallClient({
    getSdk,
    settings: { ...ind, workerPath, logLevel: debug ? 'DEBUG' : ind.logLevel },
    timeoutMs: config.flow.operationTimeoutMs,
    onSdkError: (msg) => diag.info('SDK onError', typeof msg === 'string' ? { message: msg } : msg),
  });
  const guard = createGuard({ scope: SLUG, storage: window.localStorage });
  const identityStore = createIdentityStore({ scope: SLUG, storage: window.localStorage });

  // --- Session / resume -------------------------------------------------------------------
  const token = params.get('r') ? decodeResumeToken(params.get('r')) : null;
  if (params.get('r') && !token) status('El enlace de retoma no es válido; empezamos una solicitud nueva.', 'info');
  let session = store.read(KEY_SESSION);
  let formData = store.read(KEY_FORM) ?? {};
  let resume = null; // { pendingStep, sameBrowser }
  if (token) {
    const sameBrowser = session?.sessionId === token.sessionId;
    if (!sameBrowser) { session = { sessionId: token.sessionId, lastStep: token.pendingStep - 1, person: null }; formData = {}; }
    session.lastStep = Math.max(session.lastStep ?? 0, token.pendingStep - 1);
    resume = { pendingStep: token.pendingStep, sameBrowser, firstName: token.firstName };
  }
  if (!session?.sessionId) session = { sessionId: generateSubmissionId(), lastStep: 0, person: null };
  if (token?.productCode) session.productCode = token.productCode;
  store.write(KEY_SESSION, session);

  // --- Product (Sam's Club, Hilton Honors, Voyage) -------------------------------------------
  function applyProduct(code) {
    const p = selectProduct(config, code);
    session.productCode = p.code;
    document.body.dataset.product = p.card;
    const short = p.name.replace(/^Tarjeta de Crédito\s*/i, '');
    $('#hero-product').textContent = short;
    $('#hero-card-brand').textContent = p.brand;
    $('#hero-claim').textContent = p.claim;
    $('#s3-product').textContent = short;
    $('#hero-benefits').replaceChildren(...p.benefits.map((b) => {
      const li = document.createElement('li');
      li.append(Object.assign(document.createElement('strong'), { textContent: b.title }), ` ${b.text}.`);
      return li;
    }));
    $('#s3-perks').replaceChildren(...['Validación crediticia aprobada', p.claim, `${p.benefits[0].title} ${p.benefits[0].text}`]
      .map((t) => Object.assign(document.createElement('li'), { textContent: t })));
    // Real card image if assets/card-<slug>.png exists; styled placeholder otherwise.
    const card = $('#hero-card');
    card.classList.remove('invx-has-asset');
    card.querySelector('img')?.remove();
    const img = new Image();
    img.alt = p.name;
    img.onload = () => { if (config.productCode === p.code) { card.appendChild(img); card.classList.add('invx-has-asset'); } };
    img.src = `assets/card-${p.card}.png`;
    document.querySelectorAll('#product-options input').forEach((i) => { i.checked = i.value === p.code; });
    return p;
  }
  config.products.forEach((p) => {
    const label = document.createElement('label');
    label.className = 'invx-product-option';
    label.dataset.card = p.card;
    const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'product', value: p.code });
    label.append(input,
      Object.assign(document.createElement('span'), { className: 'invx-product-name', textContent: p.brand }),
      Object.assign(document.createElement('span'), { className: 'invx-product-claim', textContent: p.claim }));
    $('#product-options').appendChild(label);
    input.addEventListener('change', () => {
      applyProduct(p.code);
      store.write(KEY_SESSION, session);
      diag.info(`Producto: ${p.code}`);
    });
  });
  applyProduct(session.productCode ?? config.defaultProduct);
  // The card is chosen once: hidden when resuming or when the application is already under way.
  $('#product-picker').hidden = Boolean(token) || (session.lastStep ?? 0) >= 1;

  const flow = createStepFlow({ config, client, diag, identityStore, sessionId: session.sessionId, pageUrl, simulated: dryRun });
  flow.restore({ person: session.person, lastStep: session.lastStep });

  let visual = false;
  let rejectedShown = false; // visual mode has no flow state: remember the rejection screen here
  const panelState = () => ({
    identified: flow.identified, lastStep: flow.lastStep, visual, rejected: flow.rejected || rejectedShown,
  });
  const saveSession = () => {
    session.lastStep = flow.lastStep;
    session.person = flow.person;
    store.write(KEY_SESSION, session);
    panel.setState(panelState());
  };
  const saveForm = (part, values) => { formData[part] = values; store.write(KEY_FORM, formData); };

  panel.setMode(`${dryRun ? 'dry-run (simulador)' : 'live'} · sesión ${session.sessionId.slice(0, 8)}… · último paso ${session.lastStep}`);
  panel.setState(panelState());

  // --- Stepper and screens -------------------------------------------------------------------
  let current = 0;
  function show(screen, step, { scroll = true } = {}) {
    document.querySelectorAll('.invx-screen').forEach((s) => { s.hidden = s.id !== screen; });
    if (step) current = step;
    document.querySelectorAll('.invx-stepper li').forEach((li) => {
      const n = Number(li.dataset.step);
      li.classList.toggle('invx-done', n < current || (current === 4 && n === 4 && flow.lastStep >= 4));
      li.classList.toggle('invx-active', n === current && !(current === 4 && flow.lastStep >= 4));
      li.setAttribute('aria-current', n === current ? 'step' : 'false');
    });
    // On a phone the hero sits above the form: bring the form title into view instead.
    // On first paint the page stays at the top so the product hero is seen.
    if (scroll) $('.invx-title').scrollIntoView({ behavior: 'smooth', block: 'start' });
    status('');
  }
  /** Stepper only: steps before n done, n active (screen unchanged). */
  function markStep(n) {
    document.querySelectorAll('.invx-stepper li').forEach((li) => {
      const k = Number(li.dataset.step);
      li.classList.toggle('invx-done', k < n);
      li.classList.toggle('invx-active', k === n);
      li.setAttribute('aria-current', k === n ? 'step' : 'false');
    });
  }
  const goToStep = (n) => {
    show(`screen-step${n}`, n);
    if (n === 1 && flow.lastStep >= 1) revealCurp();
    if (n === 3) requestAnimationFrame(() => pad.fit());
  };

  if (resume) {
    $('#resume-greeting').hidden = false;
    $('#resume-greeting').textContent = `Hola ${resume.firstName || ''}, retomemos donde te quedaste.`.replace(' ,', ',');
    $('#start-title').textContent = 'Tu solicitud te espera';
    $('#btn-start').textContent = 'Continuar mi solicitud';
    current = resume.pendingStep;
  }
  show('screen-start', resume ? resume.pendingStep : 1, { scroll: false });
  if (resume) document.querySelectorAll('.invx-stepper li').forEach((li) => li.classList.toggle('invx-done', Number(li.dataset.step) < resume.pendingStep));

  // Phone country selects (MX default).
  document.querySelectorAll('select[name="phoneCountry"]').forEach((sel) => {
    for (const [iso, c] of Object.entries(COUNTRIES)) sel.appendChild(new Option(`${c.name} (+${c.dial})`, iso));
    sel.value = config.defaultCountry;
  });

  // --- Start: permission + init ------------------------------------------------------------------
  function enterVisual(reason) {
    visual = true;
    const n = $('#mode-notice');
    n.hidden = false;
    n.textContent = `Modo visual: ${reason} La solicitud se puede recorrer, pero no se envía nada a indigitall.`;
    panel.setMode(`modo visual (${reason}) · sin envíos`);
    panel.setState(panelState());
    afterStart();
  }

  function afterStart() {
    if (!resume) return goToStep(1);
    if (resume.sameBrowser || visual) return goToStep(resume.pendingStep);
    show('screen-confirm', resume.pendingStep); // other device: confirm contact before any event
  }

  async function initSdk() {
    if (!dryRun) {
      await diag.step('loadSdk', { version: ind.sdkVersion }, () => loadScript(sdkUrl));
      const env = { localStorage, sessionStorage, indexedDB: window.indexedDB, serviceWorker: navigator.serviceWorker, document };
      const check = await resetIfAppKeyChanged({ appKey: ind.appKey, workerPath, env, identityStore });
      if (check.changed) diag.info('SDK state from another App Key cleared', { status: succeeded(check.results) ? 'ok' : 'failed' });
    }
    const { deviceId } = await diag.step('init', { pushMode: ind.pushMode, workerPath }, () => client.init());
    diag.set({ device: 'registered', deviceId: maskId(deviceId) });
    panel.setMode(`${dryRun ? 'dry-run (simulador)' : 'live'} · dispositivo ${maskId(deviceId)}`);
  }

  const isiOSWithoutPwa = /iPhone|iPad|iPod/.test(navigator.userAgent) && !window.navigator.standalone && !dryRun;
  $('#btn-start').addEventListener('click', async () => {
    const btn = $('#btn-start');
    if (isiOSWithoutPwa) return enterVisual('en iPhone las notificaciones web requieren instalar el sitio.');
    if (!permissions.supported()) return enterVisual('este navegador no admite notificaciones web.');
    btn.disabled = true;
    try {
      let state = permissions.state();
      if (state === 'default') {
        status('Responde al aviso del navegador para continuar…');
        state = await permissions.request();
      }
      if (state === 'granted') {
        status('Preparando tu solicitud…');
        await initSdk();
        status('');
        afterStart();
        return;
      }
      const help = $('#perm-help');
      help.hidden = false;
      help.replaceChildren(Object.assign(document.createElement('p'), {
        textContent: state === 'denied'
          ? 'Las notificaciones están bloqueadas para este sitio. Para el recorrido completo, restablécelas:'
          : 'Cerraste el aviso sin elegir. Vuelve a pulsar el botón y elige «Permitir», o restablece el permiso:',
      }));
      const ol = document.createElement('ol');
      for (const s of permissionResetInstructions(navigator.userAgent)) ol.appendChild(Object.assign(document.createElement('li'), { textContent: s }));
      help.appendChild(ol);
      $('#btn-visual').hidden = false;
      status('');
    } catch (err) {
      diag.info('Init failed', { code: err.code, message: err.message });
      status('No pudimos preparar la solicitud. Puedes continuar en modo visual o reintentar.', 'error');
      $('#btn-visual').hidden = false;
    } finally {
      btn.disabled = false;
    }
  });
  $('#btn-visual').addEventListener('click', () => enterVisual('sin permiso de notificaciones.'));

  // --- Other-device confirmation --------------------------------------------------------------
  $('#form-confirm').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const em = normalizeEmail(f.email.value);
    const ph = normalizePhone(f.phone.value, { country: f.phoneCountry.value });
    const ok = setError(f.email, em.ok ? null : em.error) & setError(f.phone, ph.ok ? null : ph.error);
    if (!ok) return;
    flow.restore({
      person: { name: resume.firstName || 'Cliente', firstName: resume.firstName, email: em.value, phoneE164: ph.value.e164, phoneDigits: ph.value.digits, countryCode: ph.value.countryCode },
      lastStep: resume.pendingStep - 1,
    });
    saveSession();
    goToStep(resume.pendingStep);
  });

  // --- Step 1 ---------------------------------------------------------------------------------
  const f1 = $('#form-step1');
  const otp = createOtp({ maxResends: config.otp.maxResends });
  let pending1 = null; // validated person waiting for OTP
  const emailOk = () => {
    const a = normalizeEmail(f1.email.value);
    const same = a.ok && a.value === String(f1.email2.value).trim().toLowerCase();
    $('#email-ok').hidden = !same;
    f1.email2.classList.toggle('invx-verified', same);
  };
  f1.email.addEventListener('input', emailOk);
  f1.email2.addEventListener('input', emailOk);

  function validatePersonal() {
    let ok = true;
    const n = normalizeName(f1.nombres.value);
    const p = normalizeName(f1.paterno.value);
    const m = normalizeName(f1.materno.value);
    ok = setError(f1.nombres, n.ok ? null : n.error) && ok;
    ok = setError(f1.paterno, p.ok ? null : p.error) && ok;
    ok = setError(f1.materno, m.ok ? null : m.error) && ok;
    const ph = normalizePhone(f1.phone.value, { country: f1.phoneCountry.value });
    ok = setError(f1.phone, ph.ok ? null : ph.error) && ok;
    const em = normalizeEmail(f1.email.value);
    ok = setError(f1.email, em.ok ? null : em.error) && ok;
    const em2 = String(f1.email2.value).trim().toLowerCase();
    ok = setError(f1.email2, !em2 ? 'required' : (em.ok && em2 !== em.value ? 'email_mismatch' : null)) && ok;
    const consent = f1.privacy.checked && f1.contact.checked;
    $('#consent-error').textContent = consent ? '' : 'Acepta el Aviso de Privacidad y la autorización de contacto para continuar.';
    ok = consent && ok;
    if (!ok) { f1.querySelector('[aria-invalid="true"]')?.focus(); return null; }
    return {
      name: `${n.value} ${p.value} ${m.value}`, firstName: n.value, email: em.value,
      phoneE164: ph.value.e164, phoneDigits: ph.value.digits, countryCode: ph.value.countryCode, phoneNational: ph.value.national,
    };
  }

  // Part 2 of step 1 replaces the contact form (already verified) instead of growing below it.
  function revealCurp() {
    $('#s1-personal').disabled = true;
    $('#s1-personal').hidden = true;
    $('#s1-curp').hidden = false;
    $('#s1-title').textContent = 'Completa tu perfil';
    $('#s1-sub').textContent = 'Con estos datos mejoras tu posibilidad de aprobación.';
    $('#s1-substep').textContent = 'Parte 2 de 2 · Datos personales';
    const p = flow.person;
    const contact = [p?.name, p?.phoneE164, p?.email].filter(Boolean).join(' · ');
    $('#s1-summary-text').textContent = contact;
    $('#s1-summary').hidden = !contact;
  }

  f1.curp.addEventListener('input', () => {
    f1.curp.value = f1.curp.value.toUpperCase();
    const v = f1.curp.value.trim();
    if (v.length < 18) { setError(f1.curp, null); fillCurp(null); return; }
    const r = parseCurp(v);
    setError(f1.curp, r.ok ? null : r.error);
    fillCurp(r.ok ? r.value : null);
  });
  function fillCurp(v) {
    f1.rfc.value = v?.rfc ?? '';
    f1.sexo.value = v?.sexo ?? '';
    f1.nacionalidad.value = v?.nacionalidad ?? '';
    f1.lugar.value = v?.lugarNacimiento ?? '';
  }

  f1.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (flow.lastStep < 1) {
      const p = validatePersonal();
      if (!p) return;
      pending1 = p;
      saveForm('step1a', { nombres: f1.nombres.value, paterno: f1.paterno.value, materno: f1.materno.value, phoneCountry: f1.phoneCountry.value, phone: f1.phone.value, email: f1.email.value });
      await startOtp(p, e.submitter);
      return;
    }
    // Part B (CURP block): local only, never sent.
    let ok = true;
    if (f1.curp.value.trim()) { const r = parseCurp(f1.curp.value); ok = setError(f1.curp, r.ok ? null : r.error) && ok; }
    ok = setError(f1.estadoCivil, f1.estadoCivil.value ? null : 'required') && ok;
    ok = setError(f1.ocupacion, f1.ocupacion.value ? null : 'required') && ok;
    if (!ok) return;
    saveForm('step1b', { curp: f1.curp.value, homoclave: f1.homoclave.value, estadoCivil: f1.estadoCivil.value, telCasa: f1.telCasa.value, ocupacion: f1.ocupacion.value });
    goToStep(2);
  });

  // OTP modal
  const boxes = $('#otp-boxes');
  for (let i = 0; i < 6; i++) {
    const inp = Object.assign(document.createElement('input'), { inputMode: 'numeric', maxLength: 1, autocomplete: i === 0 ? 'one-time-code' : 'off' });
    inp.setAttribute('aria-label', `Dígito ${i + 1}`);
    boxes.appendChild(inp);
  }
  const otpInputs = [...boxes.querySelectorAll('input')];
  const otpValue = () => otpInputs.map((i) => i.value).join('');
  otpInputs.forEach((inp, i) => {
    inp.addEventListener('input', () => {
      inp.value = inp.value.replace(/\D/g, '').slice(-1);
      if (inp.value && otpInputs[i + 1]) otpInputs[i + 1].focus();
      $('#btn-otp-validate').disabled = otpValue().length !== 6;
    });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Backspace' && !inp.value && otpInputs[i - 1]) otpInputs[i - 1].focus(); });
    inp.addEventListener('paste', (e) => {
      const digits = (e.clipboardData?.getData('text') ?? '').replace(/\D/g, '').slice(0, 6);
      if (digits.length) { e.preventDefault(); digits.split('').forEach((d, k) => { otpInputs[k].value = d; }); $('#btn-otp-validate').disabled = otpValue().length !== 6; }
    });
  });
  let otpEmail = null; // email the current OTP codes were sent to
  /** Generates a code and, unless visual, reports it so the OTP journey emails it. */
  async function sendOtp() {
    const code = otp.send();
    if (!code) return false;
    panel.setOtp(otp.code, otp.sends, config.otp.maxResends);
    $('#btn-otp-resend').disabled = otp.remaining === 0;
    $('#otp-help').textContent = otp.remaining
      ? `Revisa tu bandeja de entrada (y spam). Por tu seguridad podrás recibir hasta ${config.otp.maxResends} veces el código (quedan ${otp.remaining}).`
      : 'Ya no puedes solicitar más códigos.';
    if (visual) { diag.info('Modo visual: OTP sin envío (solo en el panel)'); return true; }
    await flow.requestOtp(code);
    return true;
  }
  function openOtp(p) {
    $('#otp-number').textContent = p.email;
    otpInputs.forEach((i) => { i.value = ''; });
    $('#otp-error').textContent = '';
    $('#btn-otp-validate').disabled = true;
    $('#otp-modal').hidden = false;
    otpInputs[0].focus();
  }
  /** "Siguiente" with valid contact data: identify + profile, email the OTP, open the modal. */
  async function startOtp(p, button) {
    if (button) button.disabled = true;
    try {
      if (!visual) {
        status('Enviando tu código de verificación…');
        await flow.identifyContact(p);
        saveSession();
      }
      if (otp.sends === 0 || otpEmail !== p.email) {
        if (otp.sends > 0 && otp.remaining === 0) { status('Ya no puedes solicitar más códigos.', 'error'); return; }
        await sendOtp();
        otpEmail = p.email;
      }
      status('');
      openOtp(p);
    } catch (err) {
      status(`No pudimos enviarte el código. Inténtalo de nuevo. ${presenterOn ? `[${err.step} · ${err.code}]` : ''}`, 'error');
    } finally {
      if (button) button.disabled = false;
    }
  }
  $('#btn-otp-resend').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      await sendOtp();
      $('#otp-error').textContent = '';
    } catch (err) {
      $('#otp-error').textContent = `No pudimos reenviar el código.${presenterOn ? ` [${err.step} · ${err.code}]` : ''}`;
    } finally {
      b.disabled = otp.remaining === 0;
    }
  });
  $('#btn-otp-validate').addEventListener('click', async () => {
    if (!otp.verify(otpValue())) { $('#otp-error').textContent = 'El código no es correcto.'; return; }
    $('#otp-modal').hidden = true;
    await reportStep1();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#otp-modal').hidden) $('#otp-modal').hidden = true; });

  async function reportStep1() {
    const btn = $('#btn-s1');
    btn.disabled = true;
    try {
      if (visual) {
        flow.restore({ person: pending1, lastStep: 1 });
        diag.info('Modo visual: paso 1 sin envío');
      } else {
        status('Guardando tu información…');
        await flow.completeStep1();
      }
      saveSession();
      status('');
      revealCurp();
      $('.invx-title').scrollIntoView({ behavior: 'smooth', block: 'start' });
      f1.curp.focus({ preventScroll: true });
    } catch (err) {
      status(`No pudimos registrar tu información. Inténtalo de nuevo. ${presenterOn ? `[${err.step} · ${err.code}]` : ''}`, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  // --- Step 2 ---------------------------------------------------------------------------------
  const f2 = $('#form-step2');
  let cpManual = false;
  function applyCp() {
    const cp = f2.cp.value.replace(/\D/g, '').slice(0, 5);
    f2.cp.value = cp;
    const sel = f2.coloniaSel;
    sel.replaceChildren(new Option('Selecciona…', ''));
    if (!isValidCp(cp)) { setManual(false); f2.municipio.value = ''; f2.estado.value = ''; return; }
    const hit = lookupCp(cp);
    if (hit) {
      setManual(false);
      hit.colonias.forEach((c) => sel.appendChild(new Option(c, c)));
      if (hit.colonias.length === 1) sel.value = hit.colonias[0];
      f2.municipio.value = hit.municipio;
      f2.estado.value = hit.estado;
    } else {
      setManual(true);
    }
  }
  function setManual(on) {
    cpManual = on;
    $('#cp-help').hidden = !on;
    f2.coloniaSel.hidden = on;
    f2.coloniaTxt.hidden = !on;
    for (const k of ['municipio', 'estado']) {
      f2[k].readOnly = !on;
      f2[k].tabIndex = on ? 0 : -1;
      if (on) f2[k].value = '';
    }
  }
  f2.cp.addEventListener('input', applyCp);
  f2.querySelectorAll('input[name="envio"]').forEach((r) => r.addEventListener('change', () => {
    $('#alt-address').hidden = f2.envio.value !== 'otro';
  }));
  f2.addEventListener('submit', async (e) => {
    e.preventDefault();
    let ok = true;
    ok = setError(f2.calle, f2.calle.value.trim() ? null : 'required') && ok;
    ok = setError(f2.numExt, f2.numExt.value.trim() ? null : 'required') && ok;
    ok = setError(f2.cp, isValidCp(f2.cp.value) ? null : (f2.cp.value ? 'invalid_cp' : 'required')) && ok;
    const colonia = cpManual ? f2.coloniaTxt.value.trim() : f2.coloniaSel.value;
    ok = setError(cpManual ? f2.coloniaTxt : f2.coloniaSel, colonia ? null : 'required') && ok;
    ok = setError(f2.municipio, f2.municipio.value.trim() ? null : 'required') && ok;
    ok = setError(f2.estado, f2.estado.value.trim() ? null : 'required') && ok;
    if (f2.envio.value === 'otro') {
      ok = setError(f2.altCalle, f2.altCalle.value.trim() ? null : 'required') && ok;
      ok = setError(f2.altNumExt, f2.altNumExt.value.trim() ? null : 'required') && ok;
      ok = setError(f2.altCp, isValidCp(f2.altCp.value) ? null : 'invalid_cp') && ok;
    }
    if (!ok) { f2.querySelector('[aria-invalid="true"]')?.focus(); return; }
    saveForm('step2', {
      calle: f2.calle.value, numExt: f2.numExt.value, numInt: f2.numInt.value, cp: f2.cp.value, colonia,
      municipio: f2.municipio.value, estado: f2.estado.value, envio: f2.envio.value,
      altCalle: f2.altCalle.value, altNumExt: f2.altNumExt.value, altCp: f2.altCp.value,
    });
    await reportAndGo(2, () => flow.completeStep(2), () => goToStep(3), e.submitter);
  });

  // --- Step 3 ---------------------------------------------------------------------------------
  const f3 = $('#form-step3');
  const pad = createSignaturePad($('#signature'), { onChange: (has) => { $('#signature-hint').hidden = has; } });
  $('#btn-clear-signature').addEventListener('click', () => pad.clear());
  window.addEventListener('resize', () => { if (!$('#screen-step3').hidden) pad.fit(); });
  let s3Choice = 'approve'; // last clicked result button (Enter = Aprobar)
  $('#btn-s3-approve').addEventListener('click', () => { s3Choice = 'approve'; });
  $('#btn-s3-reject').addEventListener('click', () => { s3Choice = 'reject'; });
  f3.addEventListener('submit', async (e) => {
    e.preventDefault();
    const sig = !pad.isEmpty();
    $('#signature-error').textContent = sig ? '' : 'Dibuja tu firma para continuar.';
    const checks = f3.privacy3.checked && f3.buro.checked;
    $('#s3-checks-error').textContent = checks ? '' : 'Acepta ambas casillas para continuar.';
    if (!sig || !checks) return;
    // Simulated credit check: the person chooses the result on screen. Enter = Aprobar (default button).
    const choice = [$('#btn-s3-approve'), $('#btn-s3-reject')];
    const wantsReject = (e.submitter?.value ?? s3Choice) === 'reject'; // s3Choice: browsers without e.submitter
    s3Choice = 'approve';
    choice.forEach((b) => { b.disabled = true; });
    try {
      if (wantsReject && flow.lastStep === 2 && !flow.rejected) {
        await reportAndGo(3, () => flow.reject(), showRejection, null, { lastStep: 2 });
      } else {
        await reportAndGo(3, () => flow.completeStep(3), showPreapproval, null);
      }
    } finally {
      choice.forEach((b) => { b.disabled = false; });
    }
  });
  /** Rejected (simulated): same spinner, then a neutral message. No reasons, no folio, no way on. */
  function showRejection() {
    rejectedShown = true;
    store.clear(); // closed: nothing of this application stays in the browser
    panel.setState(panelState());
    panel.setStatus(visual ? 'Modo visual: rechazo sin envíos.' : `Solicitud rechazada: ${config.events.rejected} enviado.`);
    f3.hidden = true;
    $('#s3-result').hidden = false;
    $('#s3-spinner').hidden = false;
    $('#s3-result-text').hidden = false;
    $('#s3-result-text').textContent = 'Estamos validando tu información…';
    $('#s3-result-text').classList.remove('invx-approved');
    $('#s3-icon').hidden = true;
    $('#s3-card').hidden = true;
    $('#s3-rejected').hidden = true;
    $('#btn-s3-continue').hidden = true;
    $('#s3-title').textContent = 'Validando tu información';
    setTimeout(() => {
      $('#s3-spinner').hidden = true;
      $('#s3-result-text').hidden = true;
      $('#s3-title').textContent = 'Gracias por tu solicitud';
      $('#s3-rejected-brand').textContent = config.selectedProduct?.brand ?? '';
      $('#s3-rejected').hidden = false;
      markRejected(3);
    }, 2500);
  }
  /** Stepper: steps before n done, n marked as not approved. */
  function markRejected(n) {
    document.querySelectorAll('.invx-stepper li').forEach((li) => {
      const k = Number(li.dataset.step);
      li.classList.toggle('invx-done', k < n);
      li.classList.remove('invx-active');
      li.classList.toggle('invx-rejected', k === n);
      if (k === n) li.setAttribute('aria-label', `${STEP_LABELS[k]}: no aprobada`);
      li.setAttribute('aria-current', k === n ? 'step' : 'false');
    });
  }
  function showPreapproval() {
    f3.hidden = true;
    $('#s3-result').hidden = false;
    $('#s3-spinner').hidden = false;
    $('#s3-result-text').textContent = 'Estamos validando tu información…';
    $('#s3-result-text').classList.remove('invx-approved');
    $('#s3-icon').hidden = true;
    $('#s3-card').hidden = true;
    $('#s3-title').textContent = 'Validando tu información';
    setTimeout(() => {
      $('#s3-spinner').hidden = true;
      $('#s3-icon').hidden = false;
      $('#s3-card').hidden = false;
      $('#s3-title').textContent = '¡Felicidades!';
      $('#s3-result-text').textContent = 'Tu tarjeta está Preaprobada.';
      $('#s3-result-text').classList.add('invx-approved');
      $('#btn-s3-continue').hidden = false;
      // Step 3 is done: the stepper moves on (✓ on 3, 4 active) while the result is shown.
      markStep(4);
    }, 2500);
  }
  $('#btn-s3-continue').addEventListener('click', async (e) => {
    const folio = makeFolio();
    await reportAndGo(4, () => flow.complete({ folio }), () => {
      $('#folio').textContent = folioLabel(folio);
      show('screen-step4', 4);
      store.clear(); // completed: nothing of this application stays in the browser
    }, e.currentTarget);
  });

  /** Report a step (unless visual) and move on only after confirmation. */
  async function reportAndGo(step, report, next, button, { lastStep = step } = {}) {
    if (button) button.disabled = true;
    try {
      if (visual) diag.info(`Modo visual: paso ${step} sin envío`);
      else { status('Guardando…'); await report(); }
      if (visual) flow.restore({ lastStep });
      saveSession();
      status('');
      next();
    } catch (err) {
      status(`No pudimos registrar este paso. Inténtalo de nuevo. ${presenterOn ? `[${err.step} · ${err.code}]` : ''}`, 'error');
    } finally {
      if (button) button.disabled = false;
    }
  }

  // --- Presenter actions ----------------------------------------------------------------------
  async function abandon() {
    if (visual) { panel.setStatus('Modo visual: no hay envíos.'); return; }
    try {
      const r = await flow.abandon();
      watcher.markSent(flow.lastStep);
      panel.setStatus(`Abandono enviado: quedó en el paso ${r.data.step} (${r.data.step_name}).`);
    } catch (err) {
      panel.setStatus(`No se envió el abandono: ${err.code}.`);
    }
  }

  // --- Automatic abandonment (client side) -----------------------------------------------------
  // The journey cannot detect abandonment, so the page sends it: after `abandon.inactivitySeconds`
  // without interaction, or when the page is closed / left (best effort). Once per pending step.
  const watcher = createAbandonWatcher({
    inactivityMs: config.abandon.inactivitySeconds * 1000,
    onPageExit: config.abandon.onPageExit,
    eligibleStep: () => (visual ? null : flow.abandonableStep()), // null once rejected
    onAbandon: async (reason) => {
      const r = await flow.abandon();
      diag.info(`Abandono automático (${reason})`);
      panel.setStatus(`Abandono automático (${reason}) enviado: quedó en el paso ${r.data.step} (${r.data.step_name}).`);
      return r;
    },
  });
  for (const type of ['pointerdown', 'keydown', 'input', 'scroll', 'touchstart']) {
    window.addEventListener(type, () => watcher.activity(), { capture: true, passive: true });
  }
  window.addEventListener('pagehide', () => { watcher.pageExit(); });
  setInterval(() => {
    watcher.tick();
    const left = watcher.remainingMs();
    panel.setAuto(left === null
      ? 'Abandono automático: inactivo'
      : `Abandono automático en ${Math.ceil(left / 1000)} s sin actividad`);
  }, 1000);
  async function presenterComplete() {
    if (visual) { panel.setStatus('Modo visual: no hay envíos.'); return; }
    try {
      await flow.complete();
      saveSession();
      panel.setStatus(`Solicitud completada: ${config.events.completed} enviado.`);
    } catch (err) {
      panel.setStatus(`No se envió la finalización: ${err.code}.`);
    }
  }
  // Fills every field the demo can fill (signature always by hand). Contact data: fictitious
  // in dry-run; in live mode only typed by the presenter, because the journey contacts it.
  function fillPersona(p, mine) {
    const fire = (input) => input.dispatchEvent(new Event('input', { bubbles: true }));
    if (!$('#s1-personal').disabled) {
      f1.nombres.value = p.nombres; f1.paterno.value = p.paterno; f1.materno.value = p.materno;
      if (mine) {
        // Presenter's own contact ("Mis datos", saved only in this browser): used in live mode too.
        if (mine.phone) { f1.phoneCountry.value = 'MX'; f1.phone.value = mine.phone; }
        if (mine.email) { f1.email.value = mine.email; f1.email2.value = mine.email; }
        [f1.phone, f1.email, f1.email2].forEach(fire);
      } else if (dryRun) {
        if (!f1.phone.value) { f1.phoneCountry.value = 'MX'; f1.phone.value = `555000000${PERSONAS.indexOf(p) + 1}`; }
        if (!f1.email.value) { f1.email.value = `${p.id}.demo@example.com`; f1.email2.value = f1.email.value; }
        [f1.phone, f1.email, f1.email2].forEach(fire);
      }
      f1.privacy.checked = true; f1.contact.checked = true;
      $('#consent-error').textContent = '';
    }
    f1.curp.value = p.curp;
    fire(f1.curp);
    f1.estadoCivil.value = p.estadoCivil;
    f1.ocupacion.value = p.ocupacion;
    if (p.domicilio) {
      f2.calle.value = p.domicilio.calle; f2.numExt.value = p.domicilio.numExt; f2.cp.value = p.domicilio.cp;
      applyCp();
    }
    f3.privacy3.checked = true; f3.buro.checked = true;
    const needsContact = !$('#s1-personal').disabled && (!f1.phone.value || !f1.email.value);
    panel.setStatus(needsContact
      ? `${p.label} cargada. Escribe tu celular y tu correo (ahí llegan los mensajes del journey) o guárdalos en «Mis datos»; la firma siempre es a mano.`
      : `${p.label} cargada en todos los pasos. La firma siempre es a mano.`);
    if (needsContact) (f1.phone.value ? f1.email : f1.phone).focus();
  }
  async function resetSession() {
    const results = await resetCustomerSession({ client, guard, identityStore });
    store.clear();
    diag.info('Reset sesión', { status: succeeded(results) ? 'ok' : 'failed', steps: results.map((r) => `${r.status} · ${r.step}`).join(' | ') });
    const keep = new URLSearchParams();
    for (const k of ['mode', 'presenter', 'debug', 'simulate-permission']) if (params.has(k)) keep.set(k, params.get(k));
    location.href = `${location.pathname}${keep.toString() ? `?${keep}` : ''}`;
  }
  async function copyResumeUrl() {
    if (flow.lastStep < 1 || flow.rejected) return;
    const url = flow.resumeUrl(flow.lastStep + 1);
    try { await navigator.clipboard.writeText(url); panel.setStatus('resume_url copiada.'); } catch { panel.setStatus(url); }
  }

  // --- Restore form data (same browser) ---------------------------------------------------------
  const a = formData.step1a;
  if (a) for (const [k, v] of Object.entries(a)) if (f1[k]) f1[k].value = v;
  emailOk();
  const b = formData.step1b;
  if (b) { for (const [k, v] of Object.entries(b)) if (f1[k]) f1[k].value = v; f1.curp.dispatchEvent(new Event('input')); }
  const c = formData.step2;
  if (c) {
    for (const k of ['calle', 'numExt', 'numInt', 'cp', 'altCalle', 'altNumExt', 'altCp']) f2[k].value = c[k] ?? '';
    applyCp();
    if (cpManual) { f2.coloniaTxt.value = c.colonia; f2.municipio.value = c.municipio; f2.estado.value = c.estado; } else f2.coloniaSel.value = c.colonia;
    f2.envio.value = c.envio ?? 'este';
    $('#alt-address').hidden = f2.envio.value !== 'otro';
  }
  if (session.lastStep >= 1 && session.person) { revealCurp(); }
}

main();
