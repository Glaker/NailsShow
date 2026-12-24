import { describe, expect, it } from 'vitest';
import { datosDelQr, importesDelTexto, rutaAdjunto } from './comprobanteCompra';
import { urlQrArca } from './facturaImpresa';

const qr = (d: object, host = 'www.afip.gob.ar') =>
  `https://${host}/fe/qr/?p=${btoa(JSON.stringify(d))}`;
const DATOS = {
  ver: 1,
  fecha: '2026-12-10',
  cuit: 30711111111,
  ptoVta: 10,
  tipoCmp: 1,
  nroCmp: 94,
  importe: 12100,
  moneda: 'PES',
  ctz: 1,
  tipoDocRec: 80,
  nroDocRec: 30715187821,
  tipoCodAut: 'E',
  codAut: 70417054367476,
};

describe('datosDelQr', () => {
  it('lee el comprobante, con el dominio viejo y el nuevo', () => {
    for (const host of ['www.afip.gob.ar', 'www.arca.gob.ar', 'arca.gob.ar'])
      expect(datosDelQr(qr(DATOS, host))).toEqual({
        tipo: 'FACTURA_A',
        punto_venta: 10,
        numero: 94,
        fecha: '2026-12-10',
        cuit: '30711111111',
        receptor: '30715187821',
        total: 12100,
        enPesos: true,
      });
  });
  it('lee el QR que imprime esta misma app', () => {
    const url = urlQrArca({
      fecha: '2026-12-17',
      cuit_emisor: '20409378472',
      punto_venta: 4,
      codigo_arca: 8,
      numero: 7,
      importe_total: 1000.5,
      receptor_doc_tipo: 99,
      receptor_doc_numero: '0',
      cae: '76123456789012',
    });
    expect(datosDelQr(url)).toMatchObject({
      tipo: 'NOTA_CREDITO_B',
      numero: 7,
      total: 1000.5,
    });
  });
  it('una nota de débito se reconoce pero no tiene tipo en la app', () => {
    expect(datosDelQr(qr({ ...DATOS, tipoCmp: 2 }))?.tipo).toBeNull();
  });
  it('descarta lo que no es de ARCA o viene roto', () => {
    expect(datosDelQr('https://mpago.la/123')).toBeNull();
    expect(datosDelQr(qr(DATOS, 'afip.gob.ar.malo.com'))).toBeNull();
    expect(datosDelQr('https://www.afip.gob.ar/fe/qr/?p=%%%')).toBeNull();
    expect(datosDelQr(qr({ ...DATOS, nroCmp: 0 }))).toBeNull();
    expect(datosDelQr('hola')).toBeNull();
  });
});

describe('importesDelTexto', () => {
  it('neto e IVA que cierran con el total', () => {
    expect(importesDelTexto([2, 5000, 1050, 10000, 2100, 12100], 12100)).toEqual({
      neto: 10000,
      iva: 2100,
      otros: 0,
    });
  });
  it('con dos percepciones', () => {
    expect(importesDelTexto([10000, 2100, 300, 150, 12550], 12550)).toEqual({
      neto: 10000,
      iva: 2100,
      otros: 450,
    });
  });
  it('10,5 %, con un centavo de redondeo', () => {
    expect(importesDelTexto([999.99, 104.99, 1104.98], 1104.98)).toEqual({
      neto: 999.99,
      iva: 104.99,
      otros: 0,
    });
  });
  it('no adivina con dos alícuotas ni si no cierra', () => {
    expect(importesDelTexto([10000, 2100, 5000, 525, 17625], 17625)).toBeNull();
    expect(importesDelTexto([10000, 2100, 13000], 13000)).toBeNull();
    expect(importesDelTexto([], 100)).toBeNull();
  });
});

describe('rutaAdjunto', () => {
  it('usa la huella y el tipo real, no el nombre', async () => {
    const pdf = new File(['%PDF-1.7 x'], 'foto.jpg');
    expect(await rutaAdjunto(pdf)).toEqual({
      ruta: expect.stringMatching(/^[0-9a-f]{64}\.pdf$/) as string,
      mime: 'application/pdf',
    });
  });
  it('rechaza otros archivos', async () => {
    await expect(rutaAdjunto(new File(['<html>'], 'a.pdf'))).rejects.toThrow(/PDF o una/);
  });
});
