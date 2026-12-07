import { useEffect, useState } from 'react';
import { useEmpleadosSueldo, useMesSueldo } from '@/lib/consultasSueldos';
import { liquidar } from '@/lib/sueldos';

/** La hora actual, refrescada cada `ms` (las jornadas en curso cuentan hasta acá). */
export function useAhora(ms = 60_000) {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return ahora;
}

/** Datos del mes de un empleado y su liquidación calculada. */
export function useLiquidacionMes(empleadoId: string, mes: string, ahora: Date) {
  const emp = useEmpleadosSueldo().data?.find((e) => e.empleado_id === empleadoId);
  const q = useMesSueldo(empleadoId, mes);
  const liq = q.data?.liquidacion ?? null;
  const cerrada = !!liq?.cerrada_en;
  // Mes cerrado: la base congeló valores que ya incluyen el aumento.
  const congelado = cerrada && liq?.valor_dia != null && liq.valor_hora != null;
  const liquidacion =
    emp && q.data
      ? liquidar({
          mes,
          jornadas: q.data.jornadas,
          especiales: q.data.especiales,
          feriados: q.data.feriados,
          recuperos: q.data.recuperos,
          valores: {
            valorDia: congelado ? liq.valor_dia! : emp.valor_dia,
            valorHora: congelado ? liq.valor_hora! : emp.valor_hora,
            horasDia: emp.horas_dia,
            aumentoPct: congelado ? 0 : (liq?.aumento_pct ?? 0),
            bono: liq?.bono ?? 0,
          },
          ahora,
        })
      : null;
  return {
    datos: q.data,
    cargando: q.isLoading,
    liquidacion,
    cerrada,
    aumentoPct: liq?.aumento_pct ?? 0,
  };
}
