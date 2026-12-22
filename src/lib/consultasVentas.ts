/**
 * Central de pedidos de Ventas (20261001130000 a 160300, lista 46.14 en 140000).
 *
 * Tipado desde los tipos generados (CLAUDE.md §6). Las vistas salen con todas
 * sus columnas `| null` en los tipos de PostgREST: las filas se normalizan acá
 * (números como número, texto vacío en lugar de null donde la base no lo deja
 * nulo) y lo que el CHECK de la base fija se angosta (estado del pago).
 *
 * La base es la autoridad del precio (comercial.recalcular_venta); `calcularVenta`
 * repite la misma cuenta para que la planilla muestre el total mientras se
 * escribe, antes de guardar.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Database } from './database.types';
import { avisarError, avisarExito } from './consultas';
import type { SupabaseClient } from '@supabase/supabase-js';
import { comercial, gmp, supabase } from './supabase';

const comercialST = () => (supabase as unknown as SupabaseClient).schema('comercial');

/**
 * Igual que comercial.normalizar_nombre: minúsculas, sin tildes, signos ni
 * espacios dobles («CESAR CUEVA ( TAURO )» = «cesar cueva tauro»).
 */
export const normalizarNombre = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Clientes cuyo pedido sale por defecto de la fábrica (D-venta-deposito-1). */
const DE_FABRICA = new Set([
  'bella central',
  'bella central deposito',
  'bella central local mitre',
  'cesar cueva tauro',
  'yessica franchesca contreras duque',
]);

/** Igual que comercial.sale_de_fabrica: el resto sale de Berna. */
export const saleDeFabrica = (cliente: string) =>
  DE_FABRICA.has(normalizarNombre(cliente));

/** Los depósitos de los que sale un pedido de venta, en el orden en que se ofrecen. */
export const DEPOSITOS_VENTA = [
  { numero: 'PTF', etiqueta: 'Fábrica' },
  { numero: 'BER', etiqueta: 'Berna' },
  { numero: 'C5', etiqueta: 'Calle 5' },
] as const;

/** Lo libre de cada producto en un depósito (comercial.v_disponible_pt). */
export function useDisponiblePt(depositoId: string | null | undefined) {
  return useQuery({
    queryKey: ['disponible-pt', depositoId],
    enabled: !!depositoId,
    queryFn: async () => {
      const r = (await comercialST()
        .from('v_disponible_pt')
        .select('producto_id, disponible')
        .eq('deposito_id', depositoId)) as {
        data: { producto_id: string; disponible: number | string }[] | null;
        error: Error | null;
      };
      if (r.error) throw r.error;
      return new Map((r.data ?? []).map((d) => [d.producto_id, n(d.disponible)]));
    },
  });
}

/** De qué depósito sale un pedido de venta: C5, PTF o BER (nulo = C5, los de antes). */
export function useOrigenPedido(pedidoId: string | null | undefined) {
  return useQuery({
    queryKey: ['origen-pedido', pedidoId],
    enabled: !!pedidoId,
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('pedidos')
        .select('deposito_origen_id')
        .eq('id', pedidoId!)
        .single();
      if (error) throw error;
      if (!data.deposito_origen_id) return 'C5' as const;
      const d = await gmp()
        .from('depositos')
        .select('numero')
        .eq('id', data.deposito_origen_id)
        .single();
      if (d.error) throw d.error;
      return d.data.numero as 'C5' | 'PTF' | 'BER';
    },
  });
}

export interface ReservaPedido {
  id: string;
  producto_id: string;
  deposito_id: string;
  /** Lo que sigue reservado: cantidad menos lo ya despachado. */
  vigente: number;
  creado_en: string;
  creado_por: string | null;
}

/** Las reservas vigentes del pedido, una por fila, con su depósito. */
export function useReservasPedido(pedidoId: string | null | undefined) {
  return useQuery({
    // Bajo 'reservado-pedido' para que lo invaliden los mismos cambios.
    queryKey: ['reservado-pedido', pedidoId, 'filas'],
    enabled: !!pedidoId,
    queryFn: async () => {
      const r = (await comercialST()
        .from('reservas_pt')
        .select(
          'id, producto_id, deposito_id, cantidad, consumido, creado_en, creado_por',
        )
        .eq('pedido_id', pedidoId)
        .eq('liberada', false)
        .order('creado_en')) as {
        data:
          | (Omit<ReservaPedido, 'vigente'> & {
              cantidad: number | string;
              consumido: number | string;
            })[]
          | null;
        error: Error | null;
      };
      if (r.error) throw r.error;
      return (r.data ?? [])
        .map((x) => ({
          id: x.id,
          producto_id: x.producto_id,
          deposito_id: x.deposito_id,
          vigente: n(x.cantidad) - n(x.consumido),
          creado_en: x.creado_en,
          creado_por: x.creado_por,
        }))
        .filter((x) => x.vigente > 0);
    },
  });
}

/** Reservas de un pedido de venta en un depósito, todas juntas (comercial.reservas_pt). */
export function useReservarParaPedido() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: {
      pedidoId: string;
      depositoId: string;
      renglones: { productoId: string; cantidad: number }[];
    }) => {
      const { error } = await comercialST()
        .from('reservas_pt')
        .insert(
          a.renglones.map((r) => ({
            producto_id: r.productoId,
            deposito_id: a.depositoId,
            pedido_id: a.pedidoId,
            cantidad: r.cantidad,
          })),
        );
      if (error) throw error;
    },
    onSuccess: (_, a) => {
      invalidar(qc);
      void qc.invalidateQueries({ queryKey: ['reservas-pt'] });
      const total = a.renglones.reduce((s, r) => s + r.cantidad, 0);
      avisarExito(`Reserva registrada: ${unidades(total)}.`);
    },
    onError: avisarError,
  });
}

/**
 * Todo el pedido reservado en su depósito: Ventas lo aprueba para hoy sin
 * pedir fecha a Producción (comercial.aprobar_venta_reservada).
 */
export function useAprobarVentaReservada() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await comercialST().rpc('aprobar_venta_reservada', {
        p_pedido_id: id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidar(qc);
      avisarExito('Pedido aprobado: estaba todo reservado, sale hoy.');
    },
    onError: avisarError,
  });
}

/**
 * Aprobar con faltantes (pedido del 2026-11-18): sale con lo que hay en el
 * depósito, con nota obligatoria; lo que falta no va a Producción
 * (comercial.aprobar_venta_con_faltantes, 20261118160000).
 */
export function useAprobarVentaConFaltantes() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { id: string; nota: string }) => {
      const { error } = await comercialST().rpc('aprobar_venta_con_faltantes', {
        p_pedido_id: a.id,
        p_nota: a.nota,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidar(qc);
      avisarExito('Pedido aprobado con faltantes: sale con lo que hay.');
    },
    onError: avisarError,
  });
}

/**
 * Ventas marca entregado un pedido aprobado que seguía abierto
 * (comercial.finalizar_pedido_venta, 20261112120000). No mueve stock.
 */
export function useFinalizarPedidoVenta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { id: string; motivo: string }) => {
      const { error } = await comercialST().rpc('finalizar_pedido_venta', {
        p_pedido_id: a.id,
        p_motivo: a.motivo || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidar(qc);
      avisarExito('Pedido finalizado: el cliente lo ve como entregado.');
    },
    onError: avisarError,
  });
}

/**
 * Ventas marca despachado un pedido aprobado: lo reservado sale del stock
 * (comercial.despachar_pedido_reservado, 20261118120000) y queda entregado.
 */
export function useDespacharPedidoReservado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { id: string; observacion: string; bajarStock?: boolean }) => {
      const { error } = await comercialST().rpc('despachar_pedido_reservado', {
        p_pedido_id: a.id,
        p_observacion: a.observacion || null,
        // «Ajuste de stock», por las dudas (D-factura-x-3, 20261124141900).
        p_bajar_stock: a.bajarStock ?? false,
      });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      invalidar(qc);
      void qc.invalidateQueries({ queryKey: ['reservas-pt'] });
      avisarExito(
        v.bajarStock
          ? 'Pedido despachado: lo reservado bajó del stock (ajuste).'
          : 'Pedido despachado. El stock baja cuando se carga la factura X.',
      );
    },
    onError: avisarError,
  });
}

/**
 * Cambia lo reservado de un producto del pedido en un depósito
 * (comercial.cambiar_reserva_pedido, 20261118120000). 0 libera todo.
 */
export function useCambiarReservaPedido() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: {
      pedidoId: string;
      productoId: string;
      depositoId: string;
      cantidad: number;
    }) => {
      const { error } = await comercialST().rpc('cambiar_reserva_pedido', {
        p_pedido_id: a.pedidoId,
        p_producto_id: a.productoId,
        p_deposito_id: a.depositoId,
        p_cantidad: a.cantidad,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidar(qc);
      void qc.invalidateQueries({ queryKey: ['reservas-pt'] });
      avisarExito('Reserva actualizada.');
    },
    onError: avisarError,
  });
}

/** Lo que el pedido ya tiene reservado, por producto. */
export function useReservadoPedido(pedidoId: string | null | undefined) {
  return useQuery({
    queryKey: ['reservado-pedido', pedidoId],
    enabled: !!pedidoId,
    queryFn: async () => {
      const r = (await comercialST()
        .from('reservas_pt')
        .select('producto_id, cantidad, consumido')
        .eq('pedido_id', pedidoId)
        .eq('liberada', false)) as {
        data:
          | {
              producto_id: string;
              cantidad: number | string;
              consumido: number | string;
            }[]
          | null;
        error: Error | null;
      };
      if (r.error) throw r.error;
      const m = new Map<string, number>();
      for (const x of r.data ?? [])
        m.set(
          x.producto_id,
          (m.get(x.producto_id) ?? 0) + n(x.cantidad) - n(x.consumido),
        );
      return m;
    },
  });
}

/**
 * Naza reserva lo que hay de un producto en el depósito del pedido
 * (comercial.reservar_producto_venta). Si con eso queda todo reservado, el
 * pedido se aprueba solo con fecha de hoy.
 */
export function useReservarProductoVenta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { pedidoId: string; productoId: string }) => {
      const r = (await comercialST().rpc('reservar_producto_venta', {
        p_pedido_id: a.pedidoId,
        p_producto_id: a.productoId,
      })) as {
        data: { reservado: number; aprobado: boolean } | null;
        error: Error | null;
      };
      if (r.error) throw r.error;
      return r.data!;
    },
    onSuccess: (d) => {
      invalidar(qc);
      avisarExito(
        d.aprobado
          ? 'Reservado. Estaba todo en stock: el pedido quedó aprobado para hoy.'
          : `Reserva registrada: ${unidades(n(d.reservado))}.`,
      );
    },
    onError: avisarError,
  });
}

type Vistas = Database['comercial']['Views'];
type Tablas = Database['comercial']['Tables'];

/** Una fila de vista con sus columnas obligatorias sin null (las de `Nulas` quedan como vienen). */
type SinNulos<T, Nulas extends keyof T = never> = {
  [K in keyof T]-?: K extends Nulas ? T[K] : NonNullable<T[K]>;
};

export type FilaLista = SinNulos<
  Vistas['v_lista_mayorista']['Row'],
  'rubro' | 'orden_lista' | 'minimo'
>;
export type Escalon = Pick<
  SinNulos<Vistas['v_escala_descuento']['Row']>,
  'desde_monto' | 'porcentaje'
>;
export type Disponible = SinNulos<Vistas['v_disponible_calle5']['Row']>;

/** Valores del CHECK de `comercial.pedidos.estado_pago`. */
export type EstadoPago = 'NO_PAGO' | 'PARCIAL' | 'PAGO';

type FilaVentaRow = Vistas['v_ventas']['Row'];
type NulasVenta =
  | 'cliente_id'
  | 'fecha_entrega'
  | 'forma_pago'
  | 'destino_envio'
  | 'observaciones'
  | 'gestionado_por'
  | 'gestionado'
  | 'descuento_pct'
  | 'stock_ok'
  | 'stock_nota'
  | 'stock_ok_en'
  | 'pedido_stock_id'
  | 'pedido_stock'
  | 'pedido_stock_estado'
  | 'factura_tipo'
  | 'factura_punto_venta'
  | 'factura_numero'
  | 'entregado_en';
export type FilaVenta = Omit<SinNulos<FilaVentaRow, NulasVenta>, 'estado_pago'> & {
  estado_pago: EstadoPago;
};

export type RenglonVenta = Pick<
  Tablas['pedido_renglones']['Row'],
  | 'id'
  | 'producto_id'
  | 'cantidad'
  | 'precio_base'
  | 'precio_final'
  | 'precio_manual'
  | 'de_calle5'
  | 'a_producir'
  | 'anulado'
> & {
  /** % de descuento por caja marcado en el renglón; null = no lleva (D-descuento-caja-1). */
  descuento_caja_pct: number | null;
  /** Unidades que van en caja cerrada; el resto, sueltas. null = todas (D-caja-mixta-1). */
  cantidad_caja: number | null;
};

/** Formas de pago que usa la planilla PEDIDOS MAYORISTAS. Se puede escribir otra. */
export const FORMAS_PAGO = [
  'Transferencia a Nail Show',
  'Transferencia a Athene',
  'Transferencia PF',
  'Efectivo',
  'Cheque',
  'Cuenta corriente',
];

export const TEXTO_PAGO: Record<EstadoPago, string> = {
  NO_PAGO: 'No pagó',
  PARCIAL: 'Pagó una parte',
  PAGO: 'Pagó',
};

const ESTADOS_PAGO: EstadoPago[] = ['NO_PAGO', 'PARCIAL', 'PAGO'];
const aEstadoPago = (x: string | null): EstadoPago =>
  ESTADOS_PAGO.includes(x as EstadoPago) ? (x as EstadoPago) : 'NO_PAGO';

const n = (x: unknown) => Number(x ?? 0);

const unidades = (k: number) => (k === 1 ? '1 unidad' : `${k} unidades`);

/* ------------------------------ La cuenta ------------------------------ */

/** Porcentaje de la escala para un monto (espejo de comercial.descuento_por_monto). */
export function descuentoPorMonto(monto: number, escala: Escalon[]): number {
  let pct = 0;
  for (const e of [...escala].sort((a, b) => a.desde_monto - b.desde_monto))
    if (monto >= e.desde_monto) pct = e.porcentaje;
  return pct;
}

/** El escalón siguiente: cuánto falta para el próximo descuento. */
export function proximoEscalon(monto: number, escala: Escalon[]) {
  const sig = [...escala]
    .sort((a, b) => a.desde_monto - b.desde_monto)
    .find((e) => e.desde_monto > monto);
  return sig ? { falta: sig.desde_monto - monto, porcentaje: sig.porcentaje } : null;
}

export interface LineaCuenta {
  cantidad: number;
  /** Precio con promoción por unidad (columna G). */
  precio_promo: number;
  unidades_pack: number;
  /** Precio por unidad del código escrito a mano (con IVA), o null. */
  manual: number | null;
  /** % de descuento por caja, o null (D-descuento-caja-1). */
  caja?: number | null;
  /** Unidades en caja cerrada; el resto va suelto. null = todas (D-caja-mixta-1). */
  cantidad_caja?: number | null;
}

/**
 * La cuenta de la planilla: total de lista = Σ cantidad × pack × precio con
 * promo (H341); descuento según la escala, o el fijado (H342); precio final
 * por unidad redondeado a pesos (columna I); total con descuento.
 */
/**
 * Precio final de una unidad, como comercial.recalcular_venta: el descuento del
 * pedido y, encima, el de caja, cada uno redondeado a pesos (D-descuento-caja-1).
 */
export const precioFinalUnidad = (
  promo: number,
  descuento: number,
  caja: number | null,
) => Math.round(Math.round(promo * (1 - descuento / 100)) * (1 - (caja ?? 0) / 100));

/**
 * Precio final del renglón (por pack), como comercial.recalcular_venta: las
 * unidades en caja con su descuento y las sueltas sin él, promediadas a
 * centavos (D-caja-mixta-1).
 */
export function precioFinalRenglon(l: LineaCuenta, descuento: number) {
  if (l.manual !== null) return l.manual;
  const suelta = precioFinalUnidad(l.precio_promo, descuento, null);
  const enCaja = precioFinalUnidad(l.precio_promo, descuento, l.caja ?? null);
  const cc = Math.min(l.cantidad_caja ?? l.cantidad, l.cantidad);
  if (!l.cantidad || cc === l.cantidad) return enCaja * l.unidades_pack;
  const exacto = (cc * enCaja + (l.cantidad - cc) * suelta) / l.cantidad;
  return Math.round(exacto * l.unidades_pack * 100) / 100;
}

export function calcularVenta(
  lineas: LineaCuenta[],
  escala: Escalon[],
  descuentoFijo: number | null,
) {
  const lista = lineas.reduce(
    (a, l) => a + l.cantidad * l.unidades_pack * l.precio_promo,
    0,
  );
  const descuento = descuentoFijo ?? descuentoPorMonto(lista, escala);
  const finales = lineas.map((l) => precioFinalRenglon(l, descuento));
  // Como el importe de la base: cantidad × precio final, a centavos.
  const total = lineas.reduce(
    (a, l, i) => a + Math.round(l.cantidad * finales[i]! * 100) / 100,
    0,
  );
  return { lista, descuento, finales, total };
}

/* ------------------------------- Lecturas ------------------------------ */

/** Costo por código, sin IVA (el de un pack es del pack entero). Vacío si el rol no lo ve. */
export function useCostosVenta() {
  return useQuery({
    queryKey: ['costos', 'venta'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await comercial().rpc('costos_para_venta');
      if (error) throw error;
      return new Map(data.map((c) => [c.producto_id, Number(c.costo_unitario)]));
    },
  });
}

export function useListaMayorista() {
  return useQuery({
    queryKey: ['lista-mayorista'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<FilaLista[]> => {
      const { data, error } = await comercial()
        .from('v_lista_mayorista')
        .select('*')
        .order('orden_lista', { ascending: true });
      if (error) throw error;
      return (data ?? []).map((f) => ({
        producto_id: f.producto_id ?? '',
        codigo_interno: f.codigo_interno ?? '',
        producto: f.producto ?? '',
        numero_lista: f.numero_lista ?? '',
        rubro: f.rubro,
        orden_lista: f.orden_lista,
        precio_lista: n(f.precio_lista),
        precio_promo: n(f.precio_promo),
        precio_base: n(f.precio_base),
        unidades_pack: n(f.unidades_pack) || 1,
        minimo: f.minimo,
        es_regalo: f.es_regalo ?? false,
        alicuota_iva: n(f.alicuota_iva),
        vigente_desde: f.vigente_desde ?? '',
      }));
    },
  });
}

export function useEscalaDescuento() {
  return useQuery({
    queryKey: ['escala-descuento'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Escalon[]> => {
      const { data, error } = await comercial().from('v_escala_descuento').select('*');
      if (error) throw error;
      return (data ?? []).map((e) => ({
        desde_monto: n(e.desde_monto),
        porcentaje: n(e.porcentaje),
      }));
    },
  });
}

export function useDisponibleCalle5() {
  return useQuery({
    queryKey: ['disponible-calle5'],
    queryFn: async () => {
      const { data, error } = await comercial().from('v_disponible_calle5').select('*');
      if (error) throw error;
      return new Map<string, Disponible>(
        (data ?? []).map((d) => [
          d.producto_id ?? '',
          {
            producto_id: d.producto_id ?? '',
            en_calle5: n(d.en_calle5),
            reservado: n(d.reservado),
            tomado_sin_reservar: n(d.tomado_sin_reservar),
            disponible: n(d.disponible),
          },
        ]),
      );
    },
  });
}

const aFilaVenta = (v: FilaVentaRow): FilaVenta => ({
  ...v,
  id: v.id ?? '',
  numero: v.numero ?? '',
  fecha: v.fecha ?? '',
  cliente: v.cliente ?? '',
  estado: v.estado ?? 'BORRADOR',
  estado_pago: aEstadoPago(v.estado_pago),
  descuento_pct: v.descuento_pct === null ? null : n(v.descuento_pct),
  descuento_aplicado: n(v.descuento_aplicado),
  importe_lista: n(v.importe_lista),
  importe_total: n(v.importe_total),
  productos: n(v.productos),
  a_producir: n(v.a_producir),
  pendiente: n(v.pendiente),
  despachado: n(v.despachado),
  reservar_calle5: v.reservar_calle5 ?? false,
  creado_en: v.creado_en ?? '',
});

export function useVentas() {
  return useQuery({
    queryKey: ['ventas'],
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('v_ventas')
        .select('*')
        .order('creado_en', { ascending: false });
      if (error) throw error;
      return (data ?? []).map(aFilaVenta);
    },
  });
}

export function useVenta(id: string | undefined) {
  return useQuery({
    queryKey: ['venta', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('v_ventas')
        .select('*')
        .eq('id', id!)
        .single();
      if (error) throw error;
      // Sin tipos hasta regenerar database.types.ts con 20261102130000.
      const { data: rs, error: e2 } = await comercialST()
        .from('pedido_renglones')
        .select(
          'id, producto_id, cantidad, precio_base, precio_final, precio_manual, de_calle5, a_producir, anulado, descuento_caja_pct, cantidad_caja',
        )
        .eq('pedido_id', id!)
        .eq('anulado', false);
      if (e2) throw e2;
      // v_ventas no lo trae (D-venta-deposito-1).
      const { data: o, error: e3 } = await comercial()
        .from('pedidos')
        .select('deposito_origen_id, faltantes_nota')
        .eq('id', id!)
        .single();
      if (e3) throw e3;
      return {
        venta: aFilaVenta(data),
        depositoOrigenId: o.deposito_origen_id,
        faltantesNota: o.faltantes_nota,
        renglones: (
          (rs ?? []) as (Omit<RenglonVenta, 'descuento_caja_pct' | 'cantidad_caja'> & {
            descuento_caja_pct: number | string | null;
            cantidad_caja: number | string | null;
          })[]
        ).map((r) => ({
          ...r,
          descuento_caja_pct:
            r.descuento_caja_pct === null ? null : n(r.descuento_caja_pct),
          cantidad_caja: r.cantidad_caja === null ? null : n(r.cantidad_caja),
          cantidad: n(r.cantidad),
          precio_base: r.precio_base === null ? null : n(r.precio_base),
          precio_final: r.precio_final === null ? null : n(r.precio_final),
          de_calle5: r.de_calle5 === null ? null : n(r.de_calle5),
          a_producir: r.a_producir === null ? null : n(r.a_producir),
        })),
      };
    },
  });
}

/* ------------------------------ Escrituras ----------------------------- */

const invalidar = (qc: ReturnType<typeof useQueryClient>) => {
  for (const k of [
    'ventas',
    'venta',
    'pedidos',
    'pedido',
    'disponible-calle5',
    'disponible-pt',
    'reservado-pedido',
    'calle5',
    'pendientes-despacho',
    'propuesta-fecha',
    'pedido-cajas',
    'surtidos-sin-asignar',
    // Reservar, despachar y armar mueven producto terminado.
    'reservas-pt',
    'stock-pt-lotes',
    'stock-punto-venta',
    'movimientos-pt',
  ])
    void qc.invalidateQueries({ queryKey: [k] });
};

/* ------------------------- Cajas del portal (P3) ------------------------ */

export type OpcionCaja = Database['comercial']['Enums']['opcion_caja_enum'];

export const TEXTO_OPCION: Record<OpcionCaja, string> = {
  SURTIDO: 'Surtido',
  AMOR: 'Amor',
  PAZ: 'Paz',
  AIRE: 'Aire',
  AMOR_PAZ: 'Amor y Paz',
  AMOR_AIRE: 'Amor y Aire',
  PAZ_AIRE: 'Paz y Aire',
  UNA_DE_CADA: 'Una de cada una',
};

export interface PedidoCaja {
  id: string;
  grupo: string;
  opcion: OpcionCaja;
  cajas: number;
  unidades_caja: number;
  asignado: AromasSurtido | null;
  asignado_por: string | null;
  asignado_en: string | null;
}

/** Cajas del portal vigentes de un pedido (comercial.pedido_cajas, P3). */
export function usePedidoCajas(pedidoId: string | null | undefined) {
  return useQuery({
    queryKey: ['pedido-cajas', pedidoId],
    enabled: !!pedidoId,
    queryFn: async (): Promise<PedidoCaja[]> => {
      const { data, error } = await comercial()
        .from('pedido_cajas')
        .select('*, cajas_aromas(nombre)')
        .eq('pedido_id', pedidoId!)
        .eq('anulado', false)
        .order('id');
      if (error) throw error;
      return data.map((x) => ({
        id: x.id,
        grupo: x.cajas_aromas?.nombre ?? '(caja)',
        opcion: x.opcion,
        cajas: x.cajas,
        unidades_caja: x.unidades_caja,
        asignado:
          x.asignado_en && x.asignado_amor !== null
            ? {
                amor: x.asignado_amor,
                paz: x.asignado_paz ?? 0,
                aire: x.asignado_aire ?? 0,
              }
            : null,
        asignado_por: x.asignado_por,
        asignado_en: x.asignado_en,
      }));
    },
  });
}

/** Pedidos con algún SURTIDO vigente sin asignar (badge de la lista). */
export function usePedidosSurtidoSinAsignar() {
  return useQuery({
    queryKey: ['surtidos-sin-asignar'],
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('pedido_cajas')
        .select('pedido_id')
        .eq('opcion', 'SURTIDO')
        .eq('anulado', false)
        .is('asignado_en', null);
      if (error) throw error;
      return new Set(data.map((x) => x.pedido_id));
    },
  });
}

export interface AromasSurtido {
  amor: number;
  paz: number;
  aire: number;
}

/**
 * Cajas que se pueden armar de cada aroma en el depósito del pedido
 * (comercial.surtido_disponible). Devuelve lo ADICIONAL a lo ya asignado.
 */
export function aromasDeSurtido(
  data: { amor: number; paz: number; aire: number }[] | null,
): AromasSurtido {
  // surtido_disponible es una función de tabla: PostgREST devuelve una lista de una fila.
  const d = data?.[0];
  return { amor: n(d?.amor), paz: n(d?.paz), aire: n(d?.aire) };
}

export function useSurtidoDisponible(pedidoCajaId: string | null) {
  return useQuery({
    queryKey: ['pedido-cajas', 'disponible', pedidoCajaId],
    enabled: !!pedidoCajaId,
    gcTime: 0,
    queryFn: async (): Promise<AromasSurtido> => {
      const { data, error } = await comercial().rpc('surtido_disponible', {
        p_pedido_caja_id: pedidoCajaId!,
      });
      if (error) throw error;
      return aromasDeSurtido(data);
    },
  });
}

/** Reparte el surtido entre los tres aromas (comercial.asignar_surtido). */
export function useAsignarSurtido() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { pedidoCajaId: string } & AromasSurtido) => {
      const { error } = await comercial().rpc('asignar_surtido', {
        p_pedido_caja_id: a.pedidoCajaId,
        p_amor: a.amor,
        p_paz: a.paz,
        p_aire: a.aire,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidar(qc);
      avisarExito('Surtido asignado.');
    },
    onError: avisarError,
  });
}

export type CabeceraVenta = Pick<
  Tablas['pedidos']['Update'],
  | 'cliente'
  | 'cliente_id'
  | 'fecha_entrega'
  | 'forma_pago'
  | 'destino_envio'
  | 'observaciones'
  | 'descuento_pct'
  | 'gestionado_por'
  | 'deposito_origen_id'
> & { cliente: string };

export interface LineaGuardar {
  producto_id: string;
  cantidad: number;
  /** Precio por unidad del código con IVA, escrito a mano; null = el de la lista. */
  manual: number | null;
  /** % de descuento por caja; null = no lleva (D-descuento-caja-1). */
  caja: number | null;
  /** Unidades en caja cerrada; null = todas (D-caja-mixta-1). */
  cantidad_caja: number | null;
}

/**
 * Guarda el borrador: cabecera y renglones. Lo nuevo se inserta, lo que
 * cambió se actualiza y lo que quedó en cero se quita (anulado, no se borra).
 */
export function useGuardarVenta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (d: {
      id: string | null;
      cabecera: CabeceraVenta;
      lineas: LineaGuardar[];
      previos: RenglonVenta[];
    }) => {
      let id = d.id;
      if (!id) {
        // Solo los V-: sin filtro, PostgREST corta en 1000 filas y el número se repetiría.
        const previos = await comercial()
          .from('pedidos')
          .select('numero')
          .like('numero', 'V-%')
          .order('numero', { ascending: false })
          .limit(20);
        if (previos.error) throw previos.error;
        const max = (previos.data ?? []).reduce((m, r) => {
          const x = /^V-(\d+)$/.exec(r.numero);
          return x ? Math.max(m, Number(x[1])) : m;
        }, 0);
        const { data, error } = await comercial()
          .from('pedidos')
          .insert({
            numero: `V-${String(max + 1).padStart(4, '0')}`,
            es_venta: true,
            ...d.cabecera,
          })
          .select('id')
          .single();
        if (error) throw error;
        id = data.id;
      } else {
        const { data: act, error } = await comercial()
          .from('pedidos')
          .update(d.cabecera)
          .eq('id', id)
          .select('id');
        if (error) throw error;
        // Un UPDATE que RLS filtra no falla: afecta cero filas.
        if (!act?.length)
          throw new Error('No se pudo guardar: tu usuario no edita este pedido.');
      }
      const porProducto = new Map(d.previos.map((r) => [r.producto_id, r]));
      for (const l of d.lineas) {
        const previo = porProducto.get(l.producto_id);
        const precio = {
          ...(l.manual === null
            ? { precio_manual: false }
            : { precio_manual: true, precio_final: l.manual }),
          descuento_caja_pct: l.caja,
          cantidad_caja:
            l.caja === null || l.cantidad_caja === null
              ? null
              : Math.min(l.cantidad_caja, l.cantidad),
        };
        if (!previo && l.cantidad > 0) {
          const { error } = await comercialST()
            .from('pedido_renglones')
            .insert({
              pedido_id: id,
              producto_id: l.producto_id,
              cantidad: l.cantidad,
              ...precio,
            });
          if (error) throw error;
        } else if (previo && l.cantidad <= 0) {
          const { error } = await comercial()
            .from('pedido_renglones')
            .update({ anulado: true })
            .eq('id', previo.id);
          if (error) throw error;
        } else if (
          previo &&
          (previo.cantidad !== l.cantidad ||
            previo.precio_manual !== (l.manual !== null) ||
            (l.manual !== null && previo.precio_final !== l.manual) ||
            previo.descuento_caja_pct !== l.caja ||
            previo.cantidad_caja !== precio.cantidad_caja)
        ) {
          const { error } = await comercialST()
            .from('pedido_renglones')
            .update({ cantidad: l.cantidad, ...precio })
            .eq('id', previo.id);
          if (error) throw error;
        }
      }
      return id;
    },
    onSuccess: () => {
      invalidar(qc);
      avisarExito('Pedido guardado.');
    },
    onError: avisarError,
  });
}

/* ---------------- Fecha comprometida (20261019120100) ------------------ */

/** Estados de un pedido de venta que todavía no se aprobó: se puede editar. */
export const ESTADOS_SIN_APROBAR = [
  'BORRADOR',
  'ESPERANDO_FECHA',
  'FECHA_PROPUESTA',
] as const;

/**
 * La propuesta vigente de Gerencia de Producción: la última del pedido. Las
 * anteriores quedan como historial (se reemplazan, no se editan).
 */
export function usePropuestaFecha(pedidoId: string | undefined) {
  return useQuery({
    queryKey: ['propuesta-fecha', pedidoId],
    enabled: Boolean(pedidoId),
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('propuestas_fecha')
        .select(
          'id, fecha_pedido, nota, propuesta_por, propuesta_en, demorados:propuestas_fecha_renglones(renglon_id, fecha)',
        )
        .eq('pedido_id', pedidoId!)
        .order('orden', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

/** Ventas pide la fecha: el pedido pasa a la bandeja de Gerencia de Producción. */
export function usePedirFecha() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await comercial()
        .from('pedidos')
        .update({ estado: 'ESPERANDO_FECHA' })
        .eq('id', id)
        .select('id');
      if (error) throw error;
      if (!data?.length)
        throw new Error('No se pudo pedir la fecha: tu usuario no edita pedidos.');
    },
    onSuccess: () => {
      invalidar(qc);
      avisarExito('Pedido enviado a Producción para que comprometa una fecha.');
    },
    onError: avisarError,
  });
}

/**
 * Gerencia de Producción compromete la fecha del pedido entero y, si hace
 * falta, la de los productos que demoran (comercial.proponer_fecha).
 */
export function useProponerFecha() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (d: {
      id: string;
      fecha: string;
      nota: string | null;
      demorados: { renglon_id: string; fecha: string }[];
    }) => {
      const { error } = await comercial().rpc('proponer_fecha', {
        p_pedido_id: d.id,
        p_fecha: d.fecha,
        ...(d.nota ? { p_nota: d.nota } : {}),
        p_demorados: d.demorados,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidar(qc);
      avisarExito('Fecha propuesta. Ventas la ve para aprobar el pedido.');
    },
    onError: avisarError,
  });
}

/**
 * Aprueba el pedido con la fecha propuesta: toma la foto del importe, reserva
 * lo que Ventas arma de Calle 5 y lo que falta va a Producción.
 */
export function useEnviarVenta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (d: {
      id: string;
      deCalle5: { producto_id: string; cantidad: number }[];
    }) => {
      const { data, error } = await comercial().rpc('enviar_venta', {
        p_pedido_id: d.id,
        p_de_calle5: d.deCalle5,
      });
      if (error) throw error;
      // La función devuelve jsonb (20261001160300): { a_producir, pedido_stock_id, pedido_stock }.
      return data as { a_producir: number; pedido_stock: string | null };
    },
    onSuccess: (r) => {
      invalidar(qc);
      avisarExito(
        r.pedido_stock
          ? `Pedido aprobado. Lo de Calle 5 quedó reservado; lo que falta va a Producción en ${r.pedido_stock}.`
          : 'Pedido aprobado. Todo sale de Calle 5 y quedó reservado.',
      );
    },
    onError: avisarError,
  });
}

/**
 * «Enviado» de la encargada de Calle 5: despacha lo que sale (la base elige los
 * lotes con gmp.lote_despachable) y, si difiere de lo pendiente, registra qué
 * se pedía y qué salió con el motivo.
 */
export function useEnviarArmado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (d: {
      id: string;
      renglones: { producto_id: string; cantidad: number }[];
      motivo: string | null;
    }) => {
      const { error } = await comercial().rpc('enviar_armado', {
        p_pedido_id: d.id,
        p_renglones: d.renglones,
        ...(d.motivo ? { p_motivo: d.motivo } : {}),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidar(qc);
      avisarExito('Enviado. El stock de Calle 5 ya está descontado.');
    },
    onError: avisarError,
  });
}

/** Columnas que se cambian desde la grilla (pago, forma de pago, destino, observación). */
export function useActualizarVenta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (d: {
      id: string;
      cambios: Pick<
        Tablas['pedidos']['Update'],
        'estado_pago' | 'forma_pago' | 'destino_envio' | 'observaciones'
      >;
    }) => {
      const { data, error } = await comercial()
        .from('pedidos')
        .update(d.cambios)
        .eq('id', d.id)
        .select('id');
      if (error) throw error;
      if (!data?.length)
        throw new Error('No se pudo guardar: tu usuario no edita este pedido.');
    },
    onSuccess: () => invalidar(qc),
    onError: avisarError,
  });
}

export function useVerificarStock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (d: { id: string; ok: boolean; nota: string | null }) => {
      const { error } = await comercial().rpc('verificar_stock_pedido', {
        p_pedido_id: d.id,
        p_ok: d.ok,
        ...(d.nota ? { p_nota: d.nota } : {}),
      });
      if (error) throw error;
    },
    onSuccess: (_, d) => {
      invalidar(qc);
      avisarExito(
        d.ok
          ? 'Marcado: hay stock.'
          : 'Marcado: falta stock. Ventas lo ve en la central.',
      );
    },
    onError: avisarError,
  });
}

/** Cambiar la escala de descuento por monto: se carga entera, con la fecha desde la que rige. */
export function useCargarEscala() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (d: { escalones: Escalon[]; vigenteDesde: string }) => {
      const { error } = await comercial().rpc('cargar_escala_descuento', {
        p_escalones: d.escalones,
        p_vigente_desde: d.vigenteDesde,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['escala-descuento'] });
      void qc.invalidateQueries({ queryKey: ['ventas'] });
      avisarExito('Escala nueva cargada. La anterior queda en el historial.');
    },
    onError: avisarError,
  });
}

/** Descuento por caja vigente por producto (20261102130000, D-descuento-caja-1). */
export interface DescuentoCaja {
  unidades_caja: number;
  porcentaje: number;
  /** Los aromas de una misma caja comparten la descripción (D-armar-caja-1). */
  descripcion: string | null;
}

export function useDescuentosCaja() {
  return useQuery({
    queryKey: ['descuentos-caja'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await comercialST()
        .from('v_descuentos_caja')
        .select('producto_id, unidades_caja, porcentaje, descripcion');
      if (error) throw error;
      return new Map<string, DescuentoCaja>(
        (
          (data ?? []) as {
            producto_id: string;
            unidades_caja: number;
            porcentaje: number | string;
            descripcion: string | null;
          }[]
        ).map((d) => [
          d.producto_id,
          {
            unidades_caja: n(d.unidades_caja),
            porcentaje: n(d.porcentaje),
            descripcion: d.descripcion,
          },
        ]),
      );
    },
  });
}
