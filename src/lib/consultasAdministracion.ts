/**
 * Módulo de Administración (20260929120000/130000): tesorería, cuentas
 * corrientes de proveedores y clientes, pagos, cobros, solicitudes de pago,
 * IVA y reportes.
 *
 * Tipado desde los tipos generados (CLAUDE.md §6).
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';
import { avisarError, avisarExito } from './consultas';
import { fecha } from './formato';
import { comercial, supabase } from './supabase';
import { traerTodo } from './traerTodo';

type Vistas = Database['comercial']['Views'];
type Tablas = Database['comercial']['Tables'];

export const ROLES_ADMINISTRACION = ['ADMINISTRACION', 'GERENCIA'] as const;

export type MedioPago = Database['comercial']['Enums']['medio_pago_enum'];
export const MEDIOS_PAGO: { value: MedioPago; label: string }[] = [
  { value: 'TRANSFERENCIA', label: 'Transferencia' },
  { value: 'EFECTIVO', label: 'Efectivo' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'TARJETA', label: 'Tarjeta' },
  { value: 'OTRO', label: 'Otro' },
];

/** Cómo se cobró un recibo (D-tipo-de-cobro-1). */
export const TIPOS_COBRO = [
  { value: 'TRANSFERENCIA', label: 'Transferencia', detalle: 'También a Pago Fácil' },
  { value: 'DEPOSITO', label: 'Depósito', detalle: 'Efectivo, en el banco' },
  { value: 'EFECTIVO', label: 'Efectivo pesos', detalle: 'Pagó en mano' },
] as const satisfies { value: MedioPago; label: string; detalle: string }[];
export type TipoCobro = (typeof TIPOS_COBRO)[number]['value'];
export const nombreTipoCobro = (m: string | null) =>
  TIPOS_COBRO.find((t) => t.value === m)?.label;

export type TipoCuentaFondos = Database['comercial']['Enums']['tipo_cuenta_fondos_enum'];

export type SaldoFondos = Vistas['v_saldos_fondos']['Row'];

export type MovimientoFondos = Tablas['movimientos_fondos']['Row'];

export type SaldoProveedor = Vistas['v_saldos_proveedores']['Row'];

export type MovimientoCuentaCorrienteProveedor =
  Vistas['v_cuenta_corriente_proveedores']['Row'];
export type MovimientoCuentaCorrienteCliente =
  Vistas['v_cuenta_corriente_clientes']['Row'];
export type MovimientoCuentaCorriente =
  MovimientoCuentaCorrienteProveedor | MovimientoCuentaCorrienteCliente;

export type ComprobantePendiente = Vistas['v_comprobantes_proveedor_pendientes']['Row'];

export type SaldoCliente = Vistas['v_saldos_clientes']['Row'];

export type FacturaPendiente = Vistas['v_facturas_pendientes_cobro']['Row'];

export type EstadoSolicitud =
  Database['comercial']['Enums']['estado_solicitud_pago_enum'];

export type SolicitudPago = Tablas['solicitudes_pago']['Row'];

export type IvaMensual = Vistas['v_iva_mensual']['Row'];

export type CashFlowReal = Vistas['v_cash_flow_real']['Row'];

export type CashFlowProyectado = Vistas['v_cash_flow_proyectado']['Row'];

export type VentaMensual = Vistas['v_ventas_mensuales']['Row'];

export type ResultadoMensual = Vistas['v_resultado_mensual']['Row'];

export type CompraTrazada = Vistas['v_compras_trazadas']['Row'];

/** Pesos argentinos, sin centavos si son cero. */
export const pesos = (v: number | string | null | undefined) =>
  `$ ${Number(v ?? 0).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/** «2026-09-01» → «septiembre 2026». */
export const mes = (periodo: string) =>
  new Date(`${periodo.slice(0, 10)}T12:00:00`).toLocaleDateString('es-AR', {
    month: 'long',
    year: 'numeric',
  });

function lista<T>(
  clave: unknown[],
  consulta: () => PromiseLike<{ data: T[] | null; error: Error | null }>,
) {
  return {
    queryKey: clave,
    queryFn: async () => {
      const { data, error } = await consulta();
      if (error) throw error;
      return data ?? [];
    },
  };
}

const CLAVES = [
  'saldos-fondos',
  'movimientos-fondos',
  'saldos-proveedores',
  'cc-proveedor',
  'comprobantes-pendientes',
  'saldos-clientes',
  'cc-cliente',
  'facturas-pendientes',
  'saldos-iniciales',
  'solicitudes-pago',
  'iva-mensual',
  'cash-flow',
  'comprobantes-proveedor',
  'compras-trazadas',
  'ventas-mensuales',
  'resultado-mensual',
  'flujo-diario',
  'flujo-dia',
  'volumenes',
];

/** Todo lo que se calcula con pagos, cobros, comprobantes y movimientos de fondos. */
export function invalidarAdministracion(qc: ReturnType<typeof useQueryClient>) {
  for (const k of CLAVES) void qc.invalidateQueries({ queryKey: [k] });
}

const invalidar = invalidarAdministracion;

function useMutacion<V>(
  fn: (v: V) => Promise<unknown>,
  exito: string | ((v: V) => string),
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: V) => {
      await fn(v);
    },
    onSuccess: (_d, v) => {
      invalidar(qc);
      avisarExito(typeof exito === 'string' ? exito : exito(v));
    },
    onError: avisarError,
  });
}

async function avisarSiFalla(pendiente: PromiseLike<{ error: Error | null }>) {
  const { error } = await pendiente;
  if (error) throw error;
}

/* ------------------------------ Tesorería ------------------------------- */

export const useSaldosFondos = () =>
  useQuery(
    lista(['saldos-fondos'], () =>
      comercial()
        .from('v_saldos_fondos')
        .select('*')
        .order('nombre', { ascending: true }),
    ),
  );

export function useMovimientosFondos(cuentaId: string | null) {
  return useQuery({
    queryKey: ['movimientos-fondos', cuentaId],
    enabled: Boolean(cuentaId),
    queryFn: async () => {
      // Una caja con años de movimientos pasa las 1000 filas de PostgREST.
      return traerTodo((d, h) =>
        comercial()
          .from('movimientos_fondos')
          .select('*')
          .eq('cuenta_id', cuentaId!)
          .order('fecha', { ascending: false })
          .order('orden', { ascending: false })
          .range(d, h),
      );
    },
  });
}

export const useCrearCuentaFondos = () =>
  useMutacion(
    (c: {
      nombre: string;
      tipo: TipoCuentaFondos;
      banco: string | null;
      numero: string | null;
      de_tercero: boolean;
      titular: string | null;
      emisor_cuit: string | null;
    }) => avisarSiFalla(comercial().from('cuentas_fondos').insert(c)),
    'Cuenta creada.',
  );

export const useRegistrarMovimientoFondos = () =>
  useMutacion(
    (m: {
      cuenta_id: string;
      tipo: 'INGRESO' | 'EGRESO' | 'AJUSTE';
      importe: number;
      concepto: string;
      comprobante: string | null;
      contraparte: string | null;
      fecha: string | null;
    }) =>
      avisarSiFalla(
        comercial()
          .from('movimientos_fondos')
          .insert({
            cuenta_id: m.cuenta_id,
            tipo: m.tipo,
            // El signo lo pone el tipo: acá nadie escribe negativos.
            importe:
              m.tipo === 'EGRESO'
                ? -Math.abs(m.importe)
                : m.tipo === 'INGRESO'
                  ? Math.abs(m.importe)
                  : m.importe,
            concepto: m.concepto,
            comprobante: m.comprobante,
            contraparte: m.contraparte,
            ...(m.fecha ? { fecha: m.fecha } : {}),
          }),
      ),
    'Movimiento registrado.',
  );

export const useTransferirFondos = () =>
  useMutacion(
    (t: { origen: string; destino: string; importe: number; concepto: string }) =>
      avisarSiFalla(
        comercial().rpc('transferir_fondos', {
          p_origen: t.origen,
          p_destino: t.destino,
          p_importe: t.importe,
          p_concepto: t.concepto,
        }),
      ),
    'Transferencia registrada.',
  );

/** #37: editar una caja o cuenta (nombre, banco, número, titular, activa). El tipo no cambia. */
export const useEditarCuentaFondos = () =>
  useMutacion(
    (c: {
      id: string;
      nombre: string;
      banco: string | null;
      numero: string | null;
      titular: string | null;
      activo: boolean;
      emisor_cuit: string | null;
    }) =>
      avisarSiFalla(
        comercial()
          .from('cuentas_fondos')
          .update({
            nombre: c.nombre,
            banco: c.banco,
            numero: c.numero,
            titular: c.titular,
            activo: c.activo,
            emisor_cuit: c.emisor_cuit,
          })
          .eq('id', c.id),
      ),
    'Cuenta actualizada.',
  );

export const useAnularMovimientoFondos = () =>
  useMutacion(
    (a: { id: string; motivo: string }) =>
      avisarSiFalla(
        comercial().rpc('anular_movimiento_fondos', { p_id: a.id, p_motivo: a.motivo }),
      ),
    'Movimiento anulado.',
  );

/** B1 (20261001170000): una transferencia se anula entera, las dos patas en una transacción. */
export const useAnularTransferencia = () =>
  useMutacion(
    (a: { grupo: string; motivo: string }) =>
      avisarSiFalla(
        comercial().rpc('anular_transferencia', { p_grupo: a.grupo, p_motivo: a.motivo }),
      ),
    'Transferencia anulada: las dos cuentas vuelven a su saldo.',
  );

/** B4: anular un pago a proveedor (revierte su egreso; la deuda vuelve). */
export const useAnularPagoProveedor = () =>
  useMutacion(
    (a: { id: string; motivo: string }) =>
      avisarSiFalla(
        comercial().rpc('anular_pago_proveedor', { p_id: a.id, p_motivo: a.motivo }),
      ),
    'Pago anulado: se revirtió el egreso y volvió la deuda.',
  );

/** B4: anular un cobro (revierte su ingreso; la factura vuelve a pendiente). */
export const useAnularCobroCliente = () =>
  useMutacion(
    (a: { id: string; motivo: string }) =>
      avisarSiFalla(
        comercial().rpc('anular_cobro_cliente', { p_id: a.id, p_motivo: a.motivo }),
      ),
    'Cobro anulado: se revirtió el ingreso y la factura quedó pendiente.',
  );

/** B4: anular un comprobante de proveedor (B5: antes, sus pagos y notas de crédito). */
export const useAnularComprobante = () =>
  useMutacion(
    (a: { id: string; motivo: string }) =>
      avisarSiFalla(
        comercial().rpc('anular_comprobante_proveedor', {
          p_id: a.id,
          p_motivo: a.motivo,
        }),
      ),
    'Comprobante anulado. Cargá el correcto si corresponde.',
  );

/** Ajuste de la cuenta: el acreedor sube lo que le debemos, el deudor lo baja. */
export type TipoAjuste = 'ACREEDOR' | 'DEUDOR';

export const useRegistrarAjusteProveedor = () =>
  useMutacion(
    (
      a: Pick<
        Tablas['ajustes_proveedor']['Insert'],
        'proveedor_id' | 'empresa' | 'fecha' | 'importe' | 'motivo'
      > & {
        tipo: TipoAjuste;
        /** El pago (acreedor) o el comprobante (deudor) que corrige. */
        corrige: string | null;
      },
    ) => {
      const { corrige, ...fila } = a;
      return avisarSiFalla(
        comercial()
          .from('ajustes_proveedor')
          .insert({
            ...fila,
            [a.tipo === 'ACREEDOR' ? 'pago_id' : 'comprobante_id']: corrige,
          }),
      );
    },
    'Ajuste cargado.',
  );

export const useAnularAjusteProveedor = () =>
  useMutacion(
    (a: { id: string; motivo: string }) =>
      avisarSiFalla(
        comercial().rpc('anular_ajuste_proveedor', { p_id: a.id, p_motivo: a.motivo }),
      ),
    'Ajuste anulado: el saldo volvió a como estaba.',
  );

export const useConciliarFondos = () =>
  useMutacion(
    (c: {
      cuenta_id: string;
      fecha: string;
      saldo_real: number;
      observacion: string | null;
    }) =>
      // saldo_sistema lo pone la base (trigger); el 0 solo cumple el NOT NULL.
      avisarSiFalla(
        comercial()
          .from('conciliaciones_fondos')
          .insert({ ...c, saldo_sistema: 0 }),
      ),
    'Conciliación registrada.',
  );

/* ------------------------- Proveedores y pagos -------------------------- */

/** Si una cuenta tiene algo pendiente en alguna empresa (sin netear una con otra). */
export const conSaldo = (porEmpresa: unknown) =>
  Object.values((porEmpresa ?? {}) as Record<string, number>).some(
    (n) => Math.round(Number(n) * 100) !== 0,
  );

export const useSaldosProveedores = () =>
  useQuery(
    lista(['saldos-proveedores'], () =>
      comercial()
        .from('v_saldos_proveedores')
        .select('*')
        .order('saldo', { ascending: false }),
    ),
  );

export function useCuentaCorrienteProveedor(proveedorId: string | null) {
  return useQuery({
    queryKey: ['cc-proveedor', proveedorId],
    enabled: Boolean(proveedorId),
    // Completa y en orden: el saldo corrido se acumula renglón a renglón.
    queryFn: () =>
      traerTodo((d, h) =>
        comercial()
          .from('v_cuenta_corriente_proveedores')
          .select('*')
          .eq('proveedor_id', proveedorId!)
          .order('fecha', { ascending: true })
          .order('momento', { ascending: true })
          .range(d, h),
      ),
  });
}

export function useComprobantesPendientes(proveedorId: string | null) {
  return useQuery({
    queryKey: ['comprobantes-pendientes', proveedorId],
    enabled: Boolean(proveedorId),
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('v_comprobantes_proveedor_pendientes')
        .select('*')
        .eq('proveedor_id', proveedorId!)
        .order('fecha', { ascending: true });
      if (error) throw error;
      return (data ?? []).filter((c) => Number(c.pendiente) > 0);
    },
  });
}

export const useRegistrarPagoProveedor = () =>
  useMutacion(
    (p: {
      proveedorId: string;
      cuentaId: string;
      importe: number;
      medio: MedioPago;
      imputaciones: { comprobanteId: string; importe: number }[];
      referencia: string | null;
      solicitudId: string | null;
      empresa: string;
    }) =>
      avisarSiFalla(
        comercial().rpc('registrar_pago_proveedor', {
          p_proveedor_id: p.proveedorId,
          p_cuenta_id: p.cuentaId,
          p_importe: p.importe,
          p_medio: p.medio,
          p_empresa: p.empresa,
          p_imputaciones: p.imputaciones.map((i) => ({
            comprobante_id: i.comprobanteId,
            importe: i.importe,
          })),
          ...(p.referencia === null ? {} : { p_referencia: p.referencia }),
          ...(p.solicitudId === null ? {} : { p_solicitud_id: p.solicitudId }),
        }),
      ),
    'Pago registrado.',
  );

/** Saldo informado por un cliente o un proveedor, una fila por empresa. Todas o ninguna. */
export const useConciliar = () =>
  useMutacion(
    (c: {
      quien: DeQuien;
      fecha: string;
      observacion: string | null;
      saldos: { empresa: string; informado: number }[];
    }) => {
      const filas = c.saldos.map((s) => ({
        empresa: s.empresa,
        fecha: c.fecha,
        saldo_informado: s.informado,
        observacion: c.observacion,
        // Lo pone la base (trigger); el 0 solo cumple el NOT NULL.
        saldo_sistema: 0,
      }));
      const { quien } = c;
      return avisarSiFalla(
        'clienteId' in quien
          ? comercial()
              .from('conciliaciones_cliente')
              .insert(filas.map((f) => ({ ...f, cliente_id: quien.clienteId })))
          : comercial()
              .from('conciliaciones_proveedor')
              .insert(filas.map((f) => ({ ...f, proveedor_id: quien.proveedorId }))),
      );
    },
    'Conciliación registrada.',
  );

/* --------------------------- Clientes y cobros -------------------------- */

export const useSaldosClientes = () =>
  useQuery(
    lista(['saldos-clientes'], () =>
      comercial()
        .from('v_saldos_clientes')
        .select('*')
        .order('saldo', { ascending: false }),
    ),
  );

/** Desde qué día cuenta la cuenta del cliente (AAAA-MM-DD); null si no tiene saldo inicial. */
export function useArranqueCuenta(clienteId: string | null) {
  return useQuery({
    queryKey: ['arranque-cuenta', clienteId],
    enabled: Boolean(clienteId),
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('v_arranque_cuenta')
        .select('fecha')
        .eq('cliente_id', clienteId!)
        .maybeSingle();
      if (error) throw error;
      return data?.fecha ?? null;
    },
  });
}

export function useFacturasPendientes(clienteId: string | null) {
  return useQuery({
    queryKey: ['facturas-pendientes', clienteId],
    enabled: Boolean(clienteId),
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('v_facturas_pendientes_cobro')
        .select('*')
        .eq('cliente_id', clienteId!)
        .order('fecha', { ascending: true });
      if (error) throw error;
      return (data ?? []).filter((f) => Number(f.pendiente) > 0);
    },
  });
}

export function useCuentaCorrienteCliente(clienteId: string | null) {
  return useQuery({
    queryKey: ['cc-cliente', clienteId],
    enabled: Boolean(clienteId),
    queryFn: () =>
      traerTodo((d, h) =>
        comercial()
          .from('v_cuenta_corriente_clientes')
          .select('*')
          .eq('cliente_id', clienteId!)
          .order('fecha', { ascending: true })
          .order('momento', { ascending: true })
          .range(d, h),
      ),
  });
}

/** Con qué se debe: facturas de ARCA (A, B, C) o facturas X (D-notas-y-saldos-1). */
export type Deuda = 'AB' | 'X';

/** Facturas y notas X que no se pudieron atribuir a un cliente del padrón. */
export const useFacturasXSinCliente = () =>
  useQuery(
    lista(['facturas-x-sin-cliente'], () =>
      comercial()
        .from('v_facturas_x_cuenta')
        .select('factura_x_id, tipo, numero, cliente, total, comprobante, es_pago')
        .is('cliente_id', null),
    ),
  );

export type DeQuien = { clienteId: string } | { proveedorId: string };

export function useSaldosIniciales(quien: DeQuien) {
  const [columna, id] =
    'clienteId' in quien
      ? (['cliente_id', quien.clienteId] as const)
      : (['proveedor_id', quien.proveedorId] as const);
  return useQuery({
    queryKey: ['saldos-iniciales', id],
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('saldos_iniciales')
        .select('deuda, emisor_cuit, importe, fecha')
        .eq(columna, id)
        .is('anulado_en', null);
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** El saldo entero al empezar ese día. Reemplaza al que hubiera. */
export const useCargarSaldoInicial = () =>
  useMutacion(
    (s: {
      quien: DeQuien;
      fecha: string;
      saldos: { deuda: Deuda; emisor_cuit: string; importe: number }[];
    }) =>
      avisarSiFalla(
        comercial().rpc('cargar_saldo_inicial', {
          p_saldos: s.saldos,
          p_fecha: s.fecha,
          ...('clienteId' in s.quien
            ? { p_cliente_id: s.quien.clienteId }
            : { p_proveedor_id: s.quien.proveedorId }),
        }),
      ),
    'Saldo inicial cargado.',
  );

const ORIGEN: Record<string, string> = {
  FACTURA: 'Facturas',
  NOTA_CREDITO: 'Notas de crédito',
  NOTA_DEBITO: 'Notas de débito',
  COMPROBANTE: 'Facturas y comprobantes',
  PASO_A_ARCA: 'Facturas X que pasaron a ARCA',
  COBRO: 'Cobros',
  RECIBO: 'Recibos',
  PAGO: 'Pagos',
  AJUSTE_ACREEDOR: 'Ajustes acreedores',
  AJUSTE_DEUDOR: 'Ajustes deudores',
};

/** Un saldo sin signo negativo: «$ 100», o «$ 100 a favor». */
export const saldoTexto = (v: number | string | null | undefined) =>
  Number(v ?? 0) < 0 ? `${pesos(-Number(v))} a favor` : pesos(v);

/** Saldo de cada empresa (CUIT del emisor o X; '' si no dice). Positivo: se debe. */
export function saldosPorEmpresa(movimientos: MovimientoCuentaCorriente[]) {
  const saldos = new Map<string, number>();
  for (const m of movimientos) {
    const k = m.empresa ?? '';
    const s = (saldos.get(k) ?? 0) + Number(m.debe) - Number(m.haber);
    saldos.set(k, Math.round(s * 100) / 100);
  }
  return saldos;
}

/** Un saldo, repartido por origen: saldo inicial de cada empresa, facturas, notas y cobros. */
export function desglosar(
  movimientos: MovimientoCuentaCorriente[],
  empresa: (id: string) => string,
) {
  const grupos = new Map<string, { origen: string; cantidad: number; importe: number }>();
  for (const m of movimientos) {
    const importe = Number(m.debe) - Number(m.haber);
    if (m.movimiento === 'SALDO_INICIAL' && importe === 0) continue;
    const de = m.empresa ? ` ${empresa(m.empresa)}` : '';
    const origen =
      m.movimiento === 'SALDO_INICIAL'
        ? `Saldo inicial al ${fecha(m.fecha)}${de && `:${de}`}`
        : m.movimiento === 'PASO_A_ARCA'
          ? ORIGEN.PASO_A_ARCA!
          : `${ORIGEN[m.movimiento ?? ''] ?? m.movimiento}${de}`;
    const g = grupos.get(origen) ?? { origen, cantidad: 0, importe: 0 };
    g.cantidad += 1;
    g.importe = Math.round((g.importe + importe) * 100) / 100;
    grupos.set(origen, g);
  }
  return [...grupos.values()];
}

export const useRegistrarCobro = () =>
  useMutacion(
    (c: {
      clienteId: string;
      cuentaId: string;
      importe: number;
      medio: MedioPago;
      imputaciones: { facturaId: string; importe: number }[];
      referencia: string | null;
      empresa: string;
    }) =>
      avisarSiFalla(
        comercial().rpc('registrar_cobro_cliente', {
          p_cliente_id: c.clienteId,
          p_cuenta_id: c.cuentaId,
          p_importe: c.importe,
          p_medio: c.medio,
          p_empresa: c.empresa,
          p_imputaciones: c.imputaciones.map((i) => ({
            factura_id: i.facturaId,
            importe: i.importe,
          })),
          ...(c.referencia === null ? {} : { p_referencia: c.referencia }),
        }),
      ),
    'Cobro registrado.',
  );

/** El cliente pagó: baja su deuda y nada más (D-deuda-por-x-1). */
/**
 * Anota en el comprobante de pago la factura que se hizo
 * (D-comprobante-pago-1). Ya está emitido: si esto falla, se avisa y no se corta.
 */
export async function anotarEnComprobante(comprobanteId: string, facturaId: string) {
  const { error } = await comercial().rpc('asociar_comprobante_pago', {
    p_id: comprobanteId,
    p_factura_id: facturaId,
  });
  if (error)
    avisarError(
      new Error(
        `La factura salió, pero no quedó anotada en el comprobante de pago: ${error.message}`,
      ),
    );
}

export function useRegistrarRecibo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (r: {
      /** Uno de los dos: por un pedido, o a la cuenta del cliente. */
      pedidoId?: string;
      clienteId?: string;
      /** Con comprobante, el importe y la fecha son los verificados (D-comprobante-pago-1). */
      comprobanteId?: string;
      importe: number;
      fecha: string;
      detalle: string;
      tipo: TipoCobro;
      /** Anterior al saldo inicial, que no lo tenía descontado. */
      fueraDelSaldo?: boolean;
    }) => {
      const extra = {
        p_medio: r.tipo,
        ...(r.detalle.trim() && { p_observacion: r.detalle.trim() }),
        ...(r.fueraDelSaldo && { p_fuera_del_saldo: true }),
      };
      const { data, error } = r.comprobanteId
        ? await comercial().rpc('recibo_de_comprobante', {
            p_id: r.comprobanteId,
            ...extra,
          })
        : await comercial().rpc('registrar_recibo', {
            ...(r.pedidoId
              ? { p_pedido_id: r.pedidoId }
              : { p_cliente_id: r.clienteId! }),
            p_importe: r.importe,
            p_fecha: r.fecha,
            ...extra,
          });
      if (error) throw error;
      return data as unknown as { recibo_id: string; cliente_id: string; saldo: number };
    },
    onSuccess: () => {
      invalidar(qc);
      avisarExito('Recibo cargado: bajó la deuda.');
    },
    onError: avisarError,
  });
}

/** Un recibo, con lo que va en la hoja. */
export function useReciboParaImprimir(id: string | undefined) {
  return useQuery({
    queryKey: ['administracion', 'recibo', id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await comercial()
        .from('cobros_cliente')
        .select(
          'id, fecha, importe, medio, observacion, numero_recibo, receptor_datos, emisor_datos, anulado_en, cuenta_id, pedido:pedido_id(numero), cliente:cliente_id(razon_social, condicion_iva, tipo_documento, numero_documento, domicilio, localidad, provincia)',
        )
        .eq('id', id!)
        .is('cuenta_id', null)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

/* ------------------------- Solicitudes de pago -------------------------- */

export const useSolicitudesPago = () =>
  useQuery(
    lista(['solicitudes-pago'], () =>
      comercial()
        .from('solicitudes_pago')
        .select('*')
        .order('creado_en', { ascending: false }),
    ),
  );

export const useCrearSolicitudPago = () =>
  useMutacion(
    (s: {
      area: SolicitudPago['area'];
      concepto: string;
      destinatario: string;
      proveedor_id: string | null;
      importe: number;
      vencimiento: string | null;
      medio_pago: MedioPago | null;
    }) => avisarSiFalla(comercial().from('solicitudes_pago').insert(s)),
    'Solicitud enviada a Administración.',
  );

export const useResolverSolicitud = () =>
  useMutacion(
    async (r: {
      id: string;
      estado: 'APROBADA' | 'RECHAZADA' | 'ANULADA';
      motivo: string | null;
    }) => {
      const { data, error } = await comercial()
        .from('solicitudes_pago')
        .update({ estado: r.estado, motivo: r.motivo })
        .eq('id', r.id)
        .select('id');
      if (error) throw error;
      if (!data || data.length === 0)
        throw new Error('No se pudo actualizar la solicitud.');
    },
    (r) =>
      r.estado === 'APROBADA'
        ? 'Solicitud aprobada.'
        : r.estado === 'RECHAZADA'
          ? 'Solicitud rechazada.'
          : 'Solicitud anulada.',
  );

/** Un comentario sobre una solicitud (20261015120000). Append-only. */
export interface ComentarioSolicitud {
  id: string;
  solicitud_id: string;
  texto: string;
  autor: string;
  creado_en: string;
}

// Puente: comentarios_solicitud_pago entra con 20261015120000. Al correr
// `npm run db:types` se tipa con Tablas y se borra.
const comentarios = () =>
  (supabase as unknown as SupabaseClient)
    .schema('comercial')
    .from('comentarios_solicitud_pago');

/** Todos los comentarios visibles; la pantalla los agrupa por solicitud. */
export const useComentariosSolicitudes = () =>
  useQuery(
    lista<ComentarioSolicitud>(['solicitudes-pago', 'comentarios'], () =>
      comentarios().select('*').order('creado_en', { ascending: true }),
    ),
  );

export const useComentarSolicitud = () =>
  useMutacion(
    (c: { solicitudId: string; texto: string }) =>
      avisarSiFalla(
        comentarios().insert({ solicitud_id: c.solicitudId, texto: c.texto }),
      ),
    'Comentario guardado.',
  );

export const usePagarSolicitudConEgreso = () =>
  useMutacion(
    (p: { solicitudId: string; cuentaId: string; comprobante: string | null }) =>
      avisarSiFalla(
        comercial().rpc('pagar_solicitud_con_egreso', {
          p_solicitud_id: p.solicitudId,
          p_cuenta_id: p.cuentaId,
          ...(p.comprobante === null ? {} : { p_comprobante: p.comprobante }),
        }),
      ),
    'Solicitud pagada.',
  );

/* ------------------------------- Reportes ------------------------------- */

export const useIvaMensual = () =>
  useQuery(
    lista(['iva-mensual'], () =>
      comercial()
        .from('v_iva_mensual')
        .select('*')
        .order('periodo', { ascending: false }),
    ),
  );
export const useCashFlowReal = () =>
  useQuery(
    lista(['cash-flow', 'real'], () =>
      comercial()
        .from('v_cash_flow_real')
        .select('*')
        .order('periodo', { ascending: false }),
    ),
  );
export const useCashFlowProyectado = () =>
  useQuery(
    lista(['cash-flow', 'proyectado'], () =>
      comercial()
        .from('v_cash_flow_proyectado')
        .select('*')
        .order('fecha', { ascending: true }),
    ),
  );
export const useVentasMensuales = () =>
  useQuery(
    lista(['ventas-mensuales'], () =>
      comercial()
        .from('v_ventas_mensuales')
        .select('*')
        .order('periodo', { ascending: false }),
    ),
  );
export const useResultadoMensual = () =>
  useQuery(
    lista(['resultado-mensual'], () =>
      comercial()
        .from('v_resultado_mensual')
        .select('*')
        .order('periodo', { ascending: false }),
    ),
  );
export const useComprasTrazadas = () =>
  useQuery({
    queryKey: ['compras-trazadas'],
    queryFn: () =>
      traerTodo((d, h) =>
        comercial()
          .from('v_compras_trazadas')
          .select('*')
          .order('pedida_en', { ascending: false })
          .range(d, h),
      ),
  });

/** Cuenta corriente con el saldo acumulado renglón por renglón. */
export function saldoCorrido<T extends { debe: number | null; haber: number | null }>(
  movs: T[],
) {
  return movs.reduce<(T & { saldo: number })[]>((acc, m) => {
    const previo = acc.at(-1)?.saldo ?? 0;
    // A centavos: sumar flotantes renglón a renglón arrastra errores de 1e-13.
    acc.push({
      ...m,
      saldo: Math.round((previo + Number(m.debe) - Number(m.haber)) * 100) / 100,
    });
    return acc;
  }, []);
}

/**
 * Cuenta corriente entre dos fechas (#40 de la auditoría, patrón Holistor):
 * el saldo de arrastre es el de todo lo anterior a «desde»; las filas del
 * período siguen con su saldo corrido desde el principio; el saldo a fecha es
 * el de la última fila hasta «hasta». Fechas ISO (aaaa-mm-dd); vacías = sin tope.
 */
export function periodoCuenta<T extends { fecha: string | null; saldo: number }>(
  filas: T[],
  desde: string | null,
  hasta: string | null,
) {
  const dia = (f: string | null) => (f ?? '').slice(0, 10);
  const antes = desde ? filas.filter((m) => dia(m.fecha) < desde) : [];
  const anterior = antes.at(-1)?.saldo ?? 0;
  const visibles = filas.filter(
    (m) => (!desde || dia(m.fecha) >= desde) && (!hasta || dia(m.fecha) <= hasta),
  );
  const aFecha = visibles.at(-1)?.saldo ?? anterior;
  return { anterior, visibles, aFecha };
}
