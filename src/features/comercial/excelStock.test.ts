import { describe, expect, it } from 'vitest';
import { filasExcelStock } from './excelStock';

const prod = (id: string, nombre: string, activo = true) => ({
  id,
  codigo_interno: id.toUpperCase(),
  nombre,
  activo,
  tercero_id: null,
});

describe('Excel de stock', () => {
  it('marca negativos y ceros, e incluye los que nunca se movieron', () => {
    const filas = filasExcelStock(
      [
        prod('a', 'Aceite'),
        prod('b', 'Base'),
        prod('c', 'Crema'),
        prod('d', 'Viejo', false),
        { ...prod('t', 'De tercero'), tercero_id: 'x' },
      ],
      [
        { producto_id: 'a', deposito_id: 'f', saldo: 10 },
        { producto_id: 'a', deposito_id: 'b', saldo: '-2' },
        { producto_id: 'b', deposito_id: 'f', saldo: 5 },
        { producto_id: 't', deposito_id: 'f', saldo: 3 },
      ],
      [
        { id: 'f', nombre: 'Fábrica' },
        { id: 'b', nombre: 'Berna' },
      ],
    );
    expect(filas).toEqual([
      ['Código', 'Producto', 'Fábrica', 'Berna', 'Total', 'Alerta'],
      ['A', 'Aceite', 10, -2, 8, 'NEGATIVO en Berna'],
      ['B', 'Base', 5, 0, 5, ''],
      ['C', 'Crema', 0, 0, 0, 'CERO'],
    ]);
  });
});
