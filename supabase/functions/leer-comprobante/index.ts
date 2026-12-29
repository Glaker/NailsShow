/**
 * Edge Function `leer-comprobante`: lee la foto o el PDF con que pagó un cliente
 * (D-comprobante-pago-1).
 *
 * POST { "ruta": "<sha256>.<ext>" } con el Authorization del usuario. El archivo
 * ya está en el almacén «comprobantes-pago». Responde { leido: PagoLeido | null,
 * aviso?: string }. No escribe ni emite nada: la persona verifica los datos.
 *
 * Privilegios (CLAUDE.md §5): el archivo se baja con el token del USUARIO, así
 * que quien no puede ver el almacén no llega a la lectura. Sin clave de
 * servicio. La clave de Anthropic sale del secreto ANTHROPIC_API_KEY.
 * COMPROBANTES_MODELO cambia el modelo sin desplegar.
 */

import Anthropic from 'npm:@anthropic-ai/sdk@0.131.0';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { encodeBase64 } from 'jsr:@std/encoding@1/base64';
import { ESQUEMA, interpretar, SISTEMA } from '../_shared/comprobante_pago.ts';
import { limpiarClaveApi } from '../_shared/giorgio.ts';
import { corsPara, leerCuerpoAcotado } from '../_shared/http.ts';

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};
const NO_SE_PUDO = 'No se pudo leer el comprobante: completá los datos a mano.';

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
  if (!authorization) return json({ error: 'Falta iniciar sesión.' }, 401);

  let ruta: unknown;
  try {
    ruta = JSON.parse((await leerCuerpoAcotado(req, 1024)) ?? '')?.ruta;
  } catch {
    /* cuerpo inválido */
  }
  const ext = typeof ruta === 'string' && /^[0-9a-f]{64}\.(pdf|jpg|png|webp)$/.exec(ruta);
  if (!ext) return json({ error: 'Falta el comprobante.' }, 400);

  const db = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
    },
  );
  const archivo = await db.storage.from('comprobantes-pago').download(ruta as string);
  if (archivo.error) return json({ error: 'No se encontró el comprobante.' }, 404);

  const { clave: apiKey, problema } = limpiarClaveApi(Deno.env.get('ANTHROPIC_API_KEY'));
  if (problema) {
    console.error(problema);
    return json({ leido: null, aviso: NO_SE_PUDO });
  }
  const data = encodeBase64(new Uint8Array(await archivo.data.arrayBuffer()));
  const media_type = MIME[ext[1]!]!;
  const hoy = new Date().toLocaleDateString('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
  });
  const pedir = () =>
    new Anthropic({ apiKey, maxRetries: 1, timeout: 60_000 }).messages.create({
      model: Deno.env.get('COMPROBANTES_MODELO') || 'claude-opus-5-6',
      max_tokens: 8000,
      system: SISTEMA,
      output_config: {
        effort: 'low',
        format: { type: 'json_schema', schema: ESQUEMA },
      },
      messages: [
        {
          role: 'user',
          content: [
            {
              type: ext[1] === 'pdf' ? 'document' : 'image',
              source: { type: 'base64', media_type, data },
            },
            { type: 'text', text: `Hoy es ${hoy}. Leé este comprobante.` },
          ],
        },
      ],
    } as Anthropic.MessageCreateParamsNonStreaming);

  try {
    let r = await pedir();
    // La salida no respetó el esquema: se descarta y se pide una vez más.
    if ((r.stop_reason as string) === 'schema_enforcement_failed') r = await pedir();
    if (r.stop_reason !== 'end_turn') {
      console.error('leer-comprobante:', r.stop_reason);
      return json({ leido: null, aviso: NO_SE_PUDO });
    }
    const textos = r.content.flatMap((b) => (b.type === 'text' ? [b.text] : []));
    const leido = interpretar(JSON.parse(textos.at(-1) ?? 'null'), hoy);
    return json(
      leido
        ? { leido }
        : {
            leido: null,
            aviso: 'No parece un comprobante de pago. Fijate si es el archivo correcto.',
          },
    );
  } catch (e) {
    // Solo el tipo de error: nunca el contenido del comprobante.
    console.error(
      'leer-comprobante:',
      e instanceof Anthropic.APIError ? `${e.name} ${e.status}` : (e as Error).name,
    );
    return json({ leido: null, aviso: NO_SE_PUDO });
  }
}
