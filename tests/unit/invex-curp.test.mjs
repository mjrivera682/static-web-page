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
    curp: withCheckDigit('TOIL900415MDFRBC0'), rfc: 'TOIL900415', sexo: 'MUJER', nacionalidad: 'MEXICANO',
    lugarNacimiento: 'CIUDAD DE MÉXICO', fechaNacimiento: '1990-04-15',
  });
});

test('CURP: century from the differentiator (digit → 19xx, letter → 20xx), lowercase accepted', () => {
  assert.equal(parseCurp(withCheckDigit('MECS010723MJCDSFA').toLowerCase()).value.fechaNacimiento, '2001-07-23');
  assert.equal(parseCurp(withCheckDigit('NARA851102HNLVZN0')).value.sexo, 'HOMBRE');
  assert.equal(parseCurp(withCheckDigit('NARA851102HNEVZN0')).value.nacionalidad, 'EXTRANJERO');
});

test('CURP: rejects only a bad format (length, letters/digits in the wrong place, unknown state, bad sex)', () => {
  assert.equal(parseCurp('').error, 'required');
  assert.equal(parseCurp('ABC').error, 'invalid_curp');
  assert.equal(parseCurp(withCheckDigit('TOIL900415MZZRBC0')).error, 'invalid_curp'); // state ZZ
  assert.equal(parseCurp('TOIL900415QDFRBC05').error, 'invalid_curp');                // sex Q
  assert.equal(parseCurp('TOIL901315MDFRBC05').error, 'invalid_curp');                // month 13
  assert.equal(parseCurp('TOIL900415MDFRBC0X').error, 'invalid_curp');                // last char not a digit
  assert.equal(parseCurp('TOIL900415MDFRBC051').error, 'invalid_curp');               // 19 characters
});

test('CURP: any well-formed CURP is accepted and fills the fields (check digit and calendar not verified)', () => {
  const good = withCheckDigit('TOIL900415MDFRBC0');
  const otherDigit = good.slice(0, 17) + String((Number(good[17]) + 1) % 10);
  const r = parseCurp(otherDigit);
  assert.equal(r.ok, true);
  assert.equal(r.value.rfc, 'TOIL900415');
  assert.equal(r.value.lugarNacimiento, 'CIUDAD DE MÉXICO');
  const feb31 = parseCurp('PEGJ850231HJCRRN07');
  assert.equal(feb31.ok, true);
  assert.equal(feb31.value.fechaNacimiento, '1985-02-31');
  assert.equal(feb31.value.sexo, 'HOMBRE');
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
