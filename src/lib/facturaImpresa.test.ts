import { describe, expect, it } from 'vitest';
import {
  RENGLONES_INTERMEDIA,
  RENGLONES_ULTIMA,
  importeEnLetras,
  repartirEnHojas,
  urlQrArca,
} from './facturaImpresa';

const base = {
  fecha: '2026-12-17',
  cuit_emisor: '30715187821',
  punto_venta: 4,
  codigo_arca: 1,
  numero: 123,
  importe_total: 135400,
  receptor_doc_tipo: 80,
  receptor_doc_numero: '30717978575',
  cae: '76123456789012',
};
const leer = (url: string) => {
  expect(url.startsWith('https://www.arca.gob.ar/fe/qr/?p=')).toBe(true);
  return JSON.parse(atob(new URL(url).searchParams.get('p')!)) as Record<string, unknown>;
};

describe('urlQrArca', () => {
  it('factura A: todos los campos de la versión 1', () => {
    expect(leer(urlQrArca(base))).toEqual({
      ver: 1,
      fecha: '2026-12-17',
      cuit: 30715187821,
      ptoVta: 4,
      tipoCmp: 1,
      nroCmp: 123,
      importe: 135400,
      moneda: 'PES',
      ctz: 1,
      tipoDocRec: 80,
      nroDocRec: 30717978575,
      tipoCodAut: 'E',
      codAut: 76123456789012,
    });
  });
  it('B a consumidor final sin identificar: sin documento', () => {
    const d = leer(
      urlQrArca({
        ...base,
        codigo_arca: 6,
        receptor_doc_tipo: 99,
        receptor_doc_numero: '0',
        importe_total: 1057630.55,
      }),
    );
    expect(d).not.toHaveProperty('tipoDocRec');
    expect(d).not.toHaveProperty('nroDocRec');
    expect(d).toMatchObject({ tipoCmp: 6, importe: 1057630.55 });
  });
  it('C y nota de crédito llevan su código', () => {
    expect(leer(urlQrArca({ ...base, codigo_arca: 11 })).tipoCmp).toBe(11);
    expect(leer(urlQrArca({ ...base, codigo_arca: 8 })).tipoCmp).toBe(8);
  });
  it('sin CAE no hay QR (RN-58)', () => {
    expect(() => urlQrArca({ ...base, cae: null })).toThrow(/RN-58/);
  });
});

it.each([
  [0, 'Cero pesos con 00/100'],
  [1, 'Un peso con 00/100'],
  [21, 'Veintiún pesos con 00/100'],
  [100, 'Cien pesos con 00/100'],
  [116.5, 'Ciento dieciséis pesos con 50/100'],
  [1000, 'Mil pesos con 00/100'],
  [135400, 'Ciento treinta y cinco mil cuatrocientos pesos con 00/100'],
  [31001.07, 'Treinta y un mil un pesos con 07/100'],
  [1000000, 'Un millón de pesos con 00/100'],
  [1057630, 'Un millón cincuenta y siete mil seiscientos treinta pesos con 00/100'],
  [
    24670494.31,
    'Veinticuatro millones seiscientos setenta mil cuatrocientos noventa y cuatro pesos con 31/100',
  ],
])('%d en letras', (n, texto) => expect(importeEnLetras(n)).toBe(texto));

it.each([0, 1, 20, 21, 33, 52, 53, 100])('%d renglones: no se pierde ninguno', (n) => {
  const filas = Array.from({ length: n }, (_, i) => i);
  const hojas = repartirEnHojas(filas);
  expect(hojas.flat()).toEqual(filas);
  expect(hojas.at(-1)!.length).toBeLessThanOrEqual(RENGLONES_ULTIMA);
  if (n > 0) expect(hojas.at(-1)!.length).toBeGreaterThan(0);
  for (const h of hojas.slice(0, -1))
    expect(h.length).toBeLessThanOrEqual(RENGLONES_INTERMEDIA);
});
