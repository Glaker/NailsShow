/**
 * Edge Function `emitir-factura`: emite la factura electrónica ARCA de un
 * pedido a través de Afip SDK.
 *
 * POST { "pedido_id": "<uuid>", "emisor_id"?: "<uuid>", "cantidades"?: { … },
 *        "fecha"?: "AAAA-MM-DD", "importe"?: 500000 }                               factura
 * POST { "cliente_id", "emisor_id", "importe", "fecha"?, "otro_pago"? }   factura por
 *      un pago que no es de un pedido (20261230100000)
 * POST { "nota_credito_de": "<factura uuid>", "motivo": "…" }   nota de crédito
 * POST { "nota_credito_externa": { … }, "motivo": "…" }         nota de crédito
 *      sobre una factura de Holistor: se consulta la original en ARCA antes de
 *      preparar, y la base guarda esa respuesta (20261217170000)
 * POST { "nota": { factura_id, comprobante, concepto, … }, "motivo": "…" }
 *      nota de crédito por una parte, o de débito (20261224150000)
 * POST { "reintentar": "<nota uuid>" }                          la externa en curso
 * con el Authorization del usuario. La nota de crédito sigue el mismo camino
 * que la factura: otra función la prepara y el resto es igual (20260930150000).
 *
 * Privilegios (CLAUDE.md §5, RN-66):
 * - El cliente de Supabase se crea con el token del USUARIO, no con la clave de
 *   servicio: la función corre como `authenticated`, respeta RLS, y cada
 *   escritura queda en la auditoría a nombre de quien apretó «Emitir».
 * - El token de Afip SDK sale del secreto AFIP_SDK_ACCESS_TOKEN y nunca vuelve
 *   al navegador. En producción, el certificado y la clave también van como
 *   secretos: AFIP_CERT_<CUIT> y AFIP_KEY_<CUIT> por emisor, o AFIP_CERT y
 *   AFIP_KEY si hay uno solo o los demás delegaron el servicio (D-37). En
 *   homologación no hacen falta.
 * - ARCA_REGISTRO_CLAVE: la misma clave que Vault guarda como
 *   «arca_registro_clave». fijar_numero_factura y registrar_resultado_factura
 *   la exigen, así que el número y el CAE solo los escribe esta función, nunca
 *   una llamada suelta desde el navegador (20261016120000). El usuario no la ve.
 *
 * Qué decide la base y qué la función:
 * - La base (comercial.preparar_factura) valida el pedido, elige A, B o C (RN-57),
 *   calcula importes y deja la factura PENDIENTE.
 * - La función pide el número a ARCA, lo fija, envía, y le pasa la respuesta
 *   cruda a comercial.registrar_resultado_factura, que la interpreta.
 * - Si ARCA rechaza: la factura queda RECHAZADA con el motivo. Si la función no
 *   llega a enviar: RECHAZADA con «No se envió a ARCA: …». Si se envió y no se
 *   sabe qué pasó (se cortó la red): queda PENDIENTE, y el reintento consulta
 *   en ARCA antes de pedir otro número. Nunca en silencio.
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  AFIP_SDK_BASE,
  cuerpoAuth,
  cuerpoConsultar,
  cuerpoSolicitar,
  cuerpoUltimoAutorizado,
  erroresConsulta,
  esElMismoComprobante,
  esNotaCreditoExterna,
  esNotaPorParte,
  sonCantidades,
  leerUltimoAutorizado,
  respuestaDesdeConsulta,
  sinAuth,
  type AuthArca,
  type FacturaParaArca,
} from '../_shared/arca.ts';
import { corsPara, ES_UUID, leerCuerpoAcotado } from '../_shared/http.ts';

// 500 renglones de {uuid: cantidad} entran.
const MAX_BYTES = 32 * 1024;

function json(cuerpo: unknown, status = 200) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Llamada a Afip SDK. Devuelve el JSON aunque el HTTP no sea 200. */
async function afipSdk(ruta: string, cuerpo: unknown, token: string) {
  const r = await fetch(`${AFIP_SDK_BASE}/${ruta}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(cuerpo),
  });
  const texto = await r.text();
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    datos = { texto };
  }
  return { status: r.status, datos };
}

/** Ticket de acceso de ARCA con las credenciales del emisor, del almacén de secretos. */
async function autorizar(
  f: Pick<FacturaParaArca, 'ambiente' | 'cuit_emisor'>,
): Promise<{ auth: AuthArca; tokenSdk: string } | { error: string; datos: unknown }> {
  const tokenSdk = Deno.env.get('AFIP_SDK_ACCESS_TOKEN');
  if (!tokenSdk) return { error: 'falta el secreto AFIP_SDK_ACCESS_TOKEN.', datos: null };
  const cuerpo: Record<string, unknown> = cuerpoAuth(f);
  if (f.ambiente === 'PRODUCCION') {
    const cert = Deno.env.get(`AFIP_CERT_${f.cuit_emisor}`) ?? Deno.env.get('AFIP_CERT');
    const key = Deno.env.get(`AFIP_KEY_${f.cuit_emisor}`) ?? Deno.env.get('AFIP_KEY');
    if (!cert || !key)
      return {
        error: `en producción faltan los secretos AFIP_CERT_${f.cuit_emisor} y AFIP_KEY_${f.cuit_emisor} (o AFIP_CERT y AFIP_KEY).`,
        datos: null,
      };
    cuerpo.cert = cert;
    cuerpo.key = key;
  }
  const a = await afipSdk('auth', cuerpo, tokenSdk);
  const ta = a.datos as { token?: string; sign?: string; message?: string };
  if (a.status !== 200 || !ta.token || !ta.sign)
    return {
      error: `la autorización de ARCA falló (HTTP ${a.status}): ${ta.message ?? 'sin detalle'}.`,
      datos: a.datos,
    };
  return {
    auth: { Token: ta.token, Sign: ta.sign, Cuit: Number(f.cuit_emisor) },
    tokenSdk,
  };
}

/** CORS acotado a los orígenes de la app (_shared/http.ts), sobre cualquier respuesta. */
Deno.serve(async (req) => {
  const r = await manejar(req);
  for (const [k, v] of Object.entries(
    corsPara(req.headers.get('Origin'), Deno.env.get('APP_ORIGENES')),
  ))
    r.headers.set(k, v);
  return r;
});

async function manejar(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok');
  if (req.method !== 'POST') return json({ error: 'Usá POST.' }, 405);

  const authorization = req.headers.get('Authorization');
  if (!authorization) return json({ error: 'Falta la sesión del usuario.' }, 401);

  let entrada: {
    pedido_id?: string;
    /** Sin pedido: un pago a la cuenta de este cliente. */
    cliente_id?: string;
    emisor_id?: string;
    /** Pedido de venta: {producto_id: cantidad}. La base la topea en lo pedido. */
    cantidades?: unknown;
    /** Fecha de la factura (AAAA-MM-DD); sin ella, hoy. El rango lo valida la base. */
    fecha?: string;
    /** Lo que pagó el cliente, si la empresa factura por concepto. */
    importe?: unknown;
    /** Confirma que es otro pago por el mismo importe. */
    otro_pago?: unknown;
    /** Venta pagada en el momento: no mueve la cuenta del cliente. */
    consumidor_final?: unknown;
    /** De qué depósito sale: va impreso en la factura. */
    deposito_id?: string;
    nota_credito_de?: string;
    nota_credito_externa?: unknown;
    nota?: unknown;
    reintentar?: string;
    motivo?: string;
  } = {};
  const texto = await leerCuerpoAcotado(req, MAX_BYTES);
  if (texto === null) return json({ error: 'El pedido es demasiado grande.' }, 413);
  try {
    entrada = JSON.parse(texto) ?? {};
  } catch {
    /* cuerpo inválido */
  }
  const externa = entrada.nota_credito_externa;
  const nota = entrada.nota;
  if (
    !entrada.pedido_id &&
    !entrada.cliente_id &&
    !entrada.nota_credito_de &&
    !entrada.reintentar &&
    nota === undefined &&
    externa === undefined
  )
    return json({ error: 'Falta decir qué comprobante emitir.' }, 400);
  // Tipo y formato: la base valida igual, pero acá se corta antes de llamar a nadie.
  const malFormado = (v: unknown) =>
    v !== undefined && !(typeof v === 'string' && ES_UUID.test(v));
  if (
    malFormado(entrada.pedido_id) ||
    malFormado(entrada.cliente_id) ||
    (entrada.cliente_id !== undefined &&
      (entrada.pedido_id !== undefined ||
        entrada.emisor_id === undefined ||
        entrada.importe === undefined)) ||
    malFormado(entrada.emisor_id) ||
    malFormado(entrada.deposito_id) ||
    malFormado(entrada.nota_credito_de) ||
    malFormado(entrada.reintentar) ||
    (externa !== undefined && !esNotaCreditoExterna(externa, ES_UUID)) ||
    (nota !== undefined && !esNotaPorParte(nota, ES_UUID)) ||
    (entrada.cantidades !== undefined && !sonCantidades(entrada.cantidades, ES_UUID)) ||
    (entrada.fecha !== undefined &&
      !(
        typeof entrada.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entrada.fecha)
      )) ||
    (entrada.importe !== undefined &&
      !(
        typeof entrada.importe === 'number' &&
        Number.isFinite(entrada.importe) &&
        entrada.importe > 0
      )) ||
    (entrada.motivo !== undefined &&
      (typeof entrada.motivo !== 'string' || entrada.motivo.length > 500))
  )
    return json({ error: 'Los datos del pedido no son válidos.' }, 400);

  // Cliente con el token del usuario: RLS y auditoría a su nombre.
  const db = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
      db: { schema: 'comercial' },
    },
  );

  // Sin la clave no se puede registrar nada: se corta antes de preparar.
  const clave = Deno.env.get('ARCA_REGISTRO_CLAVE');
  if (!clave)
    return json({ error: 'Falta el secreto ARCA_REGISTRO_CLAVE de la función.' }, 500);

  // 1. La base prepara (o devuelve la pendiente, si es un reintento).
  //    De una factura de Holistor, antes se verifica la original en ARCA.
  let consulta: unknown = null;
  if (esNotaCreditoExterna(externa, ES_UUID)) {
    const c = await db.rpc('consulta_factura_externa', {
      p_emisor_id: externa.emisor_id,
      p_tipo: externa.tipo,
      p_punto_venta: externa.punto_venta,
      p_numero: externa.numero,
    });
    if (c.error) return json({ error: c.error.message }, 422);
    const original = c.data as Pick<
      FacturaParaArca,
      'ambiente' | 'cuit_emisor' | 'punto_venta' | 'codigo_arca'
    > & { numero: number };
    const acceso = await autorizar(original);
    if ('error' in acceso)
      return json({ error: `No se pudo consultar en ARCA: ${acceso.error}` }, 502);
    const r = await afipSdk(
      'requests',
      cuerpoConsultar(original, acceso.auth, original.numero),
      acceso.tokenSdk,
    );
    const errores = erroresConsulta(r.datos);
    if (r.status !== 200 || errores)
      return json(
        {
          error: `ARCA no confirma la factura original (${errores ?? `HTTP ${r.status}`}). No se emitió nada.`,
        },
        422,
      );
    consulta = r.datos;
  }
  const prep = esNotaCreditoExterna(externa, ES_UUID)
    ? await db.rpc('preparar_nota_credito_externa', {
        p_emisor_id: externa.emisor_id,
        p_cliente_id: externa.cliente_id,
        p_tipo: externa.tipo,
        p_punto_venta: externa.punto_venta,
        p_numero: externa.numero,
        p_fecha: externa.fecha,
        p_importe: externa.importe,
        p_motivo: entrada.motivo ?? '',
        p_consulta: consulta,
        p_clave: clave,
      })
    : esNotaPorParte(nota, ES_UUID)
      ? await db.rpc('preparar_nota', {
          p_factura_id: nota.factura_id,
          p_nota: {
            comprobante: nota.comprobante,
            concepto: nota.concepto,
            cantidades: nota.cantidades,
            deposito_id: nota.deposito_id,
            importe: nota.importe,
            motivo: entrada.motivo ?? '',
          },
        })
      : entrada.reintentar
        ? await db.rpc('reintentar_nota_credito_externa', {
            p_factura_id: entrada.reintentar,
          })
        : entrada.nota_credito_de
          ? await db.rpc('preparar_nota_credito', {
              p_factura_id: entrada.nota_credito_de,
              p_motivo: entrada.motivo ?? '',
            })
          : entrada.cliente_id
            ? await db.rpc('preparar_factura_pago', {
                p_cliente_id: entrada.cliente_id,
                p_emisor_id: entrada.emisor_id,
                p_importe: entrada.importe,
                ...(entrada.fecha && { p_fecha: entrada.fecha }),
                p_otro_pago: entrada.otro_pago === true,
                p_consumidor_final: entrada.consumidor_final === true,
                p_deposito_id: entrada.deposito_id ?? null,
              })
            : entrada.cantidades !== undefined ||
                entrada.fecha !== undefined ||
                entrada.importe !== undefined
              ? await db.rpc('preparar_factura_venta', {
                  p_pedido_id: entrada.pedido_id,
                  p_emisor_id: entrada.emisor_id ?? null,
                  p_cantidades: entrada.cantidades ?? null,
                  p_deposito_id: entrada.deposito_id ?? null,
                  ...(entrada.fecha && { p_fecha: entrada.fecha }),
                  ...(entrada.importe !== undefined && {
                    p_importe: entrada.importe,
                    p_otro_pago: entrada.otro_pago === true,
                    p_consumidor_final: entrada.consumidor_final === true,
                  }),
                })
              : await db.rpc('preparar_factura', {
                  p_pedido_id: entrada.pedido_id,
                  ...(entrada.emisor_id && { p_emisor_id: entrada.emisor_id }),
                });
  if (prep.error) return json({ error: prep.error.message }, 422);
  const f = prep.data as FacturaParaArca;

  const registrar = async (
    solicitud: unknown,
    respuesta: unknown,
    errorEnvio: string | null,
  ) => {
    const r = await db.rpc('registrar_resultado_factura', {
      p_factura_id: f.factura_id,
      p_solicitud: solicitud,
      p_respuesta: respuesta,
      p_error_envio: errorEnvio,
      p_clave: clave,
    });
    if (r.error)
      return json(
        {
          error: `No se pudo registrar el resultado: ${r.error.message}`,
          factura_id: f.factura_id,
        },
        500,
      );
    return json(r.data);
  };

  // Falló antes de enviar. Sin número fijado no salió nada: RECHAZADA. Con
  // número, un intento anterior pudo haber llegado a ARCA: queda PENDIENTE
  // hasta poder consultarlo, nunca RECHAZADA sin saberlo.
  const noSeEnvio = (respuesta: unknown, motivo: string) =>
    f.numero === null
      ? registrar(null, respuesta, motivo)
      : json(
          {
            factura_id: f.factura_id,
            estado: 'PENDIENTE',
            numero: f.numero,
            motivo: `Sigue en curso: ${motivo} Reintentá para consultar si el comprobante ${f.numero} quedó autorizado.`,
          },
          502,
        );

  // 2 y 3. Credenciales y ticket de acceso de ARCA.
  const acceso = await autorizar(f);
  if ('error' in acceso) return noSeEnvio(acceso.datos, acceso.error);
  const { auth, tokenSdk } = acceso;

  // 4. Número: último autorizado + 1 (RN-55). En un reintento, si ARCA ya tiene
  //    el número que habíamos fijado, la emisión anterior llegó: se recupera su
  //    CAE en vez de emitir otra.
  const u = await afipSdk('requests', cuerpoUltimoAutorizado(f, auth), tokenSdk);
  const ult = leerUltimoAutorizado(u.datos);
  if ('errores' in ult) {
    return noSeEnvio(
      u.datos,
      `no se pudo leer el último comprobante: ${ult.errores.map((e) => `${e.Code}: ${e.Msg}`).join(' | ')}.`,
    );
  }

  if (f.numero !== null && ult.numero >= f.numero) {
    const c = await afipSdk('requests', cuerpoConsultar(f, auth, f.numero), tokenSdk);
    const recuperada = respuestaDesdeConsulta(c.datos);
    if (!recuperada)
      return noSeEnvio(c.datos, `ARCA no devolvió el comprobante ${f.numero}.`);
    if (!esElMismoComprobante(c.datos, f))
      return registrar(
        null,
        c.datos,
        `el número ${f.numero} lo usó otro comprobante. Volvé a emitir: toma el siguiente.`,
      );
    return registrar(sinAuth(cuerpoConsultar(f, auth, f.numero)), recuperada, null);
  }
  const numero = f.numero ?? ult.numero + 1;

  const fijar = await db.rpc('fijar_numero_factura', {
    p_factura_id: f.factura_id,
    p_numero: numero,
    p_clave: clave,
  });
  if (fijar.error) return registrar(null, null, fijar.error.message);

  // 5. Solicitud del CAE.
  const cuerpo = cuerpoSolicitar(f, auth, numero);
  let s: { status: number; datos: unknown };
  try {
    s = await afipSdk('requests', cuerpo, tokenSdk);
  } catch (e) {
    // Se envió y no hay respuesta: no se sabe si ARCA lo autorizó. La factura
    // queda PENDIENTE con su número; el reintento lo consulta.
    return json(
      {
        factura_id: f.factura_id,
        estado: 'PENDIENTE',
        numero,
        motivo: `Sin respuesta de ARCA (${String(e)}). Reintentá: se va a consultar si el comprobante ${numero} quedó autorizado.`,
      },
      502,
    );
  }

  if (s.status >= 500) {
    // Falla del lado de Afip SDK / ARCA: puede haber llegado a procesarse.
    // Igual que sin respuesta: PENDIENTE, y el reintento consulta.
    return json(
      {
        factura_id: f.factura_id,
        estado: 'PENDIENTE',
        numero,
        motivo: `Afip SDK respondió HTTP ${s.status}. Reintentá: se va a consultar si el comprobante ${numero} quedó autorizado.`,
        respuesta: s.datos,
      },
      502,
    );
  }
  if (s.status !== 200) {
    // 4xx: Afip SDK rechazó la llamada antes de ARCA (token, formato): no se emitió.
    return registrar(
      sinAuth(cuerpo),
      s.datos,
      `Afip SDK respondió HTTP ${s.status}: ${(s.datos as { message?: string })?.message ?? 'sin detalle'}.`,
    );
  }

  // 6. La base interpreta la respuesta: AUTORIZADA o RECHAZADA con motivo.
  return registrar(sinAuth(cuerpo), s.datos, null);
}
