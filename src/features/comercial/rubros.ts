/**
 * El rubro de un producto que no está en la lista mayorista (pedido del
 * 2026-12-02: los sanitizantes de 1 L, suggar y pigmentos sueltos caían en
 * «Otros»). Se deduce del nombre:
 * 1. Si la primera palabra lleva a un solo rubro en la lista («Sanitizante
 *    AMOR 1L» → el de los otros «SANITIZANTE …»), ese.
 * 2. Si no, el rubro con más palabras en común con el nombre («MICROPERLAS
 *    COBRE 0.4» → «MICROPERLAS METALICAS»; «NAIL TIPS … SOFT GEL» → «TIPS
 *    SOFT GEL»). Las palabras se comparan por prefijo para que singular y
 *    plural coincidan.
 * Si nada coincide, null (queda en «Otros»).
 */
export function inferirRubro(
  nombre: string,
  lista: { producto: string; rubro: string | null }[],
): string | null {
  const palabras = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toUpperCase()
      .split(/[^A-Z0-9]+/)
      .filter((w) => w.length >= 4);
  const propias = palabras(nombre);
  if (propias.length === 0) return null;

  const porPrimera = new Set(
    lista
      .filter((f) => f.rubro && palabras(f.producto)[0] === propias[0])
      .map((f) => f.rubro!),
  );
  if (porPrimera.size === 1) return [...porPrimera][0]!;

  const parecida = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);
  let mejor: string | null = null;
  let puntos = 0;
  for (const rubro of new Set(
    lista.map((f) => f.rubro).filter((r): r is string => !!r),
  )) {
    const n = palabras(rubro).filter((w) => propias.some((p) => parecida(p, w))).length;
    if (n > puntos) [mejor, puntos] = [rubro, n];
  }
  return mejor;
}
