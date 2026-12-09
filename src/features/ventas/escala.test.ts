import { describe, expect, it } from 'vitest';
import { escalaValida, indiceEscalon } from './escala';

describe('indiceEscalon', () => {
  const e = [{ desde_monto: 0 }, { desde_monto: 100 }, { desde_monto: 200 }];
  it('marca solo el escalón que toca, aunque haya porcentajes repetidos', () => {
    expect(indiceEscalon(99, e)).toBe(0);
    expect(indiceEscalon(100, e)).toBe(1);
    expect(indiceEscalon(5000, e)).toBe(2);
  });
  it('sin escala no hay escalón', () => expect(indiceEscalon(10, [])).toBe(-1));
});

describe('escalaValida', () => {
  it('un campo vacío no cuenta como $0 ni como 0 %', () => {
    expect(escalaValida([{ desde: '', pct: 10 }])).toBe(false);
    expect(escalaValida([{ desde: 0, pct: '' }])).toBe(false);
  });
  it('acepta una escala completa', () => {
    expect(
      escalaValida([
        { desde: 0, pct: 0 },
        { desde: 500, pct: '30' },
      ]),
    ).toBe(true);
  });
  it('rechaza montos repetidos, sin $0 o con porcentaje fuera de rango', () => {
    expect(
      escalaValida([
        { desde: 0, pct: 0 },
        { desde: 0, pct: 5 },
      ]),
    ).toBe(false);
    expect(escalaValida([{ desde: 10, pct: 5 }])).toBe(false);
    expect(escalaValida([{ desde: 0, pct: 101 }])).toBe(false);
  });
});
