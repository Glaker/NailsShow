import { describe, expect, it } from 'vitest';
import {
  cantidadConMerma,
  decimalesGramos,
  decimalesMl,
  unidadLegible,
} from './cantidadProduccion';

describe('cantidadConMerma', () => {
  it('la merma divide por (1 - merma), como el costo en la base', () => {
    expect(cantidadConMerma(2, 0.05, 100)).toBeCloseTo(210.526, 3);
  });
  it('sin merma o con merma nula, solo multiplica', () => {
    expect(cantidadConMerma(2, null, 10)).toBe(20);
    expect(cantidadConMerma(2, 0, 10)).toBe(20);
  });
});

describe('unidadLegible', () => {
  it('pasa g a kg y ml a L desde 1000', () => {
    expect(unidadLegible(30000, 'g')).toEqual({ cantidad: 30, unidad: 'kg' });
    expect(unidadLegible(2500, 'ml')).toEqual({ cantidad: 2.5, unidad: 'L' });
    expect(unidadLegible(999, 'g')).toEqual({ cantidad: 999, unidad: 'g' });
    expect(unidadLegible(5000, 'u')).toEqual({ cantidad: 5000, unidad: 'u' });
  });
});

describe('decimales de cantidades chicas', () => {
  it('no redondea 0,04 g ni 0,4 mL a cero', () => {
    expect(decimalesGramos(0.04)).toBe(3);
    expect(decimalesGramos(250)).toBe(1);
    expect(decimalesMl(0.4)).toBe(2);
    expect(decimalesMl(120)).toBe(0);
  });
});
