// Validator for invex.config.json. This demo has its own schema (multi-step application),
// so it does not use shared/js/config.js, which validates single-form demo.config.json files.

import { COUNTRIES } from '../../../shared/js/countries.js';

export const APP_KEY_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVENT_RE = /^[a-z][a-z0-9_]{2,63}$/;

/** @returns {string[]} problems; empty when valid */
export function validateInvexConfig(c) {
  const problems = [];
  const need = (cond, msg) => { if (!cond) problems.push(msg); };
  if (!c || typeof c !== 'object') return ['config must be an object'];

  need(c.schemaVersion === 1, 'schemaVersion must be 1');
  need(c.slug === 'invex-solicitud-tdc', 'slug must be "invex-solicitud-tdc"');
  need(['live', 'dry-run'].includes(c.mode), 'mode must be "live" or "dry-run"');

  const ind = c.indigitall ?? {};
  need(ind.sdkVersion === '4.18.1', 'indigitall.sdkVersion must be "4.18.1" (single SDK copy in /indigitall/)');
  need(typeof ind.appKey === 'string' && APP_KEY_RE.test(ind.appKey), 'indigitall.appKey must be a Web SDK App Key (UUID)');
  need(ind.urlDeviceApi === null || /^https:\/\/\S+\/v1$/.test(ind.urlDeviceApi ?? ''), 'indigitall.urlDeviceApi must be null (EU1) or an https …/v1 URL');
  need(ind.pushMode === 'enabled', 'indigitall.pushMode must be "enabled" (SDK 4.18.1 link() requires Web Push)');
  need(['DEBUG', 'INFO', 'WARNING', 'ERROR'].includes(ind.logLevel), 'indigitall.logLevel must be DEBUG, INFO, WARNING or ERROR');

  const products = Array.isArray(c.products) ? c.products : [];
  need(products.length >= 1 && products.length <= 10, 'products must list 1..10 cards');
  products.forEach((p, i) => {
    need(typeof p?.code === 'string' && /^[A-Z0-9_]{2,40}$/.test(p.code), `products[${i}].code must be UPPER_SNAKE_CASE (sent in every event)`);
    need(typeof p?.name === 'string' && p.name.trim().length > 0, `products[${i}].name is required (also written as producto_de_interes)`);
    need(typeof p?.brand === 'string' && p.brand.trim().length > 0, `products[${i}].brand is required`);
    need(typeof p?.card === 'string' && /^[a-z0-9-]+$/.test(p.card), `products[${i}].card must be a lowercase slug (assets/card-<slug>.png)`);
    need(/^https:\/\/\S+$/.test(p?.url ?? ''), `products[${i}].url must be an https URL (sent as product_url)`);
    need(typeof p?.claim === 'string', `products[${i}].claim is required`);
    need(Array.isArray(p?.benefits) && p.benefits.every((b) => typeof b?.title === 'string' && typeof b?.text === 'string'),
      `products[${i}].benefits must be a list of {title, text}`);
  });
  need(new Set(products.map((p) => p?.code)).size === products.length, 'products codes must be unique');
  need(products.some((p) => p?.code === c.defaultProduct), 'defaultProduct must be one of products[].code');
  need(typeof c.origen === 'string' && /^[a-z0-9_]+$/.test(c.origen), 'origen must be lowercase letters, digits and _');
  need(Boolean(COUNTRIES[c.defaultCountry]), 'defaultCountry must be a supported country');

  const ev = c.events ?? {};
  for (const k of ['otp', 'abandoned', 'completed', 'rejected']) need(EVENT_RE.test(ev[k] ?? ''), `events.${k} must be an event code (snake_case)`);
  need(new Set([ev.otp, ev.abandoned, ev.completed, ev.rejected]).size === 4, 'events must be four different codes');

  need(Number.isInteger(c.abandon?.inactivitySeconds) && c.abandon.inactivitySeconds >= 15 && c.abandon.inactivitySeconds <= 3600,
    'abandon.inactivitySeconds must be an integer 15..3600');
  need(typeof c.abandon?.onPageExit === 'boolean', 'abandon.onPageExit must be true or false');
  need(Number.isInteger(c.otp?.maxResends) && c.otp.maxResends >= 1 && c.otp.maxResends <= 10, 'otp.maxResends must be an integer 1..10');
  need(Number.isInteger(c.flow?.operationTimeoutMs) && c.flow.operationTimeoutMs >= 1000, 'flow.operationTimeoutMs must be ≥ 1000');
  return problems;
}

/**
 * Selects the card being requested. Sets config.product / productCode / productUrl, which
 * the step flow reads on every write and event. Unknown codes fall back to defaultProduct.
 * @returns the selected product entry
 */
export function selectProduct(c, code) {
  const p = c.products.find((x) => x.code === code) ?? c.products.find((x) => x.code === c.defaultProduct);
  c.product = p.name;
  c.productCode = p.code;
  c.productUrl = p.url;
  c.selectedProduct = p;
  return p;
}
