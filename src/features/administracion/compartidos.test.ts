import { describe, expect, it } from 'vitest';
import { r2 } from './compartidos';

describe('r2', () => {
  it('redondea a centavos: 0,1 + 0,2 no supera a 0,3', () => {
    expect(0.1 + 0.2 > 0.3).toBe(true);
    expect(r2(0.1 + 0.2) > r2(0.3)).toBe(false);
  });
  it('mantiene los centavos válidos', () => {
    expect(r2(1234.56)).toBe(1234.56);
  });
});
