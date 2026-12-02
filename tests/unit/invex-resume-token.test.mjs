import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeResumeToken, decodeResumeToken, buildResumeUrl, withUtm, safeFirstName,
} from '../../demos/invex-solicitud-tdc/js/resume-token.js';

const SID = '6f1c2a9e-4b7d-4c1e-9a3f-2d5b8e7c1a04';
const PAGE = 'https://mjrivera682.github.io/static-web-page/demos/invex-solicitud-tdc/';

test('round trip: session, pending step and first name only', () => {
  const t = encodeResumeToken({ sessionId: SID, pendingStep: 2, firstName: 'María Fernanda' });
  assert.match(t, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeResumeToken(t), { sessionId: SID, pendingStep: 2, firstName: 'María', productCode: null });
});

test('no PII in the token: exactly v, s, p, n', () => {
  const t = encodeResumeToken({ sessionId: SID, pendingStep: 3, firstName: 'Ana' });
  const json = JSON.parse(Buffer.from(t, 'base64url').toString('utf8'));
  assert.deepEqual(Object.keys(json).sort(), ['n', 'p', 's', 'v']);
  assert.ok(!/@|\d{8,}/.test(JSON.stringify(json).replace(SID, '')), 'no email or phone-like data');
});

test('tampered or extended tokens are rejected', () => {
  const withEmail = Buffer.from(JSON.stringify({ v: 1, s: SID, p: 2, n: 'Ana', e: 'ana@example.com' })).toString('base64url');
  assert.equal(decodeResumeToken(withEmail), null);
  assert.equal(decodeResumeToken(Buffer.from(JSON.stringify({ v: 1, s: SID, p: 9, n: 'Ana' })).toString('base64url')), null);
  assert.equal(decodeResumeToken('not-a-token!'), null);
  assert.equal(decodeResumeToken(''), null);
  assert.throws(() => encodeResumeToken({ sessionId: 'x', pendingStep: 2, firstName: 'A' }));
});

test('first name is sanitized (no symbols, digits or extra words)', () => {
  assert.equal(safeFirstName('  José   Luis '), 'José');
  assert.equal(safeFirstName('<script>'), 'script');
  assert.equal(safeFirstName('Ana123'), 'Ana');
});

test('resume URL keeps only ?r=; per-channel variant adds utm_*', () => {
  const t = encodeResumeToken({ sessionId: SID, pendingStep: 2, firstName: 'Ana' });
  const url = buildResumeUrl(`${PAGE}?presenter=1&mode=dry-run#x`, t);
  assert.equal(url, `${PAGE}?r=${t}`);
  const wa = new URL(withUtm(url, 'whatsapp'));
  assert.equal(wa.searchParams.get('utm_source'), 'indigitall');
  assert.equal(wa.searchParams.get('utm_medium'), 'whatsapp');
  assert.equal(wa.searchParams.get('utm_campaign'), 'invex_recovery');
  assert.equal(wa.searchParams.get('r'), t);
});

test('optional product code travels as k (no PII); malformed k is rejected', () => {
  const t = encodeResumeToken({ sessionId: SID, pendingStep: 2, firstName: 'Ana', productCode: 'TDC_VOYAGE' });
  const json = JSON.parse(Buffer.from(t, 'base64url').toString('utf8'));
  assert.deepEqual(Object.keys(json).sort(), ['k', 'n', 'p', 's', 'v']);
  assert.equal(decodeResumeToken(t).productCode, 'TDC_VOYAGE');
  const bad = Buffer.from(JSON.stringify({ v: 1, s: SID, p: 2, n: 'Ana', k: 'a@b.com' })).toString('base64url');
  assert.equal(decodeResumeToken(bad), null);
  assert.throws(() => encodeResumeToken({ sessionId: SID, pendingStep: 2, firstName: 'A', productCode: 'x y' }));
});
