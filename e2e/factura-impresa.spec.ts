/**
 * Factura impresa: A, B, C y nota de crédito de homologación, en pantalla a 390
 * y 1280 px y como PDF A4. Lee el QR de la hoja y comprueba su dirección. Una
 * PENDIENTE no se imprime ni entrando por la dirección (RN-58).
 * Capturas: CAPTURAS=1 npx playwright test factura-impresa → test-results/.
 */
import { expect, test, type Page } from '@playwright/test';
import { sinTutoriales } from './sin-tutoriales';

const EMISOR = {
  razon_social: 'EMISOR DE PRUEBA S.R.L.',
  condicion_iva: 'RESPONSABLE_INSCRIPTO',
  domicilio: 'Calle 1 N° 100 e/ 2 y 3',
  localidad: 'La Plata',
  codigo_postal: 'B1900',
  provincia: 'Buenos Aires',
  email: 'prueba@example.com',
  iibb: '20409378472',
  inicio_actividades: '2020-01-02',
  logo: '/marca-nailshow.png',
};
const RECEPTOR = {
  razon_social: 'Comercio de prueba',
  condicion_iva: 'RESPONSABLE_INSCRIPTO',
  tipo_documento: 'CUIT',
  numero_documento: '30711111111',
  domicilio: 'Av. 7 N° 1234',
  localidad: 'La Plata',
  provincia: 'Buenos Aires',
  condicion_venta: 'Transferencia',
};
const renglon = (i: number, cantidad: number, lista: number, bonif: number) => {
  const precio = Math.round(lista * (100 - bonif)) / 100;
  return {
    id: `r${i}`,
    codigo: String(360 + i),
    descripcion:
      i % 3
        ? `Crema humectante para manos ${i}`
        : `Removedor de esmalte semipermanente sin acetona con vitamina E y aceite de almendras, bidón de 5 litros ${i}`,
    cantidad,
    precio_lista_iva: lista,
    bonificacion_pct: bonif,
    precio_iva: precio,
    alicuota_iva: 21,
    subtotal_iva: cantidad * precio,
  };
};
const BASE = {
  id: 'f1',
  comprobante: 'FACTURA',
  ambiente: 'HOMOLOGACION',
  estado: 'AUTORIZADA',
  cuit_emisor: '20409378472',
  tipo: 'A',
  codigo_arca: 1,
  punto_venta: 4,
  numero: 123,
  fecha: '2026-12-17',
  receptor_doc_tipo: 80,
  receptor_doc_numero: '30711111111',
  importe_neto: 111900.83,
  importe_iva: 23499.17,
  importe_total: 135400,
  alicuotas: [{ Id: 5, BaseImp: 111900.83, Importe: 23499.17, alicuota: 21 }],
  cae: '76123456789012',
  cae_vencimiento: '2026-12-27',
  motivo: null,
  motivo_rechazo: null,
  emisor_datos: EMISOR,
  receptor_datos: RECEPTOR,
  renglones: [renglon(1, 4, 8500, 2), renglon(2, 4, 31900, 20)],
  asociada: null,
};
const MUCHOS = Array.from({ length: 60 }, (_, i) => renglon(i + 1, 2, 1000 + i, 0));
const CASOS = {
  A: BASE,
  B: {
    ...BASE,
    tipo: 'B',
    codigo_arca: 6,
    receptor_doc_tipo: 99,
    receptor_doc_numero: '0',
    receptor_datos: {
      ...RECEPTOR,
      razon_social: 'Consumidor final',
      condicion_iva: 'CONSUMIDOR_FINAL',
      tipo_documento: 'SIN_IDENTIFICAR',
      numero_documento: '0',
      domicilio: null,
      localidad: null,
      provincia: null,
    },
  },
  C: {
    ...BASE,
    tipo: 'C',
    codigo_arca: 11,
    importe_neto: 135400,
    importe_iva: 0,
    alicuotas: [],
    emisor_datos: { ...EMISOR, condicion_iva: 'MONOTRIBUTO', logo: null },
  },
  NC: {
    ...BASE,
    comprobante: 'NOTA_CREDITO',
    codigo_arca: 3,
    motivo: 'Precio mal cargado',
    asociada: { tipo: 'A', punto_venta: 4, numero: 122, fecha: '2026-12-16' },
  },
  larga: {
    ...BASE,
    renglones: MUCHOS,
    importe_total: MUCHOS.reduce((a, r) => a + r.subtotal_iva, 0),
  },
  justa: { ...BASE, tipo: 'B', codigo_arca: 6, renglones: MUCHOS.slice(0, 20) },
  pendiente: { ...BASE, estado: 'PENDIENTE', cae: null },
};

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
async function abrir(page: Page, factura: unknown, ruta: string) {
  const exp = Math.floor(Date.now() / 1000) + 86400;
  const id = '00000000-0000-4000-8000-000000000001';
  const sesion = {
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, exp, role: 'authenticated', rol: 'ADMINISTRACION', roles: ['ADMINISTRACION'], app_metadata: { rol: 'ADMINISTRACION' } })}.firma`,
    refresh_token: 'r',
    token_type: 'bearer',
    expires_in: 86400,
    expires_at: exp,
    user: { id, aud: 'authenticated', role: 'authenticated', email: 'demo@x.test' },
  };
  await sinTutoriales(page);
  await page.addInitScript(
    (s) => localStorage.setItem('sb-falso-auth-token', s),
    JSON.stringify(sesion),
  );
  await page.route('http://falso.supabase.test/**', (route) => {
    const url = new URL(route.request().url());
    const una = (route.request().headers()['accept'] ?? '').includes('vnd.pgrst.object');
    if (url.pathname.endsWith('/facturas')) return route.fulfill({ json: [factura] });
    if (url.pathname.endsWith('/usuarios')) {
      const u = {
        id,
        email: 'demo@x.test',
        nombre_completo: 'Prueba',
        rol: 'ADMINISTRACION',
        activo: true,
      };
      return route.fulfill({ json: una ? u : [u] });
    }
    return route.fulfill({ json: una ? null : [] });
  });
  await page.goto(ruta);
  // La primera carga tarda con la máquina ocupada: se espera acá, una vez.
  await page
    .locator('a:has-text("Volver a Facturas"), h1, h2')
    .first()
    .waitFor({ timeout: 60_000 });
}

for (const ancho of [390, 1280])
  for (const caso of ['A', 'B', 'C', 'NC'] as const)
    test(`${caso} a ${ancho} px: contenido y QR`, async ({ page }) => {
      await page.setViewportSize({ width: ancho, height: 900 });
      const f = CASOS[caso];
      await abrir(page, f, '/facturas/f1/imprimir');
      const hoja = page.locator('.hoja-factura');
      await expect(hoja).toHaveCount(1);
      await expect(hoja).toContainText('00004-00000123');
      await expect(hoja).toContainText('SIN VALIDEZ FISCAL · HOMOLOGACIÓN');
      await expect(hoja).toContainText('Ciento treinta y cinco mil cuatrocientos pesos');
      await expect(hoja).toContainText('76123456789012');
      await expect(hoja).toContainText('Hoja 1 de 1');
      await expect(hoja).toContainText(
        `Código N° ${String(f.codigo_arca).padStart(2, '0')}`,
      );
      const transparencia = page.getByText('Régimen de Transparencia Fiscal');
      await expect(transparencia).toHaveCount(caso === 'B' ? 1 : 0);
      await expect(page.getByText('Neto gravado')).toHaveCount(
        caso === 'A' || caso === 'NC' ? 1 : 0,
      );
      if (caso === 'NC') await expect(hoja).toContainText('Factura A 00004-00000122');
      await expect(page.getByRole('button', { name: /Imprimir/ })).toBeEnabled();
      // La página no se desborda: en el teléfono se desliza la hoja.
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        ),
      ).toBeLessThanOrEqual(0);
      if (process.env.CAPTURAS) {
        await page.screenshot({
          path: `test-results/factura-${caso}-${ancho}.png`,
          fullPage: true,
        });
        await page.locator('.facturas-impresas').screenshot({
          path: `test-results/hoja-${caso}-${ancho}.png`,
        });
      }
    });

async function hojasPdf(page: Page, nombre: string) {
  const pdf = await page.pdf({
    preferCSSPageSize: true,
    printBackground: true,
    ...(process.env.CAPTURAS && { path: `test-results/${nombre}.pdf` }),
  });
  return (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
}

for (const [caso, hojas] of [
  ['A', 1],
  ['B', 1],
  ['justa', 1],
  ['larga', 3],
] as const)
  test(`${caso}: ${hojas} hoja(s) A4 en el PDF, QR en la última`, async ({ page }) => {
    await abrir(page, CASOS[caso], '/facturas/f1/imprimir');
    await expect(page.getByTestId('qr-arca')).toHaveCount(1);
    await expect(page.locator('.hoja-factura')).toHaveCount(hojas);
    await expect(page.locator('.hoja-factura').last()).toContainText(
      `Hoja ${hojas} de ${hojas}`,
    );
    await expect(
      page.locator('.hoja-factura').last().getByTestId('qr-arca'),
    ).toBeVisible();
    // Nada se corta: el contenido entra en el alto de la hoja.
    for (const h of await page.locator('.hoja-factura').all())
      expect(
        await h.evaluate((e) => {
          const pie = e.querySelector('.factura-pie')!.getBoundingClientRect();
          const tabla = e.querySelector('table')!.getBoundingClientRect();
          return (
            pie.top >= tabla.bottom && pie.bottom <= e.getBoundingClientRect().bottom
          );
        }),
      ).toBe(true);
    expect(await hojasPdf(page, `factura-${caso}`)).toBe(hojas);
  });

for (const caso of ['larga', 'NC'] as const)
  test(`Athene, ${caso}: un solo concepto por el total, en una hoja`, async ({
    page,
  }) => {
    const f = CASOS[caso];
    await abrir(
      page,
      { ...f, concepto_impreso: 'PRODUCTOS DE BELLEZA PARA UÑAS' },
      '/facturas/f1/imprimir',
    );
    await expect(page.locator('.hoja-factura')).toHaveCount(1);
    const filas = page.locator('.factura-renglones tbody tr');
    await expect(filas).toHaveCount(1);
    const total = f.importe_total.toLocaleString('es-AR', { minimumFractionDigits: 2 });
    await expect(filas.locator('td')).toHaveText([
      '',
      'PRODUCTOS DE BELLEZA PARA UÑAS',
      '1',
      'unidad',
      `$ ${total}`,
      '0 %',
      '21 %',
      `$ ${total}`,
    ]);
    if (process.env.CAPTURAS)
      await page
        .locator('.hoja-factura')
        .screenshot({ path: `test-results/hoja-athene-${caso}.png` });
  });

test('una pendiente no se imprime por la dirección ni ofrece el botón', async ({
  page,
}) => {
  await abrir(page, CASOS.pendiente, '/facturas/f1/imprimir');
  await expect(page.getByText('no está autorizada por ARCA')).toBeVisible();
  await expect(page.locator('.hoja-factura')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Imprimir/ })).toHaveCount(0);
});

for (const [caso, n] of [
  ['A', 1],
  ['pendiente', 0],
] as const)
  test(`lista de facturas, ${caso}: ${n} botón de imprimir`, async ({ page }) => {
    await abrir(page, CASOS[caso], '/facturas');
    await expect(page.getByText('0004-').first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ver / imprimir' })).toHaveCount(n);
  });

/* Nota de crédito sobre una factura de Holistor (D-nc-factura-holistor-1). */
const EXTERNA = {
  ...CASOS.NC,
  renglones: [],
  asociada: null,
  externa: { tipo: 'A', punto_venta: 20, numero: 555, fecha: '2026-12-10' },
};

test('nota sobre factura de Holistor: lista e impresión', async ({ page }) => {
  await abrir(page, EXTERNA, '/facturas');
  await expect(page.getByText('Factura de Holistor A')).toBeVisible();
  await page.goto('/facturas/f1/imprimir');
  const hoja = page.locator('.hoja-factura');
  await expect(hoja).toContainText('Crédito sobre factura A 00020-00000555');
  await expect(page.getByTestId('qr-arca')).toBeVisible();
});

for (const ancho of [390, 1280])
  test(`formulario de la nota externa a ${ancho} px`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    await abrir(page, EXTERNA, '/facturas');
    await page.route('**/rest/v1/configuracion_fiscal*', (r) =>
      r.fulfill({
        json: [
          {
            id: 'e1',
            razon_social: 'EMISOR DE PRUEBA S.R.L.',
            cuit_emisor: '20409378472',
            condicion_iva: 'RESPONSABLE_INSCRIPTO',
            ambiente: 'HOMOLOGACION',
            vigente: true,
            puntos: [],
          },
        ],
      }),
    );
    await page.route('**/rest/v1/clientes*', (r) =>
      r.fulfill({
        json: [
          {
            id: 'c1',
            razon_social: 'Comercio de prueba',
            tipo_documento: 'CUIT',
            numero_documento: '30711111111',
          },
        ],
      }),
    );
    let enviado: unknown = null;
    await page.route('**/functions/v1/emitir-factura', (r) => {
      enviado = r.request().postDataJSON();
      return r.fulfill({
        json: { estado: 'RECHAZADA', tipo: 'A', motivo: 'Motivo de prueba' },
      });
    });
    await page.reload();
    await page
      .getByRole('button', { name: 'Nota de crédito sobre factura de Holistor' })
      .click();
    const modal = page.getByRole('dialog');
    await modal.getByRole('button', { name: 'Verificar y emitir' }).click();
    await expect(modal.getByText('Elegí el cliente.')).toBeVisible();
    expect(enviado).toBeNull();
    await modal.getByRole('textbox', { name: 'Cliente' }).click();
    await page.getByRole('option', { name: /Comercio de prueba/ }).click();
    await modal.getByLabel('Punto de venta').fill('20');
    await modal.getByLabel('Número').fill('555');
    await modal.getByLabel('Fecha de la factura').fill('2026-12-10');
    await modal.getByLabel('Importe a acreditar').fill('1000,50');
    await modal.getByLabel('Motivo').fill('Precio mal cargado');
    if (process.env.CAPTURAS)
      await page.screenshot({ path: `test-results/nc-externa-${ancho}.png` });
    await modal.getByRole('button', { name: 'Verificar y emitir' }).click();
    await expect(modal.getByText('ARCA rechazó la nota de crédito')).toBeVisible();
    expect(enviado).toEqual({
      nota_credito_externa: {
        emisor_id: 'e1',
        cliente_id: 'c1',
        tipo: 'A',
        punto_venta: 20,
        numero: 555,
        fecha: '2026-12-10',
        importe: 1000.5,
      },
      motivo: 'Precio mal cargado',
    });
  });
