/**
 * Lo que un pedido despachado no llevó (20261202140000): pedido − facturado,
 * con lo disponible para completarlo. Agregarlo a otro pedido o descartarlo
 * queda en comercial.faltantes_resueltos (no se edita ni se borra).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { avisarError, avisarExito } from './consultas';
import { comercial } from './supabase';
import { numero } from './formato';

export interface Faltante {
  pedido_id: string;
  numero: string;
  cliente: string;
  cliente_id: string | null;
  despachado_en: string | null;
  producto_id: string;
  codigo: string;
  producto: string;
  faltante: number;
  disponible_origen: number;
  disponible_total: number;
}

/** El mismo cliente: por su ficha si la tienen los dos, si no por el nombre. */
export const mismoCliente = (
  f: Pick<Faltante, 'cliente' | 'cliente_id'>,
  clienteId: string | null | undefined,
  cliente: string,
) =>
  f.cliente_id && clienteId
    ? f.cliente_id === clienteId
    : f.cliente.trim().toLowerCase() === cliente.trim().toLowerCase();

/**
 * Si el sistema dice que hay stock libre para completar el faltante. Es lo
 * que dice el sistema: mientras Berna arme cajas sin reservar, hay que
 * confirmarlo en el depósito (Ventas, 2026-12-03).
 */
export function estadoStock(f: Faltante) {
  if (f.disponible_origen >= f.faltante)
    return { color: 'estadoAprobado', texto: 'El sistema dice que hay: confirmalo' };
  if (f.disponible_total >= f.faltante)
    return { color: 'azul', texto: 'El sistema dice que hay en otro depósito' };
  return {
    color: 'gray',
    texto: `Sin stock en el sistema (hay ${numero(f.disponible_total, 0)})`,
  };
}

export function useFaltantesPedido(
  o: { enabled?: boolean; refetchInterval?: number } = {},
) {
  return useQuery({
    queryKey: ['faltantes-pedido'],
    ...o,
    queryFn: async (): Promise<Faltante[]> => {
      const { data, error } = await comercial()
        .from('v_faltantes_pedido')
        .select(
          'pedido_id, numero, cliente, cliente_id, despachado_en, producto_id, codigo, producto, faltante, disponible_origen, disponible_total',
        )
        .order('despachado_en', { ascending: false });
      if (error) throw error;
      return (data ?? []).map((f) => ({
        pedido_id: f.pedido_id!,
        numero: f.numero ?? '',
        cliente: f.cliente ?? '',
        cliente_id: f.cliente_id,
        despachado_en: f.despachado_en,
        producto_id: f.producto_id!,
        codigo: f.codigo ?? '',
        producto: f.producto ?? '',
        faltante: Number(f.faltante ?? 0),
        disponible_origen: Number(f.disponible_origen ?? 0),
        disponible_total: Number(f.disponible_total ?? 0),
      }));
    },
  });
}

export function useResolverFaltantes() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: {
      faltantes: Pick<Faltante, 'pedido_id' | 'producto_id'>[];
      accion: 'AGREGADO' | 'DESCARTADO';
      destino?: string;
      motivo?: string;
    }) => {
      const { error } = await comercial()
        .from('faltantes_resueltos')
        .insert(
          a.faltantes.map((f) => ({
            pedido_id: f.pedido_id,
            producto_id: f.producto_id,
            accion: a.accion,
            pedido_destino_id: a.destino ?? null,
            motivo: a.motivo?.trim() || null,
          })),
        );
      if (error) throw error;
    },
    onSuccess: (_, a) => {
      void qc.invalidateQueries({ queryKey: ['faltantes-pedido'] });
      if (a.accion === 'DESCARTADO') avisarExito('Faltante descartado: ya no aparece.');
    },
    onError: avisarError,
  });
}
