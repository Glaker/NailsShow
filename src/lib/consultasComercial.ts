/**
 * Consultas de pedidos, lista de materiales y punto de venta.
 *
 * Va aparte de `consultas.ts` por tamaño: ese archivo ya pasa las mil líneas y
 * cubre el circuito regulado. Esto es comercial.
 *
 * MISMA DEUDA QUE EL BLOQUE DE FÓRMULAS. `database.types.ts` todavía no conoce
 * `comercial.pedidos`, `gmp.materiales_acondicionamiento` ni
 * `comercial.movimientos_pt`: las migraciones están en el repositorio pero no
 * hubo credenciales para correr `npm run db:types` contra el proyecto alojado.
 * Los tipos de fila de acá están escritos a mano, en contra de CLAUDE.md §6, y
 * se borran en cuanto se regeneren los tipos.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Database } from './database.types';
import { comercial, core, gmp } from './supabase';
import {
  avisarError,
  avisarExito,
  invalidarStock,
  type ConsultaTabla,
} from './consultas';
import { traerTodo } from './traerTodo';

/* ------------------------------------------------------------------------- *
 * Tipos de fila (puente temporal)
 * ------------------------------------------------------------------------- */

/** Del enum de la base: un estado nuevo obliga a completar cada mapa por estado. */
export type EstadoPedido = Database['comercial']['Enums']['estado_pedido_enum'];

export interface PedidoRow {
  id: string;
  numero: string;
  cliente: string;
  fecha: string;
  fecha_entrega: string | null;
  estado: EstadoPedido;
  observaciones: string | null;
  /** Cliente del padrón (20260924130000). Obligatorio para facturar. */
  cliente_id: string | null;
  /** Cliente tercerizado (20260924150200). Nulo = pedido de Nail Show. */
  tercero_id: string | null;
  /** Borrado por el usuario (20260924170000): CANCELADO y fuera de las bandejas. */
  eliminado_en: string | null;
  eliminado_por: string | null;
  motivo_eliminacion: string | null;
  /** Producción para reponer stock en fábrica (20260925100000). */
  para_stock: boolean;
  /** Destino sugerido de lo producido (20260929110000). Nulo = fábrica. */
  destino_deposito_id: string | null;
  /** Planificación de Producción (20260929160000): día de inicio y días corridos. */
  plan_inicio: string | null;
  plan_dias: number | null;
  /** Entregado al cliente: salió del depósito PTF. */
  entregado_en: string | null;
  entregado_por: string | null;
  /** Texto libre que carga Ventas: orienta a nombre de quién facturar (D-37). */
  forma_pago?: string | null;
  creado_por: string;
  creado_en: string;
  /** Pedido de la central de Ventas (20261001130000): se arma desde Calle 5. */
  es_venta?: boolean;
  /** En un pedido de stock: la venta para la que se produce. */
  para_pedido_id?: string | null;
  /** Pedido de venta: de qué depósito sale (D-venta-deposito-1). Nulo = Calle 5. */
  deposito_origen_id?: string | null;
}

export interface PedidoConConteoRow extends PedidoRow {
  renglones: { count: number }[];
  /** Productos no anulados: el Gantt rotula por producto (D-ventas-pedidos-17). */
  productos: { producto_id: string; cantidad: number; a_producir: number | null }[];
}

export interface PedidoRenglonRow {
  id: string;
  pedido_id: string;
  producto_id: string;
  cantidad: number;
  /** Precio unitario NETO de IVA (20260924130000). Null = sin precio todavía. */
  precio_unitario: number | null;
  alicuota_iva: number;
  /** Quitado del pedido en borrador: la fila queda, no cuenta (20260924170000). */
  anulado: boolean;
}

export type EstadoAviso = 'PENDIENTE' | 'EN_COMPRA' | 'RESUELTO' | 'DESCARTADO';

export interface AvisoCompraRow {
  id: string;
  pedido_id: string | null;
  insumo_id: string;
  cantidad: number;
  unidad: string;
  proveedor_id: string | null;
  fecha_limite: string | null;
  estado: EstadoAviso;
  nota: string | null;
  creado_en: string;
  resuelto_por: string | null;
  resuelto_en: string | null;
  pedido: { numero: string; cliente: string } | null;
}

/** Una fila de `comercial.faltantes_en_curso()`: faltante sumando pedidos. */
export interface FaltanteConsolidado {
  insumo_id: string;
  codigo_interno: string | null;
  insumo: string;
  unidad: string | null;
  necesario: number;
  disponible: number;
  saldo_apertura: number;
  faltante: number;
  proveedor_id: string | null;
  proveedor: string | null;
  proveedor_estado: string | null;
  pedidos: {
    pedido_id: string;
    numero: string;
    cliente: string;
    fecha_entrega: string | null;
    necesario: number;
  }[];
}

export interface PedidoConsumoRow {
  id: string;
  pedido_id: string;
  insumo_id: string;
  unidad: string;
  cantidad_teorica: number;
  cantidad_real: number;
  motivo_diferencia: string | null;
  registrado_por: string;
  registrado_en: string;
}

/** Una fila de `comercial.explotar_pedido()`. Solo vienen los faltantes. */
export interface RenglonFaltante {
  insumo_id: string;
  codigo_interno: string | null;
  insumo: string;
  unidad: string | null;
  necesario: number;
  disponible: number;
  faltante: number;
  proveedor_id: string | null;
  proveedor: string | null;
  proveedor_estado: string | null;
  ultima_compra: string | null;
}

export interface MaterialAcondicionamientoRow {
  id: string;
  producto_id: string;
  insumo_id: string;
  cantidad_por_unidad: number;
  merma: number;
  activo: boolean;
  insumo: { nombre: string; codigo_interno: string; unidad_medida: string | null } | null;
}

export interface StockPuntoVentaRow {
  deposito_id: string;
  deposito: string;
  producto_id: string;
  producto: string;
  saldo: number;
  ultimo_movimiento: string | null;
  /** En lotes que la DT no liberó: no se venden ni van a Calle 5 (20260930160000). */
  retenido: number;
}

export interface MovimientoPtRow {
  despacho_id: string | null;
  anula_a_movimiento_id: string | null;
  id: string;
  producto_id: string;
  deposito_id: string;
  tipo: string;
  cantidad: number;
  lote_texto: string | null;
  motivo: string | null;
  ocurrido_en: string;
  registrado_por: string;
  /** Lote: la orden de producción (gmp.ordenes_produccion). */
  orden_id: string | null;
  /** Solo en el historial por producto: el despacho de la venta. */
  despacho?: { pedido_id: string } | null;
  documento_tipo: string | null;
  documento_id: string | null;
}

/** Nombre legible de cada tipo de movimiento, para el historial. */
export const ETIQUETA_MOVIMIENTO_PT: Record<string, string> = {
  ENTRADA_COMPRA: 'Ingreso por compra',
  ENTRADA_PRODUCCION: 'Ingreso de producción',
  ENTRADA_DEVOLUCION: 'Ingreso desde planta o devolución',
  ENTRADA_AJUSTE: 'Ajuste de inventario (entra)',
  ENTRADA_SALDO_APERTURA: 'Saldo de apertura',
  ENTRADA_PROVISTO_TERCERO: 'Provisto por tercero',
  SALIDA_VENTA: 'Venta',
  SALIDA_CONSUMO_PRODUCCION: 'Consumo en producción',
  SALIDA_MUESTRA: 'Muestra',
  SALIDA_DESCARTE: 'Descarte',
  SALIDA_AJUSTE: 'Ajuste de inventario (sale)',
  SALIDA_RETIRO_MERCADO: 'Retiro de mercado',
};

/** Tipos de movimiento que el punto de venta puede registrar. */
export const TIPOS_MOVIMIENTO_PT = [
  { value: 'ENTRADA_DEVOLUCION', label: 'Entra — envío desde planta o devolución' },
  { value: 'SALIDA_VENTA', label: 'Sale — venta' },
  { value: 'ENTRADA_AJUSTE', label: 'Entra — ajuste de inventario' },
  { value: 'SALIDA_AJUSTE', label: 'Sale — ajuste de inventario' },
  { value: 'SALIDA_DESCARTE', label: 'Sale — descarte' },
] as const;

/** Tipos que la base exige justificar con motivo. */
export const TIPOS_PT_CON_MOTIVO = ['ENTRADA_AJUSTE', 'SALIDA_AJUSTE', 'SALIDA_DESCARTE'];

/* ------------------------------------------------------------------------- *
 * Acceso a tablas que los tipos generados todavía no describen
 * ------------------------------------------------------------------------- */

export function tablaComercial<T>(nombre: string): ConsultaTabla<T> {
  const cliente = comercial();
  const desde = cliente.from.bind(cliente) as unknown as (tabla: string) => unknown;
  return desde(nombre) as ConsultaTabla<T>;
}

function tablaGmp<T>(nombre: string): ConsultaTabla<T> {
  const cliente = gmp();
  const desde = cliente.from.bind(cliente) as unknown as (tabla: string) => unknown;
  return desde(nombre) as ConsultaTabla<T>;
}

/* ------------------------------------------------------------------------- *
 * Pedidos
 * ------------------------------------------------------------------------- */

/**
 * Roles que `pedidos_escribe` / `pedidos_actualiza` dejan pasar. Espejo de la
 * política, no un control: la base rechaza igual a quien no esté acá.
 */
export const ROLES_ESCRIBEN_PEDIDOS = [
  'ADMINISTRACION',
  'GERENCIA_PRODUCCION',
  'DIRECCION_TECNICA',
  'VENTAS',
] as const;

/** `avisos_escribe` / `avisos_actualiza`: Ventas no anota compras. */
export const ROLES_ESCRIBEN_AVISOS = [
  'ADMINISTRACION',
  'GERENCIA_PRODUCCION',
  'DIRECCION_TECNICA',
] as const;

/**
 * Quién termina un pedido: el chequeo de `comercial.terminar_pedido()` y la
 * política de `pedido_consumos` (§3.3, Gerencia de Producción; DT supervisa).
 */
export const ROLES_TERMINAN_PEDIDOS = [
  'GERENCIA_PRODUCCION',
  'DIRECCION_TECNICA',
] as const;

export function rpcComercial<T>(fn: string, args: Record<string, unknown>) {
  const cliente = comercial();
  const rpc = cliente.rpc.bind(cliente) as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: T | null; error: Error | null }>;
  return rpc(fn, args);
}

export function usePedidos() {
  return useQuery({
    queryKey: ['pedidos'],
    queryFn: async (): Promise<PedidoConConteoRow[]> => {
      // Los borrados no aparecen en ninguna bandeja. Los productos se cuentan
      // acá y no con `count` de PostgREST porque los quitados no cuentan.
      const { data, error } = await tablaComercial<
        (PedidoRow & {
          renglones: {
            anulado: boolean;
            producto_id: string;
            cantidad: number;
            a_producir: number | null;
          }[];
        })[]
      >('pedidos')
        .select(
          '*, renglones:pedido_renglones(anulado, producto_id, cantidad, a_producir)',
        )
        .is('eliminado_en', null)
        .order('fecha', { ascending: false });
      if (error) throw error;
      return (data ?? []).map((p): PedidoConConteoRow => {
        const vivos = p.renglones.filter((r) => !r.anulado);
        return {
          ...p,
          renglones: [{ count: vivos.length }],
          productos: vivos.map((r) => ({
            producto_id: r.producto_id,
            cantidad: Number(r.cantidad),
            a_producir: r.a_producir === null ? null : Number(r.a_producir),
          })),
        };
      });
    },
  });
}

export function usePedido(id: string | undefined) {
  return useQuery({
    queryKey: ['pedido', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await tablaComercial<PedidoRow>('pedidos')
        .select('*')
        .eq('id', id!)
        .single();
      if (error) throw error;
      return data as PedidoRow;
    },
  });
}

/**
 * Renglones del pedido, sin el producto embebido.
 *
 * `pedido_renglones` vive en `comercial` y `productos` en `gmp`: el nombre se
 * resuelve en la pantalla contra `useProductos()`, que ya está en caché, en vez
 * de depender de un embebido entre esquemas.
 */
export function useRenglonesPedido(pedidoId: string | undefined) {
  return useQuery({
    queryKey: ['pedido-renglones', pedidoId],
    enabled: Boolean(pedidoId),
    queryFn: async () => {
      const { data, error } = await tablaComercial<PedidoRenglonRow[]>('pedido_renglones')
        .select('*')
        .eq('pedido_id', pedidoId!)
        .eq('anulado', false);
      if (error) throw error;
      return data ?? [];
    },
  });
}

/**
 * Explosión del pedido contra el stock disponible.
 *
 * Devuelve **solo lo que falta**, por diseño de `comercial.explotar_pedido`:
 * «una lista donde el 90 % de los renglones dice "hay" entierra los tres que
 * importan». Si vuelve vacía, el pedido se puede fabricar con lo que hay.
 */
export function useFaltantesPedido(pedidoId: string | undefined) {
  return useQuery({
    queryKey: ['pedido-faltantes', pedidoId],
    enabled: Boolean(pedidoId),
    queryFn: async () => {
      const cliente = comercial();
      const rpc = cliente.rpc.bind(cliente) as unknown as (
        fn: string,
        args: Record<string, unknown>,
      ) => PromiseLike<{ data: RenglonFaltante[] | null; error: Error | null }>;

      const { data, error } = await rpc('explotar_pedido', { p_pedido_id: pedidoId! });
      if (error) throw error;
      return data ?? [];
    },
  });
}

/**
 * Qué productos del pedido tienen lista de materiales activa.
 *
 * La explosión no puede avisar lo que no sabe: un producto sin lista no genera
 * faltantes, y sin esta consulta la pantalla diría «se puede fabricar» cuando
 * la respuesta honesta es «no se sabe».
 */
export function useProductosConLista(productoIds: string[]) {
  const clave = [...productoIds].sort();
  return useQuery({
    queryKey: ['productos-con-lista', clave],
    enabled: clave.length > 0,
    queryFn: async () => {
      const { data, error } = await tablaGmp<{ producto_id: string }[]>(
        'materiales_acondicionamiento',
      )
        .select('producto_id')
        .eq('activo', true)
        .in('producto_id', clave);
      if (error) throw error;
      return new Set((data ?? []).map((m) => m.producto_id));
    },
  });
}

/**
 * Alta de pedido con sus renglones.
 *
 * Son dos llamadas porque PostgREST no da transacción entre ellas (ver
 * «Trampas conocidas» en ESTADO.md). El orden elegido acota el daño: primero la
 * cabecera en BORRADOR, después todos los renglones en **un solo INSERT**, que
 * sí es atómico. Si ese falla, lo que queda es un borrador sin productos, que
 * no dispara nada y se completa desde su ficha; nunca un pedido confirmado a
 * medias. Recién con los renglones escritos se confirma, si se pidió.
 */
export function useRegistrarPedido() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: {
      numero: string;
      cliente: string;
      clienteId: string | null;
      terceroId: string | null;
      fechaEntrega: string | null;
      observaciones: string | null;
      renglones: {
        productoId: string;
        cantidad: number;
        precioUnitario: number | null;
        alicuotaIva: number;
      }[];
      confirmar: boolean;
    }): Promise<{ pedido: PedidoRow; falla: string | null }> => {
      const { data, error } = await tablaComercial<PedidoRow>('pedidos')
        .insert({
          numero: p.numero,
          cliente: p.cliente,
          cliente_id: p.clienteId,
          tercero_id: p.terceroId,
          fecha_entrega: p.fechaEntrega,
          observaciones: p.observaciones,
        })
        .select()
        .single();
      if (error) throw error;
      const pedido = data as PedidoRow;

      if (p.renglones.length > 0) {
        const { error: errRenglones } = await tablaComercial<null>(
          'pedido_renglones',
        ).insert(
          p.renglones.map((r) => ({
            pedido_id: pedido.id,
            producto_id: r.productoId,
            cantidad: r.cantidad,
            precio_unitario: r.precioUnitario,
            alicuota_iva: r.alicuotaIva,
          })),
        );
        if (errRenglones) {
          return {
            pedido,
            falla: `El pedido quedó en borrador pero los productos no se guardaron: ${errRenglones.message}`,
          };
        }
      }

      if (p.confirmar) {
        const { data: act, error: errEstado } = await tablaComercial<PedidoRow[]>(
          'pedidos',
        )
          .update({ estado: 'CONFIRMADO' })
          .eq('id', pedido.id)
          .select('id');
        if (errEstado || !act || act.length === 0) {
          return {
            pedido,
            falla: `El pedido quedó guardado en borrador, pero no se pudo enviar a producción${errEstado ? `: ${errEstado.message}` : '.'}`,
          };
        }
      }

      return { pedido, falla: null };
    },
    onSuccess: ({ falla }, v) => {
      void qc.invalidateQueries({ queryKey: ['pedidos'] });
      if (falla) {
        avisarError(new Error(falla));
      } else {
        avisarExito(
          v.confirmar ? 'Pedido enviado a producción.' : 'Pedido guardado en borrador.',
        );
      }
    },
    onError: avisarError,
  });
}

function invalidarPedido(qc: ReturnType<typeof useQueryClient>, pedidoId: string) {
  void qc.invalidateQueries({ queryKey: ['pedidos'] });
  void qc.invalidateQueries({ queryKey: ['pedido', pedidoId] });
  void qc.invalidateQueries({ queryKey: ['pedido-renglones', pedidoId] });
  void qc.invalidateQueries({ queryKey: ['pedido-faltantes', pedidoId] });
  void qc.invalidateQueries({ queryKey: ['productos-con-lista'] });
  void qc.invalidateQueries({ queryKey: ['faltantes-en-curso'] });
}

export function useAgregarRenglonPedido() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (r: { pedidoId: string; productoId: string; cantidad: number }) => {
      const { error } = await tablaComercial<PedidoRenglonRow>('pedido_renglones').insert(
        {
          pedido_id: r.pedidoId,
          producto_id: r.productoId,
          cantidad: r.cantidad,
        },
      );
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      invalidarPedido(qc, v.pedidoId);
      avisarExito('Producto agregado al pedido.');
    },
    onError: avisarError,
  });
}

/**
 * Un UPDATE o DELETE que RLS filtra no falla: afecta cero filas. Por eso las
 * mutaciones piden la fila de vuelta y tratan «nada» como error, igual que
 * `useLevantarBloqueo`.
 */
function exigirFila(data: unknown[] | null, accion: string) {
  if (!data || data.length === 0) {
    throw new Error(
      `No se pudo ${accion}: tu usuario no tiene permiso sobre este pedido.`,
    );
  }
}

export function useCambiarCantidadRenglon() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (r: { id: string; pedidoId: string; cantidad: number }) => {
      const { data, error } = await tablaComercial<{ id: string }[]>('pedido_renglones')
        .update({ cantidad: r.cantidad })
        .eq('id', r.id)
        .select('id');
      if (error) throw error;
      exigirFila(data, 'cambiar la cantidad');
    },
    onSuccess: (_d, v) => {
      invalidarPedido(qc, v.pedidoId);
      avisarExito('Cantidad actualizada.');
    },
    onError: avisarError,
  });
}

/** Precio y alícuota de un renglón. La base solo lo deja en borrador. */
export function useCambiarPrecioRenglon() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (r: {
      id: string;
      pedidoId: string;
      precioUnitario: number | null;
      alicuotaIva: number;
    }) => {
      const { data, error } = await tablaComercial<{ id: string }[]>('pedido_renglones')
        .update({ precio_unitario: r.precioUnitario, alicuota_iva: r.alicuotaIva })
        .eq('id', r.id)
        .select('id');
      if (error) throw error;
      exigirFila(data, 'cambiar el precio');
    },
    onSuccess: (_d, v) => {
      invalidarPedido(qc, v.pedidoId);
      avisarExito('Precio actualizado.');
    },
    onError: avisarError,
  });
}

/**
 * Cliente del padrón del pedido. La base lo deja asignar aunque el pedido esté
 * cerrado, pero una sola vez: completa el dato que la factura necesita.
 */
export function useAsignarClientePedido() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { pedidoId: string; clienteId: string }) => {
      const { data, error } = await tablaComercial<{ id: string }[]>('pedidos')
        .update({ cliente_id: a.clienteId })
        .eq('id', a.pedidoId)
        .select('id');
      if (error) throw error;
      exigirFila(data, 'asignar el cliente');
    },
    onSuccess: (_d, v) => {
      invalidarPedido(qc, v.pedidoId);
      avisarExito('Cliente asignado al pedido.');
    },
    onError: avisarError,
  });
}

export function useQuitarRenglon() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (r: { id: string; pedidoId: string }) => {
      // No se borra: se anula (la auditoría rechaza todo DELETE).
      const { data, error } = await tablaComercial<{ id: string }[]>('pedido_renglones')
        .update({ anulado: true })
        .eq('id', r.id)
        .select('id');
      if (error) throw error;
      exigirFila(data, 'quitar el producto');
    },
    onSuccess: (_d, v) => {
      invalidarPedido(qc, v.pedidoId);
      avisarExito('Producto quitado del pedido.');
    },
    onError: avisarError,
  });
}

/**
 * «Descartar pedido» (comercial.eliminar_pedido): lo cancela y lo saca de todas
 * las bandejas, libera sus reservas y descarta sus avisos de compra. La fila
 * queda, con quién y por qué, para la trazabilidad.
 */
export function useEliminarPedido() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { id: string; motivo: string | null }) => {
      const { error } = await rpcComercial<null>('eliminar_pedido', {
        p_pedido_id: p.id,
        p_motivo: p.motivo,
      });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      invalidarPedido(qc, v.id);
      void qc.invalidateQueries({ queryKey: ['avisos-compra'] });
      void qc.invalidateQueries({ queryKey: ['tercerizados'] });
      avisarExito('Pedido descartado.');
    },
    onError: avisarError,
  });
}

/**
 * Avance del pedido. La pantalla ofrece solo el paso que corresponde al estado
 * actual (ver `SIGUIENTES_ESTADOS` en la ficha); la base, hoy, admite cualquier
 * cambio entre los cinco valores del enum.
 */
export function useCambiarEstadoPedido() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, estado }: { id: string; estado: EstadoPedido }) => {
      const { data, error } = await tablaComercial<{ id: string }[]>('pedidos')
        .update({ estado })
        .eq('id', id)
        .select('id');
      if (error) throw error;
      exigirFila(data, 'cambiar el estado');
    },
    onSuccess: (_d, v) => {
      invalidarPedido(qc, v.id);
      avisarExito(MENSAJE_ESTADO[v.estado]);
    },
    onError: avisarError,
  });
}

const MENSAJE_ESTADO: Record<EstadoPedido, string> = {
  BORRADOR: 'El pedido volvió a borrador.',
  ESPERANDO_FECHA: 'Pedido enviado a Producción para que ponga la fecha.',
  FECHA_PROPUESTA: 'Fecha propuesta.',
  CONFIRMADO: 'Pedido enviado a producción.',
  EN_PRODUCCION: 'Pedido en producción.',
  CUMPLIDO: 'Pedido terminado.',
  CANCELADO: 'Pedido cancelado.',
};

/**
 * Productos que tienen lista de materiales activa, para ofrecerlos primero al
 * cargar un pedido. Un producto sin lista se puede pedir igual, pero el
 * sistema no puede decir qué le falta.
 */
export function useProductosConListaCargada() {
  return useQuery({
    queryKey: ['productos-con-lista', 'todos'],
    queryFn: async () => {
      // Una fila por material: pasa las 1000 de PostgREST antes que los productos.
      const data = await traerTodo((d, h) =>
        gmp()
          .from('materiales_acondicionamiento')
          .select('producto_id')
          .eq('activo', true)
          .order('id')
          .range(d, h),
      );
      return new Set(data.map((m) => m.producto_id));
    },
  });
}

/**
 * Faltantes de todos los pedidos en curso, sumando la necesidad antes de
 * comparar con el disponible (`comercial.faltantes_en_curso`). Sumar los
 * faltantes de cada pedido por separado daría un número falso: cada pedido se
 * explota contra el mismo stock.
 */
export function useFaltantesEnCurso() {
  return useQuery({
    queryKey: ['faltantes-en-curso'],
    queryFn: async () => {
      const { data, error } = await rpcComercial<FaltanteConsolidado[]>(
        'faltantes_en_curso',
        {},
      );
      if (error) throw error;
      return data ?? [];
    },
  });
}

/**
 * Lo que consume el pedido al terminarse (teórico): la lista de materiales,
 * menos el envase y la etiqueta que ya cubren los envases etiquetados. Es la
 * misma cuenta que usa comercial.terminar_pedido (D-etiquetado-1).
 */
export function useNecesidadPedido(pedidoId: string | undefined, habilitado = true) {
  return useQuery({
    queryKey: ['pedido-necesidad', pedidoId],
    enabled: Boolean(pedidoId) && habilitado,
    queryFn: async () => {
      const { data, error } = await rpcComercial<
        { insumo_id: string; necesario: number }[]
      >('necesidad_pedido_neta', { p_pedido_id: pedidoId! });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useConsumosPedido(pedidoId: string | undefined, habilitado = true) {
  return useQuery({
    queryKey: ['pedido-consumos', pedidoId],
    enabled: Boolean(pedidoId) && habilitado,
    queryFn: async () => {
      const { data, error } = await tablaComercial<PedidoConsumoRow[]>('pedido_consumos')
        .select('*')
        .eq('pedido_id', pedidoId!);
      if (error) throw error;
      return data ?? [];
    },
  });
}

/**
 * «Terminado»: registra lo consumido, baja el stock lote por lote y cierra el
 * pedido, en una sola transacción de base (`comercial.terminar_pedido`). Solo
 * se mandan los insumos cuya cantidad difiere de la receta o que no estaban en
 * ella; el resto la base lo toma con su cantidad teórica.
 */
export function useTerminarPedido() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (t: {
      pedidoId: string;
      correcciones: {
        insumoId: string;
        cantidad: number;
        motivo: string | null;
        /** Solo en pedidos tercerizados, si salió de otro stock que el elegido. */
        origen?: 'NAILSHOW' | 'TERCERO';
      }[];
      /** Cuánto se produjo y adónde va (20260929110000). Sin esto, lo pedido a la fábrica. */
      produccion?: { productoId: string; cantidad: number; deposito: 'PTF' | 'C5' }[];
    }) => {
      const { error } = await rpcComercial<null>('terminar_pedido', {
        p_pedido_id: t.pedidoId,
        p_consumos: t.correcciones.map((c) => ({
          insumo_id: c.insumoId,
          cantidad: c.cantidad,
          motivo: c.motivo,
          ...(c.origen ? { origen: c.origen } : {}),
        })),
        ...(t.produccion
          ? {
              p_produccion: t.produccion.map((x) => ({
                producto_id: x.productoId,
                cantidad: x.cantidad,
                deposito: x.deposito,
              })),
            }
          : {}),
      });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      invalidarPedido(qc, v.pedidoId);
      void qc.invalidateQueries({ queryKey: ['pedido-consumos', v.pedidoId] });
      void qc.invalidateQueries({ queryKey: ['faltantes-en-curso'] });
      for (const k of [
        'stock-articulos',
        'stock-existencias',
        'stock-lote',
        'kardex',
        'kardex-general',
        'stock-punto-venta',
        'stock-pt-lotes',
        'movimientos-pt',
        'movimientos-pt-producto',
        'stock-seguridad',
        'calle5',
        'pendientes-despacho',
        'reservas-pt',
      ])
        void qc.invalidateQueries({ queryKey: [k] });
      avisarExito('Pedido terminado. El stock se descontó.');
    },
    onError: avisarError,
  });
}

/**
 * Nombres de la nómina, para decir quién cargó el pedido o resolvió la compra.
 * `core.v_nomina` la lee cualquier usuario con sesión; `core.usuarios`, no.
 */
export function useNomina() {
  return useQuery({
    queryKey: ['nomina'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await core().from('v_nomina').select('id, nombre_completo');
      if (error) throw error;
      return new Map(
        (data ?? [])
          .filter((u) => u.id)
          .map((u) => [u.id as string, u.nombre_completo ?? '—']),
      );
    },
  });
}

/* ------------------------------------------------------------------------- *
 * Avisos de compra
 *
 * El aviso es la fila que sobrevive a la pantalla: la explosión del pedido se
 * recalcula cada vez que se abre, y lo que se decidió comprar tiene que poder
 * preguntarse dentro de tres semanas.
 * ------------------------------------------------------------------------- */

export function useAvisosCompra() {
  return useQuery({
    queryKey: ['avisos-compra'],
    queryFn: async () => {
      const { data, error } = await tablaComercial<AvisoCompraRow[]>('avisos_compra')
        .select('*, pedido:pedidos(numero, cliente)')
        .order('creado_en', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

/**
 * Al recibir: qué compras pendientes llegaron con qué lote
 * (comercial.vincular_recepcion_compras). Completa = queda resuelta.
 */
export function useVincularCompras() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: {
      recepcionId: string;
      vinculos: { aviso_id: string; lote_insumo_id: string; completa: boolean }[];
    }) => {
      const { error } = await rpcComercial<number>('vincular_recepcion_compras', {
        p_recepcion_id: v.recepcionId,
        p_vinculos: v.vinculos,
      });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      void qc.invalidateQueries({ queryKey: ['avisos-compra'] });
      void qc.invalidateQueries({ queryKey: ['faltantes-en-curso'] });
      avisarExito(
        v.vinculos.length === 1
          ? 'La compra quedó vinculada a la recepción.'
          : `${v.vinculos.length} compras quedaron vinculadas a la recepción.`,
      );
    },
    onError: avisarError,
  });
}

export function useAnotarCompras() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (
      avisos: {
        pedidoId: string;
        insumoId: string;
        cantidad: number;
        unidad: string;
        proveedorId: string | null;
        fechaLimite: string | null;
      }[],
    ) => {
      const { error } = await tablaComercial<null>('avisos_compra').insert(
        avisos.map((a) => ({
          pedido_id: a.pedidoId,
          insumo_id: a.insumoId,
          cantidad: a.cantidad,
          unidad: a.unidad,
          proveedor_id: a.proveedorId,
          fecha_limite: a.fechaLimite,
        })),
      );
      if (error) throw error;
      return avisos.length;
    },
    onSuccess: (n) => {
      void qc.invalidateQueries({ queryKey: ['avisos-compra'] });
      avisarExito(
        n === 1
          ? 'Anotado en compras pendientes.'
          : `${n} insumos anotados en compras pendientes.`,
      );
    },
    onError: avisarError,
  });
}

export function useCambiarEstadoAviso() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: {
      /** Una o varias: «Descartar» en lote usa el mismo motivo para todas. */
      ids: string[];
      estado: EstadoAviso;
      usuarioId: string | null;
      nota?: string | null;
    }) => {
      const cierra = a.estado === 'RESUELTO' || a.estado === 'DESCARTADO';
      const cambios: Record<string, unknown> = { estado: a.estado };
      // `resuelto_por` no tiene default ni trigger que lo llene: lo pone la
      // pantalla desde la sesión. El autor real queda igual en core.auditoria.
      if (cierra) {
        cambios.resuelto_por = a.usuarioId;
        cambios.resuelto_en = new Date().toISOString();
      }
      if (a.nota !== undefined) cambios.nota = a.nota;

      const { data, error } = await tablaComercial<{ id: string }[]>('avisos_compra')
        .update(cambios)
        .in('id', a.ids)
        .select('id');
      if (error) throw error;
      if (!data || data.length < a.ids.length) {
        throw new Error(
          'No se pudo actualizar: tu usuario no tiene permiso sobre compras.',
        );
      }
    },
    onSuccess: (_d, a) => {
      void qc.invalidateQueries({ queryKey: ['avisos-compra'] });
      avisarExito(
        a.ids.length === 1
          ? 'Compra actualizada.'
          : `${a.ids.length} compras actualizadas.`,
      );
    },
    onError: avisarError,
  });
}

/* ------------------------------------------------------------------------- *
 * Lista de materiales de acondicionamiento
 *
 * La otra mitad de la lista de materiales: la fórmula cubre el granel, esto
 * cubre envase, tapa y etiqueta. Es lo que carga Gerencia de Producción.
 * ------------------------------------------------------------------------- */

/** La lista de materiales se lee desde varias pantallas: todas se refrescan. */
function invalidarMateriales(qc: ReturnType<typeof useQueryClient>, productoId: string) {
  void qc.invalidateQueries({ queryKey: ['materiales-acondicionamiento', productoId] });
  void qc.invalidateQueries({ queryKey: ['materiales', 'producto', productoId] });
  void qc.invalidateQueries({ queryKey: ['productos-con-lista'] });
  void qc.invalidateQueries({ queryKey: ['etiquetado'] });
}

export function useMaterialesDeProducto(productoId: string | undefined) {
  return useQuery({
    queryKey: ['materiales-acondicionamiento', productoId],
    enabled: Boolean(productoId),
    queryFn: async () => {
      const { data, error } = await tablaGmp<MaterialAcondicionamientoRow[]>(
        'materiales_acondicionamiento',
      )
        .select('*, insumo:insumos_catalogo(nombre, codigo_interno, unidad_medida)')
        .eq('producto_id', productoId!)
        .eq('activo', true)
        .order('creado_en');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useAgregarMaterial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (m: {
      productoId: string;
      insumoId: string;
      cantidadPorUnidad: number;
      merma: number;
    }) => {
      const { error } = await tablaGmp<MaterialAcondicionamientoRow>(
        'materiales_acondicionamiento',
      ).insert({
        producto_id: m.productoId,
        insumo_id: m.insumoId,
        cantidad_por_unidad: m.cantidadPorUnidad,
        merma: m.merma,
      });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      invalidarMateriales(qc, v.productoId);
      avisarExito('Material agregado a la lista.');
    },
    onError: avisarError,
  });
}

export function useQuitarMaterial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: string; productoId: string }) => {
      // No se borra: queda inactivo (20260930130000).
      const { error } = await tablaGmp<null>('materiales_acondicionamiento')
        .update({ activo: false })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      invalidarMateriales(qc, v.productoId);
      avisarExito('Material quitado.');
    },
    onError: avisarError,
  });
}

/* ------------------------------------------------------------------------- *
 * Punto de venta (Calle 5)
 * ------------------------------------------------------------------------- */

export function useStockPuntoVenta() {
  return useQuery({
    queryKey: ['stock-punto-venta'],
    queryFn: async () => {
      const { data, error } = await tablaComercial<StockPuntoVentaRow[]>('v_stock_pt')
        .select('*')
        .order('producto');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export type StockPtLote = Database['comercial']['Views']['v_stock_pt_lotes']['Row'];

/** Saldo de producto terminado por lote en un depósito (pedido del 2026-10-26). */
export function useStockPtLotes(depositoId: string | undefined) {
  return useQuery({
    queryKey: ['stock-pt-lotes', depositoId],
    enabled: !!depositoId,
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('v_stock_pt_lotes')
        .select('*')
        .eq('deposito_id', depositoId!)
        .order('vencimiento', { ascending: true, nullsFirst: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

/**
 * Movimientos de un producto en todos los depósitos, para su historial. Trae
 * los otros depósitos porque una transferencia graba dos filas (sale de uno,
 * entra al otro) y la otra punta es la que dice de dónde vino o adónde fue.
 *
 * No embebe `productos`: vive en gmp y PostgREST no une entre esquemas
 * (PGRST200). Pedirlo hacía fallar la consulta entera y el historial
 * aparecía vacío. El nombre del producto ya lo tiene la pantalla.
 */
export function useMovimientosProductoPt(productoId: string) {
  return useQuery({
    queryKey: ['movimientos-pt-producto', productoId],
    queryFn: async () => {
      const { data, error } = await tablaComercial<MovimientoPtRow[]>('movimientos_pt')
        .select('*, despacho:despachos_pt!movimientos_pt_despacho_id_fkey(pedido_id)')
        .eq('producto_id', productoId)
        .order('ocurrido_en', { ascending: false })
        .order('orden', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** El pedido de una venta: por documento o por el despacho que la generó. */
function pedidoDe(m: MovimientoPtRow) {
  if (m.documento_tipo === 'PEDIDO' && m.documento_id) return m.documento_id;
  return m.despacho?.pedido_id ?? null;
}

/** La orden de producción que generó o consumió el movimiento. */
function ordenDe(m: MovimientoPtRow) {
  if (
    (m.documento_tipo === 'ORDEN' || m.documento_tipo === 'ORDEN_CONSUMO') &&
    m.documento_id
  )
    return m.documento_id;
  return m.orden_id;
}

export type ReferenciasMovimientosPt = {
  ordenes: Map<string, { id: string; numero: string; numero_lote: string }>;
  pedidos: Map<string, { id: string; numero: string; cliente: string }>;
};

/**
 * La otra punta de un movimiento: de dónde vino si entra, adónde fue si sale.
 * Una transferencia busca su par (mismo producto, lote y momento, cantidad
 * opuesta, otro depósito), que la base graba en la misma transacción.
 */
export function puntaExterna(
  m: MovimientoPtRow,
  todas: MovimientoPtRow[],
  refs: ReferenciasMovimientosPt | undefined,
  nombreDeposito: (id: string) => string,
): string {
  const ordenId = ordenDe(m);
  const orden = ordenId ? refs?.ordenes.get(ordenId) : undefined;
  const pedidoId = pedidoDe(m);
  const pedido = pedidoId ? refs?.pedidos.get(pedidoId) : undefined;
  const produccion = orden ? `Producción, orden ${orden.numero}` : 'Producción';

  if (m.documento_tipo === 'ARMADO') return 'Armado de packs';
  switch (m.tipo) {
    case 'TRANSFERENCIA_ENTRE_DEPOSITOS': {
      const par = todas.find(
        (o) =>
          o.id !== m.id &&
          o.tipo === m.tipo &&
          o.deposito_id !== m.deposito_id &&
          o.ocurrido_en === m.ocurrido_en &&
          o.orden_id === m.orden_id &&
          Number(o.cantidad) === -Number(m.cantidad),
      );
      return par ? nombreDeposito(par.deposito_id) : 'otro depósito';
    }
    case 'ENTRADA_PRODUCCION':
    case 'SALIDA_CONSUMO_PRODUCCION':
      return produccion;
    case 'SALIDA_VENTA':
      return pedido
        ? `Pedido ${pedido.numero} — ${pedido.cliente}`
        : pedidoId
          ? 'Pedido de venta'
          : 'Venta sin pedido (mostrador)';
    case 'ENTRADA_DEVOLUCION':
      return 'Planta o devolución de cliente';
    case 'ENTRADA_AJUSTE':
    case 'SALIDA_AJUSTE':
      return m.documento_tipo?.startsWith('CONTEO')
        ? 'Conteo de inventario'
        : 'Ajuste de inventario';
    case 'ENTRADA_SALDO_APERTURA':
      return 'Saldo inicial';
    case 'ENTRADA_COMPRA':
      return 'Compra';
    case 'ENTRADA_PROVISTO_TERCERO':
      return 'Tercero';
    case 'SALIDA_DESCARTE':
      return 'Descarte';
    case 'SALIDA_MUESTRA':
      return 'Muestra';
    case 'SALIDA_RETIRO_MERCADO':
      return 'Retiro de mercado';
    default:
      return Number(m.cantidad) > 0 ? 'Ingreso' : 'Egreso';
  }
}

/**
 * Lote y pedido de cada movimiento, para el historial. `orden_id` apunta a
 * gmp y `documento_id` no es clave foránea, así que PostgREST no los embebe:
 * se buscan aparte por id. Lo que el rol no puede leer (RLS) queda sin nombre.
 */
export function useReferenciasMovimientosPt(filas: MovimientoPtRow[] | undefined) {
  const ordenes = [
    ...new Set(
      (filas ?? []).flatMap((m) =>
        [m.orden_id, ordenDe(m)].filter((x): x is string => x !== null),
      ),
    ),
  ];
  const pedidos = [
    ...new Set(
      (filas ?? []).flatMap((m) => {
        const id = pedidoDe(m);
        return id ? [id] : [];
      }),
    ),
  ];
  return useQuery({
    queryKey: ['movimientos-pt-referencias', ordenes, pedidos],
    enabled: filas !== undefined,
    queryFn: async () => {
      // ponytail: todos los ids en una consulta; si el libro crece a miles, paginar el historial.
      const [o, p] = await Promise.all([
        ordenes.length
          ? gmp()
              .from('ordenes_produccion')
              .select('id, numero, numero_lote')
              .in('id', ordenes)
          : Promise.resolve({ data: [], error: null }),
        pedidos.length
          ? tablaComercial<{ id: string; numero: string; cliente: string }[]>('pedidos')
              .select('id, numero, cliente')
              .in('id', pedidos)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (o.error) throw o.error;
      if (p.error) throw p.error;
      return {
        ordenes: new Map((o.data ?? []).map((x) => [x.id, x])),
        pedidos: new Map((p.data ?? []).map((x) => [x.id, x])),
      };
    },
  });
}

/**
 * Todo lo que muestra stock de producto terminado. El historial «Movimientos»
 * de un producto tiene su propia clave (`movimientos-pt-producto`): invalidar
 * solo `movimientos-pt` no lo refrescaba.
 */
function invalidarStockPt(qc: ReturnType<typeof useQueryClient>) {
  for (const k of [
    'stock-punto-venta',
    'stock-pt-lotes',
    'movimientos-pt',
    'movimientos-pt-producto',
    'calle5',
    'stock-seguridad',
    'pendientes-despacho',
    'reservas-pt',
  ])
    void qc.invalidateQueries({ queryKey: [k] });
}

/**
 * Registra un movimiento en el punto de venta.
 *
 * El signo lo pone esta función según el tipo, no el formulario: la base exige
 * que el signo concuerde con el tipo, y pedirle a quien atiende el local que
 * escriba «-3» para una venta es pedirle que recuerde una convención interna.
 */
export function useRegistrarMovimientoPt() {
  const qc = useQueryClient();
  return useMutation({
    // Varios productos con el mismo motivo: un solo insert, todo o nada.
    mutationFn: async (m: {
      depositoId: string;
      tipo: string;
      motivo: string | null;
      renglones: { productoId: string; cantidad: number; loteTexto: string | null }[];
      /** Lo que se avisa al guardar: cómo quedó el stock. */
      aviso?: string;
    }) => {
      const sale = m.tipo.startsWith('SALIDA');
      const { error } = await tablaComercial<MovimientoPtRow>('movimientos_pt').insert(
        m.renglones.map((r) => ({
          producto_id: r.productoId,
          deposito_id: m.depositoId,
          tipo: m.tipo,
          cantidad: sale ? -Math.abs(r.cantidad) : Math.abs(r.cantidad),
          lote_texto: r.loteTexto,
          motivo: m.motivo,
        })),
      );
      if (error) throw error;
    },
    onSuccess: (_d, m) => {
      invalidarStockPt(qc);
      avisarExito(m.aviso ?? 'Movimiento registrado.');
    },
    onError: avisarError,
  });
}

/** Lo que alguien movió a mano: sin pedido, orden, factura, conteo ni anulación. */
type MovimientoPt = Database['comercial']['Tables']['movimientos_pt']['Row'];

export function esMovimientoAMano(m: Omit<MovimientoPtRow, 'despacho'> | MovimientoPt) {
  return (
    !m.documento_tipo &&
    !m.documento_id &&
    !m.despacho_id &&
    !m.anula_a_movimiento_id &&
    [
      'ENTRADA_DEVOLUCION',
      'ENTRADA_AJUSTE',
      'SALIDA_VENTA',
      'SALIDA_AJUSTE',
      'SALIDA_DESCARTE',
    ].includes(m.tipo)
  );
}

/**
 * Si lo mismo ya se registró a mano hace minutos (caso del 2026-12-29: una
 * entrada cargada dos veces porque la lista no mostraba el producto). Mira lo de
 * cualquier usuario y lo guardado en la base, no lo que hay en pantalla.
 */
export async function movimientoRepetido(m: {
  depositoId: string;
  tipo: string;
  renglones: { productoId: string; cantidad: number }[];
}): Promise<MovimientoPt | null> {
  const { data, error } = await comercial()
    .from('movimientos_pt')
    .select('*')
    .eq('deposito_id', m.depositoId)
    .eq('tipo', m.tipo as MovimientoPt['tipo'])
    .in(
      'producto_id',
      m.renglones.map((r) => r.productoId),
    )
    .gte('ocurrido_en', new Date(Date.now() - 30 * 60_000).toISOString())
    .order('ocurrido_en', { ascending: false });
  if (error) throw error;
  return (
    (data ?? []).find(
      (x) =>
        esMovimientoAMano(x) &&
        m.renglones.some(
          (r) =>
            r.productoId === x.producto_id && r.cantidad === Math.abs(Number(x.cantidad)),
        ),
    ) ?? null
  );
}

/** Deshace un movimiento cargado a mano con su opuesto: el original queda (RN-54). */
export function useAnularMovimientoPt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      m,
      motivo,
    }: {
      m: Omit<MovimientoPtRow, 'despacho'> | MovimientoPt;
      motivo: string;
    }) => {
      const entra = Number(m.cantidad) > 0;
      const { error } = await tablaComercial<MovimientoPtRow>('movimientos_pt').insert({
        producto_id: m.producto_id,
        deposito_id: m.deposito_id,
        tipo: entra ? 'SALIDA_AJUSTE' : 'ENTRADA_AJUSTE',
        cantidad: -Number(m.cantidad),
        lote_texto: m.lote_texto,
        motivo,
        anula_a_movimiento_id: m.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidarStockPt(qc);
      avisarExito('Movimiento anulado: el stock volvió a como estaba antes de cargarlo.');
    },
    onError: avisarError,
  });
}

/**
 * Salidas por venta cargadas a mano en el último mes, de estos productos. Si son
 * de la misma mercadería que se factura, el stock bajaría dos veces.
 */
export function useSalidasAMano(productos: string[]) {
  const ids = [...productos].sort();
  return useQuery({
    queryKey: ['movimientos-pt', 'salidas-a-mano', ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('movimientos_pt')
        .select('*')
        .in('producto_id', ids)
        .gte('ocurrido_en', new Date(Date.now() - 30 * 86_400_000).toISOString())
        .order('ocurrido_en', { ascending: false });
      if (error) throw error;
      const anulados = new Set((data ?? []).map((m) => m.anula_a_movimiento_id));
      return (data ?? []).filter(
        (m) => m.tipo === 'SALIDA_VENTA' && esMovimientoAMano(m) && !anulados.has(m.id),
      );
    },
  });
}

/** Un componente de un pack (comercial.pack_componentes, D-armado-duo-1). */
export interface PackComponente {
  pack_id: string;
  componente_id: string;
  cantidad: number;
}

/** Qué productos terminados lleva cada pack que se puede armar. */
export function usePackComponentes() {
  return useQuery({
    queryKey: ['pack-componentes'],
    queryFn: async () => {
      const { data, error } = await tablaComercial<PackComponente[]>(
        'pack_componentes',
      ).select('pack_id, componente_id, cantidad');
      if (error) throw error;
      return data ?? [];
    },
  });
}

/**
 * Arma packs en un depósito (comercial.armar_pack): salen los componentes, de
 * lotes vendibles, y entra el pack. Lo hacen Gerencia de Producción y Ventas.
 */
export function useArmarPack() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: {
      packId: string;
      depositoId: string;
      cantidad: number;
      observaciones: string | null;
    }) => {
      const { error } = await rpcComercial<string>('armar_pack', {
        p_pack_id: a.packId,
        p_deposito_id: a.depositoId,
        p_cantidad: a.cantidad,
        p_observaciones: a.observaciones,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidarStockPt(qc);
      avisarExito('Packs armados.');
    },
    onError: avisarError,
  });
}

/* ------------------------------------------------------------------------- *
 * Conteo de inventario
 *
 * El conteo lleva el saldo de un insumo a lo contado con un ajuste sobre su
 * lote de saldo de apertura (`comercial.registrar_conteo`). Los lotes con
 * recepción no se tocan desde acá.
 * ------------------------------------------------------------------------- */

export interface UltimoConteoRow {
  insumo_id: string;
  conteo_id: string;
  cantidad_contada: number;
  unidad: string;
  provisorio: boolean;
  registrado_en: string;
  registrado_por: string;
  registrado_por_nombre: string | null;
}

/** Roles de `conteos_inventario_insert_stock` y de `registrar_conteo()`. */
export const ROLES_CUENTAN = [
  'DIRECCION_TECNICA',
  'ADMINISTRACION',
  'GERENCIA_PRODUCCION',
] as const;

/** Quién actualiza el stock de un insumo (comercial.registrar_conteo, 20261110130100). */
export const ROLES_ACTUALIZAN_STOCK = [...ROLES_CUENTAN, 'GERENCIA'] as const;

export function useUltimosConteos() {
  return useQuery({
    queryKey: ['ultimos-conteos'],
    queryFn: async () => {
      const { data, error } =
        await tablaComercial<UltimoConteoRow[]>('v_ultimo_conteo').select('*');
      if (error) throw error;
      return new Map((data ?? []).map((c) => [c.insumo_id, c]));
    },
  });
}

export function useRegistrarConteo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (c: {
      insumoId: string;
      cantidad: number;
      observacion: string | null;
    }) => {
      const { data, error } = await rpcComercial<number>('registrar_conteo', {
        p_insumo_id: c.insumoId,
        p_cantidad: c.cantidad,
        p_observacion: c.observacion,
      });
      if (error) throw error;
      return Number(data ?? 0);
    },
    onSuccess: () => {
      for (const k of [
        'ultimos-conteos',
        'stock-articulos',
        'stock-existencias',
        'stock-lote',
        'kardex',
        'kardex-general',
        'faltantes-en-curso',
        'pedido-faltantes',
      ])
        void qc.invalidateQueries({ queryKey: [k] });
      avisarExito('Conteo registrado.');
    },
    onError: avisarError,
  });
}

/** Planificar (o sacar del plan) la producción de un pedido: Gerencia de Producción. */
export function usePlanificarPedido() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { id: string; inicio: string | null; dias: number | null }) => {
      const { data, error } = await tablaComercial<{ id: string }[]>('pedidos')
        .update({ plan_inicio: p.inicio, plan_dias: p.inicio ? p.dias : null })
        .eq('id', p.id)
        .select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('No se pudo guardar el plan.');
    },
    onSuccess: (_d, v) => invalidarPedido(qc, v.id),
    onError: avisarError,
  });
}

/**
 * Para qué es un pedido de producción: una venta aprobada o stock (null). La
 * base valida el destino y ajusta depósito, rótulo y entrega (20261019140000).
 */
export function useAsignarProduccion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { id: string; paraPedidoId: string | null }) => {
      const { data, error } = await tablaComercial<{ id: string }[]>('pedidos')
        .update({ para_pedido_id: p.paraPedidoId })
        .eq('id', p.id)
        .select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('No se pudo cambiar el destino.');
    },
    onSuccess: (_d, v) => {
      invalidarPedido(qc, v.id);
      avisarExito(
        v.paraPedidoId ? 'Producción asignada al pedido.' : 'Producción pasada a stock.',
      );
    },
    onError: avisarError,
  });
}

/** Producir N de un producto, para una venta o para stock (comercial.crear_produccion). */
export function useCrearProduccion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: {
      productoId: string;
      cantidad: number;
      paraPedidoId: string | null;
      inicio: string | null;
      dias: number;
    }) => {
      const { data, error } = await comercial().rpc('crear_produccion', {
        p_producto_id: p.productoId,
        p_cantidad: p.cantidad,
        ...(p.paraPedidoId ? { p_para_pedido_id: p.paraPedidoId } : {}),
        ...(p.inicio ? { p_inicio: p.inicio, p_dias: p.dias } : {}),
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['pedidos'] });
      void qc.invalidateQueries({ queryKey: ['faltantes-en-curso'] });
      avisarExito('Producción cargada.');
    },
    onError: avisarError,
  });
}

/**
 * Da de baja todo el stock de Nail Show que queda de un artículo: un descarte
 * «Discontinuado» por lote y depósito, en una transacción (20260930140000).
 */
export function useDescartarArticulo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (d: { articuloId: string; motivo: string }) => {
      const { data, error } = await comercial().rpc('descartar_articulo', {
        p_articulo_id: d.articuloId,
        p_motivo: d.motivo,
      });
      if (error) throw error;
      return data ?? 0;
    },
    onSuccess: (n) => {
      invalidarStock(qc);
      avisarExito(`Stock dado de baja: ${n} ${n === 1 ? 'posición' : 'posiciones'}.`);
    },
    onError: avisarError,
  });
}
