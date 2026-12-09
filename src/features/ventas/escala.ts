/** Lógica pura de la escala de descuento (sin acceso a datos). */

/** Índice del escalón que le toca a `monto` en una escala ordenada por `desde_monto`; -1 si no hay. */
export function indiceEscalon(monto: number, filas: { desde_monto: number }[]): number {
  let idx = -1;
  filas.forEach((e, i) => {
    if (monto >= e.desde_monto) idx = i;
  });
  return idx;
}

/**
 * La escala nueva se puede guardar: algún escalón en $0, montos sin repetir,
 * ninguno vacío y porcentajes de 0 a 100. Un campo vacío NO vale como 0.
 */
export function escalaValida(
  filas: { desde: number | string; pct: number | string }[],
): boolean {
  if (filas.length === 0) return false;
  if (filas.some((f) => f.desde === '' || f.pct === '')) return false;
  const montos = filas.map((f) => Number(f.desde));
  return (
    montos.some((m) => m === 0) &&
    new Set(montos).size === filas.length &&
    montos.every((m) => m >= 0) &&
    filas.every((f) => Number(f.pct) >= 0 && Number(f.pct) <= 100)
  );
}
