import { describe, expect, it } from 'vitest';
import { copiasDe } from './PlanillaRotulos';

describe('copiasDe', () => {
  it('no pasa de 80 copias por renglón aunque se escriba más', () => {
    expect(copiasDe([{ copias: 500 }])).toHaveLength(80);
  });
  it('copias negativas o cero no generan rótulos', () => {
    expect(copiasDe([{ copias: -3 }, { copias: 0 }])).toHaveLength(0);
  });
});
