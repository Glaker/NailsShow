/**
 * Especificaciones (20260930100000), equipos y órdenes de producción con su
 * registro de lote (20260930110000).
 *
 * Tipado desde los tipos generados (CLAUDE.md §6).
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Database } from './database.types';
import { avisarError, avisarExito, invalidarStock } from './consultas';
import type { SupabaseClient } from '@supabase/supabase-js';
import { comercial, gmp } from './supabase';

type TablasGmp = Database['gmp']['Tables'];
type Enums = Database['gmp']['Enums'];
type Json = Database['gmp']['Tables']['op_etapas']['Row']['datos'];

/* ---------------------------- Especificaciones --------------------------- */

export type EstadoDocumento = Enums['estado_documento_enum'];
export type GrupoParametro = Enums['grupo_parametro_enum'];
export type TipoCriterio = Enums['tipo_criterio_enum'];

/** `tipo_producto` es text en la base, con un CHECK que fija estos tres valores. */
export type Especificacion = Omit<
  TablasGmp['especificaciones']['Row'],
  'tipo_producto'
> & {
  tipo_producto: 'SEMIELABORADO' | 'GRANEL' | 'TERMINADO';
};

export type EspecFormula = TablasGmp['espec_formula']['Row'];

export type EspecParametro = TablasGmp['espec_parametros']['Row'];

export const TEXTO_GRUPO: Record<GrupoParametro, string> = {
  FISICOQUIMICO: 'Fisicoquímicas',
  FUNCIONAL: 'Funcionales',
  ORGANOLEPTICO: 'Organolépticas',
  MICROBIOLOGICO: 'Microbiológicas',
};

/** «0,9100 – 0,9200 g/ml», «≥ 95 %», el texto o la norma. */
export function textoCriterio(p: EspecParametro): string {
  const u = p.unidad ? ` ${p.unidad}` : '';
  // Coma decimal, como se escribe en castellano.
  const c = (v: number | null) => String(v ?? '').replace('.', ',');
  switch (p.tipo_criterio) {
    case 'RANGO':
      return `${c(p.valor_min)} – ${c(p.valor_max)}${u}`;
    case 'MINIMO':
      return `≥ ${c(p.valor_min)}${u}`;
    case 'MAXIMO':
      return `≤ ${c(p.valor_max)}${u}`;
    case 'REFERENCIA_EXTERNA':
      return p.referencia_norma ?? '';
    case 'BINARIO':
      return 'Cumple / no cumple';
    default:
      return p.valor_texto ?? '';
  }
}

/** Motor de evaluación (§7.3), espejo de gmp.cumple_parametro. */
export function cumpleNumerico(p: EspecParametro, valor: number): boolean | null {
  if (p.tipo_criterio === 'RANGO') return valor >= p.valor_min! && valor <= p.valor_max!;
  if (p.tipo_criterio === 'MINIMO') return valor >= p.valor_min!;
  if (p.tipo_criterio === 'MAXIMO') return valor <= p.valor_max!;
  return null;
}

export const esNumerico = (t: TipoCriterio) =>
  t === 'RANGO' || t === 'MINIMO' || t === 'MAXIMO';

export function useEspecificaciones() {
  return useQuery({
    queryKey: ['especificaciones'],
    queryFn: async () => {
      const { data, error } = await gmp()
        .from('especificaciones')
        .select('*')
        .order('codigo_poe', { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useEspecificacionCompleta(id: string | null | undefined) {
  return useQuery({
    queryKey: ['especificacion', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const [e, f, p] = await Promise.all([
        gmp().from('especificaciones').select('*').eq('id', id!).single(),
        gmp()
          .from('espec_formula')
          .select('*')
          .eq('especificacion_id', id!)
          .order('orden'),
        gmp()
          .from('espec_parametros')
          .select('*')
          .eq('especificacion_id', id!)
          .order('orden'),
      ]);
      if (e.error) throw e.error;
      return {
        especificacion: e.data as Especificacion,
        formula: (f.data ?? []).filter((x) => !x.quitado),
        parametros: (p.data ?? []).filter((x) => !x.quitado),
      };
    },
  });
}

function useInvalidarEspec() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['especificaciones'] });
    void qc.invalidateQueries({ queryKey: ['especificacion'] });
  };
}

export function useGuardarEspecificacion() {
  const inv = useInvalidarEspec();
  return useMutation({
    mutationFn: async (e: Partial<Especificacion> & { id?: string }) => {
      if (e.id) {
        const { id, ...cambios } = e;
        const { error } = await gmp()
          .from('especificaciones')
          .update(cambios)
          .eq('id', id);
        if (error) throw error;
        return id;
      }
      const { data, error } = await gmp()
        .from('especificaciones')
        // La base valida los obligatorios (NOT NULL); acá el tipo es parcial.
        .insert(e as TablasGmp['especificaciones']['Insert'])
        .select('id')
        .single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: () => {
      inv();
      avisarExito('Especificación guardada.');
    },
    onError: avisarError,
  });
}

export function useGuardarRenglonEspec() {
  const inv = useInvalidarEspec();
  return useMutation({
    mutationFn: async (r: {
      tabla: 'espec_formula' | 'espec_parametros';
      id?: string;
      fila: Record<string, unknown>;
    }) => {
      // La base valida los obligatorios; acá `fila` llega sin tipo de tabla.
      const { error } =
        r.tabla === 'espec_formula'
          ? await (() => {
              const t = gmp().from('espec_formula');
              const f = r.fila as TablasGmp['espec_formula']['Insert'];
              return r.id ? t.update(f).eq('id', r.id) : t.insert(f);
            })()
          : await (() => {
              const t = gmp().from('espec_parametros');
              const f = r.fila as TablasGmp['espec_parametros']['Insert'];
              return r.id ? t.update(f).eq('id', r.id) : t.insert(f);
            })();
      if (error) throw error;
    },
    onSuccess: inv,
    onError: avisarError,
  });
}

export function useAprobarEspecificacion() {
  const inv = useInvalidarEspec();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await gmp().rpc('aprobar_especificacion', { p_id: id });
      if (error) throw error;
    },
    onSuccess: () => {
      inv();
      avisarExito('Especificación aprobada: rige desde hoy.');
    },
    onError: avisarError,
  });
}

export function useNuevaVersionEspecificacion() {
  const inv = useInvalidarEspec();
  return useMutation({
    mutationFn: async (v: { id: string; motivo: string }) => {
      const { data, error } = await gmp().rpc('nueva_version_especificacion', {
        p_id: v.id,
        p_motivo: v.motivo,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      inv();
      avisarExito('Nueva versión en borrador.');
    },
    onError: avisarError,
  });
}

/* --------------------------------- Equipos -------------------------------- */

export type Equipo = TablasGmp['equipos']['Row'];

export function useEquipos() {
  return useQuery({
    queryKey: ['equipos'],
    queryFn: async () => {
      const { data, error } = await gmp().from('equipos').select('*').order('codigo');
      if (error) throw error;
      return (data ?? []).filter((e) => e.activo);
    },
  });
}

export function useCrearEquipo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (e: { codigo: string; nombre: string; tipo: string }) => {
      const { error } = await gmp().from('equipos').insert(e);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['equipos'] });
      avisarExito('Equipo dado de alta.');
    },
    onError: avisarError,
  });
}

/* --------------------------- Órdenes de producción ------------------------ */

export type EstadoOrden = Enums['estado_orden_enum'];
export type EtapaOrden = Enums['etapa_orden_enum'];

export const ETAPAS: { etapa: EtapaOrden; titulo: string; calidad?: boolean }[] = [
  { etapa: 'PESADA', titulo: 'Pesada de materias primas' },
  { etapa: 'ELABORACION', titulo: 'Elaboración del producto a granel' },
  { etapa: 'MUESTREO_GRANEL', titulo: 'Muestreo de producto a granel' },
  {
    etapa: 'CC_GRANEL',
    titulo: 'Control de calidad de producto a granel',
    calidad: true,
  },
  { etapa: 'FRACCIONAMIENTO', titulo: 'Fraccionamiento de producto a granel' },
  { etapa: 'MUESTREO_PT', titulo: 'Muestreo de producto terminado' },
  { etapa: 'CC_PT', titulo: 'Control de calidad de producto terminado', calidad: true },
  { etapa: 'CONTRAMUESTRA', titulo: 'Archivo de contramuestra' },
  {
    etapa: 'REVISION',
    titulo: 'Revisión de documentación del lote (batch record)',
    calidad: true,
  },
];

export type OrdenProduccion = TablasGmp['ordenes_produccion']['Row'];

/** Datos de una etapa: la forma la fija la pantalla de cada etapa. */
export type DatosEtapa = Record<string, unknown>;

/** `datos` es jsonb en la base; acá, siempre un objeto. */
/** Rectificación de una etapa controlada (D-rectificar-etapa-1). */
export interface RectificacionEtapa {
  id: string;
  etapa_id: string;
  motivo: string;
  rectifico_por: string;
  rectifico_en: string;
  datos: DatosEtapa;
  observaciones: string | null;
  datos_anteriores: DatosEtapa;
}

/**
 * `datos` es jsonb en la base; acá, siempre un objeto. Si la etapa se
 * rectificó, `datos` y `observaciones` son los vigentes (la última
 * rectificación) y `rectificaciones` guarda la historia.
 */
export type EtapaRegistrada = Omit<TablasGmp['op_etapas']['Row'], 'datos'> & {
  datos: DatosEtapa;
  rectificaciones?: RectificacionEtapa[];
};

export function useOrdenes() {
  return useQuery({
    queryKey: ['ordenes'],
    queryFn: async () => {
      const { data, error } = await gmp()
        .from('ordenes_produccion')
        .select('*')
        .order('abierta_en', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useOrden(id: string | undefined) {
  return useQuery({
    queryKey: ['orden', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const [o, e] = await Promise.all([
        gmp().from('ordenes_produccion').select('*').eq('id', id!).single(),
        gmp().from('op_etapas').select('*').eq('orden_id', id!),
      ]);
      if (o.error) throw o.error;
      if (e.error) throw e.error;
      const etapas = (e.data ?? []) as EtapaRegistrada[];
      // Sin tipos hasta regenerar database.types.ts con 20261120121700.
      const r = (await gmpST()
        .from('op_etapas_rectificaciones')
        .select(
          'id, etapa_id, motivo, rectifico_por, rectifico_en, datos, observaciones, datos_anteriores',
        )
        .in(
          'etapa_id',
          etapas.map((x) => x.id),
        )
        .order('orden')) as { data: RectificacionEtapa[] | null; error: Error | null };
      if (r.error) throw r.error;
      return {
        orden: o.data,
        etapas: etapas.map((x) => {
          const rect = (r.data ?? []).filter((y) => y.etapa_id === x.id);
          const ultima = rect.at(-1);
          return ultima
            ? {
                ...x,
                datos: ultima.datos,
                observaciones: ultima.observaciones,
                rectificaciones: rect,
              }
            : x;
        }),
      };
    },
  });
}

function useInvalidarOrden() {
  const qc = useQueryClient();
  return (id?: string) => {
    void qc.invalidateQueries({ queryKey: ['ordenes'] });
    if (id) void qc.invalidateQueries({ queryKey: ['orden', id] });
    void qc.invalidateQueries({ queryKey: ['ordenes-de-pedido'] });
  };
}

/** Producto terminado: lo que cambia al terminar, liberar o anular una orden. */
function invalidarStockPt(qc: ReturnType<typeof useQueryClient>) {
  for (const k of [
    'stock-pt-lotes',
    'stock-punto-venta',
    'movimientos-pt',
    'disponible-pt',
    'disponible-calle5',
  ])
    void qc.invalidateQueries({ queryKey: [k] });
}

/**
 * Órdenes abiertas con las etapas ya registradas: de acá salen las tareas de
 * planta (la clave cuelga de 'ordenes' para refrescarse al guardar una etapa).
 */
export function useOrdenesAbiertasConEtapas() {
  return useQuery({
    queryKey: ['ordenes', 'abiertas-con-etapas'],
    queryFn: async () => {
      const { data, error } = await gmp()
        .from('ordenes_produccion')
        .select('*, op_etapas(etapa)')
        .eq('estado', 'ABIERTA')
        .order('jornada');
      if (error) throw error;
      return data ?? [];
    },
  });
}

/**
 * Órdenes abiertas con todas las etapas registradas y controladas: la DT ya
 * las puede liberar mientras se sigue envasando (D-liberar-antes-1). Que el
 * granel y el producto terminado estén aprobados lo valida la base al liberar.
 */
export function useOrdenesAbiertasParaLiberar() {
  return useQuery({
    queryKey: ['ordenes', 'abiertas-para-liberar'],
    queryFn: async () => {
      const { data, error } = await gmp()
        .from('ordenes_produccion')
        .select('*, op_etapas(etapa, controlo_por)')
        .eq('estado', 'ABIERTA')
        .order('jornada');
      if (error) throw error;
      return (data ?? []).filter(
        (o) =>
          new Set(o.op_etapas.filter((e) => e.controlo_por).map((e) => e.etapa)).size ===
          ETAPAS.length,
      );
    },
  });
}

/**
 * Vencimiento como lo escribe planta: «MM/AA» (D-orden-producto-1). Por
 * defecto, la fecha de elaboración más dos años.
 */
export const vencimientoPorDefecto = (jornada: Date) => {
  const d = new Date(jornada.getFullYear() + 2, jornada.getMonth(), 1);
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(2)}`;
};

/** «MM/AA» → último día de ese mes (AAAA-MM-DD), o null si no es válido. */
export const vencimientoISO = (texto: string): string | null => {
  const m = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(texto.trim());
  if (!m) return null;
  const mes = Number(m[1]);
  const anio = 2000 + Number(m[2]);
  const ultimo = new Date(anio, mes, 0).getDate();
  return `${anio}-${String(mes).padStart(2, '0')}-${String(ultimo).padStart(2, '0')}`;
};

/**
 * Producto que no trae fórmula: se envasa un granel comprado
 * (D-orden-producto-1). Se arma una fórmula en borrador con ese granel al
 * 100 %, así la pesada registra qué lote de granel se usó. Sin granel (una
 * toalla: la toalla y la estampa, 2026-12-11) la fórmula «Armado» va sin
 * componentes y la orden se arma solo con sus materiales.
 */
/** La fórmula sin componentes de un producto que no lleva granel. */
export const VERSION_ARMADO = 'Armado';

export function useCrearFormulaEnvasado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { productoId: string; granelId: string | null }) => {
      const { data, error } = await gmp()
        .from('formulas_fabricacion')
        .insert({
          producto_id: a.productoId,
          version: a.granelId ? 'Envasado' : VERSION_ARMADO,
          estado: 'BORRADOR',
        })
        .select('id')
        .single();
      if (error) throw error;
      if (!a.granelId) return data.id;
      const { error: e2 } = await gmp().from('formula_componentes').insert({
        formula_id: data.id,
        orden: 1,
        insumo_id: a.granelId,
        porcentaje_pp: 100,
        etapa: 'Envasado del granel',
      });
      if (e2) throw e2;
      return data.id;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['formulas-fabricacion'] }),
    onError: avisarError,
  });
}

/** DT completa la especificación de una orden que se abrió sin ella. */
export function useAsignarEspecificacionOrden() {
  const inv = useInvalidarOrden();
  return useMutation({
    mutationFn: async (a: { ordenId: string; especificacionId: string }) => {
      const { error } = await (gmp() as unknown as SupabaseClient).rpc(
        'asignar_especificacion_orden',
        { p_orden_id: a.ordenId, p_especificacion_id: a.especificacionId },
      );
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      // También el detalle de la orden: si no, sigue mostrando «sin especificación».
      inv(v.ordenId);
      avisarExito('Especificación asignada.');
    },
    onError: avisarError,
  });
}

/**
 * Lotes del granel que puede usar una orden (pedido del 2026-12-10: qué
 * bidón de monómero va a cada presentación). Los de los insumos de la fórmula,
 * o del granel elegido si la fórmula se arma al abrir; con su saldo.
 */
export function useLotesGranel(
  formulaId: string | null | undefined,
  granelId?: string | null,
) {
  return useQuery({
    queryKey: ['lotes-granel', formulaId ?? null, granelId ?? null],
    enabled: !!formulaId || !!granelId,
    queryFn: async () => {
      let insumos = granelId ? [granelId] : [];
      if (formulaId) {
        const { data, error } = await gmp()
          .from('formula_componentes')
          .select('insumo_id')
          .eq('formula_id', formulaId)
          .not('insumo_id', 'is', null);
        if (error) throw error;
        insumos = data.map((c) => c.insumo_id);
      }
      if (insumos.length === 0) return [];
      const { data: lotes, error } = await gmp()
        .from('lotes_insumo')
        .select(
          'id, numero_registro_interno, lote_proveedor, estado, unidad, insumos_catalogo(codigo_interno, nombre)',
        )
        .in('insumo_id', insumos)
        .is('tercero_id', null)
        .order('creado_en', { ascending: false });
      if (error) throw error;
      const { data: saldos, error: e2 } = await comercial()
        .from('v_saldos_stock')
        .select('lote_insumo_id, saldo')
        .in(
          'lote_insumo_id',
          lotes.map((l) => l.id),
        );
      if (e2) throw e2;
      // null: el lote todavía no se cargó a stock (recepción pendiente).
      const saldo = (id: string) => {
        const de = saldos.filter((x) => x.lote_insumo_id === id);
        return de.length ? de.reduce((a, x) => a + Number(x.saldo ?? 0), 0) : null;
      };
      return lotes.map((l) => ({ ...l, saldo: saldo(l.id) }));
    },
  });
}

/** Asocia (o quita) el lote del granel mientras la orden no descontó la materia prima. */
export function useAsociarLoteOrden() {
  const inv = useInvalidarOrden();
  return useMutation({
    mutationFn: async (a: { ordenId: string; loteId: string | null }) => {
      const { error } = await (comercial() as unknown as SupabaseClient).rpc(
        'asociar_lote_orden',
        {
          p_orden_id: a.ordenId,
          p_lote_id: a.loteId,
        },
      );
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      inv(v.ordenId);
      avisarExito(
        v.loteId ? 'Lote del granel asociado.' : 'Se quitó el lote del granel.',
      );
    },
    onError: avisarError,
  });
}

export function useAbrirOrden() {
  const inv = useInvalidarOrden();
  return useMutation({
    mutationFn: async (o: {
      formula_id: string;
      producto_id: string;
      jornada: string;
      partida: number;
      presentacion: number;
      presentacion_texto: string | null;
      cantidad_teorica: number;
      unidad: string;
      vencimiento: string | null;
      especificacion_id: string | null;
      pedidoId: string | null;
      /** D-tandas-1: las que se espera envasar, para mostrar lo pendiente. */
      unidades_previstas?: number | null;
      /** Lote del granel (opcional, 2026-12-10). */
      lote_insumo_id?: string | null;
      /** Sin granel (2026-12-11): las etapas del granel quedan «no aplica». */
      sin_granel?: boolean;
    }) => {
      const {
        pedidoId,
        sin_granel,
        vencimiento,
        especificacion_id,
        unidades_previstas,
        lote_insumo_id,
        ...fila
      } = o;
      const { data, error } = await gmp()
        .from('ordenes_produccion')
        // numero, numero_lote y vencimiento_texto los asigna un trigger de la base.
        .insert({
          ...fila,
          ...(vencimiento ? { vencimiento } : {}),
          ...(especificacion_id ? { especificacion_id } : {}),
          ...(unidades_previstas ? { unidades_previstas } : {}),
          ...(lote_insumo_id ? { lote_insumo_id } : {}),
        } as TablasGmp['ordenes_produccion']['Insert'])
        .select('id, numero')
        .single();
      if (error) throw error;
      if (sin_granel) {
        const { error: e3 } = await (gmp() as unknown as SupabaseClient).rpc(
          'marcar_orden_sin_granel',
          { p_orden_id: data.id },
        );
        if (e3) throw e3;
      }
      if (pedidoId) {
        const { error: e2 } = await comercial().from('pedido_ordenes').insert({
          pedido_id: pedidoId,
          orden_id: data.id,
        });
        if (e2) throw e2;
      }
      return data;
    },
    onSuccess: (d) => {
      inv(d.id);
      avisarExito(`Orden ${d.numero} abierta.`);
    },
    onError: avisarError,
  });
}

/** Registrar («Realizó») o corregir una etapa antes del control. */
export function useGuardarEtapa() {
  const inv = useInvalidarOrden();
  return useMutation({
    mutationFn: async (e: {
      ordenId: string;
      etapa: EtapaOrden;
      id?: string;
      datos: DatosEtapa;
      observaciones: string | null;
    }) => {
      const t = gmp().from('op_etapas');
      const { error } = e.id
        ? await t
            .update({ datos: e.datos as Json, observaciones: e.observaciones })
            .eq('id', e.id)
        : await t.insert({
            orden_id: e.ordenId,
            etapa: e.etapa,
            datos: e.datos as Json,
            observaciones: e.observaciones,
          });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      inv(v.ordenId);
      avisarExito('Etapa registrada.');
    },
    onError: avisarError,
  });
}

/**
 * Rectificar una etapa ya controlada (D-rectificar-etapa-1): un registro
 * nuevo con motivo; el original no se toca (gmp.rectificar_etapa).
 */
export function useRectificarEtapa() {
  const inv = useInvalidarOrden();
  return useMutation({
    mutationFn: async (e: {
      etapaId: string;
      ordenId: string;
      datos: DatosEtapa;
      observaciones: string | null;
      motivo: string;
    }) => {
      const { error } = await gmpST().rpc('rectificar_etapa', {
        p_etapa_id: e.etapaId,
        p_datos: e.datos,
        p_observaciones: e.observaciones,
        p_motivo: e.motivo,
      });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      inv(v.ordenId);
      avisarExito('Etapa rectificada: queda registrado el cambio y el motivo.');
    },
    onError: avisarError,
  });
}

/** «Controló»: cierra la etapa. La base pone quién y cuándo. */
export function useControlarEtapa() {
  const inv = useInvalidarOrden();
  return useMutation({
    mutationFn: async (e: { id: string; ordenId: string; usuarioId: string }) => {
      const { data, error } = await gmp()
        .from('op_etapas')
        .update({ controlo_por: e.usuarioId, controlo_en: new Date().toISOString() })
        .eq('id', e.id)
        .select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('No se pudo controlar la etapa.');
    },
    onSuccess: (_d, v) => {
      inv(v.ordenId);
      avisarExito('Etapa controlada: queda cerrada.');
    },
    onError: avisarError,
  });
}

export function useLiberarOrden() {
  const inv = useInvalidarOrden();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (l: { id: string; aprobado: boolean; motivo: string | null }) => {
      const { error } = await gmp().rpc('liberar_orden', {
        p_id: l.id,
        p_aprobado: l.aprobado,
        ...(l.motivo === null ? {} : { p_motivo: l.motivo }),
      });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      inv(v.id);
      // Liberar o rechazar cambia lo que se puede vender del lote.
      invalidarStockPt(qc);
      avisarExito(v.aprobado ? 'Lote liberado: ya se puede vender.' : 'Lote rechazado.');
    },
    onError: avisarError,
  });
}

export function useAnularOrden() {
  const inv = useInvalidarOrden();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { id: string; motivo: string }) => {
      const { error } = await gmp().rpc('anular_orden', {
        p_id: a.id,
        p_motivo: a.motivo,
      });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      inv(v.id);
      invalidarStock(qc);
      invalidarStockPt(qc);
      avisarExito('Orden anulada.');
    },
    onError: avisarError,
  });
}

export function useFaltantesLiberacion(id: string | undefined, habilitado: boolean) {
  return useQuery({
    queryKey: ['orden', id, 'faltantes'],
    enabled: Boolean(id) && habilitado,
    queryFn: async () => {
      const { data, error } = await gmp().rpc('faltantes_liberacion', { p_id: id! });
      if (error) throw error;
      return data;
    },
  });
}

/** Renglones de pesada teóricos: gmp.calcular_lote con la masa de la orden. */
export function usePesadaTeorica(
  formulaId: string | undefined,
  cantidad: number | undefined,
  unidad = 'kg',
) {
  return useQuery({
    queryKey: ['pesada-teorica', formulaId, cantidad, unidad],
    enabled: Boolean(formulaId) && Boolean(cantidad),
    queryFn: async () => {
      // En litros, la base pasa a masa con la densidad de la fórmula.
      const { data, error } = await gmp().rpc('calcular_lote', {
        p_formula_id: formulaId!,
        ...(unidad === 'L' ? { p_volumen_l: cantidad! } : { p_masa_kg: cantidad! }),
      });
      if (error) throw error;
      return data;
    },
  });
}

export function useOrdenesDePedido(pedidoId: string | undefined) {
  return useQuery({
    queryKey: ['ordenes-de-pedido', pedidoId],
    enabled: Boolean(pedidoId),
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('pedido_ordenes')
        .select('orden_id')
        .eq('pedido_id', pedidoId!);
      if (error) return [];
      return (data ?? []).map((r) => r.orden_id);
    },
  });
}

/** Una fila de comercial.v_trazabilidad_orden (§8.4). */
export type FilaTrazabilidad =
  Database['comercial']['Views']['v_trazabilidad_orden']['Row'];

export function useTrazabilidadOrden(ordenId: string | undefined) {
  return useQuery({
    queryKey: ['orden', ordenId, 'trazabilidad'],
    enabled: Boolean(ordenId),
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('v_trazabilidad_orden')
        .select('*')
        .eq('orden_id', ordenId!)
        .order('momento', { ascending: true });
      // Es parte del batch record: un error no puede verse como «sin registros».
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Una fila de lo envasado en el día (gmp.orden_tandas, D-tandas-1). */
export interface TandaFila {
  numero: number;
  fecha: string;
  producto_id: string;
  unidades: number;
  observaciones: string | null;
  registrada_por: string;
}

/* orden_tandas entra en los tipos cuando se regeneren con 20261028140000. */
const gmpST = () => gmp() as unknown as SupabaseClient;

export function useTandasOrden(ordenId: string | undefined) {
  return useQuery({
    queryKey: ['orden', ordenId, 'tandas'],
    enabled: Boolean(ordenId),
    queryFn: async () => {
      const { data, error } = await gmpST()
        .from('orden_tandas')
        .select('numero, fecha, producto_id, unidades, observaciones, registrada_por')
        .eq('orden_id', ordenId!)
        .order('numero');
      if (error) throw error;
      const filas: TandaFila[] = data ?? [];
      return filas;
    },
  });
}

/** Lo que salió hoy; con `finaliza`, también termina la orden. */
export function useRegistrarTanda() {
  const inv = useInvalidarOrden();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (t: {
      ordenId: string;
      fecha: string;
      reparto: { producto_id: string; unidades: number }[];
      observaciones: string | null;
      finaliza: boolean;
      cantidadObtenida: number | null;
    }) => {
      const { error } = await (comercial() as unknown as SupabaseClient).rpc(
        'registrar_tanda',
        {
          p_orden_id: t.ordenId,
          p_fecha: t.fecha,
          p_reparto: t.reparto,
          p_observaciones: t.observaciones,
          p_finaliza: t.finaliza,
          p_cantidad_obtenida: t.cantidadObtenida,
        },
      );
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      inv(v.ordenId);
      // Entra producto terminado y salen insumos del día.
      invalidarStock(qc);
      invalidarStockPt(qc);
      avisarExito(
        v.finaliza
          ? 'Orden terminada: lo envasado está en la fábrica, retenido hasta que la DT libere.'
          : 'Cargado: entró a la fábrica (retenido) y se descontaron los insumos del día.',
      );
    },
    onError: avisarError,
  });
}

/** Lo envasado hasta ahora y lo que falta, si se cargaron las previstas. */
export function totalesTandas(tandas: TandaFila[], previstas: number | null) {
  const hechas = tandas.reduce((a, t) => a + Number(t.unidades), 0);
  return {
    hechas,
    pendientes: previstas === null ? null : Math.max(previstas - hechas, 0),
  };
}

/** Lo que necesita, hay y falta de un insumo para cargar una tanda (20261102140000). */
export interface FaltanteTanda {
  insumo_id: string;
  codigo: string;
  insumo: string;
  unidad: string | null;
  necesita: number | null;
  disponible: number;
  sin_aprobar: number;
  falta: number;
  nota: string | null;
}

/**
 * Antes de cargar lo que salió: todo lo que falta, no solo el primero
 * (comercial.faltantes_tanda hace la cuenta de registrar_tanda sin escribir).
 * Sin tipos hasta regenerar database.types.ts con la migración aplicada.
 */
export function useFaltantesTanda(
  ordenId: string,
  reparto: { producto_id: string; unidades: number }[],
) {
  return useQuery({
    queryKey: ['orden', ordenId, 'faltantes-tanda', reparto],
    enabled: reparto.length > 0,
    placeholderData: (previo) => previo,
    queryFn: async () => {
      const r = (await (comercial() as unknown as SupabaseClient).rpc('faltantes_tanda', {
        p_orden_id: ordenId,
        p_reparto: reparto,
      })) as { data: FaltanteTanda[] | null; error: Error | null };
      if (r.error) throw r.error;
      return (r.data ?? []).map((f) => ({
        ...f,
        necesita: f.necesita === null ? null : Number(f.necesita),
        disponible: Number(f.disponible),
        sin_aprobar: Number(f.sin_aprobar),
        falta: Number(f.falta),
      }));
    },
  });
}

/**
 * Última rectificación de la cantidad teórica de la orden (20261125120100), o
 * null. La orden no se edita: la que vale es esta.
 */
export function useTeoricaRectificada(ordenId: string | undefined) {
  return useQuery({
    queryKey: ['orden', ordenId, 'teorica-rectificada'],
    enabled: Boolean(ordenId),
    queryFn: async () => {
      const { data, error } = await gmpST()
        .from('ordenes_teorica_rectificaciones')
        .select('cantidad, cantidad_anterior, motivo, rectifico_en')
        .eq('orden_id', ordenId!)
        .order('orden', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      const fila: {
        cantidad: number;
        cantidad_anterior: number;
        motivo: string;
        rectifico_en: string;
      } | null = data;
      return fila;
    },
  });
}
