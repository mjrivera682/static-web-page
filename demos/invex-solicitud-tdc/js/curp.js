// Local CURP parsing (no RENAPO). Derives what the real form autocompletes:
// RFC without homoclave, sex, nationality and place of birth. Data stays in the browser.
// Demo rule: ANY CURP with the official format is accepted (18 characters: letters, date, sex, state,
// consonants, differentiator, digit). The check digit and the calendar date are NOT verified, so a
// presenter can type any well-formed CURP and the dependent fields still fill in.

export const STATES = Object.freeze({
  AS: 'AGUASCALIENTES', BC: 'BAJA CALIFORNIA', BS: 'BAJA CALIFORNIA SUR', CC: 'CAMPECHE',
  CL: 'COAHUILA', CM: 'COLIMA', CS: 'CHIAPAS', CH: 'CHIHUAHUA', DF: 'CIUDAD DE MÉXICO',
  DG: 'DURANGO', GT: 'GUANAJUATO', GR: 'GUERRERO', HG: 'HIDALGO', JC: 'JALISCO',
  MC: 'ESTADO DE MÉXICO', MN: 'MICHOACÁN', MS: 'MORELOS', NT: 'NAYARIT', NL: 'NUEVO LEÓN',
  OC: 'OAXACA', PL: 'PUEBLA', QT: 'QUERÉTARO', QR: 'QUINTANA ROO', SP: 'SAN LUIS POTOSÍ',
  SL: 'SINALOA', SR: 'SONORA', TC: 'TABASCO', TS: 'TAMAULIPAS', TL: 'TLAXCALA',
  VZ: 'VERACRUZ', YN: 'YUCATÁN', ZS: 'ZACATECAS', NE: 'NACIDO EN EL EXTRANJERO',
});

const CURP_RE = new RegExp(
  '^[A-Z][AEIOUX][A-Z]{2}(\\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\\d|3[01])([HMX])'
  + `(${Object.keys(STATES).join('|')})[B-DF-HJ-NP-TV-Z]{3}([A-Z\\d])(\\d)$`,
);
const DICT = '0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';

/** Official check digit (18th char) for the first 17 characters. */
export function curpCheckDigit(first17) {
  let sum = 0;
  for (let i = 0; i < 17; i++) sum += DICT.indexOf(first17[i]) * (18 - i);
  return String((10 - (sum % 10)) % 10);
}

/**
 * @returns {{ok: true, value: {curp, rfc, sexo, nacionalidad, lugarNacimiento, fechaNacimiento}}
 *          | {ok: false, error: 'required'|'invalid_curp'}}
 */
export function parseCurp(raw) {
  const curp = String(raw ?? '').trim().toUpperCase();
  if (!curp) return { ok: false, error: 'required' };
  const m = CURP_RE.exec(curp);
  if (!m) return { ok: false, error: 'invalid_curp' };
  const [, yy, mm, dd, sex, state, diff] = m;
  const year = (/\d/.test(diff) ? 1900 : 2000) + Number(yy);
  return {
    ok: true,
    value: {
      curp,
      rfc: curp.slice(0, 10),
      sexo: sex === 'H' ? 'HOMBRE' : sex === 'M' ? 'MUJER' : 'NO BINARIO',
      nacionalidad: state === 'NE' ? 'EXTRANJERO' : 'MEXICANO',
      lugarNacimiento: STATES[state],
      fechaNacimiento: `${year}-${mm}-${dd}`, // as written in the CURP (not calendar-checked)
    },
  };
}

/** Completes a 17-character CURP prefix with its check digit (used for synthetic demo personas). */
export function withCheckDigit(first17) {
  return first17 + curpCheckDigit(first17);
}
