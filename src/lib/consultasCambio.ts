/**
 * Cambio de productos confirmado por el cliente (D-cambio-cliente-1,
 * 20261229150000): qué puede facturar cada emisor, qué se le propone al cliente
 * y qué contestó.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { avisarError, avisarExito } from './consultas';
import { invalidarFacturasVenta } from './consultasDespacho';
import type { LineaCambio, LineaPedido, Ofrecible } from './sugerirCambio';
import type { Json } from './database.types';
import { comercial, gmp } from './supabase';

interface Nombre {
  codigo: string;
  descripcion: string;
}
export interface CambioPedido {
  id: string;
  estado: 'PROPUESTO' | 'CONFIRMADO' | 'RECHAZADO' | 'SIN_EFECTO';
  /** Copiado de la factura X: solo dice qué lleva la A o B. */
  desde_x: boolean;
  total: number;
  creado_en: string;
  resuelto_en: string | null;
  resuelto_por: string | null;
  nota: string | null;
  renglones: (LineaCambio & Nombre)[];
}
export interface DatosCambio {
  /** El emisor tiene lista de productos. */
  restringido: boolean;
  /** La X entregó productos que no estaban en el pedido ni en lo confirmado. */
  x_distinta: boolean;
  deposito: string | null;
  pedido: (LineaPedido & Nombre)[];
  /** Lo cobrado en la X, si ya salió: la A o B lleva eso. */
  entregado: (Nombre & {
    producto_id: string;
    cantidad: number;
    importe: number;
    habilitado: boolean;
  })[];
  ofrecibles: (Ofrecible & Nombre)[];
  cambios: CambioPedido[];
}

export function useDatosCambio(pedidoId: string | null, emisorId: string | undefined) {
  return useQuery({
    // Bajo «facturas-x»: lo que mueve stock o facturas lo refresca.
    queryKey: ['facturas-x', 'cambio', pedidoId, emisorId],
    enabled: !!pedidoId && !!emisorId,
    queryFn: async () => {
      const { data, error } = await comercial().rpc('datos_cambio_pedido', {
        p_pedido_id: pedidoId!,
        p_emisor_id: emisorId!,
      });
      if (error) throw error;
      return data as unknown as DatosCambio;
    },
  });
}

export function useProponerCambio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: {
      pedidoId: string;
      emisorId: string;
      /** Sin renglones: lo que ya salió con la X. */
      renglones?: LineaCambio[];
    }) => {
      const { error } = await comercial().rpc('proponer_cambio', {
        p_pedido_id: a.pedidoId,
        p_emisor_id: a.emisorId,
        ...(a.renglones ? { p_renglones: a.renglones as unknown as Json } : {}),
      });
      if (error) throw error;
    },
    onSuccess: () => invalidarFacturasVenta(qc),
    onError: avisarError,
  });
}

export function useResolverCambio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { id: string; confirma: boolean }) => {
      const { error } = await comercial().rpc('resolver_cambio', {
        p_cambio_id: a.id,
        p_confirma: a.confirma,
      });
      if (error) throw error;
    },
    onSuccess: (_r, a) => {
      invalidarFacturasVenta(qc);
      if (a.confirma)
        avisarExito('Confirmado por el cliente: ya podés emitir la factura.');
    },
    onError: avisarError,
  });
}

export interface DiferenciaFactura extends Nombre {
  producto_id: string;
  facturado: number;
  entregado: number;
  factura_id: string;
}

/** Lo que dice la A o B y no salió con la X, o al revés. */
export function useDiferenciasFactura(pedidoId: string | null) {
  return useQuery({
    queryKey: ['facturas-x', 'diferencias', pedidoId],
    enabled: !!pedidoId,
    queryFn: async (): Promise<DiferenciaFactura[]> => {
      const { data, error } = await comercial().rpc('diferencias_factura', {
        p_pedido_id: pedidoId!,
      });
      if (error) throw error;
      return (data ?? []).map((d) => ({
        ...d,
        facturado: Number(d.facturado),
        entregado: Number(d.entregado),
      }));
    },
  });
}

/** Los productos de los emisores que no pueden facturar todos, por CUIT. */
export function useProductosHabilitados() {
  return useQuery({
    queryKey: ['productos-habilitados'],
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('productos_habilitados')
        .select('cuit_emisor, producto_id, habilitado');
      if (error) throw error;
      const ids = [...new Set((data ?? []).map((r) => r.producto_id))];
      const { data: ps, error: e2 } = ids.length
        ? await gmp().from('productos').select('id, codigo_interno, nombre').in('id', ids)
        : { data: [], error: null };
      if (e2) throw e2;
      const m = new Map<string, { id: string; codigo: string; nombre: string }[]>();
      for (const r of data ?? []) {
        const lista = m.get(r.cuit_emisor) ?? [];
        const p = ps?.find((x) => x.id === r.producto_id);
        if (r.habilitado && p)
          lista.push({ id: p.id, codigo: p.codigo_interno, nombre: p.nombre });
        m.set(r.cuit_emisor, lista);
      }
      for (const l of m.values())
        l.sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true }));
      return m;
    },
  });
}

export function useHabilitarProducto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { cuit: string; productoId: string; habilitado: boolean }) => {
      const { error } = await comercial().rpc('habilitar_producto', {
        p_cuit: a.cuit,
        p_producto_id: a.productoId,
        p_habilitado: a.habilitado,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['productos-habilitados'] });
      void qc.invalidateQueries({ queryKey: ['facturas-x', 'cambio'] });
    },
    onError: avisarError,
  });
}
