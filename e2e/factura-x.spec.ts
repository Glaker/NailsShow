/**
 * Factura X emitida por la app (D-factura-x-app-1): sin pedido, desde un pedido
 * y su hoja; y las cantidades de la electrónica de un pedido de venta.
 * Capturas: CAPTURAS=1 npx playwright test factura-x → test-results/.
 */
import { expect, test, type Page } from '@playwright/test';
import { sinTutoriales } from './sin-tutoriales';

const PEDIDO = {
  id: 'v1',
  numero: 'V-0200',
  cliente: 'Comercio de prueba',
  cliente_id: 'c1',
  es_venta: true,
  estado: 'CONFIRMADO',
  forma_pago: 'Efectivo',
  fecha: '2026-12-20',
  creado_en: '2026-12-20T12:00:00Z',
  eliminado_en: null,
  entregado_en: null,
  tercero_id: null,
  productos: 2,
};
const POR_FACTURAR = [
  {
    producto_id: 'p1',
    codigo: '101',
    descripcion: 'Monómero 1 L',
    pedido: 10,
    facturado: 4,
    precio_iva: 1210,
  },
  {
    producto_id: 'p2',
    codigo: '102',
    descripcion: 'Polímero 500 g',
    pedido: 5,
    facturado: 0,
    precio_iva: 1800,
  },
];
const FACTURA_X = {
  id: 'x1',
  tipo: 'X',
  numero: '00101-00000007',
  comprobante: 'FACTURA',
  canal: 'MAYORISTA',
  cliente: 'Comercio de prueba',
  pedido_id: null,
  fecha: '2026-12-23',
  total: 2420,
  cargada_en: '2026-12-23T12:00:00Z',
  anulada_en: null,
  motivo_anulacion: null,
  renglones: [
    {
      id: 'r1',
      orden: 1,
      codigo: '101',
      descripcion: 'Monómero 1 L',
      cantidad: 2,
      precio_unitario: 1210,
      bonificacion_pct: 0,
      subtotal: 2420,
    },
  ],
  deposito_id: 'd1',
  pedido: { numero: 'V-0200' },
  emitida: {
    factura_id: null,
    condicion_venta: 'Efectivo',
    emisor_datos: {
      razon_social: 'EMISOR DE LA X',
      cuit: '20409378472',
      condicion_iva: 'MONOTRIBUTO',
      domicilio: 'Calle Falsa 123',
      localidad: 'La Plata',
      codigo_postal: 'B1900',
      iibb: '20409378472',
    },
    bonificacion_general_pct: 40,
    renglones_impresos: [
      {
        producto_id: 'p1',
        codigo: '101',
        descripcion: 'Monómero 1 L',
        cantidad: 1,
        precio_unitario: 2000,
        bonificacion_pct: 0,
        subtotal: 2000,
      },
      {
        producto_id: 'p2',
        codigo: '102',
        descripcion: 'Polímero 500 g',
        cantidad: 1,
        precio_unitario: 2140.35,
        bonificacion_pct: 5,
        subtotal: 2033.33,
      },
    ],
    receptor_datos: {
      razon_social: 'Comercio de prueba',
      condicion_iva: 'RESPONSABLE_INSCRIPTO',
      tipo_documento: 'CUIT',
      numero_documento: '30711111111',
      domicilio: 'Av. 7 N° 1234',
    },
  },
};
const RESULTADO = {
  factura_id: 'x1',
  deposito_id: 'd1',
  negativos: [],
  sin_catalogo: null,
  numero: '00101-00000007',
  total: 2420,
};

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

interface Enviado {
  x?: unknown;
  arca?: unknown;
  nota?: unknown;
  recibo?: unknown;
  conciliacion?: unknown;
  movimiento?: unknown;
}

/** Fecha local corrida en días, AAAA-MM-DD: la misma cuenta que hace el formulario. */
const dia = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function abrir(
  page: Page,
  ruta: string,
  porFacturar = POR_FACTURAR,
  cuitEmisor = '20409378472',
  tutoriales = false,
  rpc: Record<string, unknown> = {},
) {
  const enviado: Enviado = {};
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
  if (!tutoriales) await sinTutoriales(page);
  await page.addInitScript(
    (s) => localStorage.setItem('sb-falso-auth-token', s),
    JSON.stringify(sesion),
  );
  const tablas: Record<string, unknown[]> = {
    v_ventas: [PEDIDO],
    v_arranque_cuenta: [{ cliente_id: 'c1', fecha: dia(-5) }],
    pedidos: [PEDIDO],
    facturas_x: [FACTURA_X],
    clientes: [
      {
        id: 'c1',
        activo: true,
        razon_social: 'Comercio de prueba',
        tipo_documento: 'CUIT',
        numero_documento: '30711111111',
        condicion_iva: 'RESPONSABLE_INSCRIPTO',
        domicilio: 'Av. 7 N° 1234',
      },
    ],
    depositos: [
      { id: 'd1', numero: 'BER', nombre: 'Berna', activo: true },
      { id: 'd2', numero: 'PTF', nombre: 'Fábrica', activo: true },
      { id: 'd3', numero: '05', nombre: 'Materia prima', activo: true },
    ],
    depositos_holistor: [{ numero: 6, deposito_id: 'd1', cuit_emisor: null }],
    configuracion_fiscal: [
      {
        id: 'e1',
        razon_social: 'EMISOR DE PRUEBA S.R.L.',
        cuit_emisor: cuitEmisor,
        condicion_iva: 'RESPONSABLE_INSCRIPTO',
        ambiente: 'HOMOLOGACION',
        vigente: true,
        puntos: [],
      },
    ],
    productos: [
      { id: 'p1', codigo_interno: '101', nombre: 'Monómero 1 L', tercero_id: null },
    ],
    v_lista_mayorista: [
      {
        producto_id: 'p1',
        codigo_interno: '101',
        producto: 'Monómero 1 L',
        precio_promo: 1210,
        unidades_pack: 1,
      },
    ],
    pedido_renglones: [
      {
        id: 'pr1',
        pedido_id: 'v1',
        producto_id: 'p1',
        cantidad: 10,
        precio_unitario: 1000,
        alicuota_iva: 21,
        anulado: false,
      },
    ],
    v_saldos_clientes: [
      {
        cliente_id: 'c1',
        razon_social: 'Comercio de prueba',
        saldo_ab: 1500,
        saldo_x: -200,
        saldo: 1300,
        por_empresa: { '30715187821': 1500, X: -200 },
      },
      {
        cliente_id: 'c2',
        razon_social: 'Otro comercio',
        saldo: 2400,
        por_empresa: { '30717978575': 1650, X: 750 },
        conciliaciones: {
          '30717978575': { fecha: '2026-12-24', diferencia: 0 },
          X: { fecha: '2026-12-24', diferencia: -50 },
        },
      },
    ],
    proveedores: [
      { id: 'p1', razon_social: 'Proveedor de prueba', activo: true },
      { id: 'p2', razon_social: 'Acetonas de prueba', activo: true },
    ],
    v_saldos_proveedores: [
      {
        proveedor_id: 'p1',
        razon_social: 'Proveedor de prueba',
        saldo: 700,
        por_empresa: { '30717978575': 1000, X: -300 },
      },
      {
        proveedor_id: 'p2',
        razon_social: 'Acetonas de prueba',
        saldo: 0,
        por_empresa: { '30717978575': 0 },
      },
    ],
    v_cuenta_corriente_proveedores: [
      ['30717978575', 1000, 0],
      ['X', 0, 300],
    ].map(([empresa, debe, haber]) => ({
      movimiento: 'SALDO_INICIAL',
      proveedor_id: 'p1',
      fecha: '2026-12-24',
      empresa,
      debe,
      haber,
    })),
    v_cuenta_corriente_clientes: [
      ['SALDO_INICIAL', 'AB', '30715187821', 1000, 0],
      ['SALDO_INICIAL', 'X', null, 300, 0],
      ['FACTURA', 'AB', '30715187821', 500, 0],
      ['COBRO', 'X', null, 0, 500],
    ].map(([movimiento, deuda, emisor_cuit, debe, haber]) => ({
      movimiento,
      deuda,
      emisor_cuit,
      empresa: deuda === 'X' ? 'X' : emisor_cuit,
      debe,
      haber,
      cliente_id: 'c1',
      fecha: '2026-12-24',
      momento: '2026-12-24T12:00:00Z',
      detalle_tipo: movimiento === 'COBRO' ? 'EFECTIVO' : 'B',
      referencia: '',
    })),
    v_stock_pt: [
      {
        producto_id: 'p1',
        producto: 'Monómero 1 L',
        deposito_id: 'd1',
        deposito: 'Berna',
        saldo: -11,
        retenido: 0,
      },
    ],
    movimientos_pt: [
      ['m1', 'ENTRADA_DEVOLUCION', 12],
      ['m2', 'SALIDA_VENTA', -4],
    ].map(([mov, tipo, cantidad]) => ({
      id: mov,
      producto_id: 'p1',
      deposito_id: 'd1',
      tipo,
      cantidad,
      motivo: 'cargado a mano',
      ocurrido_en: new Date().toISOString(),
      registrado_por: id,
      orden_id: null,
      documento_tipo: null,
      documento_id: null,
      despacho_id: null,
      anula_a_movimiento_id: null,
    })),
    reservas_pt: [
      {
        id: 'res1',
        producto_id: 'p1',
        deposito_id: 'd1',
        cantidad: 12,
        consumido: 0,
        liberada: false,
        pedido_id: 'v1',
        pedido: { numero: 'V-0200' },
      },
    ],
    usuarios: [
      {
        id,
        email: 'demo@x.test',
        nombre_completo: 'Prueba',
        rol: 'ADMINISTRACION',
        activo: true,
      },
    ],
  };
  await page.route('http://falso.supabase.test/**', (route) => {
    const url = new URL(route.request().url());
    const nombre = url.pathname.split('/').pop()!;
    const una = (route.request().headers()['accept'] ?? '').includes('vnd.pgrst.object');
    if (nombre in rpc) {
      const r = rpc[nombre];
      return route.fulfill({
        json:
          typeof r === 'function'
            ? ((r as (b: unknown) => unknown)(route.request().postDataJSON()) ?? null)
            : r,
      });
    }
    if (nombre === 'fn_pedido_consumidor_final') return route.fulfill({ json: null });
    if (nombre === 'datos_cambio_pedido')
      return route.fulfill({
        json: {
          restringido: false,
          x_distinta: false,
          deposito: 'Berna',
          pedido: [],
          entregado: [],
          ofrecibles: [],
          cambios: [],
        },
      });
    if (nombre === 'renglones_por_facturar') return route.fulfill({ json: porFacturar });
    if (nombre === 'descuentos_de_pedido')
      return route.fulfill({
        json: [
          { producto_id: 'p1', general_pct: 0, precio_lista: 1210, bonificacion_pct: 0 },
          { producto_id: 'p2', general_pct: 0, precio_lista: 2000, bonificacion_pct: 10 },
        ],
      });
    if (/^conciliaciones_/.test(nombre) && route.request().method() === 'POST') {
      enviado.conciliacion = route.request().postDataJSON();
      return route.fulfill({ status: 201, json: null });
    }
    if (nombre === 'movimientos_pt' && route.request().method() === 'POST') {
      enviado.movimiento = route.request().postDataJSON();
      return route.fulfill({ status: 201, json: null });
    }
    if (nombre === 'registrar_recibo') {
      enviado.recibo = route.request().postDataJSON();
      return route.fulfill({ json: { recibo_id: 'k1', cliente_id: 'c1', saldo: -700 } });
    }
    if (nombre === 'emitir_factura_x') {
      enviado.x = route.request().postDataJSON();
      return route.fulfill({ json: RESULTADO });
    }
    if (nombre === 'emitir-factura' && route.request().method() === 'POST') {
      enviado.arca = route.request().postDataJSON();
      return route.fulfill({
        json: { estado: 'RECHAZADA', tipo: 'A', motivo: 'Motivo de prueba' },
      });
    }
    if (nombre === 'renglones_por_devolver_x')
      return route.fulfill({
        json: [
          {
            producto_id: 'p1',
            codigo: '101',
            descripcion: 'Monómero 1 L',
            cantidad: 2,
            precio_iva: 1210,
          },
        ],
      });
    if (nombre === 'emitir_nota_x') {
      enviado.nota = route.request().postDataJSON();
      return route.fulfill({
        json: { factura_id: 'n1', numero: '00101-00000001', total: 1210 },
      });
    }
    const pedida = url.searchParams.get('id')?.replace(/^eq\./, '');
    const filas = (tablas[nombre] ?? []).filter(
      (f) => nombre !== 'depositos' || !pedida || (f as { id: string }).id === pedida,
    );
    return route.fulfill({ json: una ? (filas[0] ?? null) : filas });
  });
  await page.goto(ruta);
  await page.locator('h1, h2').first().waitFor({ timeout: 60_000 });
  return enviado;
}

const captura = async (page: Page, nombre: string) => {
  if (process.env.CAPTURAS) await page.screenshot({ path: `test-results/${nombre}.png` });
};

for (const ancho of [820, 1280])
  test(`X sin pedido a ${ancho} px`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    const enviado = await abrir(page, '/despacho');
    await page.getByRole('button', { name: 'Emitir factura' }).first().click();
    const modal = page.getByRole('dialog', { name: /Emitir factura/ });
    await modal.getByRole('button', { name: /Factura X/ }).click();
    const emitir = modal.getByRole('button', { name: 'Emitir y descontar stock' });
    await expect(emitir).toBeDisabled();
    await modal.getByRole('textbox', { name: 'Cliente' }).fill('Comercio de prueba');
    await page.keyboard.press('Escape');
    await modal.getByRole('textbox', { name: 'Agregar producto' }).click();
    await page.getByRole('option', { name: /101/ }).click();
    await modal.getByLabel('Cantidad de 101').fill('2');
    await expect(modal.getByText('Total: $ 2.420,00')).toBeVisible();
    const deposito = modal.getByRole('textbox', { name: 'Sale del depósito' });
    await expect(deposito).toHaveValue('Berna');
    await deposito.click();
    await expect(page.getByRole('option', { name: 'Materia prima' })).toHaveCount(0);
    await page.getByRole('option', { name: 'Fábrica' }).click();
    await captura(page, `x-sin-pedido-${ancho}`);
    await modal.getByLabel('Bonificación general %').fill('40');
    await expect(modal.getByText('Total: $ 1.452,00')).toBeVisible();
    await emitir.click();
    await expect(modal.getByText('Factura X 00101-00000007')).toBeVisible();
    await expect(modal.getByRole('link', { name: 'Ver / imprimir' })).toHaveAttribute(
      'href',
      '/facturas-x/x1/imprimir',
    );
    expect(enviado.x).toEqual({
      p_canal: 'MAYORISTA',
      p_cliente_id: 'c1',
      p_cliente: 'Comercio de prueba',
      p_deposito_id: 'd2',
      p_condicion_venta: '',
      p_bonificacion_general: 40,
      p_renglones: [{ producto_id: 'p1', cantidad: 2, precio: 1210, bonificacion: 0 }],
    });
  });

test('X de un pedido: propone lo que falta', async ({ page }) => {
  const enviado = await abrir(page, '/despacho');
  await page
    .getByRole('row', { name: /V-0200/ })
    .getByRole('button', { name: 'Emitir factura' })
    .click();
  const modal = page.getByRole('dialog', { name: /Emitir factura/ });
  await modal.getByRole('button', { name: /Factura X/ }).click();
  await expect(modal.getByLabel('Facturar de 101')).toHaveValue('6');
  await modal.getByLabel('Facturar de 102').fill('0');
  await captura(page, 'x-pedido');
  await modal.getByRole('button', { name: 'Emitir y descontar stock' }).click();
  await expect(modal.getByText('Factura X 00101-00000007')).toBeVisible();
  expect(enviado.x).toEqual({ p_pedido_id: 'v1', p_cantidades: { p1: 6 } });
});

for (const ancho of [390, 1280])
  test(`X de un pedido con otros descuentos a ${ancho} px`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    const enviado = await abrir(page, '/pedidos/v1');
    await page.getByRole('button', { name: 'Emitir factura' }).last().click();
    const modal = page.getByRole('dialog', { name: /Emitir factura/ });
    await modal.getByRole('button', { name: /Factura X/ }).click();
    await expect(modal.getByLabel('Bonificación de 102')).toHaveValue('10');
    await modal.getByLabel('Bonificación de 101').fill('5');
    await modal.getByLabel('Bonificación general %').fill('40');
    // (6 × 1210 × 0,95 + 5 × 2000 × 0,90) × 0,60
    await expect(modal.getByText('Total con IVA: $ 9.538,20')).toBeVisible();
    await captura(page, `x-descuentos-${ancho}`);
    await modal.getByRole('button', { name: 'Emitir y descontar stock' }).click();
    await expect(modal.getByText('Factura X 00101-00000007')).toBeVisible();
    expect(enviado.x).toEqual({
      p_pedido_id: 'v1',
      p_cantidades: { p1: 6, p2: 5 },
      p_bonificacion_general: 40,
      p_bonificaciones: { p1: 5, p2: 10 },
    });
  });

test('hoja de la X: no válida como factura, sin CAE', async ({ page }) => {
  await abrir(page, '/facturas-x/x1/imprimir').catch(() => undefined);
  const hoja = page.locator('.hoja-factura');
  await expect(hoja).toContainText('DOCUMENTO NO VÁLIDO COMO FACTURA');
  await expect(hoja).toContainText('00101-00000007');
  await expect(hoja).toContainText('$ 2.420,00');
  // Como la de Holistor: emisor, depósito y la bonificación general al pie.
  await expect(hoja).toContainText('EMISOR DE LA X');
  await expect(hoja).toContainText('20-40937847-2');
  await expect(hoja).toContainText('Depósito: 6 · Berna');
  await expect(hoja.getByRole('row', { name: /Monómero/ })).toContainText('0,00 %');
  await expect(hoja.getByRole('row', { name: /Polímero/ })).toContainText('5,00 %');
  await expect(hoja).toContainText('Bonificación general 40,00 %');
  await expect(hoja).toContainText('- $ 1.613,33');
  await expect(hoja).not.toContainText('CAE');
  if (process.env.CAPTURAS) await page.waitForTimeout(5000);
  if (process.env.CAPTURAS) await hoja.screenshot({ path: 'test-results/x-hoja.png' });
});

for (const [ruta, donde] of [
  ['/pedidos/v1', 'el pedido'],
  ['/despacho', 'Despacho'],
] as const)
  test(`A o B desde ${donde}: manda las cantidades elegidas`, async ({ page }) => {
    const enviado = await abrir(
      page,
      ruta,
      POR_FACTURAR.map((r) => ({ ...r, facturado: 0 })),
    );
    await page.getByRole('button', { name: 'Emitir factura' }).last().click();
    const modal = page.getByRole('dialog', { name: /Emitir factura/ });
    // Nada elegido de entrada: no se emite una real por costumbre.
    await expect(modal.getByLabel('Facturar de 101')).toHaveCount(0);
    if (ruta === '/despacho') await captura(page, 'elegir-tipo');
    await modal.getByRole('button', { name: /Factura A, B o recibo/ }).click();
    await expect(
      modal.getByText('Es una prueba: no tiene validez fiscal.'),
    ).toBeVisible();
    await expect(modal.getByLabel('Facturar de 101')).toHaveValue('10');
    await modal.getByLabel('Facturar de 101').fill('7');
    await captura(page, 'arca-cantidades');
    await modal.getByRole('button', { name: 'Emitir factura A', exact: true }).click();
    const pregunta = page.getByRole('dialog', { name: '¿Emitir la factura de prueba?' });
    await expect(pregunta).toContainText('$ 17.470,00');
    expect(enviado.arca).toBeUndefined();
    await captura(page, 'arca-confirmar');
    await pregunta.getByRole('button', { name: 'Sí, emitir' }).click();
    await expect(modal.getByText('ARCA rechazó el comprobante')).toBeVisible();
    expect(enviado.arca).toEqual({
      pedido_id: 'v1',
      emisor_id: 'e1',
      cantidades: { p1: 7, p2: 5 },
      fecha: dia(0),
    });
  });

for (const ancho of [390, 1280])
  test(`Athene: va por el importe que pagó, sin productos, a ${ancho} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    const enviado = await abrir(
      page,
      '/pedidos/v1',
      POR_FACTURAR.map((r) => ({ ...r, facturado: 0 })),
      '30717978575',
    );
    await page.getByRole('button', { name: 'Emitir factura' }).last().click();
    const modal = page.getByRole('dialog', { name: /Emitir factura/ });
    await modal.getByRole('button', { name: /Factura A, B o recibo/ }).click();
    await expect(
      modal.getByText('un solo concepto, PRODUCTOS DE BELLEZA PARA UÑAS'),
    ).toBeVisible();
    await expect(modal.getByLabel('Facturar de 101')).toHaveCount(0);
    await expect(modal.getByText('Pedido: $ 21.100,00')).toBeVisible();
    const importe = modal.getByLabel('¿Cuánto pagó el cliente?');
    const fecha = modal.getByLabel('Fecha de la factura');
    await expect(fecha).toHaveValue(dia(0));
    const emitir = modal.getByRole('button', { name: 'Emitir factura A', exact: true });
    await expect(emitir).toBeDisabled();
    await importe.fill('500000');
    await expect(modal.getByText(/Es más que el total del pedido/)).toBeVisible();
    await importe.fill('5000');
    await expect(modal.getByText(/Es más que el total del pedido/)).toHaveCount(0);
    await fecha.fill(dia(-6));
    await expect(emitir).toBeDisabled();
    await fecha.fill(dia(-2));
    await captura(page, `arca-athene-${ancho}`);
    await emitir.click();
    await page.getByRole('button', { name: 'Sí, emitir' }).click();
    await expect(modal.getByText('ARCA rechazó el comprobante')).toBeVisible();
    expect(enviado.arca).toEqual({
      pedido_id: 'v1',
      emisor_id: 'e1',
      importe: 5000,
      fecha: dia(-2),
    });
  });

test('recibo anterior al saldo inicial: pide confirmarlo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const enviado = await abrir(page, '/despacho');
  await page
    .getByRole('table')
    .getByRole('button', { name: 'Emitir factura' })
    .last()
    .click();
  const modal = page.getByRole('dialog', { name: /Emitir factura/ });
  await modal.getByRole('button', { name: /Factura A, B o recibo/ }).click();
  await modal.getByRole('button', { name: 'Recibo', exact: true }).click();
  await modal.getByLabel('¿Cuánto pagó el cliente?').fill('500');
  await modal.getByLabel('Fecha del pago').fill(dia(-13));
  const cargar = modal.getByRole('button', { name: 'Cargar recibo' });
  await expect(cargar).toBeDisabled();
  await modal.getByLabel('El saldo inicial no tenía descontado este pago').check();
  await expect(cargar).toBeDisabled();
  await modal.getByRole('button', { name: /^Depósito/ }).click();
  await captura(page, 'recibo-anterior');
  await cargar.click();
  await expect(modal.getByText('Recibo cargado', { exact: true })).toBeVisible();
  expect(enviado.recibo).toEqual({
    p_pedido_id: 'v1',
    p_importe: 500,
    p_fecha: dia(-13),
    p_fuera_del_saldo: true,
    p_medio: 'DEPOSITO',
  });
});

test('con una X previa, la A o B lleva lo que se elija', async ({ page }) => {
  await abrir(page, '/pedidos/v1');
  await page.getByRole('button', { name: 'Emitir factura' }).click();
  const modal = page.getByRole('dialog', { name: /Emitir factura/ });
  await modal.getByRole('button', { name: /Factura A, B o recibo/ }).click();
  const campo = modal.getByLabel('Facturar de 101');
  await expect(campo).toHaveValue('10');
  await expect(campo).toBeEnabled();
});

for (const ancho of [390, 1280])
  test(`recibo desde Despacho, a ${ancho} px: baja la deuda y nada más`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    const enviado = await abrir(page, '/despacho');
    await page
      .getByRole('table')
      .getByRole('button', { name: 'Emitir factura' })
      .last()
      .click();
    const modal = page.getByRole('dialog', { name: /Emitir factura/ });
    await modal.getByRole('button', { name: /Factura A, B o recibo/ }).click();
    await captura(page, `pestanias-${ancho}`);
    await modal.getByRole('button', { name: 'Recibo', exact: true }).click();
    const cargar = modal.getByRole('button', { name: 'Cargar recibo' });
    await expect(cargar).toBeDisabled();
    await modal.getByLabel('¿Cuánto pagó el cliente?').fill('500');
    await expect(modal.getByText(/queda/)).toContainText('$ 700 a favor');
    await expect(cargar).toBeDisabled();
    await modal.getByRole('button', { name: /^Transferencia/ }).click();
    await captura(page, `recibo-${ancho}`);
    await cargar.click();
    await expect(modal.getByText('Recibo cargado', { exact: true })).toBeVisible();
    expect(enviado.recibo).toEqual({
      p_pedido_id: 'v1',
      p_importe: 500,
      p_fecha: dia(0),
      p_medio: 'TRANSFERENCIA',
    });
    expect([enviado.x, enviado.arca]).toEqual([undefined, undefined]);
  });

for (const ancho of [820, 1280])
  test(`tocar el saldo muestra de dónde sale, a ${ancho} px`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    await abrir(page, '/cuentas-clientes');
    const saldo = page.getByRole('button', {
      name: /saldo de Comercio de prueba: Nos debe/,
    });
    // Recién cuando se fue la presentación.
    await saldo.click({ trial: true });
    await captura(page, `saldos-${ancho}`);
    await saldo.click();
    const tabla = page.getByRole('table', { name: 'De dónde sale el saldo' });
    await expect(tabla.getByRole('row')).toHaveCount(6);
    await expect(tabla).toContainText('Saldo inicial al 24/12/2026: Virginia (X)');
    await expect(tabla.getByRole('row').last()).toContainText('$ 1.300');
    const empresas = page.getByRole('group', { name: 'Saldo por empresa' });
    await expect(empresas).toContainText('A favor del cliente $ 200');
    await captura(page, `desglose-${ancho}`);
    await empresas.getByRole('button', { name: /Virginia/ }).click();
    await expect(tabla.getByRole('row').last()).toContainText('$ 200 a favor');
    await captura(page, `desglose-empresa-${ancho}`);
    await page.getByRole('button', { name: 'Saldo inicial', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Guardar saldo' })).toBeEnabled();
    await captura(page, `saldo-inicial-${ancho}`);
  });

for (const ancho of [390, 1280])
  test(`conciliar un cliente por empresa, a ${ancho} px`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    const enviado = await abrir(page, '/cuentas-clientes');
    await expect(page.locator('main')).toContainText('Virginia (X): diferencia $ 50');
    await page.getByRole('button', { name: /Comercio de prueba: Nos debe/ }).click();
    await page.getByRole('button', { name: 'Conciliar', exact: true }).click();
    const m = page.getByRole('dialog', { name: /Conciliar con/ });
    const caja = (n: RegExp) => m.getByRole('group', { name: n });
    await caja(/Nail Show/)
      .getByRole('button', { name: 'Coincide' })
      .click();
    await caja(/Virginia/)
      .getByLabel('Saldo informado', { exact: true })
      .fill('150');
    await expect(caja(/Total/)).toContainText('Diferencia: $ 50');
    const registrar = m.getByRole('button', { name: 'Registrar' });
    await expect(registrar).toBeDisabled();
    await m.getByLabel('Explicación').fill('Falta un recibo');
    await captura(page, `conciliar-${ancho}`);
    await registrar.click();
    await expect(m).toBeHidden();
    expect(enviado.conciliacion).toMatchObject([
      { cliente_id: 'c1', empresa: '30715187821', saldo_informado: 1500 },
      { cliente_id: 'c1', empresa: 'X', saldo_informado: -150 },
    ]);
  });

for (const ancho of [390, 1280])
  test(`proveedores: cada empresa en su columna, sin negativos, a ${ancho} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    await abrir(page, '/cuentas-proveedores');
    const athene = page.getByRole('button', { name: /Proveedor de prueba: Athene/ });
    await athene.click({ trial: true });
    await expect(page.locator('main')).not.toContainText('$ -');
    await captura(page, `proveedores-${ancho}`);
    await page.getByRole('button', { name: /Proveedor de prueba: Le debemos/ }).click();
    const empresas = page.getByRole('group', { name: 'Saldo por empresa' });
    await expect(empresas).toContainText('Compensado: le debemos $ 700');
    await captura(page, `proveedor-${ancho}`);
    await page.getByRole('button', { name: 'Registrar pago' }).click();
    const pago = page.getByRole('dialog', { name: /Pago a/ });
    await expect(pago.getByText('Elegí de quién es la deuda.')).toBeVisible();
    await captura(page, `pago-${ancho}`);
  });

test('nota de crédito X por mercadería fallada', async ({ page }) => {
  const enviado = await abrir(page, '/despacho');
  await page.getByText('Facturas cargadas').first().click();
  await page.getByRole('button', { name: 'Nota', exact: true }).click();
  await captura(page, 'nota');
  const modal = page.getByRole('dialog').last();
  await modal.getByRole('button', { name: /Nota de crédito/ }).click();
  await modal.getByText('Devolvió mercadería fallada').click();
  await modal.getByLabel(/101/).fill('1');
  await modal.getByRole('textbox', { name: /Detalle/ }).fill('Pomo roto');
  await captura(page, 'nota-completa');
  await modal.getByRole('button', { name: /Emitir/ }).click();
  await page.getByRole('button', { name: 'Sí, emitir' }).click();
  await expect
    .poll(() => enviado.nota)
    .toEqual({
      p_factura_x_id: 'x1',
      p_nota: {
        comprobante: 'NOTA_CREDITO',
        concepto: 'DEVOLUCION_FALLADA',
        motivo: 'Pomo roto',
        cantidades: { p1: 1 },
      },
    });
});

test('la salida dice qué producto no alcanza y para quién está reservado', async ({
  page,
}) => {
  const enviado = await abrir(page, '/stock?vista=depositos&dep=BER');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Salió', exact: true }).click();
  const dialogo = page.getByRole('dialog');
  await dialogo.getByLabel('Producto').first().click();
  await page.getByRole('option', { name: /101/ }).click();
  await dialogo.getByLabel('Unidades').first().fill('5');
  await expect(
    dialogo.getByText(
      'No alcanza. 101: hay -11 · 12 reservadas (V-0200: 12), quedan libres 0',
    ),
  ).toBeVisible();
  await expect(
    dialogo.getByRole('button', { name: 'Registrar', exact: true }),
  ).toBeDisabled();
  await captura(page, 'stock-reservado');
  expect(enviado.movimiento).toBeUndefined();
});

test('stock en negativo a la vista, carga repetida y anular lo cargado a mano', async ({
  page,
}) => {
  const enviado = await abrir(page, '/stock?vista=depositos&dep=BER');
  await expect(page.getByRole('table').getByText('-11', { exact: true })).toBeVisible();
  await captura(page, 'stock-negativo');

  await page.getByRole('button', { name: /^(Entró|Entrada|Llegó)/ }).click();
  const dialogo = page.getByRole('dialog');
  await dialogo.getByLabel('Producto').first().click();
  await page.getByRole('option', { name: /101/ }).click();
  await dialogo
    .getByLabel(/Cantidad|Unidades/)
    .first()
    .fill('12');
  await dialogo.getByRole('button', { name: 'Registrar', exact: true }).click();
  await expect(dialogo.getByText('¿Lo cargás otra vez?')).toBeVisible();
  expect(enviado.movimiento).toBeUndefined();
  await captura(page, 'stock-repetido');
  await dialogo.getByRole('button', { name: 'Es otra: registrar igual' }).click();
  await expect(page.getByText('Quedan: 101, 1 (12 reservadas).')).toBeVisible();
  expect(enviado.movimiento).toMatchObject([{ producto_id: 'p1', cantidad: 12 }]);

  await page.getByRole('button', { name: 'Movimientos', exact: true }).first().click();
  await dialogo.getByRole('button', { name: 'Anular', exact: true }).first().click();
  await dialogo.getByLabel('Por qué se anula').fill('lo cargué dos veces');
  await captura(page, 'stock-anular');
  await dialogo.getByRole('button', { name: 'Anular', exact: true }).first().click();
  await expect(page.getByText(/Movimiento anulado/)).toBeVisible();
  expect(enviado.movimiento).toMatchObject({
    anula_a_movimiento_id: 'm1',
    tipo: 'SALIDA_AJUSTE',
    cantidad: -12,
    motivo: 'lo cargué dos veces',
  });
});

test('la X avisa lo que ya salió a mano', async ({ page }) => {
  await abrir(page, '/despacho');
  await page
    .getByRole('table')
    .getByRole('button', { name: 'Emitir factura' })
    .last()
    .click();
  const dialogo = page.getByRole('dialog');
  await dialogo.getByRole('button', { name: /Factura X/ }).click();
  await expect(
    dialogo.getByText('Ya se dio salida a mano de estos productos'),
  ).toBeVisible();
  await captura(page, 'x-salida-a-mano');
});

test('el tutorial de lo nuevo se abre solo la primera vez', async ({ page }) => {
  await abrir(page, '/despacho', POR_FACTURAR, '20409378472', true);
  const dialogo = page.getByRole('dialog');
  await expect(dialogo.getByText('Qué hace cada comprobante')).toBeVisible();
  await captura(page, 'tutorial-facturar');
});

/** D-cambio-cliente-1: la empresa no puede facturar el 200; se ofrece otra cosa. */
for (const ancho of [390, 1280])
  test(`cambio de productos con el cliente a ${ancho} px`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    interface Linea {
      producto_id: string;
      cantidad: number;
      subtotal: number;
    }
    const cambios: Record<string, unknown>[] = [];
    const nombres: Record<string, string> = { p1: '102', p2: '103', p3: '393' };
    await abrir(page, '/pedidos/v1', POR_FACTURAR, undefined, false, {
      datos_cambio_pedido: () => ({
        restringido: true,
        x_distinta: false,
        deposito: 'Berna',
        pedido: [
          {
            producto_id: 'p9',
            codigo: '200',
            descripcion: 'Aceite de cutícula',
            cantidad: 500,
            precio: 1000,
            habilitado: false,
          },
          {
            producto_id: 'p3',
            codigo: '393',
            descripcion: 'Sanitizante',
            cantidad: 2,
            precio: 3000,
            habilitado: true,
          },
        ],
        entregado: [],
        ofrecibles: [
          ['p1', 18600],
          ['p2', 31900],
          ['p3', 3000],
        ].map(([id, precio]) => ({
          producto_id: id,
          codigo: nombres[id as string],
          descripcion: 'Producto habilitado',
          precio,
          en_deposito: 100,
          en_total: 100,
        })),
        cambios,
      }),
      proponer_cambio: (b: unknown) => {
        const { p_renglones } = b as { p_renglones: Linea[] };
        cambios.unshift({
          id: `k${cambios.length}`,
          estado: 'PROPUESTO',
          desde_x: false,
          total: p_renglones.reduce((a, r) => a + r.subtotal, 0),
          creado_en: '2026-12-29T12:00:00Z',
          resuelto_en: null,
          resuelto_por: null,
          nota: null,
          renglones: p_renglones.map((r) => ({
            ...r,
            codigo: nombres[r.producto_id],
            descripcion: 'Producto habilitado',
          })),
        });
        return cambios[0]!.id;
      },
      resolver_cambio: (b: unknown) => {
        Object.assign(cambios[0]!, {
          estado: (b as { p_confirma: boolean }).p_confirma ? 'CONFIRMADO' : 'RECHAZADO',
          resuelto_por: 'Prueba',
          resuelto_en: '2026-12-29T13:00:00Z',
        });
      },
    });
    await page.getByRole('button', { name: 'Emitir factura' }).last().click();
    const modal = page.getByRole('dialog', { name: /Emitir factura/ });
    await modal.getByRole('button', { name: /Factura A, B o recibo/ }).click();
    const emitir = modal.getByRole('button', { name: /^Emitir factura/ });
    await expect(modal.getByText(/Una opción para ofrecerle/)).toBeVisible();
    await expect(
      modal.getByText('Total $ 506.000,00, igual que el pedido.'),
    ).toBeVisible();
    await expect(emitir).toBeDisabled();
    await captura(page, `cambio-sugerido-${ancho}`);
    // A mano: si no llega al importe, no se puede proponer.
    const consultar = modal.getByRole('button', { name: 'Consultar al cliente' });
    const campo = modal.getByLabel('Cantidad de 393');
    const antes = await campo.inputValue();
    await campo.fill('0');
    await expect(consultar).toBeDisabled();
    await expect(modal.getByText(/Faltan \$/)).toBeVisible();
    await campo.fill(antes);
    await consultar.click();
    await captura(page, `cambio-espera-${ancho}`);
    await expect(emitir).toBeDisabled();
    await modal.getByRole('button', { name: 'Rechazado por el cliente' }).click();
    await expect(modal.getByText(/Otra opción para ofrecerle/)).toBeVisible();
    await consultar.click();
    const [segunda, primera] = cambios.map((c) => JSON.stringify(c.renglones));
    expect(segunda).not.toBe(primera);
    for (const c of cambios) expect(c.total).toBeCloseTo(506000, 2);
    await modal.getByRole('button', { name: 'Confirmado por el cliente' }).click();
    await expect(modal.getByText(/Lo registró Prueba/)).toBeVisible();
    await expect(emitir).toBeEnabled();
    await captura(page, `cambio-confirmado-${ancho}`);
  });

for (const ancho of [390, 1280])
  test(`X de un pedido con un regalo y un producto agregado a ${ancho} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    const enviado = await abrir(page, '/pedidos/v1');
    await page.getByRole('button', { name: 'Emitir factura' }).last().click();
    const modal = page.getByRole('dialog', { name: /Emitir factura/ });
    await modal.getByRole('button', { name: /Factura X/ }).click();
    await modal.getByRole('button', { name: /Agregar, cambiar o regalar/ }).click();
    await modal.getByRole('textbox', { name: 'Agregar producto' }).click();
    await page.getByRole('option', { name: /101/ }).click();
    // El mismo producto, ahora sin cobrar.
    await modal.getByRole('button', { name: 'Regalo 101' }).last().click();
    await captura(page, `x-regalo-${ancho}`);
    await modal.getByRole('button', { name: 'Emitir y descontar stock' }).click();
    await expect(modal.getByText('Factura X 00101-00000007')).toBeVisible();
    expect(enviado.x).toEqual({
      p_pedido_id: 'v1',
      p_bonificacion_general: 0,
      p_renglones: [
        { producto_id: 'p1', cantidad: 6, precio: 1210, bonificacion: 0 },
        { producto_id: 'p2', cantidad: 5, precio: 2000, bonificacion: 10 },
        { producto_id: 'p1', cantidad: 1, precio: 1210, bonificacion: 100 },
      ],
    });
  });

/** PNG de 1×1: alcanza para dibujarlo. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
async function cargarComprobante(
  page: Page,
  leido: Record<string, unknown> | null,
  rpc: Record<string, unknown> = {},
  cuit = '30717978575',
) {
  const guardados: Record<string, unknown>[] = [];
  const enviado = await abrir(page, '/despacho', POR_FACTURAR, cuit, false, {
    'leer-comprobante': { leido },
    v_comprobantes_pago: null,
    guardar_comprobante_pago: (b: Record<string, unknown>) => {
      guardados.push(b);
      return 'cp1';
    },
    ...rpc,
  });
  await page.route('**/storage/v1/object/comprobantes-pago/**', (r) =>
    r.request().method() === 'GET'
      ? r.fulfill({ body: PNG, contentType: 'image/png' })
      : r.fulfill({ json: { Key: 'k' } }),
  );
  await page.getByRole('button', { name: 'Cargar comprobante' }).click();
  const modal = page.getByRole('dialog');
  const elegir = page.waitForEvent('filechooser');
  await modal.getByLabel('Comprobante', { exact: true }).click();
  await (await elegir).setFiles({ name: 'pago.png', mimeType: 'image/png', buffer: PNG });
  return { modal, guardados, enviado };
}
const LEIDO = {
  pagador: 'Otra persona',
  pagador_cuit: '20301112223',
  monto: 500000,
  fecha: dia(-1),
  banco: 'Mercado Pago',
  operacion: '123',
  destinatario: 'ATHENE DEL PLATA SRL',
  destino: 'ATHENE',
};

test('comprobante de Athene: se verifica y sigue la factura por ese importe', async ({
  page,
}) => {
  const { modal, guardados } = await cargarComprobante(page, LEIDO);
  const seguir = modal.getByRole('button', { name: 'Los datos están bien, seguir' });
  await expect(modal.getByLabel('Importe')).toHaveValue('$ 500.000');
  // Pagó otra persona: el cliente se elige a mano.
  await expect(seguir).toBeDisabled();
  await modal.getByLabel('¿De qué cliente es el pago?').fill('Comercio');
  await page.getByRole('option', { name: /Comercio de prueba/ }).click();
  await captura(page, 'comprobante-verificar');
  await seguir.click();
  await expect(modal.getByLabel('¿Cuánto pagó el cliente?')).toHaveValue('$ 500.000');
  await expect(modal.getByLabel('¿Cuánto pagó el cliente?')).toBeDisabled();
  await expect(modal.getByLabel('Fecha de la factura')).toHaveValue(dia(-1));
  await expect(modal.getByRole('button', { name: /Emitir factura A/ })).toBeEnabled();
  await captura(page, 'comprobante-factura');
  expect(guardados).toEqual([
    expect.objectContaining({
      p_destino: 'ATHENE',
      p_pedido_id: 'v1',
      p_importe: 500000,
      p_fecha: dia(-1),
      p_pagador: 'Otra persona',
      p_operacion: '123',
      p_otro_pago: false,
    }),
  ]);
});

test('comprobante de Nail Show: la factura va por lo que pagó', async ({ page }) => {
  const { modal, enviado } = await cargarComprobante(
    page,
    { ...LEIDO, monto: 5000, pagador: 'COMERCIO DE PRUEBA', destino: 'NAIL_SHOW' },
    {},
    '30715187821',
  );
  await modal.getByRole('button', { name: 'Los datos están bien, seguir' }).click();
  await expect(modal.getByText(/PAGO A CUENTA DE MERCADERÍA, PEDIDO/)).toBeVisible();
  await captura(page, 'nailshow-importe');
  await modal.getByRole('button', { name: 'Emitir factura A', exact: true }).click();
  await page.getByRole('button', { name: 'Sí, emitir' }).click();
  await expect(modal.getByText('ARCA rechazó el comprobante')).toBeVisible();
  expect(enviado.arca).toMatchObject({ pedido_id: 'v1', importe: 5000 });
});

test('X de un pedido a consumidor final, desde otro depósito', async ({ page }) => {
  const enviado = await abrir(page, '/despacho');
  await page
    .getByRole('row', { name: /V-0200/ })
    .getByRole('button', { name: 'Emitir factura' })
    .click();
  const modal = page.getByRole('dialog', { name: /Emitir factura/ });
  await modal.getByRole('button', { name: /Factura X/ }).click();
  await modal.getByRole('textbox', { name: 'Sale del depósito' }).click();
  await page.getByRole('option', { name: 'Fábrica' }).click();
  await modal.getByLabel('Consumidor final: paga en el momento').check();
  await captura(page, 'x-consumidor-final');
  await modal.getByRole('button', { name: 'Emitir y descontar stock' }).click();
  await expect(modal.getByText('Factura X 00101-00000007')).toBeVisible();
  expect(enviado.x).toMatchObject({ p_deposito_id: 'd2', p_consumidor_final: true });
});

test('comprobante de Pago Fácil: recibo por lo verificado', async ({ page }) => {
  let recibo: unknown;
  const { modal } = await cargarComprobante(
    page,
    {
      ...LEIDO,
      pagador: 'COMERCIO DE PRUEBA',
      destinatario: 'RUSVEL SRL',
      destino: 'PAGO_FACIL',
    },
    {
      recibo_de_comprobante: (b: unknown) => {
        recibo = b;
        return { recibo_id: 'k1', cliente_id: 'c1', saldo: 0 };
      },
    },
  );
  await expect(modal.getByText(/Sugerido porque coincide el nombre/)).toBeVisible();
  await modal.getByRole('button', { name: 'Los datos están bien, seguir' }).click();
  await modal.getByRole('button', { name: /^Transferencia/ }).click();
  await modal.getByRole('button', { name: 'Cargar recibo' }).click();
  await expect(modal.getByText('Recibo cargado', { exact: true })).toBeVisible();
  expect(recibo).toEqual({
    p_id: 'cp1',
    p_observacion: 'Mercado Pago · op. 123',
    p_medio: 'TRANSFERENCIA',
  });
});

test('comprobante que no se pudo leer: se completa a mano', async ({ page }) => {
  const { modal } = await cargarComprobante(page, null);
  await expect(modal.getByText(/completá los datos a mano/)).toBeVisible();
  await expect(modal.getByRole('button', { name: /seguir/ })).toBeDisabled();
  await expect(modal.getByText('Elegí en qué cuenta entró.')).toBeVisible();
});

const AUTORIZADA = {
  id: 'f9',
  factura_id: 'f9',
  estado: 'AUTORIZADA',
  comprobante: 'FACTURA',
  tipo: 'A',
  codigo_arca: 1,
  punto_venta: 4,
  numero: 12,
  fecha: '2026-12-30',
  ambiente: 'HOMOLOGACION',
  cuit_emisor: '30717978575',
  cae: '70000000000012',
  cae_vencimiento: '2027-01-10',
  receptor_doc_tipo: 80,
  receptor_doc_numero: '30711111111',
  importe_neto: 413223.14,
  importe_iva: 86776.86,
  importe_total: 500000,
  alicuotas: [{ Id: 5, BaseImp: 413223.14, Importe: 86776.86, alicuota: 21 }],
  por_importe: true,
  concepto_impreso: 'PRODUCTOS DE BELLEZA PARA UÑAS',
  emisor_datos: { razon_social: 'EMISOR', condicion_iva: 'RESPONSABLE_INSCRIPTO' },
  receptor_datos: {
    razon_social: 'Comercio de prueba',
    condicion_iva: 'RESPONSABLE_INSCRIPTO',
    tipo_documento: 'CUIT',
    numero_documento: '30711111111',
  },
  renglones: [],
};
const abrirPago = async (page: Page, cuit: string, rpc: Record<string, unknown> = {}) => {
  const enviado = await abrir(page, '/despacho', POR_FACTURAR, cuit, false, rpc);
  await page.getByRole('button', { name: 'Emitir factura' }).first().click();
  const modal = page.getByRole('dialog', { name: /Emitir factura/ });
  await modal.getByRole('button', { name: /Factura A, B o recibo/ }).click();
  return { enviado, modal };
};
const elegirCliente = async (
  page: Page,
  modal: ReturnType<Page['getByRole']>,
  n: string,
) => {
  await modal.getByRole('textbox', { name: 'Cliente', exact: true }).click();
  await page.getByRole('option', { name: n }).click();
};

for (const ancho of [390, 1280])
  test(`pago sin pedido por Athene, y la factura a la vista, a ${ancho} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    let arca: unknown = null;
    const { modal } = await abrirPago(page, '30717978575', {
      'emitir-factura': (b: unknown) => ((arca = b), AUTORIZADA),
      // Antes de emitir no hay ninguna en curso; después, la autorizada.
      facturas: () => (arca ? AUTORIZADA : []),
    });
    await modal.getByRole('button', { name: 'EMISOR DE PRUEBA S.R.L.' }).click();
    await elegirCliente(page, modal, 'Comercio de prueba');
    await captura(page, `pago-libre-${ancho}`);
    await modal.getByLabel('¿Cuánto pagó el cliente?').fill('500000');
    await modal.getByRole('button', { name: 'Emitir factura A', exact: true }).click();
    await page.getByRole('button', { name: 'Sí, emitir' }).click();
    await expect(modal.getByText('Factura A autorizada')).toBeVisible();
    await expect(modal.getByText('PRODUCTOS DE BELLEZA PARA UÑAS')).toBeVisible();
    await captura(page, `pago-libre-factura-${ancho}`);
    expect(arca).toMatchObject({ cliente_id: 'c1', emisor_id: 'e1', importe: 500000 });
  });

test('pago sin pedido: manda cliente, empresa e importe', async ({ page }) => {
  const { enviado, modal } = await abrirPago(page, '30717978575');
  await modal.getByRole('button', { name: 'EMISOR DE PRUEBA S.R.L.' }).click();
  await elegirCliente(page, modal, 'Comercio de prueba');
  const emitir = modal.getByRole('button', { name: 'Emitir factura A', exact: true });
  await expect(emitir).toBeDisabled();
  await modal.getByLabel('¿Cuánto pagó el cliente?').fill('500000');
  await expect(modal.getByText(/queda/)).toContainText('$ 500.200 a favor');
  await emitir.click();
  await page.getByRole('button', { name: 'Sí, emitir' }).click();
  await expect(modal.getByText('ARCA rechazó el comprobante')).toBeVisible();
  expect(enviado.arca).toEqual({
    cliente_id: 'c1',
    emisor_id: 'e1',
    importe: 500000,
    fecha: dia(0),
    deposito_id: 'd1',
  });
  expect(enviado.x).toBeUndefined();
});

test('consumidor final: baja el stock con la X y, si ARCA rechaza, reintenta solo la factura', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { enviado, modal } = await abrirPago(page, '30717978575');
  await modal.getByRole('button', { name: 'EMISOR DE PRUEBA S.R.L.' }).click();
  await modal.getByLabel('Consumidor final (descuenta stock)').check();
  await elegirCliente(page, modal, 'Comercio de prueba');
  await modal.getByRole('textbox', { name: 'Agregar producto' }).click();
  await page.getByRole('option', { name: /101/ }).click();
  await captura(page, 'consumidor-final');
  await modal.getByRole('button', { name: /descontar stock/ }).click();
  await page.getByRole('button', { name: 'Sí, emitir' }).click();
  await expect(modal.getByText('ARCA rechazó el comprobante')).toBeVisible();
  expect(enviado.x).toMatchObject({
    p_canal: 'MINORISTA',
    p_cliente_id: 'c1',
    p_deposito_id: 'd1',
  });
  expect(enviado.arca).toMatchObject({ cliente_id: 'c1', importe: RESULTADO.total });
  delete enviado.x;
  await modal.getByRole('button', { name: 'Emitir la factura' }).click();
  await expect(modal.getByText('ARCA rechazó el comprobante')).toBeVisible();
  expect(enviado.x).toBeUndefined();
});

test('Athene desde un pedido como consumidor final: también sale lo pendiente', async ({
  page,
}) => {
  const enviado = await abrir(page, '/pedidos/v1', POR_FACTURAR, '30717978575');
  await page.getByRole('button', { name: 'Emitir factura' }).last().click();
  const modal = page.getByRole('dialog', { name: /Emitir factura/ });
  await modal.getByRole('button', { name: /Factura A, B o recibo/ }).click();
  await modal.getByLabel('¿Cuánto pagó el cliente?').fill('5000');
  await modal.getByLabel('Consumidor final (descuenta stock)').check();
  await modal.getByRole('textbox', { name: 'Sale del depósito' }).click();
  await page.getByRole('option', { name: 'Fábrica' }).click();
  await captura(page, 'athene-consumidor-final');
  await modal.getByRole('button', { name: 'Emitir factura A', exact: true }).click();
  await page.getByRole('button', { name: 'Sí, emitir' }).click();
  await expect(modal.getByText('ARCA rechazó el comprobante')).toBeVisible();
  expect(enviado.x).toEqual({
    p_pedido_id: 'v1',
    p_cantidades: { p1: 6, p2: 5 },
    p_deposito_id: 'd2',
    p_consumidor_final: true,
  });
  expect(enviado.arca).toMatchObject({
    pedido_id: 'v1',
    importe: 5000,
    consumidor_final: true,
    deposito_id: 'd2',
  });
});

test('recibo sin pedido: va a la cuenta del cliente y se ve la hoja', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { enviado, modal } = await abrirPago(page, '30717978575', {
    cobros_cliente: {
      id: 'k1',
      fecha: '2026-12-30',
      importe: 500,
      medio: 'EFECTIVO',
      observacion: null,
      numero_recibo: '00102-00000001',
      receptor_datos: { razon_social: 'Comercio de prueba' },
      emisor_datos: null,
      anulado_en: null,
      cuenta_id: null,
      pedido: null,
      cliente: { razon_social: 'Comercio de prueba' },
    },
  });
  await modal.getByRole('button', { name: 'Recibo', exact: true }).click();
  await elegirCliente(page, modal, 'Comercio de prueba');
  await modal.getByLabel('¿Cuánto pagó el cliente?').fill('500');
  await modal.getByRole('button', { name: /^Efectivo pesos/ }).click();
  await modal.getByRole('button', { name: 'Cargar recibo' }).click();
  await expect(modal.getByText('N° 00102-00000001')).toBeVisible();
  await expect(modal.getByText('Recibimos su pago a cuenta')).toBeVisible();
  await expect(modal.getByText('Tipo de cobro: Efectivo pesos')).toBeVisible();
  await captura(page, 'recibo-hoja');
  expect(enviado.recibo).toEqual({
    p_cliente_id: 'c1',
    p_importe: 500,
    p_fecha: dia(0),
    p_medio: 'EFECTIVO',
  });
});

test('proveedores: tacho con y sin saldo, Excel y PDF del listado', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await abrir(page, '/cuentas-proveedores');
  // Orden: por deuda viene «de prueba» primero; de la A a la Z, «Acetonas».
  const nombres = page.locator('main tbody tr td:first-child');
  await expect(nombres.first()).toContainText('Proveedor de prueba');
  await page.getByText('De la A a la Z').click();
  await expect(nombres.first()).toContainText('Acetonas de prueba');

  await page.getByRole('button', { name: 'Editar Acetonas de prueba' }).click();
  const ficha = page.getByRole('dialog', { name: 'Editar proveedor' });
  await ficha.getByLabel('Razón social').fill('Acetonas del Sur');
  await captura(page, 'proveedor-editar');
  const edicion = page.waitForRequest(
    (r) => r.method() === 'PATCH' && r.url().includes('/proveedores'),
  );
  await ficha.getByRole('button', { name: 'Guardar cambios' }).click();
  expect((await edicion).postDataJSON()).toMatchObject({
    razon_social: 'Acetonas del Sur',
  });
  await expect(ficha).toBeHidden();

  await page.getByRole('button', { name: 'Eliminar Proveedor de prueba' }).click();
  const aviso = page.getByRole('dialog', { name: 'Eliminar proveedor' });
  await expect(aviso).toContainText('todavía tiene saldo');
  await expect(aviso.getByRole('button', { name: 'Eliminar' })).toHaveCount(0);
  await captura(page, 'proveedor-tacho-con-saldo');
  await page.keyboard.press('Escape');
  await expect(aviso).toBeHidden();

  await page.getByRole('button', { name: 'Eliminar Acetonas de prueba' }).click();
  const cambio = page.waitForRequest(
    (r) => r.method() === 'PATCH' && r.url().includes('/proveedores'),
  );
  await aviso.getByRole('button', { name: 'Eliminar' }).click();
  expect((await cambio).postDataJSON()).toEqual({ activo: false });
  await expect(aviso).toBeHidden();

  const bajada = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Excel' }).click();
  expect((await bajada).suggestedFilename()).toMatch(
    /^cuentas_corrientes_proveedores_.*\.xlsx$/,
  );
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: 'Cargar factura' })).toBeHidden();
  await expect(page.getByText(/^Saldos al/)).toBeVisible();
  if (process.env.CAPTURAS)
    await page.pdf({ path: 'test-results/proveedores.pdf', preferCSSPageSize: true });
});
