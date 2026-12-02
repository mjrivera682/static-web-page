// Resume link per step, without a backend: ?r=<base64url of {v, s, p, n, k}>.
//   v: token version (1) · s: session id (UUID) · p: pending step (1..4) · n: first name
//   k: product code (optional; older links without it open the default product)
// No email, phone or any other personal identifier travels in the URL.

export const STEP_NAMES = Object.freeze({
  1: 'informacion_personal', 2: 'domicilio', 3: 'validacion_crediticia', 4: 'confirmacion',
});
const UUID_RE = /^[0-9a-f-]{16,64}$/i;
const PRODUCT_RE = /^[A-Z0-9_]{2,40}$/;

function b64urlEncode(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(token) {
  const b64 = token.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((token.length + 3) % 4);
  const bin = atob(b64);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** First given name only, letters/spaces/hyphens, max 30 chars. */
export function safeFirstName(name) {
  const first = String(name ?? '').trim().split(/\s+/)[0] ?? '';
  return first.replace(/[^\p{L}'-]/gu, '').slice(0, 30);
}

export function encodeResumeToken({ sessionId, pendingStep, firstName, productCode }) {
  if (!UUID_RE.test(String(sessionId))) throw new Error('invalid session id');
  if (![1, 2, 3, 4].includes(pendingStep)) throw new Error('pending step must be 1..4');
  const o = { v: 1, s: String(sessionId), p: pendingStep, n: safeFirstName(firstName) };
  if (productCode !== undefined && productCode !== null) {
    if (!PRODUCT_RE.test(String(productCode))) throw new Error('invalid product code');
    o.k = String(productCode);
  }
  return b64urlEncode(JSON.stringify(o));
}

/** @returns {{sessionId, pendingStep, firstName, productCode}|null} null for any malformed token */
export function decodeResumeToken(token) {
  try {
    if (!/^[A-Za-z0-9_-]{8,400}$/.test(String(token ?? ''))) return null;
    const o = JSON.parse(b64urlDecode(token));
    if (o?.v !== 1 || !UUID_RE.test(String(o.s)) || ![1, 2, 3, 4].includes(o.p)) return null;
    const keys = Object.keys(o).sort().join(',');
    if (keys !== 'n,p,s,v' && keys !== 'k,n,p,s,v') return null; // nothing else may travel in the token
    if ('k' in o && !PRODUCT_RE.test(String(o.k))) return null;
    return { sessionId: o.s, pendingStep: o.p, firstName: safeFirstName(o.n), productCode: o.k ?? null };
  } catch {
    return null;
  }
}

/** Base resume URL (no UTM). The Journey appends utm_* per channel. */
export function buildResumeUrl(pageUrl, token) {
  const u = new URL(pageUrl);
  u.search = '';
  u.hash = '';
  u.searchParams.set('r', token);
  return u.toString();
}

/** Per-channel variant, as documented for the Journey templates. */
export function withUtm(resumeUrl, medium) {
  const u = new URL(resumeUrl);
  u.searchParams.set('utm_source', 'indigitall');
  u.searchParams.set('utm_medium', medium);
  u.searchParams.set('utm_campaign', 'invex_recovery');
  return u.toString();
}
