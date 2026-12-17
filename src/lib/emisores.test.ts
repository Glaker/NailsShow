import { describe, expect, it } from 'vitest';
import { emisorSugerido, nivelTope } from './consultasFacturacion';

const NAIL = { id: 'n', cuit_emisor: '30715187821' };
const ATHENE = { id: 'a', cuit_emisor: '30717978575' };
const cobro = (cuenta: string, emisor_cuit: string | null, imputado = false) => ({
  cuenta,
  emisor_cuit,
  imputado,
});

describe('a nombre de quién se sugiere facturar (D-37)', () => {
  it('el emisor de la cuenta donde entró el cobro', () => {
    expect(emisorSugerido([cobro('ICBC', ATHENE.cuit_emisor)], [NAIL, ATHENE])).toEqual({
      emisor: ATHENE,
      cuenta: 'ICBC',
    });
  });
  it('sin cobro, con cobros a dos emisores o cuenta sin emisor, no sugiere', () => {
    expect(emisorSugerido([], [NAIL])).toBeNull();
    expect(
      emisorSugerido(
        [cobro('ICBC', ATHENE.cuit_emisor), cobro('Santander', NAIL.cuit_emisor)],
        [NAIL, ATHENE],
      ),
    ).toBeNull();
    expect(emisorSugerido([cobro('Caja', null)], [NAIL])).toBeNull();
  });
  it('el cobro imputado al pedido manda sobre los sueltos', () => {
    expect(
      emisorSugerido(
        [cobro('ICBC', ATHENE.cuit_emisor), cobro('Santander', NAIL.cuit_emisor, true)],
        [NAIL, ATHENE],
      )?.emisor,
    ).toBe(NAIL);
  });
  it('un emisor que no está activo no se sugiere', () => {
    expect(emisorSugerido([cobro('ICBC', ATHENE.cuit_emisor)], [NAIL])).toBeNull();
  });
});

it('tope del monotributo: aviso al 80 % y rojo al 95 %', () => {
  const tope = 24670494.31;
  expect(nivelTope(tope * 0.79, tope)).toBeNull();
  expect(nivelTope(tope * 0.8, tope)).toBe('amarillo');
  expect(nivelTope(24530813.14, tope)).toBe('rojo');
});
