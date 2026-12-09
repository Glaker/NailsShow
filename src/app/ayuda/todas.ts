import type { MapaAyuda } from './tipos';
import { AYUDA_PRODUCCION } from './produccion';
import { AYUDA_COMERCIAL } from './comercial';
import { AYUDA_COSTOS } from './costos';
import { AYUDA_SUELDOS } from './sueldos';

/** Toda la ayuda por pantalla, junta. Sumar un archivo de ayuda es agregarlo acá. */
export const AYUDA_TODA: MapaAyuda = {
  ...AYUDA_PRODUCCION,
  ...AYUDA_COMERCIAL,
  ...AYUDA_COSTOS,
  ...AYUDA_SUELDOS,
};
