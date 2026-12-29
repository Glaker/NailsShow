import { describe, expect, it } from 'vitest';
import { destinoDe, ESQUEMA, interpretar } from './comprobante_pago';

const HOY = '2026-12-29';
const CRUDO = {
  es_comprobante: true,
  pagador: '  Persona   de Prueba ',
  pagador_cuit: '20-30111222-3',
  monto: 500000.129,
  fecha: '2026-12-28',
  banco: 'Mercado Pago',
  operacion: '123456',
  destinatario: 'ATHENE DEL PLATA SRL',
  destinatario_cuit: null,
};

describe('interpretar', () => {
  it('limpia lo leído y reconoce la empresa', () => {
    expect(interpretar(CRUDO, HOY)).toEqual({
      pagador: 'Persona de Prueba',
      pagador_cuit: '20301112223',
      monto: 500000.13,
      fecha: '2026-12-28',
      banco: 'Mercado Pago',
      operacion: '123456',
      destinatario: 'ATHENE DEL PLATA SRL',
      destino: 'ATHENE',
    });
  });
  it.each(['2026-12-30', '2026-02-31', '28/12/2026', null])('descarta la fecha %s', (f) =>
    expect(interpretar({ ...CRUDO, fecha: f }, HOY)?.fecha).toBeNull(),
  );
  it.each([0, -5, '500', NaN, null])('descarta el monto %s', (m) =>
    expect(interpretar({ ...CRUDO, monto: m }, HOY)?.monto).toBeNull(),
  );
  it('un documento corto no es un CUIT', () =>
    expect(interpretar({ ...CRUDO, pagador_cuit: '30111222' }, HOY)?.pagador_cuit).toBe(
      null,
    ));
  it('lo que no es un comprobante no se usa', () => {
    expect(interpretar({ ...CRUDO, es_comprobante: false }, HOY)).toBeNull();
    expect(interpretar('texto', HOY)).toBeNull();
  });
});

describe('destinoDe', () => {
  it.each([
    ['RUSVEL SRL', null, 'PAGO_FACIL'],
    ['Abundemio Cash', null, 'PAGO_FACIL'],
    ['Nail Show S.R.L.', null, 'NAIL_SHOW'],
    ['NAILSHOW SRL', null, 'NAIL_SHOW'],
    ['otro nombre', '30717978575', 'ATHENE'],
    ['otro nombre', '30715187821', 'NAIL_SHOW'],
    ['Otra empresa', '30711111111', null],
    [null, null, null],
  ])('%s %s → %s', (n, c, d) => expect(destinoDe(n, c)).toBe(d));
});

it('el esquema pide todos los campos', () =>
  expect(ESQUEMA.required).toEqual(Object.keys(ESQUEMA.properties)));
