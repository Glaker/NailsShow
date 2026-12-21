/**
 * La propuesta de cotización que arma Giorgio (D-giorgio-cotizacion-1). Llega
 * en la dirección (/cotizaciones?propuesta=<base64url>) desde
 * supabase/functions/_shared/giorgio.ts (rutaPropuesta). Se valida acá porque
 * la dirección la puede escribir cualquiera: solo precarga el formulario, y lo
 * que se guarda pasa por RLS y los CHECK de la base como cualquier carga.
 */
import { z } from 'zod';

const esquema = z.object({
  titulo: z.string().trim().min(1).max(120),
  producto: z.object({ id: z.uuid(), nombre: z.string().max(200) }).nullable(),
  cliente: z
    .object({
      tipo: z.enum(['CLIENTE', 'POTENCIAL']),
      id: z.uuid(),
      nombre: z.string().max(200),
    })
    .nullable(),
  cliente_texto: z.string().max(80).nullable(),
  cantidad: z.number().int().positive().max(10_000_000).nullable(),
  margen: z.number().positive().max(10).nullable(),
  observaciones: z.string().max(500).nullable(),
  motivo: z.string().max(200),
});

export type PropuestaGiorgio = z.infer<typeof esquema>;

export function leerPropuesta(b64: string | null): PropuestaGiorgio | null {
  if (!b64 || b64.length > 8000) return null;
  try {
    const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
    const texto = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    const r = esquema.safeParse(JSON.parse(texto));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}
