import { describe, expect, it } from 'vitest';
import {
  ajustar,
  firma,
  sugerir,
  totalPedido,
  type Cantidades,
  type LineaPedido,
  type Ofrecible,
} from './sugerirCambio';

const o = (id: string, precio: number, en_deposito = 1000, en_total = en_deposito) =>
  ({ producto_id: id, precio, en_deposito, en_total }) satisfies Ofrecible;
const LISTA = [
  o('102', 18600),
  o('103', 31900),
  o('370', 5500),
  o('391', 3000),
  o('393', 3000),
  o('95', 9500),
  o('99', 9500),
];
const p = (id: string, cantidad: number, precio: number, habilitado: boolean) =>
  ({ producto_id: id, cantidad, precio, habilitado }) satisfies LineaPedido;

/** Suma justa, sin pasarse del 10 % ni del stock. */
function revisar(pedido: LineaPedido[], lista: Ofrecible[], c: Cantidades) {
  const r = ajustar(c, pedido, lista);
  if (!('lineas' in r)) throw new Error('no cierra');
  expect(r.lineas.reduce((a, l) => a + Math.round(l.subtotal * 100), 0)).toBe(
    Math.round(totalPedido(pedido) * 100),
  );
  for (const l of r.lineas) {
    const precio =
      pedido.find((x) => x.producto_id === l.producto_id)?.precio ??
      lista.find((x) => x.producto_id === l.producto_id)!.precio;
    expect(l.subtotal / l.cantidad).toBeGreaterThanOrEqual(precio * 0.9 - 0.01);
    expect(l.subtotal / l.cantidad).toBeLessThanOrEqual(precio + 0.01);
  }
}

describe('sugerir', () => {
  it('deja lo habilitado como lo pidió y llega al mismo importe', () => {
    const pedido = [p('C', 500, 1000, false), p('393', 4, 3000, true)];
    const s = sugerir(pedido, LISTA)!;
    expect(s.traer).toBe(false);
    expect(s.cantidades['393']).toBeGreaterThanOrEqual(4);
    expect(s.cantidades['C']).toBeUndefined();
    revisar(pedido, LISTA, s.cantidades);
  });
  it('cada rechazo trae otra combinación', () => {
    const pedido = [p('C', 500, 1000, false)];
    const no: Cantidades[] = [];
    for (let i = 0; i < 8; i++) {
      const s = sugerir(pedido, LISTA, no)!;
      expect(no.map(firma)).not.toContain(firma(s.cantidades));
      revisar(pedido, LISTA, s.cantidades);
      no.push(s.cantidades);
    }
    expect(new Set(no.map((c) => Object.keys(c).sort().join())).size).toBeGreaterThan(3);
  });
  it('usa el stock del depósito y avisa si hay que traer', () => {
    const pedido = [p('C', 10, 10000, false)];
    const lista = [o('103', 31900, 1, 114), o('393', 3000, 5, 5)];
    const s = sugerir(pedido, lista)!;
    expect(s.traer).toBe(true);
    revisar(pedido, lista, s.cantidades);
  });
  it('un importe chico se reparte como descuento entre todos', () => {
    const pedido = [p('C', 1, 1234.56, false), p('103', 3, 31900, true)];
    const s = sugerir(pedido, LISTA)!;
    revisar(pedido, LISTA, s.cantidades);
  });
  it('sin stock no inventa', () => {
    expect(sugerir([p('C', 1, 5000, false)], [o('393', 3000, 0)])).toBeNull();
  });
  it('responde rápido con importes grandes', () => {
    const t = performance.now();
    sugerir([p('C', 9000, 1111.11, false)], LISTA);
    expect(performance.now() - t).toBeLessThan(3000);
  });
});

describe('ajustar', () => {
  it('dice cuánto falta o sobra', () => {
    const pedido = [p('C', 1, 10000, false)];
    expect(ajustar({ '393': 3 }, pedido, LISTA)).toEqual({ diferencia: 1000 });
    expect(ajustar({ '393': 5 }, pedido, LISTA)).toEqual({ diferencia: -5000 });
  });
});
