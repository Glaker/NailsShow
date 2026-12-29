/**
 * Qué ofrecerle al cliente cuando el emisor no puede facturar todo el pedido
 * (D-cambio-cliente-1): lo habilitado queda como lo pidió y el resto se cubre
 * con otros productos, por el mismo importe al centavo. Lo que se pasa de lista
 * se descuenta; la base acepta hasta un 10 % por producto.
 */
export interface Ofrecible {
  producto_id: string;
  precio: number;
  /** Libre en el depósito del pedido, con lo ya reservado para él. */
  en_deposito: number;
  en_total: number;
}
export interface LineaPedido {
  producto_id: string;
  cantidad: number;
  precio: number;
  habilitado: boolean;
}
export type Cantidades = Record<string, number>;
export interface LineaCambio {
  producto_id: string;
  cantidad: number;
  subtotal: number;
}

export const DESCUENTO_MAXIMO = 0.1;
const centavos = (n: number) => Math.round(n * 100);

export const totalPedido = (pedido: LineaPedido[]) =>
  pedido.reduce((a, r) => a + centavos(r.cantidad * r.precio), 0) / 100;

const quedan = (pedido: LineaPedido[]): Cantidades =>
  Object.fromEntries(
    pedido.filter((r) => r.habilitado).map((r) => [r.producto_id, r.cantidad]),
  );

export const firma = (c: Cantidades) =>
  Object.entries(c)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => `${id}:${n}`)
    .sort()
    .join('|');

/**
 * Importe de cada producto para que sumen justo el total. El descuento va a los
 * productos nuevos; si ahí no entra, se reparte entre todos. `diferencia`: lo que
 * falta (positivo) o sobra (negativo) cuando no se puede.
 */
export function ajustar(
  cantidades: Cantidades,
  pedido: LineaPedido[],
  ofrecibles: Ofrecible[],
): { lineas: LineaCambio[] } | { diferencia: number } {
  const total = centavos(totalPedido(pedido));
  const pedidos = quedan(pedido);
  const precio = new Map([
    ...ofrecibles.map((o) => [o.producto_id, o.precio] as const),
    ...pedido.map((r) => [r.producto_id, r.precio] as const),
  ]);
  const filas = Object.entries(cantidades)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => ({
      id,
      n,
      lleno: centavos(n * (precio.get(id) ?? 0)),
      nuevo: pedidos[id] !== n,
    }));
  const suma = filas.reduce((a, f) => a + f.lleno, 0);
  const sobra = suma - total;
  const entra = (fs: typeof filas) =>
    sobra <= fs.reduce((a, f) => a + Math.floor(f.lleno * DESCUENTO_MAXIMO), 0);
  if (sobra < 0 || !entra(filas)) return { diferencia: -sobra / 100 };
  const nuevos = filas.filter((f) => f.nuevo);
  const conDescuento = entra(nuevos) ? nuevos : filas;
  const base = conDescuento.reduce((a, f) => a + f.lleno, 0);
  let falta = sobra;
  const baja = new Map<string, number>();
  for (const f of conDescuento) {
    const b = Math.min(falta, Math.floor((sobra * f.lleno) / base));
    baja.set(f.id, b);
    falta -= b;
  }
  // Los centavos del reparto, donde todavía entren.
  for (const f of conDescuento) {
    const b = baja.get(f.id)!;
    const mas = Math.min(falta, Math.floor(f.lleno * DESCUENTO_MAXIMO) - b);
    baja.set(f.id, b + mas);
    falta -= mas;
  }
  return {
    lineas: filas.map((f) => ({
      producto_id: f.id,
      cantidad: f.n,
      subtotal: (f.lleno - (baja.get(f.id) ?? 0)) / 100,
    })),
  };
}

/** Valores a probar de 0 a max: todos si son pocos, si no repartidos. */
function pasos(max: number): number[] {
  const salto = Math.max(1, Math.ceil(max / 60));
  const r: number[] = [];
  for (let n = 0; n < max; n += salto) r.push(n);
  r.push(max);
  return r;
}

export interface Sugerencia {
  cantidades: Cantidades;
  /** No alcanza el depósito del pedido: hay que traer de otro. */
  traer: boolean;
}

export function sugerir(
  pedido: LineaPedido[],
  ofrecibles: Ofrecible[],
  rechazadas: Cantidades[] = [],
): Sugerencia | null {
  for (const traer of [false, true]) {
    const c = buscar(pedido, ofrecibles, rechazadas, (o) =>
      traer ? o.en_total : o.en_deposito,
    );
    if (c) return { cantidades: c, traer };
  }
  return null;
}

function buscar(
  pedido: LineaPedido[],
  ofrecibles: Ofrecible[],
  rechazadas: Cantidades[],
  stock: (o: Ofrecible) => number,
): Cantidades | null {
  const base = quedan(pedido);
  const total = centavos(totalPedido(pedido));
  const resto =
    total -
    pedido
      .filter((r) => r.habilitado)
      .reduce((a, r) => a + centavos(r.cantidad * r.precio), 0);
  const libres = ofrecibles
    .map((o) => ({
      id: o.producto_id,
      p: centavos(o.precio),
      hay: Math.floor(stock(o) - (base[o.producto_id] ?? 0)),
    }))
    .filter((o) => o.p > 0 && o.hay > 0)
    .sort((a, b) => b.p - a.p);
  const no = new Set(rechazadas.map(firma));
  const conjunto = (c: Cantidades) => Object.keys(c).sort().join('|');
  const noConjuntos = new Set(rechazadas.map(conjunto));

  let mejor: { c: Cantidades; nota: number } | null = null;
  const probar = (partes: [string, number][]) => {
    const c = { ...base };
    let suma = 0;
    let distintos = 0;
    for (const [id, n] of partes) {
      if (n <= 0) continue;
      c[id] = (c[id] ?? 0) + n;
      suma += n * libres.find((o) => o.id === id)!.p;
      distintos++;
    }
    const sobra = suma - resto;
    if (!distintos || sobra < 0) return;
    // Menos descuento, pocos productos, y no repetir los que ya rechazó.
    const nota =
      sobra / (total + sobra) +
      distintos * 0.004 +
      (noConjuntos.has(conjunto(c)) ? 0.03 : 0);
    if (mejor && nota >= mejor.nota) return;
    if (no.has(firma(c)) || !('lineas' in ajustar(c, pedido, ofrecibles))) return;
    mejor = { c, nota };
  };
  // Para el último producto del grupo: lo justo para llegar, o uno más.
  const completar = (o: (typeof libres)[number], falta: number) => {
    const n = Math.max(0, Math.ceil(falta / o.p));
    return n <= o.hay ? [n] : [];
  };
  const tope = (o: (typeof libres)[number], falta: number) =>
    Math.min(o.hay, Math.max(0, Math.ceil(falta / o.p)));

  libres.forEach((a, i) => {
    for (const n of completar(a, resto)) probar([[a.id, n]]);
    libres.slice(i + 1).forEach((b, j) => {
      for (const x of pasos(tope(a, resto)))
        for (const y of completar(b, resto - x * a.p))
          probar([
            [a.id, x],
            [b.id, y],
          ]);
      for (const c of libres.slice(i + j + 2))
        for (const x of pasos(tope(a, resto)))
          for (const y of pasos(tope(b, resto - x * a.p)))
            for (const z of completar(c, resto - x * a.p - y * b.p))
              probar([
                [a.id, x],
                [b.id, y],
                [c.id, z],
              ]);
    });
  });
  // Con poco stock de cada uno hacen falta más de tres: del más caro al más barato.
  if (!mejor) {
    const partes: [string, number][] = [];
    let falta = resto;
    for (const o of libres) {
      const n = tope(o, falta);
      partes.push([o.id, n]);
      falta -= n * o.p;
    }
    probar(partes);
  }
  return (mejor as { c: Cantidades } | null)?.c ?? null;
}
