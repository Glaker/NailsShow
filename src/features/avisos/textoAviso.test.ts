import { expect, it } from 'vitest';
import type { AvisoStock } from '@/lib/consultasAvisos';
import { textoAviso } from './textoAviso';

const aviso = {
  codigo_interno: '101',
  producto: 'MONOMERO 100ML',
  solo_reventa: false,
  libre: 90,
  venta_diaria: 10,
  libre_hoy: 65,
  libre_fabrica_hoy: 1200,
  resuelto_en: null,
} as AvisoStock;

it('dice cuánto queda hoy, para cuántos días y que hay para mandar', () => {
  expect(textoAviso(aviso)).toEqual({
    titulo: 'Quedan 65 de 101 MONOMERO 100ML en Casiopea: alcanza para ~6 días',
    detalle: 'En fábrica hay 1.200: mandá.',
  });
});

it('sin stock en fábrica, hay que producir; lo de reventa, comprar', () => {
  const sin = { ...aviso, libre_fabrica_hoy: 0 };
  expect(textoAviso(sin).detalle).toBe('En fábrica no hay: hay que producir.');
  expect(textoAviso({ ...sin, solo_reventa: true }).detalle).toMatch(/comprar/);
});

it('sin nada, o para menos de un día', () => {
  expect(textoAviso({ ...aviso, libre_hoy: 0 }).titulo).toBe(
    'No queda 101 MONOMERO 100ML en Casiopea',
  );
  expect(textoAviso({ ...aviso, libre_hoy: 1 }).titulo).toMatch(
    /^Queda 1 .*no alcanza para un día$/,
  );
});

it('resuelto, cuenta lo que había al avisar', () => {
  expect(textoAviso({ ...aviso, resuelto_en: '2026-12-29T12:00:00Z' }).titulo).toBe(
    'Había 90 unidades de 101 MONOMERO 100ML en Casiopea',
  );
});
