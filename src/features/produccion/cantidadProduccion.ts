/**
 * Cantidad de un insumo para producir `unidades`, con la misma cuenta que
 * `comercial.costos_productos()`: cantidad por unidad / (1 − merma). La merma
 * es la fracción que se pierde (5 % = 0,05), no un recargo: 5 % de merma pide
 * 1/0,95 = 1,0526 veces, no 1,05.
 */
export function cantidadConMerma(
  cantidadPorUnidad: number,
  merma: number | null,
  unidades: number,
): number {
  const m = merma ?? 0;
  const factor = m > 0 && m < 1 ? 1 / (1 - m) : 1;
  return cantidadPorUnidad * factor * unidades;
}

/** 30000 g → «30 kg», 2500 ml → «2,5 L»: lo que se lee en una balanza o una jarra. */
export function unidadLegible(
  cantidad: number,
  unidad: string,
): { cantidad: number; unidad: string } {
  const u = unidad.toLowerCase();
  if (cantidad >= 1000 && u === 'g') return { cantidad: cantidad / 1000, unidad: 'kg' };
  if (cantidad >= 1000 && u === 'ml') return { cantidad: cantidad / 1000, unidad: 'L' };
  return { cantidad, unidad };
}

/**
 * Decimales para mostrar una cantidad chica sin que se vuelva cero: 0,04 g
 * con un decimal sale «0,0 g», y 0,4 mL sin decimales sale «0 mL».
 */
export const decimalesGramos = (g: number) => (g < 1 ? 3 : 1);
export const decimalesMl = (ml: number) => (ml < 10 ? 2 : 0);
