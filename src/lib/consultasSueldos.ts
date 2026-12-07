/**
 * Control de horas y recibos de sueldo (20261207120000). El cálculo está en
 * ./sueldos.ts; acá solo se lee y se escribe. La base controla quién puede
 * qué y que un mes cerrado no se toque.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { avisarError } from './consultas';
import { comercial, core } from './supabase';
import type { DiaEspecial, Feriado, Jornada, Modalidad, TipoEspecial, TipoFeriado } from './sueldos';

export interface SueldoEmpleado {
  empleado_id: string;
  nombre: string;
  valor_dia: number;
  valor_hora: number;
  horas_dia: number;
}
export interface LiquidacionMes {
  id: string;
  empleado_id: string;
  mes: string;
  aumento_pct: number;
  aumento_estandar: boolean;
  bono: number;
  bono_detalle: string | null;
  valor_dia: number | null;
  valor_hora: number | null;
  total: number | null;
  detalle: unknown;
  cerrada_en: string | null;
}

const CLAVE = 'sueldos';

/** Primer día del mes 'YYYY-MM' y del siguiente, como fechas ISO. */
export function rangoMes(mes: string) {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const sig = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
  return { desde: `${mes}-01`, hasta: `${sig}-01` };
}

/** Quiénes llevan control de horas (Administración ve todos; cada uno, el suyo). */
export function useEmpleadosSueldo() {
  return useQuery({
    queryKey: [CLAVE, 'empleados'],
    queryFn: async (): Promise<SueldoEmpleado[]> => {
      const { data, error } = await comercial()
        .from('sueldos_empleado')
        .select('empleado_id, valor_dia, valor_hora, horas_dia');
      if (error) throw error;
      const ids = (data ?? []).map((s) => s.empleado_id);
      const nombres = ids.length
        ? await core().from('usuarios').select('id, nombre_completo').in('id', ids)
        : { data: [], error: null };
      if (nombres.error) throw nombres.error;
      return (data ?? []).map((s) => ({
        empleado_id: s.empleado_id,
        nombre: nombres.data?.find((u) => u.id === s.empleado_id)?.nombre_completo ?? '',
        valor_dia: Number(s.valor_dia),
        valor_hora: Number(s.valor_hora),
        horas_dia: Number(s.horas_dia),
      }));
    },
  });
}

/** Todo lo de un empleado en un mes 'YYYY-MM'. Se refresca cada minuto si hay jornada en curso. */
export function useMesSueldo(empleadoId: string | null | undefined, mes: string) {
  const { desde, hasta } = rangoMes(mes);
  return useQuery({
    queryKey: [CLAVE, 'mes', empleadoId, mes],
    enabled: !!empleadoId,
    queryFn: async () => {
      // Margen de un día por la zona horaria: sueldos.ts asigna cada jornada a su día AR.
      const [j, e, f, l] = await Promise.all([
        comercial()
          .from('jornadas_trabajo')
          .select('id, inicio, fin, modalidad')
          .eq('empleado_id', empleadoId!)
          .is('anulada_en', null)
          .gte('inicio', `${desde}T03:00:00Z`)
          .lt('inicio', `${hasta}T03:00:00Z`)
          .order('inicio'),
        comercial()
          .from('dias_especiales')
          .select('id, fecha, tipo')
          .eq('empleado_id', empleadoId!)
          .is('anulado_en', null)
          .gte('fecha', desde)
          .lt('fecha', hasta),
        comercial()
          .from('feriados')
          .select('fecha, nombre, tipo')
          .eq('anulado', false)
          .gte('fecha', desde)
          .lt('fecha', hasta),
        comercial()
          .from('liquidaciones_sueldo')
          .select('*')
          .eq('empleado_id', empleadoId!)
          .eq('mes', desde)
          .maybeSingle(),
      ]);
      for (const r of [j, e, f, l]) if (r.error) throw r.error;
      const liq = l.data;
      return {
        jornadas: (j.data ?? []) as Jornada[],
        especiales: (e.data ?? []) as DiaEspecial[],
        feriados: (f.data ?? []) as Feriado[],
        liquidacion: liq
          ? ({
              ...liq,
              aumento_pct: Number(liq.aumento_pct),
              bono: Number(liq.bono),
              valor_dia: liq.valor_dia === null ? null : Number(liq.valor_dia),
              valor_hora: liq.valor_hora === null ? null : Number(liq.valor_hora),
              total: liq.total === null ? null : Number(liq.total),
            })
          : null,
      };
    },
  });
}

/** La jornada en curso del usuario (play sin pausa), en cualquier mes. */
export function useJornadaEnCurso(empleadoId: string | null | undefined) {
  return useQuery({
    queryKey: [CLAVE, 'en-curso', empleadoId],
    enabled: !!empleadoId,
    queryFn: async (): Promise<Jornada | null> => {
      const { data, error } = await comercial()
        .from('jornadas_trabajo')
        .select('id, inicio, fin, modalidad')
        .eq('empleado_id', empleadoId!)
        .is('anulada_en', null)
        .is('fin', null)
        .maybeSingle();
      if (error) throw error;
      return (data as Jornada | null) ?? null;
    },
  });
}

/** Todos los feriados (para editarlos), incluso los anulados. */
export function useFeriados() {
  return useQuery({
    queryKey: [CLAVE, 'feriados'],
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('feriados')
        .select('fecha, nombre, tipo, anulado')
        .order('fecha');
      if (error) throw error;
      return (data ?? []) as (Feriado & { anulado: boolean })[];
    },
  });
}

function useEscritura<A>(fn: (a: A) => PromiseLike<{ error: Error | null }>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: A) => {
      const { error } = await fn(a);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: [CLAVE] }),
    onError: avisarError,
  });
}

/** Play: abre una jornada desde ahora. */
export const usePlay = () =>
  useEscritura((a: { empleadoId: string; modalidad: Modalidad }) =>
    comercial()
      .from('jornadas_trabajo')
      .insert({ empleado_id: a.empleadoId, inicio: new Date().toISOString(), modalidad: a.modalidad }),
  );

/** Pausa: cierra la jornada en curso ahora. */
export const usePausa = () =>
  useEscritura((id: string) =>
    comercial().from('jornadas_trabajo').update({ fin: new Date().toISOString() }).eq('id', id),
  );

/** Cargar a mano (sin id) o corregir (con id) un tramo. */
export const useGuardarJornada = () =>
  useEscritura(
    (a: { id?: string; empleadoId: string; inicio: string; fin: string | null; modalidad: Modalidad }) =>
      a.id
        ? comercial()
            .from('jornadas_trabajo')
            .update({ inicio: a.inicio, fin: a.fin, modalidad: a.modalidad })
            .eq('id', a.id)
        : comercial()
            .from('jornadas_trabajo')
            .insert({ empleado_id: a.empleadoId, inicio: a.inicio, fin: a.fin, modalidad: a.modalidad }),
  );

export const useAnularJornada = () =>
  useEscritura((id: string) =>
    comercial().from('jornadas_trabajo').update({ anulada_en: new Date().toISOString() }).eq('id', id),
  );

export const useMarcarDia = () =>
  useEscritura((a: { empleadoId: string; fecha: string; tipo: TipoEspecial }) =>
    comercial().from('dias_especiales').insert({ empleado_id: a.empleadoId, fecha: a.fecha, tipo: a.tipo }),
  );

export const useAnularDia = () =>
  useEscritura((id: string) =>
    comercial().from('dias_especiales').update({ anulado_en: new Date().toISOString() }).eq('id', id),
  );

/**
 * Aumento y bono del mes (Administración). Crea la liquidación si no existe;
 * con `cerrar`, la cierra: la base congela valores y bloquea las horas del mes.
 */
export const useGuardarLiquidacion = () =>
  useEscritura(
    async (a: {
      id: string | null;
      empleadoId: string;
      mes: string;
      aumentoPct: number;
      aumentoEstandar: boolean;
      bono: number;
      bonoDetalle: string | null;
      cerrar?: { total: number; detalle: unknown };
    }) => {
      let id = a.id;
      if (!id) {
        const ins = await comercial()
          .from('liquidaciones_sueldo')
          .insert({ empleado_id: a.empleadoId, mes: `${a.mes}-01` })
          .select('id')
          .single();
        if (ins.error) return ins;
        id = ins.data.id;
      }
      return comercial()
        .from('liquidaciones_sueldo')
        .update({
          aumento_pct: a.aumentoPct,
          aumento_estandar: a.aumentoEstandar,
          bono: a.bono,
          bono_detalle: a.bonoDetalle,
          ...(a.cerrar
            ? {
                total: a.cerrar.total,
                detalle: a.cerrar.detalle as never,
                cerrada_en: new Date().toISOString(),
              }
            : {}),
        })
        .eq('id', id);
    },
  );

/** Valor base del empleado (Administración). */
export const useActualizarSueldo = () =>
  useEscritura((a: { empleadoId: string; valorDia: number; valorHora: number; horasDia: number }) =>
    comercial()
      .from('sueldos_empleado')
      .update({ valor_dia: a.valorDia, valor_hora: a.valorHora, horas_dia: a.horasDia })
      .eq('empleado_id', a.empleadoId),
  );

export const useGuardarFeriado = () =>
  useEscritura((a: { fecha: string; nombre: string; tipo: TipoFeriado; anulado: boolean; nuevo: boolean }) =>
    a.nuevo
      ? comercial().from('feriados').insert({ fecha: a.fecha, nombre: a.nombre, tipo: a.tipo })
      : comercial()
          .from('feriados')
          .update({ nombre: a.nombre, tipo: a.tipo, anulado: a.anulado })
          .eq('fecha', a.fecha),
  );
