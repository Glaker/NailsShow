import { expect, test } from 'vitest';
import { comoSolucionar } from './comoSolucionar';

const primero = (m: string, c?: string) => comoSolucionar(m, c).pasos[0]!;

test('permiso: dice a quién escribirle', () => {
  expect(primero('Terminar un pedido es de Gerencia de Producción.')).toMatch(
    /Gerencia de Producción/,
  );
  expect(primero('Aprueba la especificación Dirección Técnica.')).toMatch(
    /Dirección Técnica/,
  );
  expect(primero('Tu rol no despacha pedidos.')).toMatch(/Esto lo hace otra área/);
});

test('códigos de Postgres', () => {
  expect(primero('x', '42501')).toMatch(/Tu rol no puede/);
  expect(primero('x', '23505')).toMatch(/Ya existe/);
  expect(primero('JWT expired', 'PGRST301')).toMatch(/sesión venció/);
});

test('red y sesión', () => {
  expect(primero('TypeError: Failed to fetch')).toMatch(/internet/);
  expect(primero('JWT expired')).toMatch(/sesión venció/);
});

test('mensajes de reglas reales', () => {
  expect(primero('No alcanza el stock: hay 3 unidades y salen 5.')).toMatch(
    /stock suficiente/,
  );
  expect(
    primero('El insumo X no tiene unidad de medida confirmada en el catálogo.'),
  ).toMatch(/catálogo/);
  expect(primero('El lote 12 ya pasó por calidad: no se quita.')).toMatch(
    /cerrado o firmado/,
  );
  expect(primero('Falta la densidad «Etanol» para 20 °C.')).toMatch(/densidad/);
  expect(primero('Se esperaban 8 anulaciones y hubo 7.')).toMatch(/no cierran/);
});

test('fallback genérico y máximo 2 frases por paso', () => {
  const a = comoSolucionar('algo rarísimo');
  expect(a.pasos.length).toBeGreaterThan(0);
  for (const m of [
    'Tu rol no puede borrar pedidos.',
    'No alcanza el stock',
    'algo',
    'x',
  ]) {
    for (const p of comoSolucionar(m).pasos)
      expect(p.split(/[.?!]\s/).length).toBeLessThanOrEqual(2);
  }
});
