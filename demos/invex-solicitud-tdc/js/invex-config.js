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

  need(typeof c.product === 'string' && c.product.trim().length > 0, 'product is required (also sent as producto_de_interes)');
  need(typeof c.productCode === 'string' && /^[A-Z0-9_]+$/.test(c.productCode), 'productCode must be UPPER_SNAKE_CASE (sent in every event)');
  need(typeof c.origen === 'string' && /^[a-z0-9_]+$/.test(c.origen), 'origen must be lowercase letters, digits and _');
  need(Boolean(COUNTRIES[c.defaultCountry]), 'defaultCountry must be a supported country');

  const ev = c.events ?? {};
  for (const k of ['step', 'abandoned', 'otp']) need(EVENT_RE.test(ev[k] ?? ''), `events.${k} must be an event code (snake_case)`);
  need(new Set([ev.step, ev.abandoned, ev.otp]).size === 3, 'events must be three different codes');

  need(Number.isInteger(c.abandon?.inactivitySeconds) && c.abandon.inactivitySeconds >= 15 && c.abandon.inactivitySeconds <= 3600,
    'abandon.inactivitySeconds must be an integer 15..3600');
  need(typeof c.abandon?.onPageExit === 'boolean', 'abandon.onPageExit must be true or false');
  need(Number.isInteger(c.otp?.maxResends) && c.otp.maxResends >= 1 && c.otp.maxResends <= 10, 'otp.maxResends must be an integer 1..10');
  need(Number.isInteger(c.flow?.operationTimeoutMs) && c.flow.operationTimeoutMs >= 1000, 'flow.operationTimeoutMs must be ≥ 1000');
  return problems;
}
