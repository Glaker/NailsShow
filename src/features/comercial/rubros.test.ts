import { describe, expect, it } from 'vitest';
import { inferirRubro } from './rubros';

const lista = [
  { producto: 'SANITIZANTE AMOR 125ml.', rubro: 'SANITIZANTES (PROMO DESCUENTO)' },
  { producto: 'KIT SANITIZANTE', rubro: 'SANITIZANTES (PROMO DESCUENTO)' },
  { producto: 'PIGMENTO AURORA VERDE', rubro: 'PIGMENTOS (PROMO DESCUENTO)' },
  { producto: 'COLECCION PIGMENTOS I', rubro: 'PIGMENTOS (PROMO DESCUENTO)' },
  { producto: 'SUGGAR I', rubro: 'SUGGAR (PROMO DESCUENTO)' },
  { producto: 'COLECCION SUGGAR', rubro: 'SUGGAR (PROMO DESCUENTO)' },
  { producto: 'PACK MICROPERLAS', rubro: 'MICROPERLAS METALICAS' },
  { producto: 'TIPS SOFT GEL', rubro: 'TIPS SOFT GEL (Descuento por Lanzamiento).' },
  { producto: 'ESMALTE ROJO', rubro: 'ESMALTES TRADICIONALES NAIL SHOW' },
  { producto: 'ALA GLITTER', rubro: 'COLECCIONES GLITTER (50% DE DESCUENTO)' },
];

describe('rubro de lo que no está en la lista', () => {
  it.each([
    ['Sanitizante AMOR 1L', 'SANITIZANTES (PROMO DESCUENTO)'],
    ['Sanitizante PAZ 1L ', 'SANITIZANTES (PROMO DESCUENTO)'],
    ['SUGGAR XLIII TORNASOL EFECTO VIOLETA', 'SUGGAR (PROMO DESCUENTO)'],
    ['PIGMENTO AURORA COBRE', 'PIGMENTOS (PROMO DESCUENTO)'],
    ['MICROPERLAS COBRE 0.4', 'MICROPERLAS METALICAS'],
    [
      'NAIL TIPS CLEAR OVAL - SOFT GEL (L) X500',
      'TIPS SOFT GEL (Descuento por Lanzamiento).',
    ],
    ['COLECCION DE GLITTERS TOPPINGS I', 'COLECCIONES GLITTER (50% DE DESCUENTO)'],
    ['QUIMICA APLICADA PARA UÑAS', null],
  ])('%s', (nombre, rubro) => expect(inferirRubro(nombre, lista)).toBe(rubro));
});
