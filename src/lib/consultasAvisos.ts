/**
 * Avisos de poco stock en Berna (20261229100000, D-avisos-stock-1). La base
 * decide cuándo avisar y cuándo cerrar; no hay tarea programada (D-47), así que
 * la campanita le pide que lo revise al abrir la app y cada 15 minutos.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Database } from './database.types';
import { avisarError } from './consultas';
import { comercial } from './supabase';
import { useTieneRol, type Rol } from '@/features/auth/sesion';

export type AvisoStock = Database['comercial']['Views']['v_avisos_stock']['Row'];

/** Los mismos que admite la base. */
const ROLES_AVISOS: Rol[] = ['VENTAS', 'GERENCIA_PRODUCCION', 'DESPACHO'];
export const useVeAvisosStock = () => useTieneRol(...ROLES_AVISOS);

const CADA = 15 * 60_000;

export function useAvisosStock() {
  return useQuery({
    queryKey: ['avisos-stock'],
    enabled: useVeAvisosStock(),
    refetchInterval: CADA,
    staleTime: CADA,
    queryFn: async () => {
      const { error: alActualizar } = await comercial().rpc('actualizar_avisos_stock');
      if (alActualizar) throw alActualizar;
      const { data, error } = await comercial()
        .from('v_avisos_stock')
        .select('*')
        // Los abiertos primero: son a lo sumo uno por producto y no los corta el límite.
        .order('resuelto_en', { ascending: false, nullsFirst: true })
        .order('creado_en', { ascending: false })
        .order('dias_cobertura')
        .limit(100);
      if (error) throw error;
      return data;
    },
  });
}

/** Marca como leídos los avisos que se están viendo, no los que entren después. */
export function useMarcarAvisosLeidos() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const { error } = await comercial()
        .from('avisos_stock_leidos')
        .upsert(
          ids.map((aviso_id) => ({ aviso_id })),
          { onConflict: 'aviso_id,usuario_id', ignoreDuplicates: true },
        );
      if (error) throw error;
    },
    onSuccess: (_, ids) =>
      qc.setQueryData<AvisoStock[]>(['avisos-stock'], (l) =>
        l?.map((a) => (a.id && ids.includes(a.id) ? { ...a, leido: true } : a)),
      ),
    onError: avisarError,
  });
}
