/**
 * Documento de una factura de compra: se dibuja para verlo en la app y se leen
 * sus datos. Todo pasa en el navegador: nada sale a un servicio externo.
 *
 * Los datos salen del QR que ARCA exige en todo comprobante electrónico (tipo,
 * punto de venta, número, fecha, CUIT del emisor y total), así que no dependen
 * del diseño de cada proveedor y sirven también en una foto. El QR no trae el
 * IVA: en un PDF se busca entre sus números; en una foto se completa a mano.
 *
 * Especificación: arca.gob.ar/fe/qr/documentos/QRespecificaciones.pdf
 */
import { z } from 'zod';
import type { TipoComprobanteProveedor } from './consultasCompras';
import { abrirPdf, huellaPdf, numeroAr } from './facturaX';

const MAX_BYTES = 10 * 1024 * 1024;
/** Más páginas no se dibujan: una factura entra en pocas. */
const MAX_DIBUJADAS = 6;

/** Código de ARCA → tipo en la app. 201 a 213: factura de crédito electrónica MiPyME. */
const TIPO_ARCA: Record<number, TipoComprobanteProveedor> = {
  1: 'FACTURA_A',
  3: 'NOTA_CREDITO_A',
  6: 'FACTURA_B',
  8: 'NOTA_CREDITO_B',
  11: 'FACTURA_C',
  13: 'NOTA_CREDITO_C',
  201: 'FACTURA_A',
  203: 'NOTA_CREDITO_A',
  206: 'FACTURA_B',
  208: 'NOTA_CREDITO_B',
  211: 'FACTURA_C',
  213: 'NOTA_CREDITO_C',
};

const esquemaQr = z.object({
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  cuit: z.coerce.string().regex(/^\d{11}$/),
  ptoVta: z.coerce.number().int().min(1).max(99_999),
  tipoCmp: z.coerce.number().int(),
  nroCmp: z.coerce.number().int().min(1).max(99_999_999),
  importe: z.coerce.number().positive(),
  moneda: z.string().default('PES'),
  nroDocRec: z.coerce.string().optional().catch(undefined),
});

export interface DatosQr {
  /** null: ARCA lo conoce pero la app no lo carga (nota de débito, recibo). */
  tipo: TipoComprobanteProveedor | null;
  punto_venta: number;
  numero: number;
  fecha: string;
  cuit: string;
  /** CUIT a quien se la hicieron, si el QR lo trae. */
  receptor: string | null;
  total: number;
  enPesos: boolean;
}

/** Datos del QR de ARCA, o null si el QR es de otra cosa (pago, sitio web). */
export function datosDelQr(texto: string): DatosQr | null {
  try {
    const url = new URL(texto);
    if (!/(^|\.)(afip|arca)\.gob\.ar$/.test(url.hostname)) return null;
    // Un «+» del base64 sin escapar llega como espacio.
    const p = (url.searchParams.get('p') ?? '').replace(/ /g, '+');
    const d = esquemaQr.parse(JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/'))));
    return {
      tipo: TIPO_ARCA[d.tipoCmp] ?? null,
      punto_venta: d.ptoVta,
      numero: d.nroCmp,
      fecha: d.fecha,
      cuit: d.cuit,
      receptor: d.nroDocRec ?? null,
      total: d.importe,
      enPesos: d.moneda === 'PES',
    };
  } catch {
    return null;
  }
}

export interface Importes {
  neto: number;
  iva: number;
  otros: number;
}

/**
 * Neto, IVA y otros de una factura A, buscados entre los números del PDF: un
 * neto y su IVA exacto, y lo que falte para el total (percepciones) también
 * escrito en la hoja. Si no cierra, o hay más de una alícuota, null: se completa
 * a mano, no se adivina.
 */
export function importesDelTexto(numeros: number[], total: number): Importes | null {
  const c = [...new Set(numeros.map((n) => Math.round(n * 100)))].filter((n) => n > 0);
  const hay = new Set(c);
  const T = Math.round(total * 100);
  const TASAS = [0.21, 0.105, 0.27];
  // El IVA puede venir sumado por renglón: unos centavos de diferencia.
  const esIva = (neto: number, iva: number) =>
    TASAS.some((t) => Math.abs(Math.round(neto * t) - iva) <= 2);
  for (const neto of c.filter((n) => n < T).sort((a, b) => b - a)) {
    for (const tasa of TASAS) {
      const esperado = Math.round(neto * tasa);
      const iva = [0, 1, -1, 2, -2].map((d) => esperado + d).find((v) => hay.has(v));
      if (iva === undefined || iva <= 0) continue;
      const otros = T - neto - iva;
      // Lo que falta es otro neto con su IVA: hay dos alícuotas.
      if (c.some((x) => x < otros && hay.has(otros - x) && esIva(x, otros - x)))
        return null;
      const cierra =
        otros === 0 ||
        (otros > 0 && (hay.has(otros) || c.some((x) => x < otros && hay.has(otros - x))));
      if (cierra) return { neto: neto / 100, iva: iva / 100, otros: otros / 100 };
    }
  }
  return null;
}

/** Tipo del archivo por su contenido, no por su nombre. */
async function tipoDeArchivo(archivo: File) {
  const b = new Uint8Array(await archivo.slice(0, 1024).arrayBuffer());
  const s = String.fromCharCode(...b);
  if (s.startsWith('\xff\xd8\xff')) return { ext: 'jpg', mime: 'image/jpeg' } as const;
  if (s.startsWith('\x89PNG')) return { ext: 'png', mime: 'image/png' } as const;
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP')
    return { ext: 'webp', mime: 'image/webp' } as const;
  if (s.includes('%PDF-')) return { ext: 'pdf', mime: 'application/pdf' } as const;
  throw new Error('El archivo tiene que ser un PDF o una foto (JPG, PNG o WebP).');
}

/** Nombre con el que se guarda: la huella del archivo y su extensión. */
export async function rutaAdjunto(archivo: File) {
  if (archivo.size > MAX_BYTES) throw new Error('El archivo pesa más de 10 MB.');
  const { ext, mime } = await tipoDeArchivo(archivo);
  return { ruta: `${await huellaPdf(archivo)}.${ext}`, mime };
}

export interface DocumentoLeido {
  /** Cada página dibujada, para mostrarla. */
  paginas: string[];
  qr: DatosQr | null;
  /** Solo de un PDF con texto y una clase A. */
  importes: Importes | null;
}

function lienzo(ancho: number, alto: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(ancho);
  canvas.height = Math.round(alto);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('El navegador no pudo dibujar el documento.');
  return { canvas, ctx };
}

/** Busca el QR en la página entera y, si no aparece, en pedazos y más chica. */
async function buscarQr(canvas: HTMLCanvasElement): Promise<DatosQr | null> {
  const { default: jsQR } = await import('jsqr');
  const { width: w, height: h } = canvas;
  const mitades = [0, h / 4, h / 2].map((y) => [0, y, w, h / 2] as const);
  for (const [x, y, an, al] of [[0, 0, w, h] as const, ...mitades]) {
    for (const escala of [1, 0.5]) {
      const { ctx, canvas: c } = lienzo(an * escala, al * escala);
      ctx.drawImage(canvas, x, y, an, al, 0, 0, c.width, c.height);
      const px = ctx.getImageData(0, 0, c.width, c.height);
      const qr = jsQR(px.data, px.width, px.height);
      const datos = qr && datosDelQr(qr.data);
      if (datos) return datos;
    }
  }
  return null;
}

/** Dibuja el documento. Con `leer`, además busca sus datos. */
export async function leerDocumento(
  archivo: File,
  leer: boolean,
): Promise<DocumentoLeido> {
  if (archivo.size > MAX_BYTES) throw new Error('El archivo pesa más de 10 MB.');
  const { ext } = await tipoDeArchivo(archivo);
  const lienzos: HTMLCanvasElement[] = [];
  const numeros: number[] = [];
  if (ext === 'pdf') {
    const doc = await abrirPdf(archivo);
    try {
      for (let n = 1; n <= Math.min(doc.numPages, MAX_DIBUJADAS); n++) {
        const pagina = await doc.getPage(n);
        const base = pagina.getViewport({ scale: 1 });
        const viewport = pagina.getViewport({
          scale: Math.min(3, 2400 / Math.max(base.width, base.height)),
        });
        const { canvas } = lienzo(viewport.width, viewport.height);
        // «print» no espera los cuadros de la pantalla: con «display» se frena si la
        // máquina está cargada o la pestaña queda atrás.
        await pagina.render({ canvas, viewport, intent: 'print' }).promise;
        lienzos.push(canvas);
        for (const i of (await pagina.getTextContent()).items)
          if ('str' in i)
            for (const t of i.str.split(/\s+/)) {
              const v = numeroAr(t);
              if (v !== null) numeros.push(v);
            }
      }
    } finally {
      await doc.destroy();
    }
  } else {
    // createImageBitmap endereza la foto según su orientación.
    const foto = await createImageBitmap(archivo);
    const escala = Math.min(1, 3200 / Math.max(foto.width, foto.height));
    const { canvas, ctx } = lienzo(foto.width * escala, foto.height * escala);
    ctx.drawImage(foto, 0, 0, canvas.width, canvas.height);
    foto.close();
    lienzos.push(canvas);
  }
  let qr: DatosQr | null = null;
  if (leer)
    for (const c of lienzos) {
      qr = await buscarQr(c);
      if (qr) break;
    }
  return {
    paginas: lienzos.map((c) => c.toDataURL('image/jpeg', 0.85)),
    qr,
    importes: qr?.tipo?.endsWith('_A') ? importesDelTexto(numeros, qr.total) : null,
  };
}
