import { describe, expect, it } from 'vitest';
import { traerTodo } from './traerTodo';

const fuente = (n: number) => (desde: number, hasta: number) =>
  Promise.resolve({
    data: Array.from(
      { length: Math.max(0, Math.min(hasta + 1, n) - desde) },
      (_, i) => desde + i,
    ),
    error: null,
  });

describe('traerTodo', () => {
  it('sigue pidiendo páginas más allá del tope de 1000 filas', async () => {
    expect(await traerTodo(fuente(2500))).toHaveLength(2500);
  });
  it('no pide de más cuando la última página viene completa', async () => {
    let llamadas = 0;
    const f = fuente(2000);
    await traerTodo((d, h) => (llamadas++, f(d, h)));
    expect(llamadas).toBe(3);
  });
  it('tira el error de la base', async () => {
    await expect(
      traerTodo(() => Promise.resolve({ data: null, error: new Error('x') })),
    ).rejects.toThrow('x');
  });
});
