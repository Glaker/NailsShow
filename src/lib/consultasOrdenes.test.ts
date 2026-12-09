import { describe, expect, it } from 'vitest';
import { textoCriterio, type EspecParametro } from './consultasOrdenes';

const param = (p: Partial<EspecParametro>) => p as EspecParametro;

describe('textoCriterio', () => {
  it('escribe los decimales con coma', () => {
    expect(
      textoCriterio(
        param({
          tipo_criterio: 'RANGO',
          valor_min: 0.91,
          valor_max: 0.92,
          unidad: 'g/ml',
        }),
      ),
    ).toBe('0,91 – 0,92 g/ml');
    expect(
      textoCriterio(param({ tipo_criterio: 'MINIMO', valor_min: 95, unidad: '%' })),
    ).toBe('≥ 95 %');
    expect(textoCriterio(param({ tipo_criterio: 'MAXIMO', valor_max: 7.5 }))).toBe(
      '≤ 7,5',
    );
  });
});
