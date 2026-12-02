// Small local postal-code catalog for the demo (no external lookup). Codes outside the
// catalog fall back to manual entry of colonia, municipio and estado.

export const CP_CATALOG = Object.freeze({
  '06600': { estado: 'Ciudad de México', municipio: 'Cuauhtémoc', colonias: ['Juárez'] },
  '06700': { estado: 'Ciudad de México', municipio: 'Cuauhtémoc', colonias: ['Roma Norte'] },
  '06760': { estado: 'Ciudad de México', municipio: 'Cuauhtémoc', colonias: ['Roma Sur'] },
  '06140': { estado: 'Ciudad de México', municipio: 'Cuauhtémoc', colonias: ['Condesa'] },
  '06100': { estado: 'Ciudad de México', municipio: 'Cuauhtémoc', colonias: ['Hipódromo'] },
  '03100': { estado: 'Ciudad de México', municipio: 'Benito Juárez', colonias: ['Del Valle Centro'] },
  '03810': { estado: 'Ciudad de México', municipio: 'Benito Juárez', colonias: ['Nápoles'] },
  '11560': { estado: 'Ciudad de México', municipio: 'Miguel Hidalgo', colonias: ['Polanco IV Sección', 'Polanco V Sección'] },
  '04000': { estado: 'Ciudad de México', municipio: 'Coyoacán', colonias: ['Villa Coyoacán'] },
  '01000': { estado: 'Ciudad de México', municipio: 'Álvaro Obregón', colonias: ['San Ángel'] },
  '53100': { estado: 'Estado de México', municipio: 'Naucalpan de Juárez', colonias: ['Ciudad Satélite'] },
  '52787': { estado: 'Estado de México', municipio: 'Huixquilucan', colonias: ['Interlomas', 'Jesús del Monte'] },
  '54050': { estado: 'Estado de México', municipio: 'Tlalnepantla de Baz', colonias: ['Valle Dorado'] },
  '64000': { estado: 'Nuevo León', municipio: 'Monterrey', colonias: ['Centro'] },
  '64060': { estado: 'Nuevo León', municipio: 'Monterrey', colonias: ['Obispado'] },
  '64700': { estado: 'Nuevo León', municipio: 'Monterrey', colonias: ['Tecnológico'] },
  '66220': { estado: 'Nuevo León', municipio: 'San Pedro Garza García', colonias: ['Del Valle'] },
  '44100': { estado: 'Jalisco', municipio: 'Guadalajara', colonias: ['Centro'] },
  '44160': { estado: 'Jalisco', municipio: 'Guadalajara', colonias: ['Americana'] },
  '44630': { estado: 'Jalisco', municipio: 'Guadalajara', colonias: ['Providencia'] },
  '45040': { estado: 'Jalisco', municipio: 'Zapopan', colonias: ['Chapalita'] },
  '45116': { estado: 'Jalisco', municipio: 'Zapopan', colonias: ['Puerta de Hierro'] },
});

export function isValidCp(cp) { return /^\d{5}$/.test(String(cp ?? '').trim()); }

/** @returns {{estado, municipio, colonias}|null} null when the code is not in the catalog */
export function lookupCp(cp) {
  const key = String(cp ?? '').trim();
  return isValidCp(key) ? (CP_CATALOG[key] ?? null) : null;
}
