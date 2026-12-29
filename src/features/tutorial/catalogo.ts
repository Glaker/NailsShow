import { TUTORIAL_GERENCIA } from './gerencia';
import { TUTORIAL_SUELDOS } from './sueldos';
import {
  TUTORIAL_AVISOS,
  TUTORIAL_FACTURAR,
  TUTORIAL_FACTURA_PROVEEDOR,
  TUTORIAL_STOCK,
} from './novedades';
import type { TutorialDef } from './tipos';

/** Todos los tutoriales guiados. Para otro rol: un archivo de datos y una línea acá. */
export const TUTORIALES: TutorialDef[] = [
  TUTORIAL_GERENCIA,
  TUTORIAL_SUELDOS,
  TUTORIAL_FACTURAR,
  TUTORIAL_STOCK,
  TUTORIAL_AVISOS,
  TUTORIAL_FACTURA_PROVEEDOR,
];

/** Los que le corresponden a alguien con estos roles. */
export const tutorialesDe = (roles: readonly string[]): TutorialDef[] =>
  TUTORIALES.filter((t) => t.roles.some((r) => roles.includes(r)));

/** Marca de «ya lo vio»: por persona y por tutorial, en este navegador. */
export const claveVisto = (id: string, usuario: string | null | undefined) =>
  `nailshow.tutorial.${id}.${usuario ?? 'anon'}`;
