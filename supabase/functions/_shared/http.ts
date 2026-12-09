/**
 * Piezas HTTP comunes de las Edge Functions de la app (emitir-factura,
 * series-oficiales, giorgio): CORS acotado a los orígenes reales y lectura
 * del cuerpo con tope. Sin Deno ni red: se prueba con Vitest.
 *
 * Hada tiene su propia lista (HADA_ORIGENES) y su propio lector.
 */

/** Orígenes de la app. Más, por la variable APP_ORIGENES (separados por coma). */
export const ORIGENES_APP = [
  'https://nailsshow.vercel.app',
  'https://nails-show-two.vercel.app',
  'http://localhost:5173',
];

/**
 * Encabezados CORS. Nunca `*`: solo el origen pedido y solo si está en la
 * lista. Con otro origen no se agrega Allow-Origin y el navegador corta.
 */
export function corsPara(
  origen: string | null,
  extra?: string | null,
): Record<string, string> {
  const permitidos = [
    ...ORIGENES_APP,
    ...(extra ?? '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  ];
  const h: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
  };
  if (origen && permitidos.includes(origen)) h['Access-Control-Allow-Origin'] = origen;
  return h;
}

/**
 * Lee el cuerpo como texto sin pasar de `max` bytes, aunque no venga
 * Content-Length. Devuelve null si se pasa (la función responde 413).
 */
export async function leerCuerpoAcotado(
  req: Request,
  max: number,
): Promise<string | null> {
  const declarado = Number(req.headers.get('Content-Length'));
  if (Number.isFinite(declarado) && declarado > max) return null;
  if (!req.body) return '';
  const lector: ReadableStreamDefaultReader<Uint8Array> = req.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await lector.cancel().catch(() => {});
      return null;
    }
    partes.push(value);
  }
  const todo = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) {
    todo.set(p, pos);
    pos += p.length;
  }
  return new TextDecoder().decode(todo);
}

export const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
