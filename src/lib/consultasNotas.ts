/**
 * Notas de crédito por una parte y notas de débito (D-notas-y-saldos-1,
 * 20261224150000), sobre una factura de ARCA o sobre una X.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidarAdministracion } from './consultasAdministracion';
import { avisarError, avisarExito } from './consultas';
import { invalidarFacturasVenta } from './consultasDespacho';
import { emitir, refrescarTrasEmitir } from './consultasFacturacion';
import type { Json } from './database.types';
import { comercial } from './supabase';

export type ComprobanteNota = 'NOTA_CREDITO' | 'NOTA_DEBITO';

/** Espejo de comercial.concepto_de_nota_valido, sin la anulación entera. */
export const CONCEPTOS: Record<
  ComprobanteNota,
  { value: string; label: string; detalle: string }[]
> = {
  NOTA_CREDITO: [
    {
      value: 'DEVOLUCION_UTIL',
      label: 'Devolvió mercadería útil',
      detalle: 'Vuelve al stock.',
    },
    {
      value: 'DEVOLUCION_FALLADA',
      label: 'Devolvió mercadería fallada',
      detalle: 'No vuelve al stock.',
    },
    {
      value: 'NO_ENTREGADO',
      label: 'Se facturó y no se entregó',
      detalle: 'Cambió algo después de la factura. No mueve stock.',
    },
    { value: 'AJUSTE_PRECIO', label: 'Ajuste de precio', detalle: 'No mueve stock.' },
  ],
  NOTA_DEBITO: [
    { value: 'INTERESES', label: 'Intereses o recargos', detalle: 'Por pagar tarde.' },
    {
      value: 'DIFERENCIA_PRECIO',
      label: 'Diferencia de precio',
      detalle: 'Se facturó de menos.',
    },
    {
      value: 'CHEQUE_GASTOS',
      label: 'Cheque rechazado o gastos',
      detalle: 'Lo que cobró el banco.',
    },
    { value: 'FLETE', label: 'Flete o envío', detalle: 'No estaba en la factura.' },
  ],
};

export const textoConcepto = (c: string | null) =>
  c === 'ANULACION'
    ? 'Anulación'
    : ([...CONCEPTOS.NOTA_CREDITO, ...CONCEPTOS.NOTA_DEBITO].find((x) => x.value === c)
        ?.label ?? null);

export interface DatosNota {
  comprobante: ComprobanteNota;
  concepto: string;
  motivo: string;
  /** Devoluciones: producto_id → cantidad. */
  cantidades?: Record<string, number>;
  deposito_id?: string;
  /** Las demás: importe con IVA. */
  importe?: number;
}

export function usePorDevolver(origen: 'ARCA' | 'X', facturaId: string | null) {
  return useQuery({
    // Bajo «facturas-x»: emitir o anular cualquier nota lo cambia.
    queryKey: ['facturas-x', 'por-devolver', origen, facturaId],
    enabled: !!facturaId,
    queryFn: async () => {
      const { data, error } =
        origen === 'ARCA'
          ? await comercial().rpc('renglones_por_devolver', { p_factura_id: facturaId! })
          : await comercial().rpc('renglones_por_devolver_x', {
              p_factura_x_id: facturaId!,
            });
      if (error) throw error;
      return (data ?? [])
        .map((r) => ({
          ...r,
          cantidad: Number(r.cantidad),
          precio_iva: Number(r.precio_iva),
        }))
        .sort((a, b) => a.codigo.localeCompare(b.codigo));
    },
  });
}

/** Sobre una factura de ARCA: la emite la Edge Function, como una factura. */
export function useEmitirNota() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ facturaId, datos }: { facturaId: string; datos: DatosNota }) => {
      const { motivo, ...nota } = datos;
      return emitir({ nota: { factura_id: facturaId, ...nota }, motivo });
    },
    onSuccess: async (r, { datos }) => {
      if (r.estado !== 'AUTORIZADA') return;
      avisarExito(`Nota ${r.tipo} autorizada.`);
      // El stock entra solo al autorizarse; esto cubre que no haya podido.
      if (datos.concepto === 'DEVOLUCION_UTIL') {
        const { error } = await comercial().rpc('ingresar_devoluciones_pendientes');
        if (error) avisarError(error);
      }
    },
    onSettled: () => refrescarTrasEmitir(qc),
    onError: avisarError,
  });
}

/** Sobre una X: la numera la base. No va a ARCA. */
export function useEmitirNotaX() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ facturaId, datos }: { facturaId: string; datos: DatosNota }) => {
      const { data, error } = await comercial().rpc('emitir_nota_x', {
        p_factura_x_id: facturaId,
        p_nota: datos as unknown as Json,
      });
      if (error) throw error;
      return data as unknown as { factura_id: string; numero: string; total: number };
    },
    onSuccess: (r) => {
      invalidarFacturasVenta(qc);
      invalidarAdministracion(qc);
      avisarExito(`Nota X ${r.numero} emitida.`);
    },
    onError: avisarError,
  });
}
