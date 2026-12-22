import { Badge } from '@mantine/core';
import type { EstadoDocumento } from '@/lib/consultas';

/**
 * Color del badge de estado de una fórmula de fabricación (§4.6).
 *
 * Reutiliza los tonos de estado ya usados para semáforos de negocio en otras
 * pantallas (p. ej. «Retenido»/«Despachable» en stock): no son los cuatro
 * colores reservados de rótulo de I.20.2 aplicados a un rótulo, sino el mismo
 * criterio bueno/atención/malo aplicado al ciclo de vida del documento
 * controlado. Sin esto, elegir un borrador a medio cargar pensando que es la
 * fórmula oficial es un error de un click.
 *
 * Un solo lugar para el mapeo: la calculadora de lote y la pantalla de carga
 * de fórmulas tienen que mostrar el mismo color para el mismo estado.
 */
export const COLOR_ESTADO_FORMULA: Record<EstadoDocumento, string> = {
  EN_DESARROLLO: 'estadoEnAnalisis',
  BORRADOR: 'estadoEnAnalisis',
  LISTO_PARA_EMITIR: 'estadoEnAnalisis',
  VIGENTE: 'estadoAprobado',
  EN_REVISION: 'estadoEnAnalisis',
  DADO_DE_BAJA: 'estadoRechazado',
};

export const TEXTO_ESTADO_DOC: Record<EstadoDocumento, string> = {
  EN_DESARROLLO: 'En desarrollo',
  BORRADOR: 'Borrador',
  LISTO_PARA_EMITIR: 'Listo para emitir',
  VIGENTE: 'Vigente',
  EN_REVISION: 'En revisión',
  DADO_DE_BAJA: 'Dado de baja',
};

export function BadgeEstadoFormula({ estado }: { estado: EstadoDocumento }) {
  return (
    <Badge size="sm" variant="light" radius="sm" color={COLOR_ESTADO_FORMULA[estado]}>
      {TEXTO_ESTADO_DOC[estado]}
    </Badge>
  );
}
