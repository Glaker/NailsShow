import { describe, expect, it } from 'vitest';
import {
  desglosar,
  saldoCorrido,
  type MovimientoCuentaCorriente,
} from './consultasAdministracion';

describe('saldoCorrido', () => {
  it('suma a centavos, sin arrastrar error de coma flotante', () => {
    const filas = saldoCorrido([
      { debe: 0.1, haber: 0 },
      { debe: 0.2, haber: 0 },
      { debe: 0, haber: 0.3 },
    ]);
    expect(filas.map((f) => f.saldo)).toEqual([0.1, 0.3, 0]);
  });
});

describe('desglosar', () => {
  const m = (
    movimiento: string,
    deuda: string | null,
    emisor_cuit: string | null,
    neto: number,
  ) =>
    ({
      movimiento,
      deuda,
      emisor_cuit,
      fecha: '2026-12-24',
      debe: Math.max(neto, 0),
      haber: Math.max(-neto, 0),
    }) as MovimientoCuentaCorriente;
  it('separa el saldo por origen, y las partes suman el total', () => {
    const filas = desglosar(
      [
        m('SALDO_INICIAL', 'X', null, 100.1),
        m('SALDO_INICIAL', 'AB', '1', -50),
        m('SALDO_INICIAL', 'AB', '2', 0),
        m('FACTURA', 'AB', '1', 30),
        m('FACTURA', 'AB', '1', 20.2),
        m('COBRO', 'X', null, -10),
      ],
      (c) => `Empresa ${c}`,
    );
    expect(filas.map((f) => [f.origen, f.cantidad, f.importe])).toEqual([
      ['Saldo inicial al 24/12/2026: X', 1, 100.1],
      ['Saldo inicial al 24/12/2026: Empresa 1', 1, -50],
      ['Facturas Empresa 1', 2, 50.2],
      ['Cobros X', 1, -10],
    ]);
  });
});
