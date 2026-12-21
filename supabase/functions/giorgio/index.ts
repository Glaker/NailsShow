/**
 * Edge Function `giorgio`: el asistente de ayuda de la app (D-57).
 *
 * POST { "historial": [{ "rol": "usuario" | "giorgio", "texto": "…" }],
 *        "ruta": "/costos", "ids": { "producto": "<uuid>" } }
 * con el Authorization del usuario. Responde en streaming, una línea JSON por
 * evento (ver `Evento` en _shared/giorgio.ts).
 *
 * Privilegios (CLAUDE.md §5):
 * - El cliente de Supabase se crea con el token del USUARIO: los límites, la
 *   lista de pantallas y el registro salen de funciones que leen su JWT, y RLS
 *   aplica igual que en la app. Sin clave de servicio.
 * - La clave de Anthropic sale del secreto ANTHROPIC_API_KEY y nunca vuelve al
 *   navegador. Los modelos se configuran sin desplegar: GIORGIO_MODELO (por
 *   defecto claude-haiku-5-5) responde primero; GIORGIO_MODELO_EXPERTO (por
 *   defecto claude-sonnet-5-5; vacío o «no» lo apaga) atiende las preguntas
 *   que el primero escala (D-61).
 * - GIORGIO_CLAVE_REGISTRO es la clave que exige core.giorgio_registrar; la
 *   base guarda solo su hash (D-59). Así un usuario no puede cargar consultas
 *   inventadas llamando a la función de la base con su propio token.
 *
 * Qué decide quién:
 * - La base (core.giorgio_estado) decide si la persona puede preguntar:
 *   interruptor, topes diario y mensual, límite diario por usuario (D-60).
 * - La función arma el prompt con las pantallas del usuario, corre el bucle de
 *   herramientas (máximo 4 llamadas por modelo) y registra la consulta con
 *   core.giorgio_registrar. ir_a valida la ruta contra la lista cerrada del
 *   usuario y ofrece un botón: no navega ni escribe nada. consultar_experto
 *   no se ejecuta: hace que la pregunta se repita con el experto.
 *   proponer_cotizacion (D-giorgio-cotizacion-1) tampoco escribe: identifica
 *   producto y cliente con el token del usuario y ofrece un botón a
 *   «Nueva cotización» precargada; la persona la crea.
 */

import Anthropic from 'npm:@anthropic-ai/sdk@0.131.0';
import { createClient } from 'npm:@supabase/supabase-js@2';
import catalogoJson from './catalogo.json' with { type: 'json' };
import {
  AVISOS,
  HERRAMIENTA_EXPERTO,
  HERRAMIENTA_IR_A,
  HERRAMIENTA_PROPONER_COTIZACION,
  MAX_TOKENS_SALIDA,
  armarMensajes,
  armarSistema,
  comoDatos,
  contextoPantalla,
  herramientasDatos,
  irA,
  leerPedidoCotizacion,
  limpiarClaveApi,
  pantallasPermitidas,
  parametrosModelo,
  responder,
  rutaPropuesta,
  sanearHistorial,
  sanearIds,
  textoBusqueda,
  type Catalogo,
  type NombreHerramientaDatos,
  type Evento,
  type Excepcion,
  type PropuestaCotizacion,
  type ResultadoBucle,
  type RespuestaModelo,
} from '../_shared/giorgio.ts';
import { corsPara, leerCuerpoAcotado } from '../_shared/http.ts';

const catalogo = catalogoJson as Catalogo;

// 12 turnos de 4000 caracteres, con margen para el escapado y el contexto.
const MAX_BYTES = 256 * 1024;

const MAX_FILAS = 10;

/**
 * Las consultas de las herramientas de lectura (D-giorgio-datos-1). Columnas
 * fijas y a lo sumo MAX_FILAS por búsqueda; corren con el cliente del usuario,
 * así que RLS filtra igual que en la app.
 */
async function consultarDatos(
  db: ReturnType<typeof createClient>,
  nombre: NombreHerramientaDatos,
  texto: string,
): Promise<unknown> {
  const gmp = db.schema('gmp');
  const comercial = db.schema('comercial');
  const como = `%${texto}%`;
  const falla = (e: { message: string } | null) => {
    if (e) throw new Error(e.message);
  };

  if (nombre === 'consultar_orden') {
    const { data, error } = await gmp
      .from('ordenes_produccion')
      .select(
        'id, numero, estado, numero_lote, cantidad_teorica, unidad, cantidad_obtenida, unidades_obtenidas, abierta_en, terminada_en, liberada_en, producto:productos(codigo_interno, nombre)',
      )
      .or(`numero.ilike.${como},numero_lote.ilike.${como}`)
      .order('abierta_en', { ascending: false })
      .limit(MAX_FILAS);
    falla(error);
    const ordenes = (data ?? []) as { id: string }[];
    const etapas = ordenes.length
      ? await gmp
          .from('op_etapas')
          .select('orden_id, etapa, realizo_en, controlo_en')
          .in(
            'orden_id',
            ordenes.map((o) => o.id),
          )
      : { data: [], error: null };
    falla(etapas.error);
    return ordenes.map((o) => ({
      ...o,
      etapas: (etapas.data ?? [])
        .filter((x: { orden_id: string }) => x.orden_id === o.id)
        .map((x: { etapa: string; controlo_en: string | null }) => ({
          etapa: x.etapa,
          controlada: x.controlo_en !== null,
        })),
    }));
  }

  if (nombre === 'consultar_stock') {
    const insumos = await comercial
      .from('v_stock_por_articulo')
      .select(
        'codigo_interno, insumo_nombre, unidad_medida, saldo_total, saldo_despachable, depositos',
      )
      .or(`codigo_interno.ilike.${como},insumo_nombre.ilike.${como}`)
      .limit(MAX_FILAS);
    falla(insumos.error);
    const productos = await gmp
      .from('productos')
      .select('id, codigo_interno, nombre')
      .or(`codigo_interno.ilike.${como},nombre.ilike.${como}`)
      .eq('activo', true)
      .limit(MAX_FILAS);
    falla(productos.error);
    const prods = (productos.data ?? []) as {
      id: string;
      codigo_interno: string;
      nombre: string;
    }[];
    const pt = prods.length
      ? await comercial
          .from('v_stock_pt')
          .select('producto_id, deposito, saldo, retenido')
          .in(
            'producto_id',
            prods.map((p) => p.id),
          )
      : { data: [], error: null };
    falla(pt.error);
    const filasPt = (pt.data ?? []) as {
      producto_id: string;
      deposito: string;
      saldo: number;
      retenido: number;
    }[];
    return {
      insumos: insumos.data ?? [],
      producto_terminado: prods.map((p) => ({
        codigo: p.codigo_interno,
        nombre: p.nombre,
        por_deposito: filasPt
          .filter((f) => f.producto_id === p.id && Number(f.saldo) !== 0)
          .map((f) => ({
            deposito: f.deposito,
            unidades: f.saldo,
            retenidas: f.retenido,
          })),
      })),
    };
  }

  if (nombre === 'consultar_lote_insumo') {
    const { data, error } = await gmp
      .from('v_lotes_insumo')
      .select(
        'id, numero_registro_interno, lote_proveedor, estado, codigo_interno, insumo_nombre, plazo_validez, proveedor, deposito_nombre, recepcion_fecha',
      )
      .or(
        `numero_registro_interno.ilike.${como},lote_proveedor.ilike.${como},codigo_interno.ilike.${como}`,
      )
      .order('creado_en', { ascending: false })
      .limit(MAX_FILAS);
    falla(error);
    return data ?? [];
  }

  if (nombre === 'consultar_cotizaciones') {
    const { clientes, potenciales } = await buscarClientes(db, texto);
    const filtros = [`titulo.ilike.${como}`];
    if (clientes.length) filtros.push(`cliente_id.in.(${clientes.map((x) => x.id)})`);
    if (potenciales.length)
      filtros.push(`cliente_potencial_id.in.(${potenciales.map((x) => x.id)})`);
    const { data, error } = await comercial
      .from('cotizaciones')
      .select(
        'numero, anio, estado, titulo, destino, cliente_id, cliente_potencial_id, cantidad_cotizada, costo_unitario, precio_unitario, modo_margen, fija, margen_objetivo, justificacion_margen, creado_en',
      )
      .or(filtros.join(','))
      .neq('estado', 'ANULADA')
      .order('creado_en', { ascending: false })
      .limit(MAX_FILAS);
    falla(error);
    // El nombre del cliente de las que salieron por título.
    const filas = (data ?? []) as Record<string, unknown>[];
    const faltan = (campo: string, ya: { id: string }[]) =>
      [...new Set(filas.map((f) => f[campo] as string | null))].filter(
        (id): id is string => !!id && !ya.some((x) => x.id === id),
      );
    const [masC, masP] = await Promise.all([
      nombres(comercial, 'clientes', faltan('cliente_id', clientes)),
      nombres(
        comercial,
        'clientes_potenciales',
        faltan('cliente_potencial_id', potenciales),
      ),
    ]);
    const todos = [...clientes, ...potenciales, ...masC, ...masP];
    return filas.map(({ cliente_id, cliente_potencial_id, ...f }) => ({
      ...f,
      cliente:
        todos.find((x) => x.id === (cliente_id ?? cliente_potencial_id))?.razon_social ??
        null,
    }));
  }

  // consultar_pedido
  const { data, error } = await comercial
    .from('pedidos')
    .select('id, numero, cliente, fecha, fecha_entrega, estado, estado_pago')
    .or(`numero.ilike.${como},cliente.ilike.${como}`)
    .is('eliminado_en', null)
    .order('fecha', { ascending: false })
    .limit(MAX_FILAS);
  falla(error);
  return data ?? [];
}

interface ConNombre {
  id: string;
  razon_social: string;
}

async function nombres(
  comercial: ReturnType<ReturnType<typeof createClient>['schema']>,
  tabla: 'clientes' | 'clientes_potenciales',
  ids: string[],
): Promise<ConNombre[]> {
  if (!ids.length) return [];
  const { data, error } = await comercial
    .from(tabla)
    .select('id, razon_social')
    .in('id', ids);
  if (error) throw new Error(error.message);
  return (data ?? []) as ConNombre[];
}

/** Clientes y clientes potenciales cuyo nombre contiene `texto` (ya saneado). */
async function buscarClientes(db: ReturnType<typeof createClient>, texto: string) {
  const comercial = db.schema('comercial');
  const [c, p] = await Promise.all([
    comercial
      .from('clientes')
      .select('id, razon_social')
      .ilike('razon_social', `%${texto}%`)
      .limit(MAX_FILAS),
    comercial
      .from('clientes_potenciales')
      .select('id, razon_social')
      .ilike('razon_social', `%${texto}%`)
      .limit(MAX_FILAS),
  ]);
  if (c.error) throw new Error(c.error.message);
  if (p.error) throw new Error(p.error.message);
  return {
    clientes: (c.data ?? []) as ConNombre[],
    potenciales: (p.data ?? []) as ConNombre[],
  };
}

/**
 * Arma la propuesta de proponer_cotizacion: producto por código interno y
 * cliente por nombre, solo si hay una coincidencia (o una exacta). No escribe.
 */
async function armarPropuesta(
  db: ReturnType<typeof createClient>,
  entrada: unknown,
): Promise<{ propuesta: PropuestaCotizacion; avisos: string[] } | null> {
  const pedido = leerPedidoCotizacion(entrada);
  if (!pedido) return null;
  const avisos: string[] = [];

  let producto: PropuestaCotizacion['producto'] = null;
  if (pedido.producto_base) {
    const { data, error } = await db
      .schema('gmp')
      .from('productos')
      .select('id, nombre')
      .eq('codigo_interno', pedido.producto_base)
      .eq('activo', true)
      .limit(1);
    if (error) throw new Error(error.message);
    producto = (data?.[0] as { id: string; nombre: string } | undefined) ?? null;
    if (!producto)
      avisos.push(
        `No hay un producto activo con código ${pedido.producto_base}: queda en blanco.`,
      );
  }

  let cliente: PropuestaCotizacion['cliente'] = null;
  const buscado = pedido.cliente ? textoBusqueda({ texto: pedido.cliente }) : null;
  if (buscado) {
    const { clientes, potenciales } = await buscarClientes(db, buscado);
    const todos = [
      ...clientes.map((x) => ({
        tipo: 'CLIENTE' as const,
        id: x.id,
        nombre: x.razon_social,
      })),
      ...potenciales.map((x) => ({
        tipo: 'POTENCIAL' as const,
        id: x.id,
        nombre: x.razon_social,
      })),
    ];
    const exactos = todos.filter((x) => x.nombre.toLowerCase() === buscado.toLowerCase());
    const elegido =
      exactos.length === 1 ? exactos[0] : todos.length === 1 ? todos[0] : null;
    cliente = elegido ?? null;
    if (!elegido)
      avisos.push(
        todos.length
          ? `«${pedido.cliente}» coincide con varios clientes (${todos
              .slice(0, 5)
              .map((x) => x.nombre)
              .join(', ')}): la persona elige.`
          : `No hay ningún cliente «${pedido.cliente}»: la persona lo elige o lo carga como potencial.`,
      );
  }

  return {
    propuesta: {
      titulo: pedido.titulo,
      producto,
      cliente,
      cliente_texto: cliente ? null : pedido.cliente,
      cantidad: pedido.cantidad,
      margen: pedido.margen,
      observaciones: pedido.observaciones,
      motivo: pedido.motivo,
    },
    avisos,
  };
}

function json(cuerpo: unknown, status = 200) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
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
  if (!authorization) return json({ aviso: AVISOS.SIN_SESION }, 401);

  let entrada: { historial?: unknown; ruta?: unknown; ids?: unknown } = {};
  const texto = await leerCuerpoAcotado(req, MAX_BYTES);
  if (texto === null) return json({ error: 'La pregunta es demasiado larga.' }, 413);
  try {
    entrada = JSON.parse(texto) ?? {};
  } catch {
    /* cuerpo inválido */
  }
  const historial = sanearHistorial(entrada.historial);
  if (!historial) return json({ error: 'Falta la pregunta.' }, 400);
  const ruta = typeof entrada.ruta === 'string' ? entrada.ruta.slice(0, 300) : '';
  const ids = sanearIds(entrada.ids);

  // Cliente con el token del usuario: RLS y límites a su nombre.
  const db = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
      db: { schema: 'core' },
    },
  );

  const estado = await db.rpc('giorgio_estado');
  if (estado.error) {
    console.error('giorgio_estado:', estado.error.message);
    return json({ aviso: AVISOS.ERROR }, 500);
  }
  const e = estado.data as {
    permitido: boolean;
    motivo: string | null;
    roles?: string[];
  };
  if (!e.permitido)
    return json({ aviso: AVISOS[e.motivo ?? 'ERROR'] ?? AVISOS.ERROR }, 429);

  const vis = await db.from('visibilidad_pantallas').select('pantalla, rol, visible');
  if (vis.error) {
    console.error('visibilidad_pantallas:', vis.error.message);
    return json({ aviso: AVISOS.ERROR }, 500);
  }
  const permitidas = pantallasPermitidas(
    catalogo,
    e.roles ?? [],
    vis.data as Excepcion[],
  );

  // Una clave con un carácter que no va en un encabezado hace que el SDK falle
  // con «Connection error» sin llegar a la API: se limpia y, si sigue mal, no
  // se llama y queda en el registro qué tiene (sin mostrar la clave).
  const { clave: apiKey, problema: problemaClave } = limpiarClaveApi(
    Deno.env.get('ANTHROPIC_API_KEY'),
  );
  // Sin ella la base rechaza el registro (D-59): mejor no gastar en la respuesta.
  const claveRegistro = Deno.env.get('GIORGIO_CLAVE_REGISTRO');
  if (problemaClave || !claveRegistro) {
    console.error(problemaClave ?? 'Falta el secreto GIORGIO_CLAVE_REGISTRO.');
    if (claveRegistro)
      await db.rpc('giorgio_registrar', {
        p_clave: claveRegistro,
        p_ruta: ruta,
        p_pregunta: historial.at(-1)!.texto,
        p_respuesta: null,
        p_modelo: Deno.env.get('GIORGIO_MODELO') || 'claude-haiku-5-5',
        p_tokens_entrada: 0,
        p_tokens_salida: 0,
        p_tokens_cache_lectura: 0,
        p_tokens_cache_escritura: 0,
        p_herramientas: [],
        p_iteraciones: 0,
        p_latencia_ms: 0,
        p_error: problemaClave,
      });
    return json({ aviso: AVISOS.SIN_CONFIGURAR }, 503);
  }
  const experto = Deno.env.get('GIORGIO_MODELO_EXPERTO');
  const modelos = {
    base: Deno.env.get('GIORGIO_MODELO') || 'claude-haiku-5-5',
    experto:
      experto === undefined
        ? 'claude-sonnet-5-5'
        : ['', 'no'].includes(experto)
          ? null
          : experto,
  };
  const anthropic = new Anthropic({ apiKey, maxRetries: 1 });
  // Un prompt por modelo: solo el base sabe que puede escalar. Cada uno es
  // fijo para un mismo conjunto de pantallas, así que cachea.
  const sistemaBase = armarSistema(
    permitidas,
    catalogo.subrutas,
    modelos.experto !== null,
  );
  const sistemaExperto = armarSistema(permitidas, catalogo.subrutas);
  // Las de lectura que corresponden a sus pantallas (D-giorgio-datos-1).
  const datos = herramientasDatos(permitidas);
  // Quien ve Cotizaciones puede recibir una propuesta (D-giorgio-cotizacion-1).
  const cotiza = permitidas.some((p) => p.ruta === '/cotizaciones');
  const mensajes = armarMensajes(historial, contextoPantalla(ruta, ids));

  const { readable, writable } = new TransformStream<Uint8Array>();
  const escritor = writable.getWriter();
  const codificador = new TextEncoder();
  const emitir = (ev: Evento) =>
    escritor.write(codificador.encode(JSON.stringify(ev) + '\n')).catch(() => {
      /* el navegador cortó («Detener»): no hay a quién escribirle */
    });

  const atender = async () => {
    const inicio = Date.now();
    let modeloUsado = modelos.base;
    let resultado: ResultadoBucle | null = null;
    let error: string | null = null;
    try {
      resultado = await responder(
        mensajes,
        modelos,
        async (modelo, conversacion, conHerramientas) => {
          const esBase = modelo === modelos.base;
          const params = {
            model: modelo,
            max_tokens: MAX_TOKENS_SALIDA,
            // Herramientas y sistema son fijos por modelo: la marca de caché
            // cubre ambos (orden tools → system).
            system: [
              {
                type: 'text',
                text: esBase ? sistemaBase : sistemaExperto,
                cache_control: { type: 'ephemeral' },
              },
            ],
            // La propuesta la arma el experto; el base, solo si no hay experto.
            tools:
              esBase && modelos.experto
                ? [HERRAMIENTA_IR_A, ...datos, HERRAMIENTA_EXPERTO]
                : [
                    HERRAMIENTA_IR_A,
                    ...datos,
                    ...(cotiza ? [HERRAMIENTA_PROPONER_COTIZACION] : []),
                  ],
            tool_choice: { type: conHerramientas ? 'auto' : 'none' },
            messages: conversacion,
            ...parametrosModelo(modelo),
          } as unknown as Anthropic.MessageStreamParams;
          const s = anthropic.messages.stream(params, { signal: req.signal });
          s.on('text', (delta) => void emitir({ t: 'texto', v: delta }));
          return (await s.finalMessage()) as unknown as RespuestaModelo;
        },
        async (nombre, entradaHerramienta) => {
          if (datos.some((d) => d.name === nombre)) {
            const texto = textoBusqueda(entradaHerramienta);
            if (!texto)
              return {
                contenido: comoDatos({
                  error: 'Falta qué buscar (al menos 2 letras o números).',
                }),
                error: true,
              };
            try {
              const filas = await consultarDatos(
                db,
                nombre as NombreHerramientaDatos,
                texto,
              );
              return {
                contenido: comoDatos({ buscado: texto, resultado: filas }),
                error: false,
              };
            } catch (err) {
              console.error(`${nombre}:`, err instanceof Error ? err.message : err);
              return {
                contenido: comoDatos({
                  error: 'No se pudo consultar. Ofrecé ir a la pantalla.',
                }),
                error: true,
              };
            }
          }
          if (nombre === HERRAMIENTA_PROPONER_COTIZACION.name && cotiza) {
            try {
              const r = await armarPropuesta(db, entradaHerramienta);
              if (!r)
                return {
                  contenido: comoDatos({ error: 'Falta el título o el motivo.' }),
                  error: true,
                };
              void emitir({
                t: 'boton',
                ruta: rutaPropuesta(r.propuesta),
                etiqueta: 'Nueva cotización precargada',
                motivo: r.propuesta.motivo,
              });
              return {
                contenido: comoDatos({
                  ofrecido: 'Botón a «Nueva cotización» precargada. No se guardó nada.',
                  producto: r.propuesta.producto?.nombre ?? null,
                  cliente: r.propuesta.cliente?.nombre ?? null,
                  avisos: r.avisos,
                }),
                error: false,
              };
            } catch (err) {
              console.error(`${nombre}:`, err instanceof Error ? err.message : err);
              return {
                contenido: comoDatos({ error: 'No se pudo armar la propuesta.' }),
                error: true,
              };
            }
          }
          if (nombre !== 'ir_a')
            return {
              contenido: comoDatos({ error: 'Herramienta desconocida.' }),
              error: true,
            };
          const r = irA(entradaHerramienta, permitidas, catalogo.subrutas);
          if (r.boton) void emitir({ t: 'boton', ...r.boton });
          return r;
        },
        () => {
          modeloUsado = modelos.experto ?? modelos.base;
          void emitir({ t: 'escalado' });
        },
      );
      if (resultado.rechazo) await emitir({ t: 'aviso', v: AVISOS.RECHAZO });
    } catch (err) {
      error =
        err instanceof Anthropic.APIError
          ? // Un error de conexión trae la causa real (DNS, TLS, encabezado) en `cause`.
            `API ${err.status ?? '?'}: ${err.message}${
              err.cause instanceof Error ? ` (${err.cause.message})` : ''
            }`
          : err instanceof Error
            ? err.message
            : String(err);
      if (!req.signal.aborted) await emitir({ t: 'aviso', v: AVISOS.ERROR });
    } finally {
      // Con escalado, todo el uso se registra al precio del experto.
      const reg = await db.rpc('giorgio_registrar', {
        p_clave: claveRegistro,
        p_ruta: ruta,
        p_pregunta: historial.at(-1)!.texto,
        p_respuesta: resultado?.texto ?? null,
        p_modelo: modeloUsado,
        p_tokens_entrada: resultado?.uso.entrada ?? 0,
        p_tokens_salida: resultado?.uso.salida ?? 0,
        p_tokens_cache_lectura: resultado?.uso.cacheLectura ?? 0,
        p_tokens_cache_escritura: resultado?.uso.cacheEscritura ?? 0,
        p_herramientas: resultado?.herramientas ?? [],
        p_iteraciones: resultado?.iteraciones ?? 0,
        p_latencia_ms: Date.now() - inicio,
        p_error: error,
      });
      if (reg.error) console.error('giorgio_registrar:', reg.error.message);
      await emitir({ t: 'fin' });
      await escritor.close().catch(() => {});
    }
  };
  void atender();

  return new Response(readable, {
    headers: {
      'Content-Type': 'application/x-ndjson',
      'Cache-Control': 'no-cache',
    },
  });
}
