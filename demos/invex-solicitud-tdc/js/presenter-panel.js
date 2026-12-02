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
 * @param {object} h  handlers: onAbandon, onComplete, onPersona(persona), onReset, onCopy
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

  const actions = el(doc, 'div', { class: 'invx-presenter-actions' });
  const abandon = el(doc, 'button', { type: 'button', class: 'invx-btn-primary', disabled: true }, 'Simular abandono ahora');
  const complete = el(doc, 'button', { type: 'button', class: 'invx-btn-secondary', disabled: true }, 'Marcar como completada');
  const copy = el(doc, 'button', { type: 'button', class: 'invx-btn-secondary', disabled: true }, 'Copiar resume_url');
  const reset = el(doc, 'button', { type: 'button', class: 'invx-btn-secondary' }, 'Reset sesión');
  actions.append(abandon, complete, copy, reset);

  const status = el(doc, 'p', { class: 'invx-presenter-status', role: 'status', 'aria-live': 'polite' });
  const logBox = el(doc, 'details', { class: 'invx-presenter-logbox' });
  const logSummary = el(doc, 'summary', {}, 'Registro de llamadas (0)');
  const log = el(doc, 'ol', { class: 'invx-presenter-log' });
  logBox.append(logSummary, log);
  box.append(head, mode, otp, personaRow, actions, status, logBox);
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
    for (const b of [abandon, complete, copy, reset, fill]) b.dataset.wasDisabled = b.disabled ? '1' : '';
    [abandon, complete, copy, reset, fill].forEach((b) => { b.disabled = true; });
    try { await fn(); } finally {
      [abandon, complete, copy, reset, fill].forEach((b) => { b.disabled = b.dataset.wasDisabled === '1'; });
    }
  };
  minimize.addEventListener('click', () => setMinimized(true));
  pill.addEventListener('click', () => setMinimized(false));
  fill.addEventListener('click', () => {
    const p = PERSONAS.find((x) => x.id === persona.value);
    if (p) h.onPersona?.(p);
  });
  abandon.addEventListener('click', busy(() => h.onAbandon?.()));
  complete.addEventListener('click', busy(() => h.onComplete?.()));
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
    /** Enable controls according to the flow state. */
    setState({ identified, lastStep, visual }) {
      abandon.disabled = !identified || lastStep < 1 || lastStep >= 4;
      complete.disabled = !identified || lastStep >= 4;
      copy.disabled = lastStep < 1;
      if (visual) { abandon.title = complete.title = 'Modo visual: sin envíos a indigitall'; }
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
