import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateInvexConfig, selectProduct } from '../../demos/invex-solicitud-tdc/js/invex-config.js';

const base = JSON.parse(readFileSync(new URL('../../demos/invex-solicitud-tdc/invex.config.json', import.meta.url), 'utf8'));

test('invex.config.json is valid', () => {
  assert.deepEqual(validateInvexConfig(base), []);
});

test('push must stay enabled and the SDK version pinned to the single copy', () => {
  const c = structuredClone(base);
  c.indigitall.pushMode = 'disabled';
  c.indigitall.sdkVersion = '4.9.1';
  const p = validateInvexConfig(c).join(' | ');
  assert.ok(p.includes('pushMode') && p.includes('sdkVersion'));
});

test('events must be four different snake_case codes', () => {
  const c = structuredClone(base);
  c.events.abandoned = c.events.completed;
  let p = validateInvexConfig(c).join(' | ');
  assert.ok(p.includes('four different'));
  c.events.abandoned = base.events.abandoned;
  c.events.rejected = c.events.completed;
  assert.ok(validateInvexConfig(c).join(' | ').includes('four different'));
  delete c.events.rejected;
  assert.ok(validateInvexConfig(c).join(' | ').includes('events.rejected'));
  c.events.abandoned = 'Invex Abandoned';
  p = validateInvexConfig(c).join(' | ');
  assert.ok(p.includes('events.abandoned'));
});

test('otp and timeout bounded; mode only live/dry-run', () => {
  const c = structuredClone(base);
  c.otp.maxResends = 0;
  c.flow.operationTimeoutMs = 10;
  c.mode = 'prod';
  const p = validateInvexConfig(c).join(' | ');
  for (const s of ['otp.maxResends', 'operationTimeoutMs', 'mode']) assert.ok(p.includes(s), s);
});

test('appKey must be a UUID; urlDeviceApi null or https …/v1', () => {
  const c = structuredClone(base);
  c.indigitall.appKey = 'server-key-123';
  c.indigitall.urlDeviceApi = 'http://x/v2';
  const p = validateInvexConfig(c).join(' | ');
  assert.ok(p.includes('appKey') && p.includes('urlDeviceApi'));
});

test('abandon: inactivitySeconds bounded, onPageExit boolean', () => {
  const c = structuredClone(base);
  c.abandon.inactivitySeconds = 5;
  c.abandon.onPageExit = 'yes';
  const p = validateInvexConfig(c).join(' | ');
  assert.ok(p.includes('abandon.inactivitySeconds') && p.includes('abandon.onPageExit'));
});

test('products: three cards with code, name and https url; defaultProduct must exist', () => {
  assert.deepEqual(base.products.map((p) => p.code), ['TDC_SAMS_CLUB', 'TDC_HILTON_HONORS', 'TDC_VOYAGE']);
  const c = structuredClone(base);
  c.products[0].url = 'http://x';
  c.products[1].code = 'hilton';
  c.defaultProduct = 'NOPE';
  const p = validateInvexConfig(c).join(' | ');
  for (const s of ['products[0].url', 'products[1].code', 'defaultProduct']) assert.ok(p.includes(s), s);
});

test('selectProduct sets product, productCode and productUrl; unknown → default', () => {
  const c = structuredClone(base);
  assert.equal(selectProduct(c, 'TDC_VOYAGE').code, 'TDC_VOYAGE');
  assert.equal(c.product, 'Tarjeta de Crédito VOYAGE INVEX');
  assert.match(c.productUrl, /GADS_VY_CON_SEARCH_VIAJES_PND$/);
  selectProduct(c, 'OTRA');
  assert.equal(c.productCode, 'TDC_HILTON_HONORS');
});
