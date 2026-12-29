import { describe, expect, it } from 'vitest';
import { hojaFacturaX } from './facturaXImpresa';

const r = (codigo: string, cantidad: number, precio: number, pct: number) => ({
  codigo,
  producto_id: codigo,
  descripcion: codigo,
  cantidad,
  precio_unitario: precio,
  bonificacion_pct: pct,
  subtotal: cantidad * precio * (1 - pct / 100),
});
const vieja = { bonificacion_general_pct: null, renglones_impresos: null };

describe('hojaFacturaX', () => {
  it('usa lo guardado al emitir: la caja en su producto y la general al pie', () => {
    const h = hojaFacturaX({
      total: 57000,
      comprobante: 'FACTURA',
      renglones: [r('101', 10, 10000, 43)],
      emitida: {
        bonificacion_general_pct: 40,
        renglones_impresos: [r('101', 10, 10000, 5)],
      },
    });
    expect(h.renglones[0]).toMatchObject({ bonificacion_pct: 5, subtotal: 95000 });
    expect([h.subtotal, h.generalPct, h.general]).toEqual([95000, 40, 38000]);
  });

  it('una X anterior con el mismo % en todos lo pasa al pie', () => {
    const h = hojaFacturaX({
      total: 42720,
      comprobante: 'FACTURA',
      renglones: [r('101', 4, 8500, 40), r('102', 2, 18600, 40)],
      emitida: vieja,
    });
    expect(h.renglones.map((x) => x.bonificacion_pct)).toEqual([0, 0]);
    expect([h.subtotal, h.generalPct, h.general]).toEqual([71200, 40, 28480]);
  });

  it('con porcentajes distintos no adivina', () => {
    const h = hojaFacturaX({
      total: 185,
      comprobante: 'FACTURA',
      renglones: [r('101', 1, 100, 10), r('102', 1, 100, 5)],
      emitida: vieja,
    });
    expect(h.renglones.map((x) => x.bonificacion_pct)).toEqual([10, 5]);
    expect([h.subtotal, h.generalPct, h.general]).toEqual([185, 0, 0]);
  });
});
