// Three fully fictitious demo personas with synthetic CURPs of valid format and check digit.
// Phone and email are always typed live during the demo (never part of a persona).

import { withCheckDigit } from './curp.js';

export const PERSONAS = Object.freeze([
  {
    id: 'lucia', label: 'Lucía Torres (CDMX)',
    nombres: 'Lucía', paterno: 'Torres', materno: 'Ibarra',
    curp: withCheckDigit('TOIL900415MDFRBC0'), estadoCivil: 'Soltero(a)', ocupacion: 'Empleado(a)',
  },
  {
    id: 'andres', label: 'Andrés Navarro (Monterrey)',
    nombres: 'Andrés', paterno: 'Navarro', materno: 'Ruiz',
    curp: withCheckDigit('NARA851102HNLVZN0'), estadoCivil: 'Casado(a)', ocupacion: 'Empresario(a)',
  },
  {
    id: 'sofia', label: 'Sofía Medina (Guadalajara)',
    nombres: 'Sofía', paterno: 'Medina', materno: 'Castro',
    curp: withCheckDigit('MECS010723MJCDSFA'), estadoCivil: 'Soltero(a)', ocupacion: 'Profesionista independiente',
  },
]);
