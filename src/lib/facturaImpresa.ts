/**
 * Cuentas de la factura impresa: URL del QR de ARCA, importe en letras y
 * reparto de los renglones en hojas. Todo puro, sin red ni pantalla.
 */

import type { Factura } from './consultasFacturacion';

/**
 * URL del QR obligatorio (RG 4892/2020), versión 1 del formato:
 * https://www.arca.gob.ar/fe/qr/documentos/QRespecificaciones.pdf
 * El documento del receptor va solo si está identificado.
 */
export function urlQrArca(
  f: Pick<
    Factura,
    | 'fecha'
    | 'cuit_emisor'
    | 'punto_venta'
    | 'codigo_arca'
    | 'numero'
    | 'importe_total'
    | 'receptor_doc_tipo'
    | 'receptor_doc_numero'
    | 'cae'
  >,
): string {
  if (!f.cae || f.numero === null)
    throw new Error('Sin CAE no hay factura para imprimir (RN-58).');
  const identificado = Number(f.receptor_doc_numero) > 0;
  const datos = {
    ver: 1,
    fecha: f.fecha,
    cuit: Number(f.cuit_emisor),
    ptoVta: f.punto_venta,
    tipoCmp: f.codigo_arca,
    nroCmp: f.numero,
    importe: Number(f.importe_total),
    moneda: 'PES',
    ctz: 1,
    ...(identificado && {
      tipoDocRec: f.receptor_doc_tipo,
      nroDocRec: Number(f.receptor_doc_numero),
    }),
    tipoCodAut: 'E',
    codAut: Number(f.cae),
  };
  return `https://www.arca.gob.ar/fe/qr/?p=${encodeURIComponent(btoa(JSON.stringify(datos)))}`;
}

const HASTA_29 =
  'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve'.split(
    ' ',
  );
const DECENAS = 'treinta cuarenta cincuenta sesenta setenta ochenta noventa'.split(' ');
const CENTENAS =
  'ciento doscientos trescientos cuatrocientos quinientos seiscientos setecientos ochocientos novecientos'.split(
    ' ',
  );

function menorQueMil(n: number): string {
  if (n === 100) return 'cien';
  const centena = n >= 100 ? CENTENAS[Math.floor(n / 100) - 1] : '';
  const r = n % 100;
  const resto =
    r === 0
      ? ''
      : r < 30
        ? HASTA_29[r]
        : `${DECENAS[Math.floor(r / 10) - 3]}${r % 10 ? ` y ${HASTA_29[r % 10]}` : ''}`;
  return [centena, resto].filter(Boolean).join(' ');
}

/** «uno» delante de mil, millones o pesos: «veintiún mil», «un peso». */
const apocope = (s: string) =>
  s.replace(/veintiuno$/, 'veintiún').replace(/(^| )uno$/, '$1un');

function enteroEnLetras(n: number): string {
  if (n === 0) return 'cero';
  const millones = Math.floor(n / 1e6);
  const miles = Math.floor(n / 1000) % 1000;
  const resto = n % 1000;
  return [
    millones === 0
      ? ''
      : millones === 1
        ? 'un millón'
        : `${apocope(enteroEnLetras(millones))} millones`,
    miles === 0 ? '' : miles === 1 ? 'mil' : `${apocope(menorQueMil(miles))} mil`,
    resto === 0 ? '' : menorQueMil(resto),
  ]
    .filter(Boolean)
    .join(' ');
}

/** 135400.5 → «Ciento treinta y cinco mil cuatrocientos pesos con 50/100». */
export function importeEnLetras(importe: number): string {
  const centavos = Math.round(importe * 100);
  const entero = Math.floor(centavos / 100);
  const texto = apocope(enteroEnLetras(entero));
  const moneda =
    entero === 1 ? 'peso' : entero > 0 && entero % 1e6 === 0 ? 'de pesos' : 'pesos';
  return `${texto[0]!.toUpperCase()}${texto.slice(1)} ${moneda} con ${String(centavos % 100).padStart(2, '0')}/100`;
}

/**
 * Renglones por hoja A4. La última lleva además los totales, el CAE y el QR:
 * entran menos. Son los que caben con el alto fijo de renglón de la hoja.
 */
export const RENGLONES_ULTIMA = 20;
export const RENGLONES_INTERMEDIA = 32;

/** Reparte en hojas; la última nunca queda solo con los totales. */
export function repartirEnHojas<T>(renglones: T[]): T[][] {
  const hojas: T[][] = [];
  let resto = renglones;
  while (resto.length > RENGLONES_ULTIMA) {
    const n = Math.min(RENGLONES_INTERMEDIA, resto.length - 1);
    hojas.push(resto.slice(0, n));
    resto = resto.slice(n);
  }
  return [...hojas, resto];
}
