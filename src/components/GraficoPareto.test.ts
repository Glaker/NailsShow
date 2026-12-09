import { describe, expect, it } from 'vitest';
import { pctFino } from './GraficoPareto';

describe('pctFino', () => {
  it('no redondea a cero un producto de menos de medio punto', () => {
    expect(pctFino(0.004)).toBe('0,4 %');
  });
  it('enteros sin decimales', () => {
    expect(pctFino(0.5)).toBe('50 %');
    expect(pctFino(1)).toBe('100 %');
  });
});
