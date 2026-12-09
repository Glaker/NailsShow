import { afterEach, describe, expect, it, vi } from 'vitest';
import { importeParaRectificar, mesEnCurso } from './comun';

describe('mesEnCurso', () => {
  afterEach(() => vi.useRealTimers());

  it('usa la hora local: el último día del mes a la noche sigue siendo ese mes', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 30, 23, 30));
    expect(mesEnCurso()).toBe('2026-11');
  });
});

describe('importeParaRectificar', () => {
  it('Factura A: precarga el neto en la moneda original, no el importe con IVA', () => {
    expect(
      importeParaRectificar({
        tipo_comprobante: 'FACTURA_A',
        importe: 121,
        tipo_cambio: 1,
        precio_neto_ars: 100,
      }),
    ).toBe(100);
    expect(
      importeParaRectificar({
        tipo_comprobante: 'FACTURA_A',
        importe: 121,
        tipo_cambio: 1000,
        precio_neto_ars: 100000,
      }),
    ).toBe(100);
  });

  it('otros comprobantes: el importe tal cual', () => {
    expect(
      importeParaRectificar({
        tipo_comprobante: 'FACTURA_B',
        importe: 121,
        tipo_cambio: 1,
        precio_neto_ars: 121,
      }),
    ).toBe(121);
  });
});
