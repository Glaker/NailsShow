import { describe, expect, it } from 'vitest';
import {
  desglosar,
  saldoCorrido,
  saldosPorEmpresa,
  saldoTexto,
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
  const m = (movimiento: string, empresa: string | null, neto: number) =>
    ({
      movimiento,
      empresa,
      fecha: '2026-12-24',
      debe: Math.max(neto, 0),
      haber: Math.max(-neto, 0),
    }) as MovimientoCuentaCorriente;
  it('separa el saldo por origen, y las partes suman el total', () => {
    const filas = desglosar(
      [
        m('SALDO_INICIAL', 'X', 100.1),
        m('SALDO_INICIAL', '1', -50),
        m('SALDO_INICIAL', '2', 0),
        m('FACTURA', '1', 30),
        m('FACTURA', '1', 20.2),
        m('COBRO', 'X', -10),
        m('PAGO', null, -1),
      ],
      (c) => (c === 'X' ? c : `Empresa ${c}`),
    );
    expect(filas.map((f) => [f.origen, f.cantidad, f.importe])).toEqual([
      ['Saldo inicial al 24/12/2026: X', 1, 100.1],
      ['Saldo inicial al 24/12/2026: Empresa 1', 1, -50],
      ['Facturas Empresa 1', 2, 50.2],
      ['Cobros X', 1, -10],
      ['Pagos', 1, -1],
    ]);
  });
  it('junta cada empresa y no muestra negativos', () => {
    const s = saldosPorEmpresa([
      m('FACTURA', '1', 0.1),
      m('FACTURA', '1', 0.2),
      m('COBRO', 'X', -5),
      m('PAGO', null, -1),
    ]);
    expect([...s]).toEqual([
      ['1', 0.3],
      ['X', -5],
      ['', -1],
    ]);
    expect(saldoTexto(-5)).toBe('$ 5 a favor');
  });
});
