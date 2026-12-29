/**
 * Adjuntar la factura de un proveedor en «Cargar comprobante»: se lee el QR de
 * un PDF y de una foto torcida, se completan los datos y se guarda el archivo.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { sinTutoriales } from './sin-tutoriales';
import QRCode from 'qrcode';

// Leer un PDF carga pdf.js entero: con la máquina ocupada tarda mucho más que el resto.
test.setTimeout(420_000);

const PROVEEDOR = {
  id: 'p1',
  razon_social: 'Proveedor de prueba',
  cuit: '30-71111111-1',
  activo: true,
};
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

async function factura(browser: Browser, formato: 'pdf' | 'foto', cuit = 30711111111) {
  const qr = `https://www.afip.gob.ar/fe/qr/?p=${Buffer.from(
    JSON.stringify({
      ver: 1,
      fecha: '2026-12-10',
      cuit,
      ptoVta: 12,
      tipoCmp: 1,
      nroCmp: 3456,
      importe: 125500,
      moneda: 'PES',
      ctz: 1,
      tipoDocRec: 80,
      nroDocRec: 30715187821,
      tipoCodAut: 'E',
      codAut: 76123456789012,
    }),
  ).toString('base64')}`;
  const page = await browser.newPage({
    viewport: { width: 900, height: 1270 },
    // La foto, con la resolución de un teléfono.
    deviceScaleFactor: formato === 'foto' ? 3 : 1,
  });
  await page.setContent(`
    <body style="font:16px sans-serif;background:#999;margin:0">
    <div style="background:#fdfcf7;padding:40px;margin:${formato === 'foto' ? '40px' : '0'};height:1080px;${formato === 'foto' ? 'transform:rotate(5deg)' : ''}">
    <h1>FACTURA A</h1><p>Punto de Venta: 00012 Comp. Nro: 00003456</p>
    <p>Envase x 1000 · 50,00 · $ 50.000,00</p><p>Tapa x 1000 · 50,00 · $ 50.000,00</p>
    <p>Importe Neto Gravado: $ 100.000,00</p><p>IVA 21%: $ 21.000,00</p>
    <p>Percepción IIBB: $ 4.500,00</p><p>Importe Total: $ 125.500,00</p>
    <img src="${await QRCode.toDataURL(qr)}" width="150"></div>`);
  const buffer =
    formato === 'pdf'
      ? await page.pdf({ format: 'A4', printBackground: true })
      : await page.screenshot({ type: 'jpeg', quality: 70 });
  await page.close();
  return formato === 'pdf'
    ? { name: 'factura.pdf', mimeType: 'application/pdf', buffer }
    : { name: 'foto.jpg', mimeType: 'image/jpeg', buffer };
}

const FACTURA_CC = {
  proveedor_id: 'p1',
  fecha: '2026-12-10',
  movimiento: 'COMPROBANTE',
  detalle_tipo: 'FACTURA_A',
  referencia: '0012-00003456',
  comprobante_id: 'c1',
  pago_id: null,
  ajuste_id: null,
  debe: 125500,
  haber: 0,
  vencimiento_pago: null,
  empresa: '30715187821',
};
const PAGO_CC = {
  ...FACTURA_CC,
  fecha: '2026-12-15',
  movimiento: 'PAGO',
  detalle_tipo: 'TRANSFERENCIA',
  referencia: 'T-77',
  comprobante_id: null,
  pago_id: 'g1',
  debe: 0,
  haber: 100000,
};

async function abrir(
  page: Page,
  anteriores: object[] = [],
  desdeFicha = true,
  cuenta: object[] = [],
) {
  const guardado: {
    ruta?: string;
    fila?: Record<string, unknown>;
    bytes?: Buffer;
    ajuste?: Record<string, unknown>;
  } = {};
  const exp = Math.floor(Date.now() / 1000) + 86400;
  const id = '00000000-0000-4000-8000-000000000001';
  const claims = { sub: id, exp, role: 'authenticated', rol: 'ADMINISTRACION' };
  await sinTutoriales(page);
  await page.addInitScript(
    (s) => localStorage.setItem('sb-falso-auth-token', s),
    JSON.stringify({
      access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ ...claims, roles: ['ADMINISTRACION'] })}.firma`,
      refresh_token: 'r',
      token_type: 'bearer',
      expires_in: 86400,
      expires_at: exp,
      user: { id, aud: 'authenticated', role: 'authenticated', email: 'demo@x.test' },
    }),
  );
  await page.route('http://falso.supabase.test/**', async (route) => {
    const pedido = route.request();
    const { pathname } = new URL(pedido.url());
    const una = (pedido.headers()['accept'] ?? '').includes('vnd.pgrst.object');
    if (pathname.includes('/storage/v1/object/')) {
      if (pedido.method() === 'POST') {
        guardado.ruta = pathname.split('/').pop()!;
        return route.fulfill({ json: { Key: guardado.ruta, Id: 'o1' } });
      }
      return route.fulfill({ body: guardado.bytes!, contentType: 'application/pdf' });
    }
    if (pathname.endsWith('/proveedores')) return route.fulfill({ json: [PROVEEDOR] });
    if (pathname.endsWith('/comprobantes_proveedor')) {
      if (pedido.method() === 'POST') {
        guardado.fila = pedido.postDataJSON() as Record<string, unknown>;
        return route.fulfill({ status: 201, json: null });
      }
      return route.fulfill({
        json: guardado.fila ? [{ id: 'c1', ...guardado.fila }] : anteriores,
      });
    }
    if (pathname.endsWith('/v_cuenta_corriente_proveedores'))
      return route.fulfill({
        json: guardado.ajuste
          ? [
              ...cuenta,
              {
                ...PAGO_CC,
                fecha: '2026-12-29',
                movimiento: 'AJUSTE_ACREEDOR',
                detalle_tipo: 'AJUSTE_ACREEDOR',
                referencia: 'se transfirió menos',
                pago_id: null,
                ajuste_id: 'a1',
                debe: 10000,
                haber: 0,
              },
            ]
          : guardado.fila
            ? [FACTURA_CC]
            : cuenta,
      });
    if (pathname.endsWith('/ajustes_proveedor')) {
      guardado.ajuste = pedido.postDataJSON() as Record<string, unknown>;
      return route.fulfill({ status: 201, json: null });
    }
    if (pathname.endsWith('/rpc/anular_ajuste_proveedor')) {
      delete guardado.ajuste;
      return route.fulfill({ status: 200, json: null });
    }
    if (pathname.endsWith('/usuarios')) {
      const u = {
        id,
        email: 'demo@x.test',
        nombre_completo: 'Prueba',
        rol: claims.rol,
        activo: true,
      };
      return route.fulfill({ json: una ? u : [u] });
    }
    return route.fulfill({ json: una ? null : [] });
  });
  await page.goto('/cuentas-proveedores');
  if (cuenta.length) {
    await expect(page.getByRole('button', { name: 'Ajuste deudor' })).toBeVisible({
      timeout: 120_000,
    });
    return guardado;
  }
  if (!desdeFicha) {
    await page
      .getByRole('button', { name: 'Cargar factura' })
      .click({ timeout: 120_000 });
    return guardado;
  }
  await page.getByPlaceholder('Ir a un proveedor').click({ timeout: 120_000 });
  await page.getByRole('option', { name: PROVEEDOR.razon_social }).click();
  await page.getByRole('button', { name: 'Cargar comprobante' }).click();
  return guardado;
}

const modal = (page: Page) => page.getByRole('dialog', { name: 'Cargar comprobante' });
const elegir = (page: Page, archivo: Awaited<ReturnType<typeof factura>>) =>
  modal(page).locator('input[type=file]').setInputFiles(archivo);

test('PDF: completa todo, guarda el archivo y después se ve', async ({
  page,
  browser,
}) => {
  const pdf = await factura(browser, 'pdf');
  const guardado = await abrir(page);
  guardado.bytes = pdf.buffer;
  await elegir(page, pdf);
  const m = modal(page);
  await expect(m.getByText('Datos leídos del QR de ARCA')).toBeVisible({
    timeout: 120_000,
  });
  await expect(m.getByAltText('Página 1 del documento')).toBeVisible();
  await expect(m.getByLabel('Punto de venta')).toHaveValue('12');
  await expect(m.getByLabel('Número')).toHaveValue('3456');
  await expect(m.getByLabel('Fecha')).toHaveValue('10/12/2026');
  await expect(m.getByText('La factura es del CUIT')).toHaveCount(0);
  if (process.env.CAPTURAS)
    await page.screenshot({ path: 'test-results/compra-pdf.png' });
  await m.getByRole('button', { name: 'Cargar', exact: true }).click();
  await expect(m).toBeHidden({ timeout: 120_000 });
  expect(guardado.ruta).toMatch(/^[0-9a-f]{64}\.pdf$/);
  expect(guardado.fila).toMatchObject({
    tipo: 'FACTURA_A',
    empresa: '30715187821',
    punto_venta: 12,
    numero: 3456,
    fecha: '2026-12-10',
    importe_neto: 100000,
    importe_iva: 21000,
    importe_otros: 4500,
    importe_total: 125500,
    adjunto_ruta: guardado.ruta,
  });
  await page.getByRole('button', { name: 'Ver documento' }).click();
  await expect(
    page
      .getByRole('dialog', { name: /Comprobante 0012/ })
      .getByAltText('Página 1 del documento'),
  ).toBeVisible({ timeout: 120_000 });
});

test('foto torcida en el teléfono: lee el QR y pide el IVA', async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const foto = await factura(browser, 'foto');
  await abrir(page);
  await elegir(page, foto);
  const m = modal(page);
  await expect(m.getByText('completalos a mano')).toBeVisible({ timeout: 120_000 });
  await expect(m.getByLabel('Número')).toHaveValue('3456');
  const cargar = m.getByRole('button', { name: 'Cargar', exact: true });
  await expect(cargar).toBeDisabled();
  await m.getByLabel('Neto gravado').fill('100000');
  await m.getByLabel('IVA', { exact: true }).fill('21000');
  await expect(m.getByText('La factura dice')).toBeVisible();
  await m.getByLabel('Otros').fill('4500');
  await expect(m.getByText('La factura dice')).toHaveCount(0);
  await expect(cargar).toBeEnabled();
  if (process.env.CAPTURAS)
    await page.screenshot({ path: 'test-results/compra-foto.png' });
});

test('avisa si es de otro proveedor o si el archivo no sirve', async ({
  page,
  browser,
}) => {
  const otra = await factura(browser, 'pdf', 30500000007);
  await abrir(page);
  await elegir(page, otra);
  const m = modal(page);
  await expect(m.getByText('La factura es del CUIT 30500000007')).toBeVisible({
    timeout: 120_000,
  });
  await elegir(page, {
    name: 'a.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('<html>'),
  });
  await expect(m.getByText('tiene que ser un PDF o una foto')).toBeVisible();
});

test('«Cargar factura»: elige proveedor y sugiere lo de la última', async ({ page }) => {
  const guardado = await abrir(
    page,
    [
      {
        id: 'c0',
        proveedor_id: 'p1',
        tipo: 'FACTURA_A',
        fecha: '2026-11-01',
        punto_venta: 7,
        numero: 1,
        empresa: '30715187821',
        observacion: 'Envases',
        vencimiento_pago: '2026-12-01',
        importe_neto: 1000,
        importe_iva: 210,
        anulado_en: null,
      },
    ],
    false,
  );
  const m = page.getByRole('dialog', { name: 'Cargar factura' });
  const cargar = m.getByRole('button', { name: 'Cargar', exact: true });
  await expect(cargar).toBeDisabled();
  await m.getByRole('textbox', { name: 'Proveedor' }).click();
  await page.getByRole('option', { name: PROVEEDOR.razon_social }).click();
  await expect(m.getByText('Sugerido según la última factura')).toBeVisible();
  await expect(m.getByLabel('Punto de venta')).toHaveValue('7');
  await expect(m.getByLabel('Concepto / observación')).toHaveValue('Envases');
  await expect(m.getByLabel('Número')).toHaveValue('');
  await m.getByLabel('Número').fill('2');
  await m.getByLabel('Fecha').fill('10/12/2026');
  await m.getByLabel('Fecha').blur();
  await m.getByLabel('Neto gravado').fill('100');
  await expect(m.getByLabel('IVA', { exact: true })).toHaveValue('$ 21');
  await expect(m.getByLabel('Vence el pago')).toHaveValue('09/01/2027');
  await cargar.click();
  await expect(m).toBeHidden();
  expect(guardado.fila).toMatchObject({
    proveedor_id: 'p1',
    tipo: 'FACTURA_A',
    empresa: '30715187821',
    punto_venta: 7,
    numero: 2,
    vencimiento_pago: '2027-01-09',
    importe_neto: 100,
    importe_iva: 21,
    importe_total: 121,
  });
});

/** Las dos medidas que se usan: teléfono y computadora. */
const capturas = async (page: Page, nombre: string) => {
  if (!process.env.CAPTURAS) return;
  for (const [width, height] of [
    [390, 844],
    [1280, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/${nombre}-${width}.png` });
  }
};
const elegirEn = async (page: Page, m: ReturnType<typeof modal>, campo: string) => {
  await m.getByRole('textbox', { name: campo }).click();
  await page.getByRole('option', { name: PROVEEDOR.razon_social }).click();
};

test('ajuste acreedor: muestra cómo queda, se guarda y se anula', async ({ page }) => {
  const guardado = await abrir(page, [], false, [FACTURA_CC, PAGO_CC]);
  await page.getByRole('button', { name: 'Ajuste acreedor' }).click();
  const m = page.getByRole('dialog', { name: 'Ajuste acreedor' });
  const guardar = m.getByRole('button', { name: 'Guardar ajuste' });
  await expect(m.getByText('Sube lo que le debemos')).toBeVisible();
  await elegirEn(page, m, 'Proveedor');
  await m.getByText('Nail Show', { exact: true }).click();
  await m.getByLabel('Importe').fill('10000');
  const saldo = m.getByRole('status', { name: 'Cómo queda el saldo' });
  await expect(saldo).toContainText('ahora: Le debemos $ 25.500');
  await expect(saldo).toContainText('Después del ajuste: Le debemos $ 35.500');
  await m.getByRole('textbox', { name: 'Pago que corrige' }).click();
  await page.getByRole('option', { name: /T-77/ }).click();
  await expect(guardar).toBeDisabled();
  await m.getByLabel('Motivo').fill('se transfirió menos');
  await capturas(page, 'ajuste-acreedor');
  await guardar.click();
  await expect(m).toBeHidden();
  expect(guardado.ajuste).toMatchObject({
    tipo: 'ACREEDOR',
    proveedor_id: 'p1',
    empresa: '30715187821',
    importe: 10000,
    motivo: 'se transfirió menos',
    pago_id: 'g1',
  });
  await page.getByPlaceholder('Ir a un proveedor').click();
  await page.getByRole('option', { name: PROVEEDOR.razon_social }).click();
  const fila = page.getByRole('row', { name: /ajuste acreedor/ });
  await expect(fila).toBeVisible();
  await capturas(page, 'ficha');
  await fila.getByRole('button', { name: 'Anular' }).click();
  const a = page.getByRole('dialog', { name: /Anular el ajuste/ });
  await a.getByLabel('Motivo').fill('error');
  await a.getByRole('button', { name: 'Anular' }).click();
  await expect(fila).toHaveCount(0);
  await page.keyboard.press('Escape');
  await capturas(page, 'cuentas');
});

test('ajuste deudor: baja la deuda y ofrece solo facturas', async ({ page }) => {
  const guardado = await abrir(page, [], false, [FACTURA_CC, PAGO_CC]);
  await page.getByRole('button', { name: 'Ajuste deudor' }).click();
  const m = page.getByRole('dialog', { name: 'Ajuste deudor' });
  await elegirEn(page, m, 'Proveedor');
  await m.getByText('Nail Show', { exact: true }).click();
  await m.getByLabel('Importe').fill('30000');
  await expect(m.getByText('Después del ajuste: A nuestro favor $ 4.500')).toBeVisible();
  await m.getByRole('textbox', { name: 'Factura que corrige' }).click();
  await expect(page.getByRole('option')).toHaveCount(1);
  await page.getByRole('option', { name: /0012-00003456/ }).click();
  await m.getByLabel('Motivo').fill('facturó de más');
  await capturas(page, 'ajuste-deudor');
  await m.getByRole('button', { name: 'Guardar ajuste' }).click();
  await expect(m).toBeHidden();
  expect(guardado.ajuste).toMatchObject({ tipo: 'DEUDOR', comprobante_id: 'c1' });
});

test('resumen bancario: suma los renglones y guarda el detalle', async ({ page }) => {
  const guardado = await abrir(page, [], false, [FACTURA_CC]);
  await page.getByRole('button', { name: 'Resumen bancario' }).click();
  const m = page.getByRole('dialog', { name: 'Resumen bancario' });
  const cargar = m.getByRole('button', { name: 'Cargar resumen' });
  await expect(m.getByText('compras hechas con la tarjeta no van acá')).toBeVisible();
  await elegirEn(page, m, 'Banco');
  await m.getByText('Nail Show', { exact: true }).click();
  await m.getByLabel('Fecha del resumen').fill('20/12/2026');
  await m.getByLabel('Fecha del resumen').blur();
  await m.getByLabel('N.° de resumen').fill('4321');
  await expect(cargar).toBeDisabled();
  await m.getByLabel('Mantenimiento y comisiones, sin IVA').fill('10000');
  await expect(m.getByLabel('IVA', { exact: true })).toHaveValue('$ 2.100');
  await m.getByLabel('Impuesto de sellos').fill('120');
  await expect(m.getByText('Total $ 12.220')).toBeVisible();
  await capturas(page, 'resumen');
  await cargar.scrollIntoViewIfNeeded();
  await capturas(page, 'resumen-abajo');
  await cargar.click();
  await expect(m).toBeHidden();
  expect(guardado.fila).toMatchObject({
    tipo: 'RESUMEN_BANCARIO',
    proveedor_id: 'p1',
    empresa: '30715187821',
    fecha: '2026-12-20',
    referencia: '4321',
    importe_total: 12220,
    detalle: [
      { concepto: 'MANTENIMIENTO', importe: 10000, alicuota: 21, iva: 2100 },
      { concepto: 'SELLOS', importe: 120 },
    ],
  });
});
