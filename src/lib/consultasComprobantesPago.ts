/** Comprobantes con que pagan los clientes (D-comprobante-pago-1). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PostgrestError } from '@supabase/supabase-js';
import type {
  DestinoPago,
  PagoLeido,
} from '../../supabase/functions/_shared/comprobante_pago';
import type { Database, Json } from './database.types';
import { rutaAdjunto } from './comprobanteCompra';
import { avisarError, avisarExito } from './consultas';
import { subirAdjunto } from './consultasCompras';
import { normalizarNombre, type Cliente } from './consultasFacturacion';
import { comercial, supabase } from './supabase';
import { traerTodo } from './traerTodo';

export type { DestinoPago, PagoLeido };
export const ALMACEN_PAGOS = 'comprobantes-pago';

type Fila = Database['comercial']['Views']['v_comprobantes_pago']['Row'];
export type ComprobantePago = Fila & {
  id: string;
  adjunto_ruta: string;
  destino: DestinoPago;
  pedido_id: string;
  cliente_id: string;
  importe: number;
  fecha: string;
};

/** Cada cuenta, con lo que se hace por un pago ahí. */
export const DESTINOS: Record<
  DestinoPago,
  { nombre: string; documento: string; cuit: string | null }
> = {
  ATHENE: {
    nombre: 'Athene',
    documento: 'Factura por concepto',
    cuit: '30717978575',
  },
  NAIL_SHOW: {
    nombre: 'Nail Show',
    documento: 'Factura por lo que pagó',
    cuit: '30715187821',
  },
  PAGO_FACIL: { nombre: 'Pago Fácil', documento: 'Recibo', cuit: null },
};

export const useComprobantesPago = () =>
  useQuery({
    queryKey: ['facturas', 'comprobantes-pago'],
    queryFn: async () =>
      (await traerTodo((d, h) =>
        comercial()
          .from('v_comprobantes_pago')
          .select('*')
          .order('verificado_en', { ascending: false })
          .order('id')
          .range(d, h),
      )) as ComprobantePago[],
  });

/** Una foto de celular pesa de más para leerla: se achica antes de guardarla. */
async function achicar(archivo: File): Promise<File> {
  if (!archivo.type.startsWith('image/') || archivo.size <= 3 * 1024 * 1024)
    return archivo;
  const foto = await createImageBitmap(archivo);
  const escala = Math.min(1, 2400 / Math.max(foto.width, foto.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(foto.width * escala);
  canvas.height = Math.round(foto.height * escala);
  canvas.getContext('2d')!.drawImage(foto, 0, 0, canvas.width, canvas.height);
  foto.close();
  const blob = await new Promise<Blob | null>((listo) =>
    canvas.toBlob(listo, 'image/jpeg', 0.88),
  );
  return blob ? new File([blob], archivo.name, { type: 'image/jpeg' }) : archivo;
}

export interface ArchivoLeido {
  ruta: string;
  leido: PagoLeido | null;
  aviso: string | null;
  /** Ya se había cargado este mismo archivo. */
  previo: ComprobantePago | null;
  /** El cliente de otro pago hecho desde la misma cuenta. */
  clienteAnterior: string | null;
}

/** Guarda el archivo y lo lee. Si la lectura falla, se completa a mano. */
export function useLeerComprobante() {
  return useMutation({
    mutationFn: async (original: File): Promise<ArchivoLeido> => {
      const archivo = await achicar(original);
      const { ruta } = await rutaAdjunto(archivo);
      const vista = () => comercial().from('v_comprobantes_pago').select('*');
      const ya = await vista().eq('adjunto_ruta', ruta).maybeSingle();
      if (ya.error) throw ya.error;
      const previo = ya.data as ComprobantePago | null;
      const base = { ruta, previo, leido: null, aviso: null, clienteAnterior: null };
      if (previo) return base;
      await subirAdjunto(archivo, ALMACEN_PAGOS);
      const { data } = await supabase.functions.invoke<{
        leido: PagoLeido | null;
        aviso?: string;
      }>('leer-comprobante', { body: { ruta } });
      const leido = data?.leido ?? null;
      if (!leido)
        return {
          ...base,
          aviso:
            data?.aviso ?? 'No se pudo leer el comprobante: completá los datos a mano.',
        };
      const anterior = leido.pagador_cuit
        ? await vista()
            .eq('pagador_cuit', leido.pagador_cuit)
            .order('verificado_en', { ascending: false })
            .limit(1)
            .maybeSingle()
        : null;
      return { ...base, leido, clienteAnterior: anterior?.data?.cliente_id ?? null };
    },
    onError: avisarError,
  });
}

/**
 * De quién parece el pago: el cliente de un pago anterior desde esa cuenta, el
 * del mismo documento, o el único con ese nombre. Es una sugerencia.
 */
export function sugerirCliente(
  clientes: Pick<Cliente, 'id' | 'razon_social' | 'numero_documento'>[],
  leido: Pick<PagoLeido, 'pagador' | 'pagador_cuit'>,
  anterior: string | null,
): { id: string; porque: string } | null {
  if (anterior && clientes.some((c) => c.id === anterior))
    return { id: anterior, porque: 'ya pagó desde esa cuenta' };
  const cuit = leido.pagador_cuit;
  const porDocumento = cuit
    ? clientes.filter(
        (c) =>
          c.numero_documento === cuit ||
          (c.numero_documento.length >= 7 &&
            c.numero_documento.length <= 8 &&
            c.numero_documento.padStart(8, '0') === cuit.slice(2, 10)),
      )
    : [];
  if (porDocumento.length === 1)
    return { id: porDocumento[0]!.id, porque: 'coincide el documento' };
  // Los bancos dan vuelta nombre y apellido: se comparan las palabras.
  const palabras = (s: string) => normalizarNombre(s).split(' ').sort().join(' ');
  const nombre = palabras(leido.pagador ?? '');
  const porNombre = nombre
    ? clientes.filter((c) => palabras(c.razon_social) === nombre)
    : [];
  return porNombre.length === 1
    ? { id: porNombre[0]!.id, porque: 'coincide el nombre' }
    : null;
}

export interface DatosVerificados {
  ruta: string;
  destino: DestinoPago;
  pedidoId: string;
  importe: number;
  fecha: string;
  pagador: string;
  pagadorCuit: string;
  banco: string;
  operacion: string;
  leido: PagoLeido | null;
  /** Confirmado: no es el pago igual que ya está cargado. */
  otroPago: boolean;
}

/** unique_violation: ya hay un pago igual, y se puede seguir confirmándolo. */
export const esPagoIgual = (e: unknown) => (e as PostgrestError | null)?.code === '23505';

/** Guarda lo verificado y devuelve su id. No emite nada. */
export function useGuardarComprobante() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: DatosVerificados) => {
      const { data, error } = await comercial().rpc('guardar_comprobante_pago', {
        p_adjunto: v.ruta,
        p_destino: v.destino,
        p_pedido_id: v.pedidoId,
        p_importe: v.importe,
        p_fecha: v.fecha,
        p_pagador: v.pagador,
        p_pagador_cuit: v.pagadorCuit,
        p_banco: v.banco,
        p_operacion: v.operacion,
        ...(v.leido && { p_leido: v.leido as unknown as Json }),
        p_otro_pago: v.otroPago,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['facturas'] }),
    onError: (e) => {
      if (!esPagoIgual(e)) avisarError(e);
    },
  });
}

/** La factura ya estaba hecha: se anota en el comprobante. */
export function useAsociarComprobante() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, facturaId }: { id: string; facturaId: string }) => {
      const { error } = await comercial().rpc('asociar_comprobante_pago', {
        p_id: id,
        p_factura_id: facturaId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['facturas'] });
      avisarExito('El comprobante quedó con esa factura.');
    },
    onError: avisarError,
  });
}
