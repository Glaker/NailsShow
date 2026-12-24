/**
 * Armado de pedidos a Afip SDK / ARCA (WSFE) y lectura de sus respuestas.
 *
 * Sin dependencias de Deno ni de red: la Edge Function hace las llamadas y
 * esto arma y lee los cuerpos, así se puede probar con Vitest.
 *
 * Formas verificadas contra la API de Afip SDK en homologación el 2026-09-24,
 * no supuestas: documentación en docs.afipsdk.com (integración vía API y
 * factura electrónica) y respuestas reales de FECompUltimoAutorizado,
 * FECAESolicitar, FECompConsultar y FEParamGetCondicionIvaReceptor.
 *
 *   POST https://app.afipsdk.com/api/v1/afip/auth
 *        Authorization: Bearer <access token>
 *        { environment, tax_id, wsid }                 → { token, sign, expiration }
 *   POST https://app.afipsdk.com/api/v1/afip/requests
 *        { environment, method, wsid, params: { Auth: { Token, Sign, Cuit }, … } }
 *
 * ARCA contesta HTTP 200 aunque rechace: el resultado está en `Resultado`
 * ('A' aprobado, 'R' rechazado) y los motivos en Observaciones.Obs[] y
 * Errors.Err[] ({ Code, Msg }).
 */

export const AFIP_SDK_BASE = 'https://app.afipsdk.com/api/v1/afip';

/** Lo que devuelve `comercial.preparar_factura()`. */
export interface FacturaParaArca {
  factura_id: string;
  /** Nulo en la nota de crédito sobre una factura de Holistor. */
  pedido_numero: string | null;
  ambiente: 'HOMOLOGACION' | 'PRODUCCION';
  cuit_emisor: string;
  punto_venta: number;
  tipo: 'A' | 'B' | 'C';
  codigo_arca: number;
  numero: number | null;
  /** YYYYMMDD */
  fecha: string;
  doc_tipo: number;
  doc_numero: string;
  condicion_iva: number;
  importe_neto: number;
  importe_iva: number;
  importe_total: number;
  /** Vacío en la Factura C: sin IVA discriminado. */
  alicuotas: { Id: number; BaseImp: number; Importe: number; alicuota: number }[];
  /** 20260930150000. Ausente en las respuestas de versiones anteriores de la base. */
  comprobante?: 'FACTURA' | 'NOTA_CREDITO' | 'NOTA_DEBITO';
  /** El comprobante que corrige una nota de crédito o de débito (CbtesAsoc). */
  asociado?: {
    codigo_arca: number;
    punto_venta: number;
    numero: number;
    cuit_emisor: string;
    /** YYYYMMDD */
    fecha: string;
  } | null;
}

export interface AuthArca {
  Token: string;
  Sign: string;
  Cuit: number;
}

export interface ErrorArca {
  Code: number;
  Msg: string;
}

/** `environment` de Afip SDK según el ambiente de la configuración fiscal. */
export function entorno(ambiente: FacturaParaArca['ambiente']): 'dev' | 'prod' {
  return ambiente === 'PRODUCCION' ? 'prod' : 'dev';
}

export function cuerpoAuth(f: Pick<FacturaParaArca, 'ambiente' | 'cuit_emisor'>) {
  return { environment: entorno(f.ambiente), tax_id: f.cuit_emisor, wsid: 'wsfe' };
}

export function cuerpoUltimoAutorizado(f: FacturaParaArca, auth: AuthArca) {
  return {
    environment: entorno(f.ambiente),
    method: 'FECompUltimoAutorizado',
    wsid: 'wsfe',
    params: { Auth: auth, PtoVta: f.punto_venta, CbteTipo: f.codigo_arca },
  };
}

export function cuerpoConsultar(
  f: Pick<FacturaParaArca, 'ambiente' | 'punto_venta' | 'codigo_arca'>,
  auth: AuthArca,
  numero: number,
) {
  return {
    environment: entorno(f.ambiente),
    method: 'FECompConsultar',
    wsid: 'wsfe',
    params: {
      Auth: auth,
      FeCompConsReq: { CbteTipo: f.codigo_arca, CbteNro: numero, PtoVta: f.punto_venta },
    },
  };
}

/**
 * FECAESolicitar de un comprobante. Concepto 1 (productos), en pesos. Los
 * importes vienen calculados de la base (`preparar_factura`), no se recalculan
 * acá: la cuenta es una sola.
 */
export function cuerpoSolicitar(f: FacturaParaArca, auth: AuthArca, numero: number) {
  return {
    environment: entorno(f.ambiente),
    method: 'FECAESolicitar',
    wsid: 'wsfe',
    params: {
      Auth: auth,
      FeCAEReq: {
        FeCabReq: { CantReg: 1, PtoVta: f.punto_venta, CbteTipo: f.codigo_arca },
        FeDetReq: {
          FECAEDetRequest: {
            Concepto: 1,
            DocTipo: f.doc_tipo,
            DocNro: Number(f.doc_numero),
            CbteDesde: numero,
            CbteHasta: numero,
            CbteFch: Number(f.fecha),
            ImpTotal: Number(f.importe_total),
            ImpTotConc: 0,
            ImpNeto: Number(f.importe_neto),
            ImpOpEx: 0,
            ImpIVA: Number(f.importe_iva),
            ImpTrib: 0,
            MonId: 'PES',
            MonCotiz: 1,
            CondicionIVAReceptorId: f.condicion_iva,
            // La C no discrimina IVA: ARCA rechaza el bloque Iva en ella.
            ...(f.alicuotas.length > 0 && {
              Iva: {
                AlicIva: f.alicuotas.map((a) => ({
                  Id: a.Id,
                  BaseImp: Number(a.BaseImp),
                  Importe: Number(a.Importe),
                })),
              },
            }),
            // La nota exige el comprobante que corrige.
            ...(f.asociado && {
              CbtesAsoc: {
                CbteAsoc: [
                  {
                    Tipo: f.asociado.codigo_arca,
                    PtoVta: f.asociado.punto_venta,
                    Nro: f.asociado.numero,
                    Cuit: f.asociado.cuit_emisor,
                    CbteFch: f.asociado.fecha,
                  },
                ],
              },
            }),
          },
        },
      },
    },
  };
}

/** El cuerpo sin `Auth`: es lo que se guarda en la factura (token y firma, no). */
export function sinAuth<T extends { params: Record<string, unknown> }>(cuerpo: T) {
  const params = Object.fromEntries(
    Object.entries(cuerpo.params).filter(([clave]) => clave !== 'Auth'),
  );
  return { ...cuerpo, params };
}

/** Número del último comprobante autorizado, o el error de ARCA. */
export function leerUltimoAutorizado(
  resp: unknown,
): { numero: number } | { errores: ErrorArca[] } {
  const r = (resp as { FECompUltimoAutorizadoResult?: Record<string, unknown> })
    ?.FECompUltimoAutorizadoResult;
  const errores = (r?.Errors as { Err?: ErrorArca[] } | undefined)?.Err ?? [];
  if (errores.length > 0 || typeof r?.CbteNro !== 'number') {
    return {
      errores: errores.length ? errores : [{ Code: 0, Msg: 'Respuesta sin CbteNro.' }],
    };
  }
  return { numero: r.CbteNro };
}

/**
 * El comprobante que ARCA tiene con ese número, ¿es el que se estaba emitiendo?
 * Si otro sistema usó el mismo punto de venta, no hay que quedarse con su CAE.
 */
export function esElMismoComprobante(
  consulta: unknown,
  f: Pick<FacturaParaArca, 'importe_total' | 'doc_numero'>,
): boolean {
  const g = (
    consulta as { FECompConsultarResult?: { ResultGet?: Record<string, unknown> } }
  )?.FECompConsultarResult?.ResultGet;
  return (
    Number(g?.ImpTotal) === Number(f.importe_total) &&
    Number(g?.DocNro ?? 0) === Number(f.doc_numero)
  );
}

/** Lo que se escribe en la pantalla para la nota de crédito sobre una factura de Holistor. */
export interface NotaCreditoExterna {
  emisor_id: string;
  cliente_id: string;
  tipo: 'A' | 'B' | 'C';
  punto_venta: number;
  numero: number;
  /** YYYY-MM-DD */
  fecha: string;
  /** Con IVA incluido. */
  importe: number;
}

/** Forma y tipo de los datos; la base valida el resto. */
export function esNotaCreditoExterna(
  v: unknown,
  esUuid: RegExp,
): v is NotaCreditoExterna {
  if (typeof v !== 'object' || v === null) return false;
  const n = v as Record<string, unknown>;
  const entero = (x: unknown, max: number) =>
    Number.isInteger(x) && (x as number) > 0 && (x as number) <= max;
  return (
    typeof n.emisor_id === 'string' &&
    esUuid.test(n.emisor_id) &&
    typeof n.cliente_id === 'string' &&
    esUuid.test(n.cliente_id) &&
    (n.tipo === 'A' || n.tipo === 'B' || n.tipo === 'C') &&
    entero(n.punto_venta, 99_999) &&
    entero(n.numero, 99_999_999) &&
    typeof n.fecha === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(n.fecha) &&
    typeof n.importe === 'number' &&
    Number.isFinite(n.importe) &&
    n.importe > 0
  );
}

/** Cantidades a facturar de un pedido: {producto_id: cantidad}. La base las topea. */
export function sonCantidades(v: unknown, esUuid: RegExp): v is Record<string, number> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const pares = Object.entries(v);
  return (
    pares.length > 0 &&
    pares.length <= 500 &&
    pares.every(
      ([k, n]) => esUuid.test(k) && typeof n === 'number' && Number.isFinite(n) && n >= 0,
    )
  );
}

export interface NotaPorParte {
  factura_id: string;
  comprobante: 'NOTA_CREDITO' | 'NOTA_DEBITO';
  concepto: string;
  cantidades?: Record<string, number>;
  deposito_id?: string;
  importe?: number;
}

/** Forma de la nota por una parte o de débito. La base decide si corresponde. */
export function esNotaPorParte(v: unknown, esUuid: RegExp): v is NotaPorParte {
  if (typeof v !== 'object' || v === null) return false;
  const n = v as Record<string, unknown>;
  const uuid = (x: unknown) => typeof x === 'string' && esUuid.test(x);
  return (
    uuid(n.factura_id) &&
    (n.comprobante === 'NOTA_CREDITO' || n.comprobante === 'NOTA_DEBITO') &&
    typeof n.concepto === 'string' &&
    n.concepto.length <= 40 &&
    (n.cantidades === undefined || sonCantidades(n.cantidades, esUuid)) &&
    (n.deposito_id === undefined || uuid(n.deposito_id)) &&
    (n.importe === undefined ||
      (typeof n.importe === 'number' && Number.isFinite(n.importe) && n.importe > 0))
  );
}

/** Errores de FECompConsultar («602: No existen datos…»), para mostrarlos. */
export function erroresConsulta(resp: unknown): string | null {
  const err = (resp as { FECompConsultarResult?: { Errors?: { Err?: ErrorArca[] } } })
    ?.FECompConsultarResult?.Errors?.Err;
  return Array.isArray(err) && err.length > 0
    ? err.map((e) => `${e.Code}: ${e.Msg}`).join(' | ')
    : null;
}

/**
 * Si el comprobante ya está autorizado en ARCA (reintento después de una caída
 * con la factura en vuelo), arma una respuesta con la forma de FECAESolicitar
 * a partir de FECompConsultar, para registrarla igual que una emisión. Se
 * marca de dónde salió, para que la auditoría no la confunda con la original.
 */
export function respuestaDesdeConsulta(resp: unknown): Record<string, unknown> | null {
  const g = (resp as { FECompConsultarResult?: { ResultGet?: Record<string, unknown> } })
    ?.FECompConsultarResult?.ResultGet;
  if (!g || g.Resultado !== 'A' || !g.CodAutorizacion) return null;
  // ARCA los devuelve como texto o número según el campo: se normalizan a texto.
  const cae = g.CodAutorizacion as string | number;
  const vto = g.FchVto as string | number;
  return {
    recuperada_por: 'FECompConsultar',
    consulta: resp,
    FECAESolicitarResult: {
      FeCabResp: { Resultado: 'A', PtoVta: g.PtoVta, CbteTipo: g.CbteTipo },
      FeDetResp: {
        FECAEDetResponse: [
          {
            Resultado: 'A',
            CbteDesde: g.CbteDesde,
            CbteHasta: g.CbteHasta,
            CAE: String(cae),
            CAEFchVto: String(vto),
          },
        ],
      },
    },
  };
}
