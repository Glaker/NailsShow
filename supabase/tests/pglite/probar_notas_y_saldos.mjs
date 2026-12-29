// Notas de crédito y de débito por una parte, y saldos (D-notas-y-saldos-1). Desde
// D-deuda-por-x-1 la X hace la deuda y la A/B la baja, en la misma cuenta X.
import { banco, CLAVE_ARCA } from './lib.mjs';
const { db, q, uno, prueba, rechaza, como, usuario, fin, invariantes } = await banco();
await usuario('mati@x', 'VENTAS');
await usuario('gg@x', 'GERENCIA');
await usuario('cc@x', 'CONTROL_CALIDAD');
await usuario('adm@x', 'ADMINISTRACION');
await usuario('naza@x', 'GERENCIA_PRODUCCION');
const igual = (a, b) => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
};
const prod = async (c) =>
  (await uno(`select id from gmp.productos where codigo_interno=$1`, [c])).id;
const [a, b] = [await prod('101'), await prod('102')];
const BER = (await uno(`select id from gmp.depositos where numero='BER'`)).id;
await db.exec('reset role');
await db.exec('set session_replication_role = replica');
for (const p of [a, b])
  await q(
    `insert into comercial.movimientos_pt (producto_id, deposito_id, tipo, cantidad, motivo, registrado_por)
     values ($1,$2,'ENTRADA_DEVOLUCION',100,'stock de prueba',(select id from core.usuarios where email='gg@x'))`,
    [p, BER],
  );
await db.exec('set session_replication_role = origin');
const saldo = async (p) =>
  Number(
    (
      await uno(
        `select sum(cantidad) s from comercial.movimientos_pt where producto_id=$1 and deposito_id=$2`,
        [p, BER],
      )
    ).s,
  );

await como('mati@x');
const cli = (
  await uno(
    `insert into comercial.clientes (razon_social, condicion_iva, tipo_documento, numero_documento)
     values ('Final','CONSUMIDOR_FINAL','DNI','30111222') returning id`,
  )
).id;
let n = 0;
/** Pedido de venta aprobado: 10 de A a $1210 y 5 de B a $2000 con 10 % de descuento. */
const pedido = async () => {
  const v = (
    await uno(
      `insert into comercial.pedidos (numero, cliente, cliente_id, es_venta, deposito_origen_id, forma_pago)
       values ($1,'Final',$2,true,$3,'Transferencia') returning id`,
      [`V-X-${++n}`, cli, BER],
    )
  ).id;
  for (const [p, c, lista, final] of [
    [a, 10, 1210, 1210],
    [b, 5, 2000, 1800],
  ])
    await q(
      `insert into comercial.pedido_renglones (pedido_id, producto_id, cantidad, precio_unitario, alicuota_iva, precio_base, precio_final)
       values ($1,$2,$3,round($5::numeric/1.21,4),21,$4,$5)`,
      [v, p, c, lista, final],
    );
  await db.exec('reset role');
  await db.exec('set session_replication_role = replica');
  await q(`update comercial.pedidos set estado='CONFIRMADO' where id=$1`, [v]);
  // El precio con descuento, como queda en un pedido real (un trigger recalcula al insertar).
  await q(
    `update comercial.pedido_renglones set precio_base=2000, precio_final=1800, precio_unitario=round(1800/1.21,4) where pedido_id=$1 and producto_id=$2`,
    [v, b],
  );
  await db.exec('set session_replication_role = origin');
  await como('mati@x');
  return v;
};
const emitir = async (p, cant) =>
  (
    await uno(`select comercial.emitir_factura_x($1,$2::jsonb) j`, [
      p,
      JSON.stringify(cant),
    ])
  ).j;

const emisor = async (amb, cuit) => {
  const id = (
    await uno(
      `insert into comercial.configuracion_fiscal (ambiente, cuit_emisor, razon_social, condicion_iva, domicilio, localidad, provincia, iibb, inicio_actividades)
       values ($1,$2,'E','RESPONSABLE_INSCRIPTO','Calle 1','La Plata','Buenos Aires','1','2016-02-05') returning id`,
      [amb, cuit],
    )
  ).id;
  await q(`select comercial.fijar_punto_venta($1,'MAYORISTA',4)`, [id]);
  return id;
};
let numero = 0;
const autorizar = async (f) => {
  await q(`select comercial.fijar_numero_factura($1,$2,$3)`, [f, ++numero, CLAVE_ARCA]);
  return (
    await uno(
      `select comercial.registrar_resultado_factura($1,'{}'::jsonb,$2::jsonb,null,$3) j`,
      [
        f,
        JSON.stringify({
          FECAESolicitarResult: {
            FeCabResp: { Resultado: 'A' },
            FeDetResp: {
              FECAEDetResponse: [
                {
                  Resultado: 'A',
                  CAE: String(70000000000000 + numero),
                  CAEFchVto: '20270110',
                },
              ],
            },
          },
        }),
        CLAVE_ARCA,
      ],
    )
  ).j;
};
const preparar = async (p, e, cant) =>
  (
    await uno(`select comercial.preparar_factura_venta($1,$2,$3::jsonb) j`, [
      p,
      e,
      cant && JSON.stringify(cant),
    ])
  ).j;

await db.exec('reset role');
await q(`update comercial.configuracion_fiscal set vigente=false`);
await como('gg@x');
const real = await emisor('PRODUCCION', '30715187821');
// Acá no se prueba qué puede facturar cada empresa (probar_cambio_cliente).
await db.exec('reset role');
await q(
  `insert into comercial.productos_habilitados (cuit_emisor, producto_id, cambiado_por)
   select '30715187821', id, null from gmp.productos on conflict do nothing`,
);
await como('mati@x');

const nota = async (f, n) =>
  (await uno(`select comercial.preparar_nota($1,$2::jsonb) j`, [f, JSON.stringify(n)])).j;
const notaX = async (f, n) =>
  (await uno(`select comercial.emitir_nota_x($1,$2::jsonb) j`, [f, JSON.stringify(n)])).j;
const NC = { comprobante: 'NOTA_CREDITO', motivo: 'prueba' };
const ND = { comprobante: 'NOTA_DEBITO', motivo: 'prueba' };
const saldos = async () => {
  await como('adm@x');
  const r = await uno(
    `select saldo_ab::float ab, saldo_x::float x, saldo::float t from comercial.v_saldos_clientes where cliente_id=$1`,
    [cli],
  );
  await como('mati@x');
  return r ? [r.ab, r.x, r.t] : null;
};
const sqlNota = `select comercial.preparar_nota($1,$2::jsonb)`;
const sqlNotaX = `select comercial.emitir_nota_x($1,$2::jsonb)`;

// ---- Electrónicas ---------------------------------------------------------
// 10 de A a 1210 y 5 de B a 1800: 21.100.
const pe = await pedido();
const fe = (await preparar(pe, real, { [a]: 10, [b]: 5 })).factura_id;
await rechaza('sin autorizar no lleva nota', sqlNota, /factura autorizada/, [
  fe,
  JSON.stringify({ ...NC, concepto: 'AJUSTE_PRECIO', importe: 100 }),
]);
await autorizar(fe);
await rechaza(
  'la A/B no mueve stock: la devolución útil va sobre la X',
  sqlNota,
  /hacé la nota de la factura X/,
  [
    fe,
    JSON.stringify({
      ...NC,
      concepto: 'DEVOLUCION_UTIL',
      cantidades: { [a]: 3 },
      deposito_id: BER,
    }),
  ],
);
await prueba('devolución por una parte: el IVA cuadra y no mueve stock', async () => {
  const s = await saldo(a);
  const n = await nota(fe, {
    ...NC,
    concepto: 'DEVOLUCION_FALLADA',
    cantidades: { [a]: 3 },
  });
  igual(
    [Number(n.importe_total), Number(n.importe_neto), Number(n.importe_iva)],
    [3630, 3000, 630],
  );
  igual(
    [n.codigo_arca, n.asociado.codigo_arca, Number(n.alicuotas[0].BaseImp)],
    [8, 6, 3000],
  );
  await autorizar(n.factura_id);
  igual(await saldo(a), s);
});
await prueba('devolución fallada: acredita y no vuelve', async () => {
  const s = [await saldo(a), await saldo(b)];
  const n = await nota(fe, {
    ...NC,
    concepto: 'DEVOLUCION_FALLADA',
    cantidades: { [a]: 2, [b]: 1 },
  });
  igual(Number(n.importe_total), 2 * 1210 + 1800);
  await autorizar(n.factura_id);
  igual([await saldo(a), await saldo(b)], s);
});
await prueba('los renglones de la nota cuadran con ella', async () => {
  const r = await uno(`select count(*)::int n from comercial.facturas f
    where f.concepto like 'DEVOLUCION%' and (f.importe_total, f.importe_neto) is distinct from
      (select (sum(subtotal_iva), sum(importe_neto)) from comercial.factura_renglones where factura_id=f.id)`);
  igual(r.n, 0);
});
await prueba('repetir el ingreso no duplica stock', async () => {
  const s = await saldo(a);
  await q(`select comercial.ingresar_devoluciones_pendientes()`);
  igual(await saldo(a), s);
});
await rechaza('no se devuelve más de lo que queda', sqlNota, /quedan 5 por devolver/, [
  fe,
  JSON.stringify({ ...NC, concepto: 'DEVOLUCION_FALLADA', cantidades: { [a]: 6 } }),
]);
await rechaza('el crédito no supera lo que queda', sqlNota, /quedan 13250/, [
  fe,
  JSON.stringify({ ...NC, concepto: 'AJUSTE_PRECIO', importe: 13250.01 }),
]);
await rechaza('un concepto de débito no va en una de crédito', sqlNota, /Elegí/, [
  fe,
  JSON.stringify({ ...NC, concepto: 'FLETE', importe: 1 }),
]);
await rechaza(
  'con notas por una parte no se anula entera',
  `select comercial.preparar_nota_credito($1,'x')`,
  /por una parte/,
  [fe],
);
await rechaza(
  'y el pedido sigue facturado',
  `select comercial.preparar_factura_venta($1,$2,null)`,
  /ya tiene una factura autorizada/,
  [pe, real],
);
await prueba('en curso, se reintenta la misma y no se hace otra', async () => {
  const n = await nota(fe, { ...NC, concepto: 'AJUSTE_PRECIO', importe: 1210 });
  igual(
    (await uno(`select comercial.preparar_nota_credito($1,'') j`, [fe])).j.factura_id,
    n.factura_id,
  );
  await autorizar(n.factura_id);
});
let nd;
await prueba('nota de débito: suma, con IVA y factura asociada', async () => {
  nd = await nota(fe, { ...ND, concepto: 'INTERESES', importe: 605 });
  igual(
    [
      nd.codigo_arca,
      Number(nd.importe_neto),
      Number(nd.importe_iva),
      nd.asociado.codigo_arca,
    ],
    [7, 500, 105, 6],
  );
  await autorizar(nd.factura_id);
});
await prueba('la factura baja la deuda; sus créditos y el débito la suben', async () => {
  igual(await saldos(), [0, -(21100 - 3630 - 4220 - 1210) + 605, -11435]);
});
await prueba('una A/B que es un pago no queda por cobrar', async () => {
  await como('adm@x');
  const r = await q(
    `select comprobante c, pendiente::float p from comercial.v_facturas_pendientes_cobro where cliente_id=$1 order by 1`,
    [cli],
  );
  igual(r, []);
  await como('mati@x');
});
await prueba('una nota de débito se corrige con una de crédito por importe', async () => {
  await autorizar(
    (await nota(nd.factura_id, { ...NC, concepto: 'AJUSTE_PRECIO', importe: 605 }))
      .factura_id,
  );
  igual((await saldos())[1], -12040);
});
await prueba('anulada entera: la deuda vuelve y deja refacturar', async () => {
  const p = await pedido();
  const s = await saldo(a);
  const f = (await preparar(p, real, { [a]: 4 })).factura_id;
  await autorizar(f);
  await autorizar(
    (await uno(`select comercial.preparar_nota_credito($1,'mal hecha') j`, [f])).j
      .factura_id,
  );
  igual([await saldo(a), (await saldos())[1]], [s, -12040]);
  await preparar(p, real, { [a]: 1 }).then((x) => autorizar(x.factura_id));
  igual([await saldo(a), (await saldos())[1]], [s, -13250]);
});

// ---- X --------------------------------------------------------------------
let px, x1;
await prueba('la X suma deuda', async () => {
  px = await pedido();
  x1 = await emitir(px, { [a]: 5, [b]: 2 });
  igual(await saldos(), [0, -13250 + 9650, -3600]);
});
let ncx;
await prueba('NC X útil: numerada, vuelve al stock y resta', async () => {
  const s = await saldo(b);
  ncx = await notaX(x1.factura_id, {
    ...NC,
    concepto: 'DEVOLUCION_UTIL',
    cantidades: { [b]: 1 },
    deposito_id: BER,
  });
  igual([ncx.numero, Number(ncx.total), await saldo(b)], ['00101-00000001', 1800, s + 1]);
  igual((await saldos())[1], -5400);
});
await prueba(
  'NC X fallada y ajuste: no mueven stock; ND X suma con numeración propia',
  async () => {
    const s = [await saldo(a), await saldo(b)];
    await notaX(x1.factura_id, {
      ...NC,
      concepto: 'DEVOLUCION_FALLADA',
      cantidades: { [a]: 1 },
    });
    await notaX(x1.factura_id, { ...NC, concepto: 'AJUSTE_PRECIO', importe: 640 });
    igual(
      (await notaX(x1.factura_id, { ...ND, concepto: 'FLETE', importe: 1000 })).numero,
      '00101-00000001',
    );
    igual([await saldo(a), await saldo(b)], s);
    igual((await saldos())[1], -6250);
  },
);
await rechaza(
  'la A/B no lleva más de lo pedido',
  `select comercial.preparar_factura_venta($1,$2,$3::jsonb)`,
  /./,
  [px, real, JSON.stringify({ [a]: 11 })],
);
await rechaza('NC X de más', sqlNotaX, /quedan 6000/, [
  x1.factura_id,
  JSON.stringify({ ...NC, concepto: 'AJUSTE_PRECIO', importe: 6001 }),
]);
await rechaza(
  'con notas encima, la X no se anula',
  `select comercial.anular_factura_venta($1,'x')`,
  /anulá primero/,
  [x1.factura_id],
);
await prueba('la nota X se anula y su stock vuelve a salir', async () => {
  const s = await saldo(b);
  await q(`select comercial.anular_factura_venta($1,'mal')`, [ncx.factura_id]);
  igual([await saldo(b), (await saldos())[1]], [s - 1, -4450]);
});
await prueba('las notas no cambian lo que falta facturar del pedido', async () => {
  const r = await q(
    `select codigo, facturado::float f from comercial.renglones_por_facturar($1) order by 1`,
    [px],
  );
  igual(
    r.map((x) => x.f),
    [5, 2],
  );
});
await prueba('X y después A/B: una suma y la otra baja', async () => {
  const antes = await saldos();
  const p = await pedido();
  const x = await emitir(p, { [a]: 2 });
  igual((await saldos())[1], antes[1] + 2420);
  await autorizar((await preparar(p, real, { [a]: 2 })).factura_id);
  igual(await saldos(), antes);
  await emitir(p, { [a]: 1 });
  igual((await saldos())[1], antes[1] + 1210);
  await notaX(x.factura_id, { ...NC, concepto: 'AJUSTE_PRECIO', importe: 10 });
  igual((await saldos())[1], antes[1] + 1200);
});
await prueba(
  'recibo: solo baja la deuda, sin stock ni Tesorería, y se anula',
  async () => {
    const [antes, s] = [await saldos(), await saldo(a)];
    const fondos = async () =>
      (await uno(`select count(*)::int n from comercial.movimientos_fondos`)).n;
    await como('adm@x');
    const m = await fondos();
    await como('mati@x');
    const r = (await uno(`select comercial.registrar_recibo($1,1500.50) j`, [px])).j;
    igual(Number(r.saldo), antes[1] - 1500.5);
    igual(
      [await saldos(), await saldo(a)],
      [[antes[0], antes[1] - 1500.5, antes[2] - 1500.5], s],
    );
    await como('adm@x');
    igual(await fondos(), m);
    igual(
      await uno(
        `select movimiento m, haber::float h from comercial.v_cuenta_corriente_clientes where cobro_id=$1`,
        [r.recibo_id],
      ),
      { m: 'RECIBO', h: 1500.5 },
    );
    await q(`select comercial.anular_cobro_cliente($1,'mal cargado')`, [r.recibo_id]);
    igual(await fondos(), m);
    igual(await saldos(), antes);
  },
);
for (const [nombre, importe, dias] of [
  ['sin importe', 0, 0],
  ['negativo', -5, 0],
  ['a futuro', 5, 1],
])
  await rechaza(
    `un recibo ${nombre} no`,
    `select comercial.registrar_recibo($1,$2,comercial.hoy()+$3::int)`,
    /Poné cuánto|futura/,
    [px, importe, dias],
  );
await como('cc@x');
await rechaza(
  'Calidad no carga recibos',
  `select comercial.registrar_recibo($1,5)`,
  /es de Administración/,
  [px],
);
await como('mati@x');
await prueba(
  'una X sin pedido va al cliente por su nombre; un ocasional, a nadie',
  async () => {
    const antes = await saldos();
    for (const c of [' final ', 'CLIENTE OCASIONAL'])
      await q(
        `select comercial.emitir_factura_x(p_renglones => $1::jsonb, p_canal => 'MINORISTA', p_cliente => $2)`,
        [JSON.stringify([{ producto_id: a, cantidad: 1, precio: 100 }]), c],
      );
    igual((await saldos())[1], antes[1] + 100);
    igual(
      (
        await uno(
          `select count(*)::int n from comercial.v_facturas_x_cuenta where cliente_id is null`,
        )
      ).n,
      1,
    );
  },
);
await prueba(
  'lo anterior al arranque no se cuenta; una B cargada baja la deuda y no el stock',
  async () => {
    const [antes, s] = [await saldos(), await saldo(a)];
    for (const [num, f, tipo] of [
      ['0100-1', '2026-12-01', 'X'],
      ['0008-9', null, 'B'],
    ])
      await q(`select comercial.cargar_factura_venta($1::jsonb)`, [
        JSON.stringify({
          numero: num,
          tipo,
          canal: 'MAYORISTA',
          cliente: 'Final',
          total: 500,
          emisor_cuit: '30-71797857-5',
          ...(f ? { fecha: f } : {}),
          renglones: [{ codigo: '101', cantidad: 1 }],
        }),
      ]);
    igual(await saldos(), [antes[0], antes[1] - 500, antes[2] - 500]);
    // Sólo salió la unidad de la X vieja.
    igual(await saldo(a), s - 1);
    // Su nota cargada desde el PDF deshace el pago.
    await q(`select comercial.cargar_nota_credito_x($1::jsonb)`, [
      JSON.stringify({
        numero: '0008-900',
        tipo: 'B',
        cliente: 'Final',
        total: 500,
        emisor_cuit: '30-71797857-5',
        renglones: [{ codigo: '101', cantidad: 1 }],
      }),
    ]);
    igual(await saldos(), antes);
    // Una B de antes del cambio, cargada después, sigue siendo la venta.
    await q(`select comercial.cargar_factura_venta($1::jsonb)`, [
      JSON.stringify({
        numero: '0008-8',
        tipo: 'B',
        fecha: '2026-12-26',
        canal: 'MINORISTA',
        cliente: 'Final',
        total: 300,
        emisor_cuit: '30-71797857-5',
        renglones: [{ codigo: '101', cantidad: 1 }],
      }),
    ]);
    igual(await saldos(), [antes[0] + 300, antes[1], antes[2] + 300]);
    igual(await saldo(a), s - 2);
  },
);

// ---- Saldo inicial y cobros -----------------------------------------------
await rechaza(
  'Ventas no carga saldos iniciales',
  `select comercial.cargar_saldo_inicial('[{"deuda":"X","importe":1}]',$1)`,
  /Administración y Gerencia/,
  [cli],
);
await como('adm@x');
await prueba(
  'el saldo inicial de hoy se suma a lo de hoy; el segundo reemplaza al primero',
  async () => {
    const antes = await saldos();
    await como('adm@x');
    await q(`select comercial.cargar_saldo_inicial('[{"deuda":"X","importe":999}]',$1)`, [
      cli,
    ]);
    await q(`select comercial.cargar_saldo_inicial($2::jsonb,$1)`, [
      cli,
      JSON.stringify([
        { deuda: 'X', importe: 50000 },
        { deuda: 'AB', emisor_cuit: '30715187821', importe: 700 },
        { deuda: 'AB', emisor_cuit: '30717978575', importe: -200 },
      ]),
    ]);
    // La B del 26/12 es anterior: queda dentro del saldo inicial.
    igual(await saldos(), [500, antes[1] + 50000, antes[1] + 50500]);
    await como('adm@x');
    igual(
      await uno(
        `select count(*)::int n, sum(debe-haber)::float s from comercial.v_cuenta_corriente_clientes where cliente_id=$1 and movimiento='SALDO_INICIAL'`,
        [cli],
      ),
      { n: 3, s: 50500 },
    );
    await como('adm@x');
  },
);
await rechaza(
  'un recibo anterior al saldo inicial no',
  `select comercial.registrar_recibo($1,5,comercial.hoy()-1)`,
  /anterior al saldo inicial/,
  [px],
);
await prueba(
  'salvo que el saldo inicial no lo tuviera: baja la deuda con su fecha',
  async () => {
    const antes = await saldos();
    await como('adm@x');
    const r = (
      await uno(
        `select comercial.registrar_recibo($1,5,comercial.hoy()-13,null,true) j`,
        [px],
      )
    ).j;
    const despues = await saldos();
    igual([despues[1], despues[2]], [antes[1] - 5, antes[2] - 5]);
    await como('adm@x');
    igual(
      await uno(
        `select fuera_del_saldo f, fecha = comercial.hoy()-13 d from comercial.cobros_cliente where id=$1`,
        [r.recibo_id],
      ),
      { f: true, d: true },
    );
    // Un saldo cargado después ya lo tiene en cuenta: el recibo deja de restar.
    await db.exec('savepoint z');
    await db.exec('reset role');
    await db.exec('set session_replication_role = replica');
    await q(
      `update comercial.cobros_cliente set registrado_en = registrado_en - interval '1 hour' where id=$1`,
      [r.recibo_id],
    );
    await db.exec('set session_replication_role = origin');
    igual(await saldos(), antes);
    await db.exec('rollback to savepoint z');
    await como('adm@x');
    await q(`select comercial.anular_cobro_cliente($1,'prueba')`, [r.recibo_id]);
    igual(await saldos(), antes);
    await como('adm@x');
    const hoy = (
      await uno(`select comercial.registrar_recibo($1,5,null,null,true) j`, [px])
    ).j;
    igual(
      (
        await uno(`select fuera_del_saldo f from comercial.cobros_cliente where id=$1`, [
          hoy.recibo_id,
        ])
      ).f,
      false,
    );
    await q(`select comercial.anular_cobro_cliente($1,'prueba')`, [hoy.recibo_id]);
  },
);
await rechaza(
  'el saldo inicial no se edita',
  `update comercial.saldos_iniciales set importe=1 where cliente_id=$1 and anulado_en is null`,
  /no se edita/,
  [cli],
);
await prueba('la cuenta de un proveedor arranca del saldo inicial', async () => {
  const pr = (
    await uno(
      `insert into gmp.proveedores (razon_social) values ('Prov prueba') returning id`,
    )
  ).id;
  await q(`select comercial.cargar_saldo_inicial($1::jsonb, p_proveedor_id => $2)`, [
    JSON.stringify([
      { deuda: 'X', importe: -300 },
      { deuda: 'AB', emisor_cuit: '30717978575', importe: 1000 },
    ]),
    pr,
  ]);
  igual(
    await uno(
      `select saldo::float s from comercial.v_saldos_proveedores where proveedor_id=$1`,
      [pr],
    ),
    { s: 700 },
  );
});
await rechaza(
  'una fecha futura no',
  `select comercial.cargar_saldo_inicial('[{"deuda":"X","importe":1}]',$1,p_fecha => comercial.hoy()+1)`,
  /futura/,
  [cli],
);
const cta = (
  await uno(
    `insert into comercial.cuentas_fondos (nombre, tipo) values ('Caja prueba','CAJA') returning id`,
  )
).id;
await prueba('un cobro en X baja la X y no la de ARCA', async () => {
  const antes = await saldos();
  await como('adm@x');
  await q(
    `select comercial.registrar_cobro_cliente($1,$2,1000,'EFECTIVO',p_deuda => 'X')`,
    [cli, cta],
  );
  igual(await saldos(), [antes[0], antes[1] - 1000, antes[2] - 1000]);
  await como('adm@x');
});
const [NS, ATH] = ['30715187821', '30717978575'];
let pr, comp;
await prueba('proveedor: cada empresa por separado', async () => {
  pr = (
    await uno(
      `insert into gmp.proveedores (razon_social) values ('Prov empresas') returning id`,
    )
  ).id;
  await q(`select comercial.cargar_saldo_inicial($1::jsonb, p_proveedor_id => $2)`, [
    JSON.stringify([
      { deuda: 'X', importe: -300 },
      { deuda: 'AB', emisor_cuit: ATH, importe: 1000 },
    ]),
    pr,
  ]);
  comp = (
    await uno(
      `insert into comercial.comprobantes_proveedor (proveedor_id, tipo, importe_total, empresa)
       values ($1,'SIN_FACTURA',500,$2) returning id`,
      [pr, NS],
    )
  ).id;
  await q(
    `insert into comercial.movimientos_fondos (cuenta_id, tipo, importe, concepto) values ($1,'INGRESO',5000,'fondo')`,
    [cta],
  );
  const pagar = (empresa, imputa) =>
    q(
      `select comercial.registrar_pago_proveedor($1,$2,200,'EFECTIVO',$3::jsonb,p_empresa => $4)`,
      [
        pr,
        cta,
        JSON.stringify(imputa ? [{ comprobante_id: comp, importe: 200 }] : []),
        empresa,
      ],
    );
  await pagar(NS, true);
  await pagar('X', false);
  const r = await uno(
    `select por_empresa e, saldo::float s from comercial.v_saldos_proveedores where proveedor_id=$1`,
    [pr],
  );
  igual([Number(r.e[NS]), Number(r.e[ATH]), Number(r.e.X), r.s], [300, 1000, -500, 800]);
  igual(
    (
      await uno(
        `select empresa from comercial.v_comprobantes_proveedor_pendientes where comprobante_id=$1`,
        [comp],
      )
    ).empresa,
    NS,
  );
});
await rechaza(
  'un pago de Athene no se imputa a un comprobante de Nail Show',
  `select comercial.registrar_pago_proveedor($1,$2,10,'EFECTIVO',$3::jsonb,p_empresa => $4)`,
  /otra empresa/,
  [pr, cta, JSON.stringify([{ comprobante_id: comp, importe: 10 }]), ATH],
);
await prueba('cliente: el cobro baja la cuenta de su empresa', async () => {
  const leer = async () => {
    const r = await uno(
      `select por_empresa e, saldo::float s from comercial.v_saldos_clientes where cliente_id=$1`,
      [cli],
    );
    const suma = Object.values(r.e).reduce((t, v) => t + Number(v), 0);
    if (Math.abs(suma - r.s) > 0.001) throw new Error(`${suma} ≠ ${r.s}`);
    return r;
  };
  const antes = await leer();
  await q(
    `select comercial.registrar_cobro_cliente($1,$2,100,'EFECTIVO',p_empresa => $3)`,
    [cli, cta, ATH],
  );
  const d = await leer();
  igual(
    [ATH, NS, 'X'].map((k) => Number(d.e[k]) - Number(antes.e[k])),
    [-100, 0, 0],
  );
  await q(
    `select comercial.registrar_cobro_cliente($1,$2,100,'EFECTIVO',p_empresa => 'X')`,
    [cli, cta],
  );
  igual(Number((await leer()).e.X) - Number(d.e.X), -100);
});
await rechaza(
  'un cobro de Athene no se imputa a una factura de Nail Show',
  `select comercial.registrar_cobro_cliente($1,$2,10,'EFECTIVO',$3::jsonb,p_empresa => $4)`,
  /otra empresa/,
  [cli, cta, JSON.stringify([{ factura_id: fe, importe: 10 }]), ATH],
);
await prueba(
  'Gerencia de Producción ve la cuenta entera del cliente y no cobra',
  async () => {
    const sql = `select saldo::float s, por_empresa e, cobrado_sin_imputar::float c from comercial.v_saldos_clientes where cliente_id=$1`;
    const adm = await uno(sql, [cli]);
    await como('naza@x');
    igual(await uno(sql, [cli]), adm);
    igual(
      (
        await uno(
          `select count(*)::int n from comercial.saldos_iniciales where proveedor_id is not null`,
        )
      ).n,
      0,
    );
  },
);
await rechaza(
  'ni registra cobros',
  `select comercial.registrar_cobro_cliente($1,$2,10,'EFECTIVO',p_deuda => 'X')`,
  /./,
  [cli, cta],
);
await como('adm@x');
const conciliarCli = `insert into comercial.conciliaciones_cliente (cliente_id, empresa, fecha, saldo_informado, saldo_sistema, observacion)
  values ($1,$2,comercial.hoy()+$5::int,$3,0,$4) returning saldo_sistema::float s, diferencia::float d`;
await prueba('conciliar un cliente compara con el saldo de esa empresa', async () => {
  const ver = () =>
    uno(
      `select por_empresa e, conciliaciones k from comercial.v_saldos_clientes where cliente_id=$1`,
      [cli],
    );
  const { e } = await ver();
  for (const [emp, extra, obs] of [
    [NS, 0, null],
    ['X', 25, 'falta un recibo'],
  ])
    igual(await uno(conciliarCli, [cli, emp, Number(e[emp]) + extra, obs, 0]), {
      s: Number(e[emp]),
      d: extra,
    });
  const { k } = await ver();
  igual(
    [Object.keys(k).length, Number(k[NS].diferencia), Number(k.X.diferencia)],
    [2, 0, 25],
  );
});
await rechaza('una diferencia sin explicar no', conciliarCli, /diferencia_explicada/, [
  cli,
  NS,
  1,
  null,
  0,
]);
await rechaza('ni a futuro', conciliarCli, /futura/, [cli, NS, 1, 'x', 1]);
await rechaza('ni antes del saldo inicial', conciliarCli, /saldo inicial/, [
  cli,
  NS,
  1,
  'x',
  -1,
]);
await rechaza(
  'una conciliación no se edita',
  `update comercial.conciliaciones_cliente set observacion='otra' where cliente_id=$1`,
  /permission denied/,
  [cli],
);
await prueba('con un proveedor también es por empresa', async () => {
  const r = await uno(
    `insert into comercial.conciliaciones_proveedor (proveedor_id, empresa, fecha, saldo_informado, saldo_sistema)
     values ($1,$2,comercial.hoy(),1000,0) returning diferencia::float d`,
    [pr, ATH],
  );
  igual(r.d, 0);
  const { k } = await uno(
    `select conciliaciones k from comercial.v_saldos_proveedores where proveedor_id=$1`,
    [pr],
  );
  igual(Object.keys(k), [ATH]);
});
for (const quien of ['gg@x', 'mati@x', 'naza@x']) {
  await como(quien);
  await rechaza(`${quien} no concilia clientes`, conciliarCli, /row-level security/, [
    cli,
    NS,
    1,
    'x',
    0,
  ]);
  await prueba(`pero ${quien} ve la conciliación`, async () => {
    const { n } = await uno(
      `select count(*)::int n from comercial.conciliaciones_cliente where cliente_id=$1`,
      [cli],
    );
    igual(n, 2);
  });
}
await como('adm@x');
await rechaza(
  'y no se imputa a una factura de ARCA',
  `select comercial.registrar_cobro_cliente($1,$2,10,'EFECTIVO',$3::jsonb,p_deuda => 'X')`,
  /no se imputa/,
  [cli, cta, JSON.stringify([{ factura_id: fe, importe: 10 }])],
);
await como('cc@x');
await rechaza('Calidad no hace notas', sqlNotaX, /es de Despacho/, [
  x1.factura_id,
  JSON.stringify(NC),
]);
await prueba('ni ve los saldos iniciales', async () => {
  igual((await uno(`select count(*)::int n from comercial.saldos_iniciales`)).n, 0);
});
await db.exec('reset role');
await invariantes();
await fin();
