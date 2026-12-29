/**
 * Lo que va en la hoja de una factura X (D-factura-x-impresa-1): cada producto
 * con su bonificación propia y, al pie, la general. Puro, sin red ni pantalla.
 */

export interface RenglonImpresoX {
  producto_id?: string | null;
  codigo: string;
  descripcion: string;
  cantidad: number;
  precio_unitario: number;
  bonificacion_pct: number;
  subtotal: number;
}

interface Origen {
  total: number | null;
  comprobante: string;
  renglones: {
    codigo: string;
    producto_id: string | null;
    descripcion: string | null;
    cantidad: number;
    precio_unitario: number | null;
    bonificacion_pct: number | null;
    subtotal: number | null;
  }[];
  emitida: { bonificacion_general_pct: number | null; renglones_impresos: unknown };
}

const centavos = (n: number) => Math.round(n * 100) / 100;

export function hojaFacturaX(f: Origen) {
  let renglones = f.emitida.renglones_impresos as RenglonImpresoX[] | null;
  let generalPct = Number(f.emitida.bonificacion_general_pct ?? 0);
  if (!renglones) {
    // Notas, y las X anteriores al 2026-12-28: en estas la general quedó dentro
    // de cada renglón. Si es la misma en todos, es la del pedido y va al pie.
    const pcts = new Set(f.renglones.map((r) => Number(r.bonificacion_pct ?? 0)));
    const comun = f.comprobante === 'FACTURA' && pcts.size === 1 ? [...pcts][0]! : 0;
    generalPct = comun;
    renglones = f.renglones.map((r) => {
      const cantidad = Number(r.cantidad);
      const precio = Number(r.precio_unitario ?? 0);
      return {
        producto_id: r.producto_id,
        codigo: r.codigo,
        descripcion: r.descripcion ?? '',
        cantidad,
        precio_unitario: precio,
        bonificacion_pct: comun ? 0 : Number(r.bonificacion_pct ?? 0),
        subtotal: comun ? centavos(cantidad * precio) : Number(r.subtotal ?? 0),
      };
    });
  }
  const subtotal = centavos(renglones.reduce((a, r) => a + Number(r.subtotal), 0));
  return {
    renglones,
    subtotal,
    generalPct,
    // La diferencia con el total: absorbe el redondeo a pesos del pedido.
    general: centavos(subtotal - Number(f.total ?? subtotal)),
  };
}
