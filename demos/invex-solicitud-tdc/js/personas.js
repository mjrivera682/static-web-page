// Three fully fictitious demo personas with synthetic CURPs of valid format and check digit.
// Phone and email are never part of a persona: in live mode they are typed by the presenter
// (the journey contacts them); in dry-run the app fills fictitious ones.

import { withCheckDigit } from './curp.js';

export const PERSONAS = Object.freeze([
  {
    id: 'lucia', label: 'Lucía Torres (CDMX)',
    nombres: 'Lucía', paterno: 'Torres', materno: 'Ibarra',
    curp: withCheckDigit('TOIL900415MDFRBC0'), estadoCivil: 'Soltero(a)', ocupacion: 'Empleado(a)',
    domicilio: { calle: 'Calle Ficticia', numExt: '101', cp: '06700' },
  },
  {
    id: 'andres', label: 'Andrés Navarro (Monterrey)',
    nombres: 'Andrés', paterno: 'Navarro', materno: 'Ruiz',
    curp: withCheckDigit('NARA851102HNLVZN0'), estadoCivil: 'Casado(a)', ocupacion: 'Empresario(a)',
    domicilio: { calle: 'Avenida Demo', numExt: '202', cp: '64000' },
  },
  {
    id: 'sofia', label: 'Sofía Medina (Guadalajara)',
    nombres: 'Sofía', paterno: 'Medina', materno: 'Castro',
    curp: withCheckDigit('MECS010723MJCDSFA'), estadoCivil: 'Soltero(a)', ocupacion: 'Profesionista independiente',
    domicilio: { calle: 'Calle Ejemplo', numExt: '303', cp: '44100' },
  },
]);
