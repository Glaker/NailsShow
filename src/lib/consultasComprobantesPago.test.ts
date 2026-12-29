import { expect, it } from 'vitest';
import { sugerirCliente } from './consultasComprobantesPago';

const clientes = [
  { id: 'a', razon_social: 'Pérez Ana', numero_documento: '30111222' },
  { id: 'b', razon_social: 'Comercio SRL', numero_documento: '30711111111' },
  { id: 'c', razon_social: 'Gómez Luz', numero_documento: '1' },
  { id: 'd', razon_social: 'Luz Gomez', numero_documento: '2' },
];
it.each([
  ['Otro nombre', '27301112229', null, 'a'],
  ['Otro nombre', '30711111111', null, 'b'],
  ['ANA PEREZ', null, null, 'a'],
  ['ANA PEREZ', null, 'b', 'b'],
  // Dos con el mismo nombre: no se adivina.
  ['Luz Gómez', null, null, undefined],
  ['Ana', null, null, undefined],
  [null, null, null, undefined],
])('%s %s (antes: %s) → %s', (pagador, pagador_cuit, anterior, id) =>
  expect(sugerirCliente(clientes, { pagador, pagador_cuit }, anterior)?.id).toBe(id),
);
