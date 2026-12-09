import { describe, expect, it } from 'vitest';
import { estadoStock, mismoCliente, type Faltante } from './consultasFaltantes';

const f = (o: Partial<Faltante>): Faltante => ({
  pedido_id: 'p',
  numero: 'V-0099',
  cliente: 'Florencia Grillo',
  cliente_id: null,
  despachado_en: null,
  producto_id: 'x',
  codigo: '369',
  producto: 'EXFOLIANTE',
  faltante: 4,
  disponible_origen: 0,
  disponible_total: 0,
  ...o,
});

describe('faltantes de pedidos', () => {
  it('reconoce al cliente por la ficha o, sin ficha, por el nombre', () => {
    expect(mismoCliente(f({ cliente_id: 'c1' }), 'c1', 'otro nombre')).toBe(true);
    expect(mismoCliente(f({ cliente_id: 'c1' }), 'c2', 'Florencia Grillo')).toBe(false);
    expect(mismoCliente(f({}), 'c1', ' florencia grillo ')).toBe(true);
  });
  it('avisa cuando el stock alcanza', () => {
    expect(estadoStock(f({ disponible_origen: 4, disponible_total: 4 })).texto).toMatch(
      /confirmalo/,
    );
    expect(estadoStock(f({ disponible_total: 10 })).texto).toMatch(/otro depósito/);
    expect(estadoStock(f({ disponible_total: 3 })).texto).toMatch(/Sin stock/);
  });
});
