import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCurp, curpCheckDigit, withCheckDigit } from '../../demos/invex-solicitud-tdc/js/curp.js';
import { PERSONAS } from '../../demos/invex-solicitud-tdc/js/personas.js';
import { lookupCp, isValidCp, CP_CATALOG } from '../../demos/invex-solicitud-tdc/js/cp-catalog.js';
import { createOtp } from '../../demos/invex-solicitud-tdc/js/otp.js';

// All CURPs here are synthetic (fictitious personas), built with a valid check digit.

test('CURP: derives RFC without homoclave, sex, nationality, place and date of birth', () => {
  const r = parseCurp(withCheckDigit('TOIL900415MDFRBC0'));
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, {
    curp: withCheckDigit('TOIL900415MDFRBC0'), rfc: 'TOIL900415', sexo: 'MUJER', nacionalidad: 'MEXICANA',
    lugarNacimiento: 'CIUDAD DE MÉXICO', fechaNacimiento: '1990-04-15',
  });
});

test('CURP: century from the differentiator (digit → 19xx, letter → 20xx), lowercase accepted', () => {
  assert.equal(parseCurp(withCheckDigit('MECS010723MJCDSFA').toLowerCase()).value.fechaNacimiento, '2001-07-23');
  assert.equal(parseCurp(withCheckDigit('NARA851102HNLVZN0')).value.sexo, 'HOMBRE');
  assert.equal(parseCurp(withCheckDigit('NARA851102HNEVZN0')).value.nacionalidad, 'EXTRANJERA');
});

test('CURP: rejects bad format, wrong check digit, impossible date, unknown state', () => {
  const good = withCheckDigit('TOIL900415MDFRBC0');
  const wrongDigit = good.slice(0, 17) + String((Number(good[17]) + 1) % 10);
  assert.equal(parseCurp('').error, 'required');
  assert.equal(parseCurp('ABC').error, 'invalid_curp');
  assert.equal(parseCurp(wrongDigit).error, 'invalid_check_digit');
  assert.equal(parseCurp(withCheckDigit('TOIL900231MDFRBC0')).error, 'invalid_date');
  assert.equal(parseCurp(withCheckDigit('TOIL900415MZZRBC0')).error, 'invalid_curp');
});

test('check digit is a single digit and personas are valid and fictitious', () => {
  assert.match(curpCheckDigit('TOIL900415MDFRBC0'), /^\d$/);
  for (const p of PERSONAS) {
    assert.equal(parseCurp(p.curp).ok, true, p.id);
    assert.ok(!('email' in p) && !('phone' in p), 'phone and email are always typed live');
  }
});

test('CP catalog: ~20 codes, 5 digits, lookup and fallback', () => {
  const codes = Object.keys(CP_CATALOG);
  assert.ok(codes.length >= 20);
  assert.ok(codes.every((c) => /^\d{5}$/.test(c)));
  assert.equal(lookupCp('06700').municipio, 'Cuauhtémoc');
  assert.equal(lookupCp('64000').estado, 'Nuevo León');
  assert.equal(lookupCp('99999'), null);
  assert.equal(isValidCp('0670'), false);
});

test('OTP: 6 digits, limited sends, verify', () => {
  let n = 0;
  const otp = createOtp({ maxResends: 4, random: () => [123456, 42, 7, 999999, 1][n++] });
  assert.equal(otp.send(), '123456');
  assert.ok(otp.verify('123 456'));
  assert.equal(otp.send(), '000042');
  assert.equal(otp.verify('123456'), false);
  otp.send(); otp.send();
  assert.equal(otp.remaining, 0);
  assert.equal(otp.send(), null);
});
