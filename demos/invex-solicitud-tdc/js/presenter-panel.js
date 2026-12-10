// Presenter panel (?presenter=1 or Ctrl+Shift+P). Independent from ?debug=1.
// Shows the simulated OTP, a live log of SDK calls (payloads already masked by
// diagnostics.js) and the demo controls. Never shows unmasked personal data.

import { PERSONAS } from './personas.js';

function el(doc, tag, attrs = {}, text) {
  const n = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  if (text !== undefined) n.textContent = text;
  return n;
}

/**
 * @param {Document} doc
 * @param {object} h  handlers: onAbandon, onComplete, onToggleReject, onPersona(persona), onReset, onCopy
 */
export function createPresenterPanel(doc, h) {
  const box = el(doc, 'aside', { class: 'invx-presenter', 'aria-label': 'Panel del presentador', hidden: true });
  const head = el(doc, 'div', { class: 'invx-presenter-head' });
  const title = el(doc, 'strong', {}, 'Panel del presentador');
  const minimize = el(doc, 'button', { type: 'button', class: 'invx-presenter-min', 'aria-label': 'Minimizar panel', title: 'Minimizar (Ctrl+Shift+P)' }, '–');
  head.append(title, minimize);

  // Minimized state: a small pill that keeps the OTP visible and reopens the panel.
  const pill = el(doc, 'button', { type: 'button', class: 'invx-presenter-pill', hidden: true, 'aria-label': 'Abrir panel del presentador', title: 'Abrir panel (Ctrl+Shift+P)' });
  const pillLabel = el(doc, 'span', {}, 'Presentador');
  const pillOtp = el(doc, 'span', { class: 'invx-presenter-pill-otp', hidden: true });
  pill.append(pillLabel, pillOtp);

  const mode = el(doc, 'p', { class: 'invx-presenter-mode' });
  const otp = el(doc, 'p', { class: 'invx-presenter-otp' }, 'OTP: —');

  const personaRow = el(doc, 'div', { class: 'invx-presenter-row' });
  const persona = el(doc, 'select', { 'aria-label': 'Persona demo' });
  persona.appendChild(el(doc, 'option', { value: '' }, 'Persona demo…'));
  for (const p of PERSONAS) persona.appendChild(el(doc, 'option', { value: p.id }, p.label));
  const fill = el(doc, 'button', { type: 'button', class: 'invx-btn-secondary' }, 'Rellenar');
  personaRow.append(persona, fill);

  // "Mis datos": the presenter's own phone/email for "Rellenar". Stored only in this browser's
  // localStorage (never in the repo, never sent anywhere by the panel itself).
  const CONTACT_KEY = 'demo.invex-solicitud-tdc.presenterContact';
  const mine = el(doc, 'details', { class: 'invx-presenter-mine' });
  const mineSummary = el(doc, 'summary', {}, 'Mis datos para «Rellenar»');
  const minePhone = el(doc, 'input', { type: 'tel', inputmode: 'tel', placeholder: 'Celular (10 dígitos)', 'aria-label': 'Mi celular', autocomplete: 'off' });
  const mineEmail = el(doc, 'input', { type: 'email', placeholder: 'Correo', 'aria-label': 'Mi correo', autocomplete: 'off' });
  const mineSave = el(doc, 'button', { type: 'button', class: 'invx-btn-secondary' }, 'Guardar');
  const mineClear = el(doc, 'button', { type: 'button', class: 'invx-btn-secondary' }, 'Borrar');
  const mineNote = el(doc, 'p', { class: 'invx-presenter-note' }, 'Solo se guardan en este navegador.');
  const mineBtns = el(doc, 'div', { class: 'invx-presenter-row' });
  mineBtns.append(mineSave, mineClear);
  mine.append(mineSummary, minePhone, mineEmail, mineBtns, mineNote);
  const storage = () => { try { return doc.defaultView?.localStorage ?? null; } catch { return null; } };
  const readContact = () => {
    try { const c = JSON.parse(storage()?.getItem(CONTACT_KEY) ?? 'null'); return c && (c.phone || c.email) ? c : null; } catch { return null; }
  };
  const syncMine = () => {
    const c = readContact();
    minePhone.value = c?.phone ?? ''; mineEmail.value = c?.email ?? '';
    mineSummary.textContent = c ? 'Mis datos para «Rellenar» ✓' : 'Mis datos para «Rellenar»';
  };
  syncMine();

  const actions = el(doc, 'div', { class: 'invx-presenter-actions' });
  const abandon = el(doc, 'button', { type: 'button', class: 'invx-btn-primary', disabled: true }, 'Simular abandono ahora');
  const complete = el(doc, 'button', { type: 'button', class: 'invx-btn-secondary', disabled: true }, 'Marcar como completada');
  // Toggle: armed, the next step-3 submission comes back rejected (invex_application_rejected).
  const reject = el(doc, 'button', { type: 'button', class: 'invx-btn-secondary invx-presenter-toggle', 'aria-pressed': 'false', disabled: true }, 'Simular rechazo crediticio');
  const rejectNote = el(doc, 'p', { class: 'invx-presenter-note invx-presenter-reject-note' });
  const copy = el(doc, 'button', { type: 'button', class: 'invx-btn-secondary', disabled: true }, 'Copiar resume_url');
  const reset = el(doc, 'button', { type: 'button', class: 'invx-btn-secondary' }, 'Reset sesión');
  actions.append(abandon, reject, complete, copy, reset);

  const status = el(doc, 'p', { class: 'invx-presenter-status', role: 'status', 'aria-live': 'polite' });
  const auto = el(doc, 'p', { class: 'invx-presenter-auto' }, 'Abandono automático: inactivo');
  const logBox = el(doc, 'details', { class: 'invx-presenter-logbox' });
  const logSummary = el(doc, 'summary', {}, 'Registro de llamadas (0)');
  const log = el(doc, 'ol', { class: 'invx-presenter-log' });
  logBox.append(logSummary, log);
  box.append(head, mode, otp, personaRow, mine, actions, rejectNote, auto, status, logBox);
  doc.body.append(box, pill);
  let logCount = 0;

  const MIN_KEY = 'demo.invex-solicitud-tdc.presenterMinimized';
  const readMin = () => {
    try {
      const v = doc.defaultView?.localStorage.getItem(MIN_KEY);
      if (v !== null && v !== undefined) return v === '1';
    } catch { /* storage unavailable */ }
    return Boolean(doc.defaultView?.matchMedia?.('(max-width: 640px)').matches); // phones start minimized
  };
  let enabled = false;
  let minimized = false;
  function render() {
    box.hidden = !enabled || minimized;
    pill.hidden = !enabled || !minimized;
  }
  function setMinimized(v) {
    minimized = v;
    try { doc.defaultView?.localStorage.setItem(MIN_KEY, v ? '1' : '0'); } catch { /* ignore */ }
    render();
    (v ? pill : minimize).focus();
  }

  const busy = (fn) => async () => {
    const all = [abandon, reject, complete, copy, reset, fill];
    for (const b of all) b.dataset.wasDisabled = b.disabled ? '1' : '';
    all.forEach((b) => { b.disabled = true; });
    try { await fn(); } finally {
      all.forEach((b) => { b.disabled = b.dataset.wasDisabled === '1'; });
    }
  };
  minimize.addEventListener('click', () => setMinimized(true));
  pill.addEventListener('click', () => setMinimized(false));
  fill.addEventListener('click', () => {
    const p = PERSONAS.find((x) => x.id === persona.value);
    if (p) h.onPersona?.(p, readContact());
  });
  mineSave.addEventListener('click', () => {
    const c = { phone: minePhone.value.replace(/\D/g, ''), email: mineEmail.value.trim().toLowerCase() };
    try { storage()?.setItem(CONTACT_KEY, JSON.stringify(c)); status.textContent = 'Tus datos se usarán al pulsar «Rellenar».'; } catch { status.textContent = 'Este navegador no permite guardar datos.'; }
    syncMine();
  });
  mineClear.addEventListener('click', () => {
    try { storage()?.removeItem(CONTACT_KEY); } catch { /* ignore */ }
    syncMine();
    status.textContent = 'Tus datos se borraron de este navegador.';
  });
  abandon.addEventListener('click', busy(() => h.onAbandon?.()));
  complete.addEventListener('click', busy(() => h.onComplete?.()));
  reject.addEventListener('click', () => h.onToggleReject?.());
  copy.addEventListener('click', () => h.onCopy?.());
  reset.addEventListener('click', busy(() => h.onReset?.()));
  doc.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && (e.key === 'P' || e.key === 'p')) {
      e.preventDefault();
      if (!enabled) { enabled = true; minimized = false; render(); } else setMinimized(!minimized);
    }
  });

  return {
    show() { enabled = true; minimized = readMin(); render(); },
    setMode(text) { mode.textContent = text; },
    setOtp(code, sends, max) {
      otp.textContent = code ? `OTP simulado: ${code} (envío ${sends}/${max})` : 'OTP: —';
      pillOtp.textContent = code ? `OTP ${code}` : '';
      pillOtp.hidden = !code;
    },
    setStatus(text) { status.textContent = text; },
    /** Countdown / state of the automatic abandonment. */
    setAuto(text) { if (auto.textContent !== text) auto.textContent = text; },
    /** Enable controls according to the flow state. */
    setState({ identified, lastStep, visual, rejected = false, rejectArmed = false }) {
      abandon.disabled = rejected || !identified || lastStep < 1 || lastStep >= 4;
      complete.disabled = rejected || !identified || lastStep >= 4;
      copy.disabled = rejected || lastStep < 1; // a rejected application is not resumed
      abandon.title = complete.title = visual ? 'Modo visual: sin envíos a indigitall' : '';
      // Rejection: only while step 3 (Validación crediticia) is pending. Visual mode: screen only, no sends.
      const step3Pending = lastStep === 2 && (identified || visual);
      reject.disabled = rejected || !step3Pending;
      reject.setAttribute('aria-pressed', rejectArmed && !rejected ? 'true' : 'false');
      reject.textContent = rejectArmed && !rejected ? 'Rechazo armado · desarmar' : 'Simular rechazo crediticio';
      if (rejected) {
        abandon.title = complete.title = reject.title = 'Solicitud rechazada: está cerrada';
        rejectNote.textContent = 'Solicitud rechazada: ya no hay abandono ni finalización. «Reset sesión» abre una nueva.';
      } else if (rejectArmed && step3Pending) {
        reject.title = '';
        rejectNote.textContent = 'La próxima validación saldrá rechazada.';
      } else {
        reject.title = step3Pending ? '' : 'Solo mientras el paso 3 (Validación crediticia) está pendiente';
        rejectNote.textContent = step3Pending ? '' : 'Rechazo: disponible solo con el paso 3 pendiente.';
      }
    },
    /** One diagnostics entry (payloads already masked). */
    log(entry) {
      const li = el(doc, 'li', { class: `invx-log-${entry.level}` });
      const head2 = [entry.at.slice(11, 19), entry.level.toUpperCase(), entry.step ?? entry.message, entry.ms !== undefined ? `${entry.ms} ms` : '']
        .filter(Boolean).join(' · ');
      li.appendChild(el(doc, 'strong', {}, head2));
      const body = entry.payload ?? entry.response ?? entry.error ?? entry.data;
      if (body !== undefined && body !== null) li.appendChild(el(doc, 'pre', {}, JSON.stringify(body, null, 2)));
      log.prepend(li);
      logCount += 1;
      logSummary.textContent = `Registro de llamadas (${logCount})`;
    },
  };
}
