import { describe, expect, it } from 'vitest';
import { saldoCorrido } from './consultasAdministracion';

describe('saldoCorrido', () => {
  it('suma a centavos, sin arrastrar error de coma flotante', () => {
    const filas = saldoCorrido([
      { debe: 0.1, haber: 0 },
      { debe: 0.2, haber: 0 },
      { debe: 0, haber: 0.3 },
    ]);
    expect(filas.map((f) => f.saldo)).toEqual([0.1, 0.3, 0]);
  });
});
