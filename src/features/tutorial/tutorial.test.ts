import { describe, expect, it } from 'vitest';
import { NAVEGACION, visiblePorDefecto } from '@/app/navegacion';
import { AYUDA_TODA } from '@/app/ayuda/todas';
import { TUTORIALES } from './catalogo';

const textos = (t: (typeof TUTORIALES)[number]) =>
  t.pasos.flatMap((p) => [p.titulo, p.resumen, ...(p.pasos ?? [])]);

describe('tutoriales', () => {
  it('ids y títulos de paso únicos (son keys de React)', () => {
    expect(new Set(TUTORIALES.map((t) => t.id)).size).toBe(TUTORIALES.length);
    for (const t of TUTORIALES)
      expect(new Set(t.pasos.map((p) => p.titulo)).size).toBe(t.pasos.length);
  });

  it('cada «Ir a esta pantalla» es una pantalla que el rol del tutorial ve', () => {
    for (const t of TUTORIALES)
      for (const p of t.pasos.filter((x) => x.ruta)) {
        const item = NAVEGACION.find((n) => n.ruta === p.ruta);
        expect(item, `${t.id}: ${p.ruta}`).toBeDefined();
        expect(
          t.roles.some((r) => visiblePorDefecto(item!.roles, r)),
          `${t.id} no ve ${p.ruta}`,
        ).toBe(true);
      }
  });

  it('el tutorial de Gerencia cubre todas las pantallas de su menú', () => {
    const g = TUTORIALES.find((t) => t.id === 'gerencia')!;
    const cubiertas = new Set(g.pasos.map((p) => p.ruta));
    const faltan = NAVEGACION.filter(
      (n) => n.roles?.includes('GERENCIA') && !cubiertas.has(n.ruta),
    ).map((n) => n.ruta);
    // /mis-tareas no es de Gerencia; el resto se explica paso a paso.
    expect(faltan).toEqual([]);
  });

  it('sin referencias internas (RN, D-xx, §) en lo que se lee', () => {
    const interno = /\bRN[- ]?\d|\bD-[a-z0-9]+-?\d|§/i;
    for (const t of TUTORIALES) for (const x of textos(t)) expect(x).not.toMatch(interno);
    for (const [ruta, a] of Object.entries(AYUDA_TODA))
      for (const x of [a.queEs, ...Object.values(a.porRol).flat(), ...(a.aTener ?? [])])
        expect(x, ruta).not.toMatch(interno);
  });
});
