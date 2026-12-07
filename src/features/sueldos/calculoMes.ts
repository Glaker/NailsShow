import { useEmpleadosSueldo, useMesSueldo, rangoMes } from '@/lib/consultasSueldos';
import { diaAR, liquidar, type Liquidacion } from '@/lib/sueldos';

/** Mes 'YYYY-MM' de hoy, en hora de Argentina. */
export const mesActual = () => diaAR(new Date()).slice(0, 7);

/** Los últimos `n` meses, del actual hacia atrás. */
export function ultimosMeses(n: number) {
  const [a, m] = mesActual().split('-').map(Number) as [number, number];
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(a, m - 1 - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

export function nombreMes(mes: string) {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(a, m - 1, 1)).toLocaleDateString('es-AR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Un instante después del último día del mes (23:59 AR), o ahora si es el mes en curso. */
export function ahoraDelMes(mes: string) {
  return mes >= mesActual() ? new Date() : new Date(`${rangoMes(mes).hasta}T02:59:00Z`);
}

const esLiquidacion = (x: unknown): x is Liquidacion =>
  !!x && typeof x === 'object' && Array.isArray((x as Liquidacion).dias);

/** Un detalle congelado viejo no trae recuperado/cedido/faltan: se toman como 0. */
const normalizar = (l: Liquidacion): Liquidacion => ({
  ...l,
  minutosFaltan: l.minutosFaltan ?? 0,
  dias: l.dias.map((d) => ({
    ...d,
    recuperado: d.recuperado ?? 0,
    cedido: d.cedido ?? 0,
    faltan: d.faltan ?? 0,
  })),
});

/** Liquidación del mes: la congelada si está cerrada; si no, calculada con el valor base y el aumento. */
export function useLiquidacionMes(empleadoId: string | null | undefined, mes: string) {
  const emp = useEmpleadosSueldo();
  const datos = useMesSueldo(empleadoId, mes);
  const empleado = emp.data?.find((e) => e.empleado_id === empleadoId) ?? null;
  const reg = datos.data?.liquidacion ?? null;
  const cerrada = !!reg?.cerrada_en;
  let liq: Liquidacion | null = null;
  if (datos.data && empleado) {
    if (cerrada && esLiquidacion(reg?.detalle)) liq = normalizar(reg.detalle);
    else {
      const congelado = cerrada && reg?.valor_dia != null && reg.valor_hora != null;
      liq = liquidar({
        mes,
        jornadas: datos.data.jornadas,
        especiales: datos.data.especiales,
        feriados: datos.data.feriados,
        recuperos: datos.data.recuperos,
        valores: {
          valorDia: congelado ? reg.valor_dia! : empleado.valor_dia,
          valorHora: congelado ? reg.valor_hora! : empleado.valor_hora,
          horasDia: empleado.horas_dia,
          aumentoPct: congelado ? 0 : (reg?.aumento_pct ?? 0),
          bono: reg?.bono ?? 0,
        },
        ahora: ahoraDelMes(mes),
      });
    }
  }
  return {
    empleado,
    datos: datos.data ?? null,
    registro: reg,
    cerrada,
    liq,
    cargando: emp.isLoading || datos.isLoading,
  };
}
