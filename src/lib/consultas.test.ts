import { expect, test, vi } from 'vitest';

vi.mock('./supabase', () => ({
  supabase: {},
  gmp: () => ({}),
  comercial: () => ({}),
  core: () => ({}),
}));
const { fraccionesMasicas } = await import('./consultas');

test('fracciones a 6 decimales que suman exactamente 1', () => {
  const f = fraccionesMasicas([33.3333, 33.3333, 33.3334]);
  expect(f.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
  expect(f.every((x) => Math.round(x * 1e6) / 1e6 === x)).toBe(true);
  expect(fraccionesMasicas([60, 40])).toEqual([0.6, 0.4]);
});

test('mensajeError saca prefijos y citas de reglas', async () => {
  const { mensajeError } = await import('./consultas');
  expect(mensajeError({ message: 'RN-01: falta el protocolo.' })).toBe(
    'falta el protocolo.',
  );
  expect(mensajeError({ message: 'Una anulación exige motivo (RN-54).' })).toBe(
    'Una anulación exige motivo.',
  );
  expect(mensajeError({ message: 'Es de Gerencia (§3.3).' })).toBe('Es de Gerencia.');
});
