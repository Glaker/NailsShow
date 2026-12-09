import { describe, expect, it } from 'vitest';
import { corsPara, leerCuerpoAcotado, ES_UUID } from './http.ts';

describe('corsPara', () => {
  it('permite solo los orígenes de la app', () => {
    expect(corsPara('https://nailsshow.vercel.app')['Access-Control-Allow-Origin']).toBe(
      'https://nailsshow.vercel.app',
    );
    expect(
      corsPara('https://malo.example')['Access-Control-Allow-Origin'],
    ).toBeUndefined();
    expect(corsPara(null)['Access-Control-Allow-Origin']).toBeUndefined();
  });
  it('suma los de APP_ORIGENES', () => {
    expect(
      corsPara('https://x.com', ' https://x.com ,')['Access-Control-Allow-Origin'],
    ).toBe('https://x.com');
  });
});

describe('leerCuerpoAcotado', () => {
  const pedido = (t: string) => new Request('http://x', { method: 'POST', body: t });
  it('lee lo que entra', async () => {
    expect(await leerCuerpoAcotado(pedido('{"a":1}'), 100)).toBe('{"a":1}');
  });
  it('corta lo que se pasa', async () => {
    expect(await leerCuerpoAcotado(pedido('x'.repeat(101)), 100)).toBeNull();
  });
});

describe('ES_UUID', () => {
  it('acepta uuid y rechaza el resto', () => {
    expect(ES_UUID.test('0b6c4a9e-1f2d-4c3b-8a7e-123456789abc')).toBe(true);
    expect(ES_UUID.test("1' or 1=1")).toBe(false);
  });
});
