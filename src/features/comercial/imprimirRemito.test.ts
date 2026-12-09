import { describe, expect, it } from 'vitest';
import { cantidadRemito } from './imprimirRemito';

describe('cantidadRemito', () => {
  it('no redondea cantidades con decimales', () => {
    expect(cantidadRemito(2.5)).toBe('2,5');
    expect(cantidadRemito(0.125)).toBe('0,125');
  });
  it('enteros sin decimales', () => {
    expect(cantidadRemito(12)).toBe('12');
    expect(cantidadRemito(12000)).toBe('12.000');
  });
});
