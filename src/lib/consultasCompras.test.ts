import { describe, expect, it } from 'vitest';
import { sugerirComprobante, type ComprobanteProveedorRow } from './consultasCompras';

const c = (x: Partial<ComprobanteProveedorRow>) =>
  ({
    tipo: 'FACTURA_A',
    fecha: '2026-12-01',
    punto_venta: 12,
    empresa: 'e1',
    observacion: 'Envases',
    vencimiento_pago: '2026-12-31',
    importe_neto: 1000,
    importe_iva: 105,
    anulado_en: null,
    ...x,
  }) as ComprobanteProveedorRow;

describe('sugerirComprobante', () => {
  it('usa la última factura no anulada', () => {
    expect(
      sugerirComprobante([
        c({ fecha: '2026-11-01', punto_venta: 1 }),
        c({}),
        c({ fecha: '2026-12-20', anulado_en: '2026-12-21' }),
        c({ fecha: '2026-12-22', tipo: 'NOTA_CREDITO_A' }),
      ]),
    ).toEqual({
      tipo: 'FACTURA_A',
      punto_venta: 12,
      empresa: 'e1',
      observacion: 'Envases',
      plazo: 30,
      alicuota: 10.5,
    });
  });

  it('sin vencimiento ni IVA reconocible no inventa', () => {
    expect(
      sugerirComprobante([c({ vencimiento_pago: null, importe_iva: 150 })]),
    ).toMatchObject({ plazo: null, alicuota: null });
    expect(sugerirComprobante([])).toBeNull();
  });
});
