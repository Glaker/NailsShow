import type { AvisoStock } from '@/lib/consultasAvisos';
import { numero } from '@/lib/formato';

/**
 * Qué pasa y qué hacer. Un aviso abierto habla de lo que hay ahora; uno
 * resuelto, de lo que había al avisar.
 */
export function textoAviso(a: AvisoStock): { titulo: string; detalle: string } {
  const que = `${a.codigo_interno ?? ''} ${a.producto ?? ''}`.trim();
  const cuantas = (n: number) => `${numero(n)} ${n === 1 ? 'unidad' : 'unidades'}`;
  if (a.resuelto_en) {
    const n = a.libre ?? 0;
    return {
      titulo: `Había ${cuantas(n)} de ${que} en Casiopea`,
      detalle: 'Ya se repuso o dejó de estar entre lo que más se vende.',
    };
  }
  const libre = a.libre_hoy ?? 0;
  const dias = Math.floor(libre / (a.venta_diaria || 1));
  const alcanza =
    dias < 1
      ? 'no alcanza para un día'
      : `alcanza para ~${dias} ${dias === 1 ? 'día' : 'días'}`;
  const fabrica = a.libre_fabrica_hoy ?? 0;
  return {
    titulo:
      libre <= 0
        ? `No queda ${que} en Casiopea`
        : `${libre === 1 ? 'Queda' : 'Quedan'} ${numero(libre)} de ${que} en Casiopea: ${alcanza}`,
    detalle:
      fabrica > 0
        ? `En fábrica hay ${numero(fabrica)}: mandá.`
        : `En fábrica no hay: hay que ${a.solo_reventa ? 'comprar' : 'producir'}.`,
  };
}
