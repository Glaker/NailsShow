// Casos de borde de las librerías de cálculo (auditoría 2026-12-08).
import { describe, expect, it } from 'vitest';
import { numeroAr } from './facturaX';
import { dineroCompacto, numero } from './formato';
import { fechaDeExcel, leerPlantilla, PLANTILLA_COSTOS_MP } from './importacion';
import { costearLinea } from './cotizador';
import { leerXlsx, escribirXlsx } from './xlsx';

describe('numeroAr', () => {
  it('un punto suelto o miles mal agrupados no son importes', () => {
    expect(numeroAr('.')).toBeNull();
    expect(numeroAr('1.5')).toBeNull();
    expect(numeroAr('1.234,5')).toBe(1234.5);
    expect(numeroAr('850')).toBe(850);
  });
});

describe('formato', () => {
  it('dineroCompacto no dice «1000k»', () => {
    expect(dineroCompacto(999_700)).toBe('$1M');
    expect(dineroCompacto(2_340_000)).toBe('$2,34M');
  });
  it('numero: vacío, infinito y cero negativo', () => {
    expect(numero(' ')).toBe('—');
    expect(numero(Infinity)).toBe('—');
    expect(numero(-0.001, 0)).toBe('0');
  });
});

describe('importación', () => {
  it('fechas inexistentes y con hora', () => {
    expect(fechaDeExcel('31/02/2026')).toBeNull();
    expect(fechaDeExcel('2026-13-01')).toBeNull();
    expect(fechaDeExcel(46296.9)).toBe('2026-10-01');
  });
  it('«1.500» sin coma se rechaza en una celda de número', () => {
    const fila = ['101ESE', '1.500', '', '', 500, 'g', 'ARS', '', '', ''];
    const r = leerPlantilla(
      [PLANTILLA_COSTOS_MP.columnas.map((c) => c.clave), fila],
      PLANTILLA_COSTOS_MP,
      { insumos: new Map([['101ESE', { unidad: 'g', tieneManual: false }]]) },
    );
    expect(r.ok && r.renglones[0]!.accion).toBe('error');
  });
});

describe('cotizador', () => {
  it('merma del 100 % no da infinito', () => {
    const k = costearLinea({
      tipo: 'LIBRE',
      nombre: 'x',
      cantidad: 1,
      unidad: 'unidad',
      merma: 1,
      precio: 10,
    });
    expect(k.subtotal).toBeNull();
    expect(k.falta).toMatch(/merma/);
  });
});

describe('xlsx', () => {
  it('los caracteres de control no rompen el archivo y se vuelve a leer', async () => {
    const b = escribirXlsx([['a\u0001b', 1]], 'Ho:ja');
    const filas = await leerXlsx(
      b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer,
    );
    expect(filas).toEqual([['ab', 1]]);
  });
});
