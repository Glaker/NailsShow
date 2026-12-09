import type { Celda } from '@/lib/xlsx';

/**
 * Listado de stock de producto terminado para Excel (pedido del 2026-12-01,
 * para Despacho): una fila por producto, una columna por depósito, el total y
 * «Alerta» con los negativos y los que están en cero. Van todos los productos
 * propios activos, aunque nunca hayan tenido movimientos: si no, el cero no
 * aparece. Uno inactivo entra solo si todavía tiene saldo.
 */
export function filasExcelStock(
  productos: {
    id: string;
    codigo_interno: string;
    nombre: string;
    activo: boolean;
    tercero_id: string | null;
  }[],
  stock: {
    producto_id: string | null;
    deposito_id: string | null;
    saldo: number | string | null;
  }[],
  depositos: { id: string; nombre: string }[],
): Celda[][] {
  const saldo = new Map<string, number>();
  for (const s of stock)
    if (s.producto_id && s.deposito_id) {
      const k = `${s.producto_id}|${s.deposito_id}`;
      saldo.set(k, (saldo.get(k) ?? 0) + Number(s.saldo ?? 0));
    }
  const filas = productos
    .filter((p) => p.tercero_id === null)
    .map((p) => {
      const porDep = depositos.map((d) => saldo.get(`${p.id}|${d.id}`) ?? 0);
      return { p, porDep, total: porDep.reduce((a, n) => a + n, 0) };
    })
    .filter((f) => f.p.activo || f.porDep.some((n) => n !== 0))
    .sort((a, b) => a.p.nombre.localeCompare(b.p.nombre));
  return [
    ['Código', 'Producto', ...depositos.map((d) => d.nombre), 'Total', 'Alerta'],
    ...filas.map(({ p, porDep, total }) => {
      const negativos = depositos.filter((_, i) => porDep[i]! < 0).map((d) => d.nombre);
      const alerta = negativos.length
        ? `NEGATIVO en ${negativos.join(', ')}`
        : total === 0
          ? 'CERO'
          : '';
      return [p.codigo_interno, p.nombre, ...porDep, total, alerta];
    }),
  ];
}
