/**
 * Comprobantes de proveedor: la recepción fiscal (RN-65, 20260929100000).
 *
 * Tipado desde los tipos generados (CLAUDE.md §6).
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Database } from './database.types';
import { avisarError, avisarExito } from './consultas';
import { comercial, supabase } from './supabase';
import { rutaAdjunto } from './comprobanteCompra';
import { invalidarAdministracion, pesos } from './consultasAdministracion';
import { traerTodo } from './traerTodo';

export type TipoComprobanteProveedor =
  Database['comercial']['Enums']['tipo_comprobante_proveedor_enum'];

export type ComprobanteProveedorRow =
  Database['comercial']['Tables']['comprobantes_proveedor']['Row'];

export type NuevoComprobanteProveedor = Pick<
  ComprobanteProveedorRow,
  'proveedor_id' | 'tipo'
> &
  Partial<
    Pick<
      ComprobanteProveedorRow,
      | 'recepcion_id'
      | 'punto_venta'
      | 'numero'
      | 'fecha'
      | 'vencimiento_pago'
      | 'importe_neto'
      | 'importe_iva'
      | 'importe_otros'
      | 'importe_total'
      | 'comprobante_asociado_id'
      | 'observacion'
      | 'adjunto_ruta'
      | 'empresa'
      | 'referencia'
      | 'detalle'
    >
  >;

export const ETIQUETA_COMPROBANTE: Record<TipoComprobanteProveedor, string> = {
  FACTURA_A: 'Factura A',
  FACTURA_B: 'Factura B',
  FACTURA_C: 'Factura C',
  NOTA_CREDITO_A: 'Nota de crédito A',
  NOTA_CREDITO_B: 'Nota de crédito B',
  NOTA_CREDITO_C: 'Nota de crédito C',
  SIN_FACTURA: 'Sin factura',
  RESUMEN_BANCARIO: 'Resumen bancario',
};

/** Lo que cobra el banco en el resumen de la tarjeta. Solo los dos primeros pueden llevar IVA. */
export const CONCEPTOS_RESUMEN = [
  { id: 'MANTENIMIENTO', nombre: 'Mantenimiento y comisiones', conIva: true },
  { id: 'INTERESES', nombre: 'Intereses', conIva: true },
  { id: 'PERCEPCION_IVA', nombre: 'Percepción de IVA', conIva: false },
  { id: 'PERCEPCION_IIBB', nombre: 'Percepción de Ingresos Brutos', conIva: false },
  { id: 'SELLOS', nombre: 'Impuesto de sellos', conIva: false },
  { id: 'OTROS', nombre: 'Otros impuestos y gastos sin IVA', conIva: false },
] as const;

/** Un renglón del resumen, como lo guarda la base (fn_resumen_bancario). */
export type RenglonResumen = {
  concepto: (typeof CONCEPTOS_RESUMEN)[number]['id'];
  importe: number;
  alicuota?: number;
  iva?: number;
};

/** «Mantenimiento y comisiones $ 100 + IVA $ 21 · Impuesto de sellos $ 5». */
export const textoResumen = (detalle: RenglonResumen[]) =>
  detalle
    .map((r) => {
      const nombre = CONCEPTOS_RESUMEN.find((c) => c.id === r.concepto)?.nombre;
      return `${nombre ?? r.concepto} ${pesos(r.importe)}${r.iva ? ` + IVA ${pesos(r.iva)}` : ''}`;
    })
    .join(' · ');

/** Solo las clases A discriminan IVA: es el crédito fiscal. */
export const discriminaIva = (t: TipoComprobanteProveedor) => t.endsWith('_A');

/** «0003-00001234», la referencia de un resumen bancario, o «solo remito». */
export function numeroComprobante(
  c: Pick<ComprobanteProveedorRow, 'punto_venta' | 'numero' | 'referencia'>,
) {
  if (c.punto_venta === null || c.numero === null) return c.referencia ?? 'solo remito';
  return `${String(c.punto_venta).padStart(4, '0')}-${String(c.numero).padStart(8, '0')}`;
}

/** Quién carga comprobantes: `comprobantes_proveedor_insert_carga`. */
export const ROLES_CARGAN_COMPROBANTES = [
  'ADMINISTRACION',
  'GERENCIA',
  'GERENCIA_PRODUCCION',
  'DIRECCION_TECNICA',
  'OPERARIO',
  'CONTROL_CALIDAD',
] as const;

/** Quién anula: `comprobantes_proveedor_update_administracion`. */
export const ROLES_ANULAN_COMPROBANTES = [
  'ADMINISTRACION',
  'GERENCIA',
  'GERENCIA_PRODUCCION',
] as const;

/** Recepciones sin comprobante vigente: «Facturas por cargar» (20261014130000). */
export function useRecepcionesSinComprobante() {
  return useQuery({
    queryKey: ['comprobantes-proveedor', 'recepciones-sin'],
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('v_recepciones_sin_comprobante')
        .select('*')
        .order('fecha_hora');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useComprobantesProveedor(filtro: { proveedorId?: string } = {}) {
  return useQuery({
    queryKey: ['comprobantes-proveedor', filtro.proveedorId ?? null],
    // '' = todavía no se eligió proveedor: no hay nada que traer.
    enabled: filtro.proveedorId !== '',
    queryFn: () =>
      traerTodo((d, h) => {
        let consulta = comercial()
          .from('comprobantes_proveedor')
          .select('*')
          .order('fecha', { ascending: false })
          .order('id');
        if (filtro.proveedorId)
          consulta = consulta.eq('proveedor_id', filtro.proveedorId);
        return consulta.range(d, h);
      }),
  });
}

/**
 * Lo que se repite de un proveedor, según su última factura vigente. Número e
 * importes no: son de cada factura.
 */
export function sugerirComprobante(comprobantes: ComprobanteProveedorRow[]) {
  const ultima = comprobantes
    .filter((c) => !c.anulado_en && c.tipo.startsWith('FACTURA_'))
    .sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
  if (!ultima) return null;
  const { fecha: f, vencimiento_pago: v, importe_neto, importe_iva } = ultima;
  const dias = v ? Math.round((Date.parse(v) - Date.parse(f)) / 86_400_000) : -1;
  const pct = (Number(importe_iva) / Number(importe_neto)) * 100;
  return {
    tipo: ultima.tipo,
    punto_venta: ultima.punto_venta,
    empresa: ultima.empresa,
    observacion: ultima.observacion,
    plazo: dias >= 0 ? dias : null,
    alicuota: ([21, 10.5, 27] as const).find((a) => Math.abs(pct - a) < 0.5) ?? null,
  };
}

const ALMACEN = 'comprobantes-proveedor';

/** Sube el documento con su huella como nombre. Si ya estaba, es el mismo archivo. */
export async function subirAdjunto(archivo: File, almacen = ALMACEN): Promise<string> {
  const { ruta, mime } = await rutaAdjunto(archivo);
  const { error } = await supabase.storage
    .from(almacen)
    .upload(ruta, archivo, { contentType: mime });
  if (error && !/already exists|duplicate/i.test(error.message)) {
    throw new Error(`No se pudo guardar el documento: ${error.message}`);
  }
  return ruta;
}

/** El documento guardado, para verlo en la app. */
export function useAdjunto(ruta: string | null, almacen = ALMACEN) {
  return useQuery({
    queryKey: ['adjunto-comprobante', almacen, ruta],
    enabled: ruta !== null,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(almacen).download(ruta!);
      if (error) throw error;
      return new File([data], ruta!, { type: data.type });
    },
  });
}

export function useRegistrarComprobanteProveedor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      adjunto,
      ...c
    }: NuevoComprobanteProveedor & { adjunto?: File | null }) => {
      const ruta = adjunto ? await subirAdjunto(adjunto) : null;
      const { error } = await comercial()
        .from('comprobantes_proveedor')
        .insert(ruta ? { ...c, adjunto_ruta: ruta } : c);
      if (error) throw error;
    },
    // Un comprobante mueve la cuenta corriente, el IVA y los saldos de proveedores.
    onSuccess: () => invalidarAdministracion(qc),
    onError: avisarError,
  });
}

export function useAnularComprobanteProveedor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { id: string; motivo: string }) => {
      const { error } = await comercial().rpc('anular_comprobante_proveedor', {
        p_id: a.id,
        p_motivo: a.motivo,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidarAdministracion(qc);
      avisarExito('Comprobante anulado. Cargá el correcto si corresponde.');
    },
    onError: avisarError,
  });
}
