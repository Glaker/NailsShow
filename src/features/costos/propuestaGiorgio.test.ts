import { describe, expect, it } from 'vitest';
import { rutaPropuesta } from '../../../supabase/functions/_shared/giorgio';
import { leerPropuesta } from './propuestaGiorgio';

describe('propuesta de Giorgio en la dirección', () => {
  it('ida y vuelta con tildes y comillas', () => {
    const p = {
      titulo: 'Ñandú «extra» 120 ml',
      producto: { id: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b', nombre: 'Removedor' },
      cliente: {
        tipo: 'POTENCIAL' as const,
        id: '1f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
        nombre: 'Peña SRL',
      },
      cliente_texto: null,
      cantidad: 500,
      margen: 0.35,
      observaciones: 'Entrega en 15 días',
      motivo: 'Como la 12/2026',
    };
    const b64 = new URL(rutaPropuesta(p), 'http://x').searchParams.get('propuesta');
    expect(leerPropuesta(b64)).toEqual(p);
  });

  it('una dirección cualquiera no precarga nada', () => {
    expect(leerPropuesta('no-es-json')).toBeNull();
    expect(leerPropuesta(btoa(JSON.stringify({ titulo: 'x' })))).toBeNull();
    expect(leerPropuesta(null)).toBeNull();
  });
});
