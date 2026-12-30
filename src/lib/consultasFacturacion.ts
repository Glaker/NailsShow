/**
 * Consultas de facturación electrónica: clientes, facturas y la emisión por la
 * Edge Function `emitir-factura`.
 *
 * Tipado desde los tipos generados (CLAUDE.md §6): estas tablas ya estaban en
 * la base cuando se regeneró `database.types.ts`.
 *
 * El token de Afip SDK nunca pasa por acá: el navegador llama a la función con
 * la sesión del usuario, y la función lo lee del almacén de secretos (RN-66).
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FunctionsHttpError } from '@supabase/supabase-js';
import type { Database } from './database.types';
import { comercial, supabase } from './supabase';
import { avisarError, avisarExito } from './consultas';
import { MODO_PRACTICA } from './practica';
import { anotarEnComprobante, invalidarAdministracion } from './consultasAdministracion';
import { invalidarFacturasVenta } from './consultasDespacho';
import { traerTodo } from './traerTodo';

export type Cliente = Database['comercial']['Tables']['clientes']['Row'];
export type CondicionIva = Database['comercial']['Enums']['condicion_iva_enum'];
export type TipoDocumento = Database['comercial']['Enums']['tipo_documento_enum'];
/** `comprobante` sale `text` en los tipos; el CHECK de la base fija estos tres. */
export type Factura = Omit<
  Database['comercial']['Tables']['facturas']['Row'],
  'comprobante'
> & {
  comprobante: 'FACTURA' | 'NOTA_CREDITO' | 'NOTA_DEBITO';
};
export type Emisor = Database['comercial']['Tables']['configuracion_fiscal']['Row'];
export type EstadoFactura = Database['comercial']['Enums']['estado_factura_enum'];

/** Quién emite (D-31): el mismo criterio que `preparar_factura()` y la política. */
export const ROLES_FACTURAN = [
  'ADMINISTRACION',
  'GERENCIA',
  'GERENCIA_PRODUCCION',
  'VENTAS',
] as const;
/** Alta y edición de clientes (§3.3): la política de `comercial.clientes`. */
export const ROLES_CLIENTES = [
  'ADMINISTRACION',
  'GERENCIA_PRODUCCION',
  'GERENCIA',
  'VENTAS',
] as const;

export const TEXTO_CONDICION: Record<CondicionIva, string> = {
  RESPONSABLE_INSCRIPTO: 'Responsable Inscripto',
  MONOTRIBUTO: 'Monotributo',
  EXENTO: 'Exento',
  CONSUMIDOR_FINAL: 'Consumidor Final',
  NO_ALCANZADO: 'No alcanzado',
  // En lugar de «Responsable no inscripto», que ARCA ya no acepta (D-clientes-iva-1).
  NO_CATEGORIZADO: 'No categorizado',
};

/** Para comparar nombres: sin tildes, signos ni «SRL», «SA» y parecidos. */
export const normalizarNombre = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((p) => p && !['srl', 'sa', 'sas', 'sh', 's', 'r', 'l', 'de', 'y'].includes(p))
    .join(' ');

/**
 * El cliente que se está cargando, ¿ya existe? (D-clientes-duplicados-1).
 * Mismo número de documento: es el mismo, no se carga (lo rechaza además
 * clientes_documento_idx). Un CUIT que contiene ese DNI, o un nombre igual o
 * contenido en otro: puede serlo, se avisa.
 */
export function clientesRepetidos(
  lista: Pick<Cliente, 'id' | 'razon_social' | 'numero_documento' | 'tipo_documento'>[],
  nuevo: { id: string | null; razon_social: string; numero_documento: string },
) {
  const otros = lista.filter((c) => c.id !== nuevo.id);
  const numero = nuevo.numero_documento.replace(/[^0-9]/g, '');
  const conNumero = otros.filter((c) => c.tipo_documento !== 'SIN_IDENTIFICAR');
  const mismoDocumento = numero
    ? conNumero.find((c) => c.numero_documento === numero)
    : undefined;
  const nombre = normalizarNombre(nuevo.razon_social);
  const parecidos = otros.filter((c) => {
    if (c === mismoDocumento) return false;
    const otro = normalizarNombre(c.razon_social);
    const porNombre =
      nombre.length >= 4 &&
      otro.length >= 4 &&
      (otro === nombre || otro.includes(nombre) || nombre.includes(otro));
    // El DNI va en el medio del CUIT: 20-30111222-3.
    const porDni =
      numero.length >= 7 &&
      c.tipo_documento !== 'SIN_IDENTIFICAR' &&
      c.numero_documento !== numero &&
      (c.numero_documento.slice(2, 10) === numero.padStart(8, '0') ||
        numero.slice(2, 10) === c.numero_documento.padStart(8, '0'));
    return porNombre || porDni;
  });
  return { mismoDocumento, parecidos };
}

export const TEXTO_DOCUMENTO: Record<TipoDocumento, string> = {
  CUIT: 'CUIT',
  CUIL: 'CUIL',
  DNI: 'DNI',
  SIN_IDENTIFICAR: 'Sin identificar',
};

/** Alícuotas de IVA que acepta la base (comercial.alicuota_iva_arca). */
export const ALICUOTAS = [
  { value: '21', label: '21 %' },
  { value: '10.5', label: '10,5 %' },
  { value: '27', label: '27 %' },
  { value: '0', label: '0 %' },
];

/**
 * RN-57, espejo de `comercial.clase_factura()`. Emisor Responsable Inscripto:
 * A a Responsable Inscripto y a Monotributo (ARCA rechaza B a monotributo,
 * 10243; D-30), B al resto. Emisor monotributista o exento: C. Solo para
 * mostrarlo antes de emitir: decide la base.
 */
export function claseFactura(
  receptor: CondicionIva,
  emisor: CondicionIva = 'RESPONSABLE_INSCRIPTO',
): 'A' | 'B' | 'C' {
  if (emisor !== 'RESPONSABLE_INSCRIPTO') return 'C';
  return receptor === 'RESPONSABLE_INSCRIPTO' || receptor === 'MONOTRIBUTO' ? 'A' : 'B';
}

const centavos = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Neto e IVA sobre el total con IVA de cada alícuota, como
 * `comercial.preparar_factura` (20261217140000). Solo para mostrarlo antes de
 * emitir: decide la base.
 */
export function totalesConIva(
  renglones: {
    cantidad: number;
    precio_unitario: number | null;
    alicuota_iva: number;
    precio_final?: number | null;
  }[],
) {
  const porAlicuota = new Map<number, number>();
  for (const r of renglones) {
    const alic = Number(r.alicuota_iva);
    const calculado =
      Math.round(Number(r.precio_unitario ?? 0) * (1 + alic / 100) * 1e4) / 1e4;
    const final = r.precio_final == null ? null : Number(r.precio_final);
    const precio =
      final !== null && Math.abs(final - calculado) < 0.02 ? final : calculado;
    porAlicuota.set(
      alic,
      (porAlicuota.get(alic) ?? 0) + centavos(Number(r.cantidad) * precio),
    );
  }
  let neto = 0;
  let iva = 0;
  for (const [alic, total] of porAlicuota) {
    const base = centavos(total / (1 + alic / 100));
    neto += base;
    iva += total - base;
  }
  return { neto: centavos(neto), iva: centavos(iva) };
}

/** «Factura B», «Nota de crédito B» o «Nota de débito B». */
export function nombreComprobante(f: Pick<Factura, 'comprobante' | 'tipo'>): string {
  return `${NOMBRE_COMPROBANTE[f.comprobante]} ${f.tipo}`;
}

export const NOMBRE_COMPROBANTE: Record<Factura['comprobante'], string> = {
  FACTURA: 'Factura',
  NOTA_CREDITO: 'Nota de crédito',
  NOTA_DEBITO: 'Nota de débito',
};

/** Espejo de `comercial.cuit_valido()`: 11 dígitos, dígito verificador módulo 11. */
export function cuitValido(p: string): boolean {
  if (!/^[0-9]{11}$/.test(p)) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((a, w, i) => a + Number(p[i]) * w, 0);
  const dv = 11 - (suma % 11);
  return (dv === 11 ? 0 : dv === 10 ? 9 : dv) === Number(p[10]);
}

export function formatearCuit(p: string): string {
  return /^[0-9]{11}$/.test(p) ? `${p.slice(0, 2)}-${p.slice(2, 10)}-${p.slice(10)}` : p;
}

export function numeroComprobante(f: Pick<Factura, 'punto_venta' | 'numero'>): string {
  return `${String(f.punto_venta).padStart(4, '0')}-${f.numero === null ? '________' : String(f.numero).padStart(8, '0')}`;
}

/* ------------------------------------------------------------------------- *
 * Clientes
 * ------------------------------------------------------------------------- */

export function useClientes() {
  return useQuery({
    queryKey: ['clientes'],
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('clientes')
        .select('*')
        .order('razon_social');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export interface DatosCliente {
  razon_social: string;
  condicion_iva: CondicionIva;
  tipo_documento: TipoDocumento;
  numero_documento: string;
  domicilio: string | null;
  localidad: string | null;
  provincia: string | null;
  email: string | null;
  activo: boolean;
}

export function useGuardarCliente() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, datos }: { id: string | null; datos: DatosCliente }) => {
      if (id) {
        const { data, error } = await comercial()
          .from('clientes')
          .update(datos)
          .eq('id', id)
          .select();
        if (error) throw error;
        // Un UPDATE que RLS filtra no falla: afecta cero filas.
        if (!data || data.length === 0)
          throw new Error('Tu rol no puede editar clientes.');
        return data[0]!;
      }
      const { data, error } = await comercial()
        .from('clientes')
        .insert(datos)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_d, v) => {
      void qc.invalidateQueries({ queryKey: ['clientes'] });
      avisarExito(v.id ? 'Cliente actualizado.' : 'Cliente dado de alta.');
    },
    onError: avisarError,
  });
}

/* ------------------------------------------------------------------------- *
 * Emisores (D-37)
 * ------------------------------------------------------------------------- */

/** A nombre de quién se puede facturar hoy: los emisores vigentes. */
export function useEmisores() {
  return useQuery({
    queryKey: ['emisores'],
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('configuracion_fiscal')
        .select('*')
        .eq('vigente', true)
        .order('creado_en');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export type CanalPunto = 'MAYORISTA' | 'MINORISTA_EDUCADORES';
export type FacturadoEmisor =
  Database['comercial']['Views']['v_facturado_emisores']['Row'];
export type CobroDePedido = Database['comercial']['Views']['v_cobros_de_pedido']['Row'];

/** Todos, también los que no se activaron: para la pantalla de emisores. */
export function useEmisoresTodos() {
  return useQuery({
    queryKey: ['emisores', 'todos'],
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('configuracion_fiscal')
        .select('*')
        .order('vigente', { ascending: false })
        .order('creado_en');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function usePuntosVenta() {
  return useQuery({
    queryKey: ['emisores', 'puntos-venta'],
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('puntos_venta')
        .select('*')
        .eq('vigente', true);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useFacturadoEmisores() {
  return useQuery({
    // Bajo «facturas»: emitir lo cambia.
    queryKey: ['facturas', 'facturado-emisores'],
    queryFn: async () => {
      const { data, error } = await comercial().from('v_facturado_emisores').select('*');
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Aviso desde el 80 % del tope del monotributo y rojo desde el 95 %. */
export function nivelTope(facturado: number, tope: number): 'amarillo' | 'rojo' | null {
  const uso = facturado / tope;
  return uso >= 0.95 ? 'rojo' : uso >= 0.8 ? 'amarillo' : null;
}

type DatosEmisor = Omit<
  Database['comercial']['Tables']['configuracion_fiscal']['Update'],
  'id' | 'ambiente' | 'cuit_emisor' | 'vigente' | 'creado_en'
> & { condicion_iva: CondicionIva };

export function useGuardarEmisor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: {
      id: string | null;
      ambiente: Emisor['ambiente'];
      cuit_emisor: string;
      datos: DatosEmisor;
      puntos: Record<CanalPunto, number | null>;
    }) => {
      const tabla = comercial().from('configuracion_fiscal');
      const { data, error } = v.id
        ? await tabla.update(v.datos).eq('id', v.id).select('id')
        : await tabla
            .insert({
              ...v.datos,
              ambiente: v.ambiente,
              cuit_emisor: v.cuit_emisor,
              vigente: false,
            })
            .select('id');
      if (error) throw error;
      const id = data?.[0]?.id;
      if (!id) throw new Error('Tu rol no puede cambiar emisores.');
      for (const canal of ['MAYORISTA', 'MINORISTA_EDUCADORES'] as const) {
        const r = await comercial().rpc('fijar_punto_venta', {
          p_emisor_id: id,
          p_canal: canal,
          // Nulo lo deja sin punto de venta; el tipo generado no marca nulables.
          p_punto_venta: v.puntos[canal] as number,
        });
        if (r.error) throw r.error;
      }
    },
    onSuccess: () => avisarExito('Emisor guardado.'),
    // También si falla: el emisor pudo guardarse y fallar su punto de venta.
    onSettled: () => void qc.invalidateQueries({ queryKey: ['emisores'] }),
    onError: avisarError,
  });
}

export function useVigenciaEmisor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, vigente }: { id: string; vigente: boolean }) => {
      const { data, error } = await comercial()
        .from('configuracion_fiscal')
        .update({ vigente })
        .eq('id', id)
        .select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('Tu rol no puede cambiar emisores.');
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['emisores'] });
      avisarExito('Emisor actualizado.');
    },
    onError: avisarError,
  });
}

export function useCobrosDePedido(pedidoId: string) {
  return useQuery({
    queryKey: ['facturas', 'cobros-pedido', pedidoId],
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('v_cobros_de_pedido')
        .select('*')
        .eq('pedido_id', pedidoId)
        .order('fecha', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

/**
 * A nombre de quién sugerir la factura (D-37): factura quien recibió el
 * dinero. Mandan los cobros imputados al pedido; si no hay, los del cliente
 * sin imputar. Si apuntan a más de un emisor, o a uno que no factura, no se
 * sugiere nada.
 */
export function emisorSugerido<E extends Pick<Emisor, 'id' | 'cuit_emisor'>>(
  cobros: Pick<CobroDePedido, 'cuenta' | 'emisor_cuit' | 'imputado'>[],
  emisores: E[],
): { emisor: E; cuenta: string } | null {
  const imputados = cobros.filter((c) => c.imputado);
  const base = imputados.length > 0 ? imputados : cobros;
  const cuits = new Set(base.map((c) => c.emisor_cuit));
  if (cuits.size !== 1) return null;
  const emisor = emisores.find((e) => e.cuit_emisor === base[0]!.emisor_cuit);
  return emisor ? { emisor, cuenta: base[0]!.cuenta ?? '' } : null;
}

/* ------------------------------------------------------------------------- *
 * Facturas
 * ------------------------------------------------------------------------- */

export type FacturaConDatos = Factura & {
  pedido: { numero: string } | null;
  cliente_ref: { razon_social: string } | null;
  externa: ComprobanteAsociado | null;
};
type ComprobanteAsociado = Pick<Factura, 'tipo' | 'punto_venta' | 'numero' | 'fecha'> &
  Partial<Pick<Factura, 'comprobante'>>;

export function useFacturas() {
  return useQuery({
    queryKey: ['facturas'],
    queryFn: async () =>
      (await traerTodo((d, h) =>
        comercial()
          .from('facturas')
          .select(
            '*, pedido:pedidos(numero), cliente_ref:clientes(razon_social), externa:facturas_externas(tipo, punto_venta, numero, fecha)',
          )
          .order('creado_en', { ascending: false })
          .order('id')
          .range(d, h),
      )) as FacturaConDatos[],
  });
}

export function useFacturasDePedido(pedidoId: string | undefined) {
  return useQuery({
    queryKey: ['facturas', 'pedido', pedidoId],
    enabled: Boolean(pedidoId),
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('facturas')
        .select('*')
        .eq('pedido_id', pedidoId!)
        .order('creado_en', { ascending: false });
      if (error) throw error;
      return (data ?? []) as Factura[];
    },
  });
}

/** Lo que se guardó del emisor al emitir (fn_factura_foto_partes). */
export interface EmisorImpreso {
  razon_social: string | null;
  condicion_iva: CondicionIva;
  domicilio: string | null;
  localidad: string | null;
  codigo_postal: string | null;
  provincia: string | null;
  email: string | null;
  iibb: string | null;
  inicio_actividades: string | null;
  logo: string | null;
}
export interface ReceptorImpreso {
  razon_social: string;
  condicion_iva: CondicionIva;
  tipo_documento: TipoDocumento;
  numero_documento: string;
  domicilio: string | null;
  localidad: string | null;
  provincia: string | null;
  condicion_venta: string | null;
}
export type FacturaParaImprimir = Omit<
  Factura,
  'emisor_datos' | 'receptor_datos' | 'alicuotas'
> & {
  emisor_datos: EmisorImpreso;
  receptor_datos: ReceptorImpreso;
  alicuotas: { Id: number; BaseImp: number; Importe: number; alicuota: number }[];
  renglones: Database['comercial']['Tables']['factura_renglones']['Row'][];
  asociada: ComprobanteAsociado | null;
  externa: ComprobanteAsociado | null;
};

/** La factura con todo lo que va en la hoja impresa. */
export function useFacturaParaImprimir(id: string | undefined) {
  return useQuery({
    queryKey: ['facturas', 'imprimir', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('facturas')
        .select(
          '*, renglones:factura_renglones(*), asociada:factura_asociada_id(comprobante, tipo, punto_venta, numero, fecha), externa:facturas_externas(tipo, punto_venta, numero, fecha)',
        )
        .eq('id', id!)
        .maybeSingle();
      if (error) throw error;
      const f = data as unknown as FacturaParaImprimir | null;
      f?.renglones.sort((a, b) => (a.codigo ?? '').localeCompare(b.codigo ?? ''));
      return f;
    },
  });
}

export interface ResultadoEmision {
  factura_id: string;
  estado: EstadoFactura;
  tipo?: 'A' | 'B' | 'C';
  punto_venta?: number;
  numero?: number | null;
  cae?: string | null;
  cae_vencimiento?: string | null;
  importe_total?: number;
  motivo?: string | null;
  observaciones?: string | null;
}

/**
 * Llama a la Edge Function. La función devuelve un resultado también cuando
 * ARCA rechaza (estado RECHAZADA con el motivo): eso no es un error de la
 * llamada, es una respuesta, y se muestra como tal.
 */
export async function emitir(body: Record<string, unknown>): Promise<ResultadoEmision> {
  if (MODO_PRACTICA) {
    throw new Error('En el modo práctica no se emiten facturas.');
  }
  // `invoke` tipa el error como any: se lo toma como unknown y se lo angosta.
  const respuestaInvoke = await supabase.functions.invoke<ResultadoEmision>(
    'emitir-factura',
    { body },
  );
  const data: ResultadoEmision | null = respuestaInvoke.data;
  const error: unknown = respuestaInvoke.error;
  if (error) {
    // Error HTTP de la función: el cuerpo trae el motivo escrito.
    if (error instanceof FunctionsHttpError) {
      const respuesta = error.context as Response;
      const cuerpo = (await respuesta.json().catch(() => null)) as
        (Partial<ResultadoEmision> & { error?: string }) | null;
      if (cuerpo?.estado) return cuerpo as ResultadoEmision;
      throw new Error(cuerpo?.error ?? error.message);
    }
    throw error instanceof Error
      ? error
      : new Error('No se pudo llamar a la función de facturación.');
  }
  if (!data) throw new Error('La función no devolvió resultado.');
  return data;
}

/** Una factura o una nota mueven pedidos, cuentas corrientes e IVA. */
export function refrescarTrasEmitir(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: ['facturas'] });
  void qc.invalidateQueries({ queryKey: ['pedidos'] });
  void qc.invalidateQueries({ queryKey: ['pedido'] });
  // La de un pedido que no es de venta mueve stock; la A o B de venta, la deuda.
  invalidarFacturasVenta(qc);
  invalidarAdministracion(qc);
}

/** La factura de un pago sin pedido que quedó sin respuesta de ARCA. */
export function useFacturaDePagoEnCurso(clienteId: string | null) {
  return useQuery({
    queryKey: ['facturas', 'pago-en-curso', clienteId],
    enabled: !!clienteId,
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('facturas')
        .select('id, importe_total, cuit_emisor, tipo, fecha')
        .eq('cliente_id', clienteId!)
        .eq('estado', 'PENDIENTE')
        .eq('por_importe', true)
        .is('pedido_id', null)
        .limit(1);
      if (error) throw error;
      return data[0] ?? null;
    },
  });
}

/** Emite la factura del pedido, a nombre del emisor elegido si hay varios. */
export function useEmitirFactura() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      pedidoId,
      clienteId,
      emisorId,
      cantidades,
      fecha,
      importe,
      otroPago,
      consumidorFinal,
      depositoId,
      comprobanteId,
    }: {
      pedidoId?: string;
      /** Sin pedido: un pago a la cuenta del cliente (D-pago-sin-pedido-1). */
      clienteId?: string;
      emisorId?: string | null;
      /** Solo pedidos de venta: producto_id → cantidad a facturar. */
      cantidades?: Record<string, number>;
      /** AAAA-MM-DD. La base la acepta hasta 5 días atrás. */
      fecha?: string;
      /** Lo que pagó el cliente, si la empresa factura por concepto. */
      importe?: number;
      /** Confirmado: es otro pago, por el mismo importe que uno ya facturado. */
      otroPago?: boolean;
      /** Pagó en el momento: no mueve su cuenta (D-consumidor-final-1). */
      consumidorFinal?: boolean;
      /** De dónde sale: va impreso. El stock lo baja la X. */
      depositoId?: string | null;
      /** El comprobante con que pagó: queda anotado qué factura se hizo. */
      comprobanteId?: string;
    }) => {
      const r = await emitir({
        ...(pedidoId ? { pedido_id: pedidoId } : { cliente_id: clienteId }),
        ...(emisorId && { emisor_id: emisorId }),
        ...(cantidades && { cantidades }),
        ...(fecha && { fecha }),
        ...(importe && { importe }),
        ...(otroPago && { otro_pago: true }),
        ...(consumidorFinal && { consumidor_final: true }),
        ...(depositoId && { deposito_id: depositoId }),
      });
      if (comprobanteId && r.estado === 'AUTORIZADA')
        await anotarEnComprobante(comprobanteId, r.factura_id);
      return r;
    },
    onSuccess: (r) => {
      if (r.estado === 'AUTORIZADA')
        avisarExito(`Factura ${r.tipo} autorizada. CAE ${r.cae}.`);
    },
    // También si la llamada falla: ARCA pudo haber respondido y la factura quedar registrada.
    onSettled: () => refrescarTrasEmitir(qc),
    onError: avisarError,
  });
}

export interface DatosNotaExterna {
  emisor_id: string;
  cliente_id: string;
  tipo: 'A' | 'B' | 'C';
  punto_venta: number;
  numero: number;
  fecha: string;
  importe: number;
}

/**
 * Nota de crédito sobre una factura de Holistor, o reintento de la que quedó en
 * curso. La función verifica la original en ARCA antes de emitir.
 */
export function useEmitirNotaExterna() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      v: { datos: DatosNotaExterna; motivo: string } | { reintentar: string },
    ) =>
      emitir(
        'datos' in v
          ? { nota_credito_externa: v.datos, motivo: v.motivo }
          : { reintentar: v.reintentar },
      ),
    onSuccess: (r) => {
      if (r.estado === 'AUTORIZADA')
        avisarExito(`Nota de crédito ${r.tipo} autorizada. CAE ${r.cae}.`);
    },
    onSettled: () => refrescarTrasEmitir(qc),
    onError: avisarError,
  });
}

/** Anula entera una factura autorizada con su nota de crédito (RN-56). */
export function useEmitirNotaCredito() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ facturaId, motivo }: { facturaId: string; motivo: string }) =>
      emitir({ nota_credito_de: facturaId, motivo }),
    onSuccess: (r) => {
      if (r.estado === 'AUTORIZADA')
        avisarExito(`Nota de crédito ${r.tipo} autorizada. CAE ${r.cae}.`);
    },
    onSettled: () => refrescarTrasEmitir(qc),
    onError: avisarError,
  });
}
