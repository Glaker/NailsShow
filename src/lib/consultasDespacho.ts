/**
 * Despacho (D-factura-x-1, 20261118180100): la factura X de un pedido de venta
 * es lo que salió de verdad. Despacho la carga y el stock baja por lo
 * facturado; si algún SKU queda en negativo, carga su conteo.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { avisarError, avisarExito } from './consultas';
import { comercial, gmp } from './supabase';
import type { CondicionIva } from './consultasFacturacion';
import type { FacturaX } from './facturaX';
import type { Json } from './database.types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { traerTodo } from './traerTodo';

export interface RenglonPedidoDespacho {
  producto_id: string;
  codigo: string;
  producto: string;
  cantidad: number;
}

/** Lo que lleva el pedido, por producto. */
export function useRenglonesPedido(pedidoId: string | null) {
  return useQuery({
    queryKey: ['despacho-renglones', pedidoId],
    enabled: !!pedidoId,
    queryFn: async (): Promise<RenglonPedidoDespacho[]> => {
      // Sin embed: productos está en otro esquema (como 22c4910, historial).
      const { data, error } = await comercial()
        .from('pedido_renglones')
        .select('producto_id, cantidad')
        .eq('pedido_id', pedidoId!)
        .eq('anulado', false);
      if (error) throw error;
      const ids = [...new Set((data ?? []).map((r) => r.producto_id))];
      const { data: ps, error: e2 } = ids.length
        ? await gmp().from('productos').select('id, codigo_interno, nombre').in('id', ids)
        : { data: [], error: null };
      if (e2) throw e2;
      const porId = new Map((ps ?? []).map((p) => [p.id, p]));
      const m = new Map<string, RenglonPedidoDespacho>();
      for (const r of data ?? []) {
        const p = porId.get(r.producto_id);
        const x = m.get(r.producto_id) ?? {
          producto_id: r.producto_id,
          codigo: p?.codigo_interno ?? '',
          producto: p?.nombre ?? '',
          cantidad: 0,
        };
        x.cantidad += Number(r.cantidad);
        m.set(r.producto_id, x);
      }
      return [...m.values()];
    },
  });
}

/** Nombre de cada código de la factura, para lo que no estaba en el pedido. */
export function useProductosPorCodigo(codigos: string[]) {
  return useQuery({
    queryKey: ['productos-por-codigo', [...codigos].sort().join(',')],
    enabled: codigos.length > 0,
    queryFn: async () => {
      const { data, error } = await gmp()
        .from('productos')
        .select('id, codigo_interno, nombre')
        .in('codigo_interno', codigos)
        .is('tercero_id', null);
      if (error) throw error;
      return new Map((data ?? []).map((p) => [p.codigo_interno.toUpperCase(), p]));
    },
  });
}

export type Canal = 'MAYORISTA' | 'EDUCADORES' | 'MINORISTA';

export interface FacturaXCargada {
  id: string;
  numero: string;
  tipo: string;
  /** FACTURA, NOTA_CREDITO (20261211140000) o NOTA_DEBITO (20261224150000). */
  comprobante: string;
  /** De una nota hecha en la app: por qué. */
  concepto: string | null;
  canal: Canal;
  fecha: string;
  cliente: string | null;
  total: number | null;
  pedido_id: string | null;
  cargada_en: string;
  /** Anulada por error de carga (20261127150000): su stock ya volvió. */
  anulada_en: string | null;
  motivo_anulacion: string | null;
  /** La hizo la app: una X (factura_id nulo) o la baja de stock de una electrónica. */
  emitida: { factura_id: string | null } | null;
}

/** Facturas de venta ya cargadas (para el historial). */
export function useFacturasX() {
  return useQuery({
    queryKey: ['facturas-x'],
    queryFn: async (): Promise<FacturaXCargada[]> => {
      // Más de 1000 facturas pasan el tope de PostgREST.
      const data = await traerTodo((d, h) =>
        comercial()
          .from('facturas_x')
          .select(
            'id, numero, tipo, comprobante, concepto, canal, fecha, cliente, total, pedido_id, cargada_en, anulada_en, motivo_anulacion, emitida:facturas_x_emitidas(factura_id)',
          )
          .order('cargada_en', { ascending: false })
          .order('id')
          .range(d, h),
      );
      return data.map((f) => ({
        ...f,
        canal: f.canal as Canal,
        total: f.total === null ? null : Number(f.total),
      }));
    },
  });
}

export interface NegativoFacturaX {
  producto_id: string;
  codigo: string;
  producto: string;
  saldo: number;
}

export interface ResultadoFacturaX {
  factura_id: string;
  deposito_id: string;
  negativos: NegativoFacturaX[];
  sin_catalogo: string | null;
  /** Una A o B: bajó la deuda y no movió stock (D-deuda-por-x-1). */
  es_pago?: boolean;
}

export const invalidarFacturasVenta = (qc: ReturnType<typeof useQueryClient>) => {
  for (const k of [
    'ventas',
    'venta',
    'facturas-x',
    'reservado-pedido',
    'reservas-pt',
    'pendientes-despacho',
    'disponible-pt',
    'stock-pt',
    'faltantes-pedido',
    // La factura mueve el stock de producto terminado y su historial.
    'calle5',
    'stock-punto-venta',
    'stock-pt-lotes',
    'movimientos-pt',
    'movimientos-pt-producto',
    'stock-seguridad',
    'pedidos',
    'pedido',
    // La X suma en la cuenta del cliente (D-notas-y-saldos-1).
    'saldos-clientes',
    'cc-cliente',
    'facturas-x-sin-cliente',
  ])
    void qc.invalidateQueries({ queryKey: [k] });
};

export interface FacturaYaCargada {
  tipo: string;
  numero: string;
  cargada_en: string;
  cargada_por: string | null;
  pdf_igual: boolean;
}

/**
 * Si esta factura (mismo PDF o mismo comprobante) ya se cargó, quién y
 * cuándo (20261125140000). Avisa antes de confirmar; la base igual la rechaza.
 */
export function useFacturaYaCargada(factura: FacturaX | null) {
  return useQuery({
    queryKey: [
      'facturas-x',
      'ya-cargada',
      factura?.pdf_sha256,
      factura?.tipo,
      factura?.numero,
      factura?.nota_credito,
    ],
    enabled: !!factura?.pdf_sha256,
    queryFn: async (): Promise<FacturaYaCargada | null> => {
      const r = (await (comercial() as unknown as SupabaseClient).rpc(
        'factura_ya_cargada',
        {
          p_pdf_sha256: factura!.pdf_sha256,
          p_tipo: factura!.tipo,
          p_emisor_cuit: factura!.emisor_cuit,
          p_numero: factura!.numero,
          p_comprobante: factura!.nota_credito ? 'NOTA_CREDITO' : 'FACTURA',
        },
      )) as { data: FacturaYaCargada[] | null; error: Error | null };
      if (r.error) throw r.error;
      return r.data?.[0] ?? null;
    },
  });
}

export interface RenglonCargado {
  codigo: string;
  descripcion: string | null;
  cantidad: number;
}

/**
 * Lo que tiene cargado, por código, la factura repetida (20261217150000): con
 * el PDF modificado, la pantalla muestra qué cambia antes de actualizar o ignorar.
 */
export function useRenglonesFacturaCargada(factura: FacturaX | null, activo: boolean) {
  return useQuery({
    queryKey: [
      'facturas-x',
      'renglones-cargada',
      factura?.pdf_sha256,
      factura?.tipo,
      factura?.numero,
    ],
    enabled: activo && !!factura,
    queryFn: async (): Promise<RenglonCargado[]> => {
      const r = (await (comercial() as unknown as SupabaseClient).rpc(
        'renglones_factura_cargada',
        {
          p_pdf_sha256: factura!.pdf_sha256 ?? null,
          p_tipo: factura!.tipo,
          p_emisor_cuit: factura!.emisor_cuit,
          p_numero: factura!.numero,
          p_comprobante: factura!.nota_credito ? 'NOTA_CREDITO' : 'FACTURA',
        },
      )) as { data: RenglonCargado[] | null; error: Error | null };
      if (r.error) throw r.error;
      return (r.data ?? []).map((x) => ({ ...x, cantidad: Number(x.cantidad) }));
    },
  });
}

/** Anula una factura cargada por error: el stock vuelve y se puede cargar de nuevo. */
export function useAnularFactura() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { id: string; motivo: string }) => {
      const { error } = await comercial().rpc('anular_factura_venta', {
        p_id: a.id,
        p_motivo: a.motivo,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidarFacturasVenta(qc);
      avisarExito('Factura anulada: el stock volvió. Ya la podés cargar de nuevo.');
    },
    onError: avisarError,
  });
}

/**
 * Nota de crédito X (20261211140000): con depósito, lo acreditado vuelve al
 * stock; sin depósito (ajuste de precio), no mueve stock.
 */
export function useCargarNotaCredito() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { nota: FacturaX; depositoId: string | null }) => {
      const { data, error } = await comercial().rpc('cargar_nota_credito_x', {
        p_nota: a.nota as unknown as Json,
        ...(a.depositoId ? { p_deposito_id: a.depositoId } : {}),
      });
      if (error) throw error;
      return data as unknown as ResultadoFacturaX;
    },
    onSuccess: (_r, a) => {
      invalidarFacturasVenta(qc);
      avisarExito(
        a.depositoId
          ? 'Nota de crédito cargada: la mercadería volvió al stock.'
          : 'Nota de crédito cargada, sin mover stock.',
      );
    },
    onError: avisarError,
  });
}

export function useCargarFacturaX() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { pedidoId: string; factura: FacturaX }) => {
      const { data, error } = await comercial().rpc('cargar_factura_x', {
        p_pedido_id: a.pedidoId,
        p_factura: a.factura as unknown as Json,
      });
      if (error) throw error;
      return data as unknown as ResultadoFacturaX;
    },
    onSuccess: (r) => {
      invalidarFacturasVenta(qc);
      avisarExito(
        r.negativos.length
          ? `Factura cargada. Productos en negativo: ${r.negativos.length}. Contalos.`
          : r.es_pago
            ? 'Factura cargada: bajó la deuda. El stock no se movió.'
            : 'Factura cargada: el stock bajó.',
      );
    },
    onError: avisarError,
  });
}

/** Sin pedido (Mayorista desde 20261223120000, Educadores o Minorista): baja lo facturado del depósito de la factura o de Berna. */
export function useCargarFacturaVenta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { canal: Canal; factura: FacturaX }) => {
      const { data, error } = await comercial().rpc('cargar_factura_venta', {
        p_factura: { ...a.factura, canal: a.canal } as unknown as Json,
      });
      if (error) throw error;
      return data as unknown as ResultadoFacturaX;
    },
    onSuccess: (r) => {
      invalidarFacturasVenta(qc);
      avisarExito(
        r.negativos.length
          ? `Factura cargada. Productos en negativo: ${r.negativos.length}. Contalos.`
          : r.es_pago
            ? 'Factura cargada: bajó la deuda. El stock no se movió.'
            : 'Factura cargada: el stock bajó.',
      );
    },
    onError: avisarError,
  });
}

/**
 * La versión modificada de una factura ya cargada (mismo comprobante, otro
 * PDF): la base anula la vieja y carga esta en una transacción (20261202120000).
 */
export function useActualizarFactura() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: {
      pedidoId: string | null;
      canal: Canal;
      factura: FacturaX;
    }) => {
      const r = (await (comercial() as unknown as SupabaseClient).rpc(
        'actualizar_factura_venta',
        {
          p_factura: { ...a.factura, canal: a.canal },
          p_pedido_id: a.pedidoId,
        },
      )) as { data: ResultadoFacturaX | null; error: Error | null };
      if (r.error) throw r.error;
      return r.data!;
    },
    onSuccess: (r) => {
      invalidarFacturasVenta(qc);
      avisarExito(
        r.negativos.length
          ? `Factura actualizada. Productos en negativo: ${r.negativos.length}. Contalos.`
          : 'Factura actualizada: se anuló la anterior y se ajustó el stock.',
      );
    },
    onError: avisarError,
  });
}

export function useCargarConteo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: {
      depositoId: string;
      conteos: { producto_id: string; cantidad: number }[];
    }) => {
      const { error } = await comercial().rpc('cargar_conteo_pt', {
        p_deposito_id: a.depositoId,
        p_conteos: a.conteos,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidarFacturasVenta(qc);
      avisarExito('Conteo cargado.');
    },
    onError: avisarError,
  });
}

/* ------------------------------------------------------------------------- *
 * Facturas X que emite la app (D-factura-x-app-1, 20261223180000)
 * ------------------------------------------------------------------------- */

/** Por producto del pedido: lo pedido, lo ya facturado y el precio con IVA. */
export interface RenglonPorFacturar {
  producto_id: string;
  codigo: string;
  descripcion: string;
  pedido: number;
  facturado: number;
  precio_iva: number;
}

export function useRenglonesPorFacturar(pedidoId: string | null) {
  return useQuery({
    queryKey: ['facturas-x', 'por-facturar', pedidoId],
    enabled: !!pedidoId,
    queryFn: async (): Promise<RenglonPorFacturar[]> => {
      const { data, error } = await comercial().rpc('renglones_por_facturar', {
        p_pedido_id: pedidoId!,
      });
      if (error) throw error;
      return (data ?? [])
        .map((r) => ({
          ...r,
          pedido: Number(r.pedido),
          facturado: Number(r.facturado),
          precio_iva: Number(r.precio_iva),
        }))
        .sort((a, b) => a.codigo.localeCompare(b.codigo));
    },
  });
}

/** Los descuentos del pedido, para proponerlos al emitir una X. */
export function useDescuentosDePedido(pedidoId: string) {
  return useQuery({
    queryKey: ['facturas-x', 'descuentos', pedidoId],
    queryFn: async () => {
      const { data, error } = await comercial().rpc('descuentos_de_pedido', {
        p_pedido_id: pedidoId,
      });
      if (error) throw error;
      return {
        general: Number(data[0]?.general_pct ?? 0),
        porProducto: Object.fromEntries(
          data.map((r) => [
            r.producto_id,
            { lista: Number(r.precio_lista), bonificacion: Number(r.bonificacion_pct) },
          ]),
        ),
      };
    },
  });
}

export interface RenglonFacturaX {
  producto_id: string;
  cantidad: number;
  precio: number;
  bonificacion: number;
}

interface SalidaX {
  /** De dónde sale. Sin él, el del pedido; sin pedido, Berna. */
  depositoId?: string | null;
  /** Se pagó en el momento: no suma deuda (D-consumidor-final-1). */
  consumidorFinal?: boolean;
}

export type EmisionFacturaX = SalidaX &
  (
    | {
        pedidoId: string;
        cantidades: Record<string, number>;
        /** Solo si se cambiaron: si no, van los precios del pedido. */
        descuentos?: { general: number; porProducto: Record<string, number> };
      }
    | {
        /** De un pedido, con productos agregados, quitados o de regalo. */
        pedidoId: string;
        bonificacionGeneral: number;
        renglones: RenglonFacturaX[];
      }
    | {
        canal: Canal;
        clienteId: string | null;
        cliente: string;
        condicionVenta: string;
        /** De toda la factura, aparte de la de cada producto. */
        bonificacionGeneral: number;
        renglones: RenglonFacturaX[];
      }
  );

/** true: el pedido va a consumidor final; false: a la cuenta; null: sin definir. */
export function usePedidoConsumidorFinal(pedidoId: string | null) {
  return useQuery({
    queryKey: ['facturas-x', 'consumidor-final', pedidoId],
    enabled: !!pedidoId,
    queryFn: async () => {
      const { data, error } = await comercial().rpc('fn_pedido_consumidor_final', {
        p_pedido_id: pedidoId!,
      });
      if (error) throw error;
      return data;
    },
  });
}

/** Emite una X: la base la numera, la carga y baja el stock. No va a ARCA. */
export function useEmitirFacturaX() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: EmisionFacturaX) => {
      const salida = {
        ...(a.depositoId ? { p_deposito_id: a.depositoId } : {}),
        ...(a.consumidorFinal ? { p_consumidor_final: true } : {}),
      };
      const { data, error } = await comercial().rpc(
        'emitir_factura_x',
        'pedidoId' in a && 'renglones' in a
          ? {
              ...salida,
              p_pedido_id: a.pedidoId,
              p_bonificacion_general: a.bonificacionGeneral,
              p_renglones: a.renglones as unknown as Json,
            }
          : 'pedidoId' in a
            ? {
                ...salida,
                p_pedido_id: a.pedidoId,
                p_cantidades: a.cantidades,
                ...(a.descuentos
                  ? {
                      p_bonificacion_general: a.descuentos.general,
                      p_bonificaciones: a.descuentos.porProducto,
                    }
                  : {}),
              }
            : {
                ...salida,
                p_canal: a.canal,
                ...(a.clienteId ? { p_cliente_id: a.clienteId } : {}),
                p_cliente: a.cliente,
                p_condicion_venta: a.condicionVenta,
                p_bonificacion_general: a.bonificacionGeneral,
                p_renglones: a.renglones as unknown as Json,
              },
      );
      if (error) throw error;
      return data as unknown as ResultadoFacturaX & { numero: string; total: number };
    },
    onSuccess: (r) => {
      invalidarFacturasVenta(qc);
      avisarExito(`Factura X ${r.numero} emitida: el stock bajó.`);
    },
    onError: avisarError,
  });
}

/** Si al autorizarse una electrónica no se pudo bajar el stock, se reintenta. */
export function useDescontarStockFactura() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (facturaId: string) => {
      const { error } = await comercial().rpc('descontar_stock_factura', {
        p_factura_id: facturaId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidarFacturasVenta(qc);
      avisarExito('El stock bajó por lo facturado.');
    },
    onError: avisarError,
  });
}

/** Las facturas de venta vigentes de un pedido (la X, o la baja de una electrónica). */
export function useFacturasVentaDePedido(pedidoId: string) {
  return useQuery({
    queryKey: ['facturas-x', 'pedido', pedidoId],
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('facturas_x')
        .select(
          'id, tipo, numero, fecha, total, es_pago, emitida:facturas_x_emitidas(factura_id)',
        )
        .eq('pedido_id', pedidoId)
        .eq('comprobante', 'FACTURA')
        .is('anulada_en', null)
        .order('cargada_en');
      if (error) throw error;
      return data;
    },
  });
}

/** CUIT con el que salen las facturas X, como en Holistor. */
const CUIT_X = '27309580597';

export interface EmisorX {
  razon_social: string | null;
  cuit: string;
  condicion_iva: CondicionIva;
  domicilio?: string | null;
  localidad?: string | null;
  codigo_postal?: string | null;
  provincia?: string | null;
  iibb?: string | null;
  inicio_actividades?: string | null;
}

export type FacturaXParaImprimir = NonNullable<
  ReturnType<typeof useFacturaXParaImprimir>['data']
>;

/** Una X emitida por la app, con lo que va en la hoja. */
export function useFacturaXParaImprimir(id: string | undefined) {
  return useQuery({
    queryKey: ['facturas-x', 'imprimir', id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('facturas_x')
        .select(
          'id, tipo, numero, fecha, total, canal, comprobante, deposito_id, pedido:pedido_id(numero), concepto, motivo, anulada_en, asociada:factura_x_asociada_id(tipo, numero, fecha, comprobante), renglones:facturas_x_renglones(*), emitida:facturas_x_emitidas!inner(factura_id, receptor_datos, condicion_venta, emisor_datos, bonificacion_general_pct, renglones_impresos), consumidor_final',
        )
        .eq('id', id!)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      data.renglones.sort((a, b) => a.orden - b.orden);
      const [dep, holistor, actual] = await Promise.all([
        gmp().from('depositos').select('nombre').eq('id', data.deposito_id).maybeSingle(),
        // El número con el que lo conocen de Holistor: 6 Berna, 7 Calle 5, 3 fábrica.
        comercial()
          .from('depositos_holistor')
          .select('numero')
          .eq('deposito_id', data.deposito_id)
          .is('cuit_emisor', null)
          .limit(1),
        comercial()
          .from('configuracion_fiscal')
          .select('*')
          .eq('cuit_emisor', CUIT_X)
          .order('creado_en', { ascending: false })
          .limit(1),
      ]);
      const falla = dep.error ?? holistor.error ?? actual.error;
      if (falla) throw falla;
      const c = actual.data?.[0];
      // Las anteriores al 2026-12-28 no guardaron el emisor: va el de hoy.
      const emisor = (data.emitida.emisor_datos ??
        (c ? { ...c, cuit: c.cuit_emisor } : null)) as unknown as EmisorX | null;
      const deposito = [holistor.data?.[0]?.numero, dep.data?.nombre]
        .filter((x) => x !== undefined)
        .join(' · ');
      return { ...data, emisor, deposito: deposito || null };
    },
  });
}
