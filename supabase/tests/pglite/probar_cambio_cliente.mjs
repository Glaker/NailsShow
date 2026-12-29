// Cambio de productos confirmado por el cliente (D-cambio-cliente-1).
import { banco, CLAVE_ARCA } from './lib.mjs';
const { db, q, uno, prueba, rechaza, como, usuario, fin, invariantes } = await banco();
await usuario('mati@x', 'VENTAS');
await usuario('gg@x', 'GERENCIA');
await usuario('johi@x', 'DESPACHO');
const igual = (a, b) => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
};
const prod = async (c) =>
  (await uno(`select id from gmp.productos where codigo_interno=$1`, [c])).id;
// 101 no está habilitado para Nail Show; 102, 103 y 393 sí.
const [p101, p102, p103, p393] = [
  await prod('101'),
  await prod('102'),
  await prod('103'),
  await prod('393'),
];
const BER = (await uno(`select id from gmp.depositos where numero='BER'`)).id;
await db.exec('reset role');
await db.exec('set session_replication_role = replica');
for (const p of [p101, p102, p103, p393])
  await q(
    `insert into comercial.movimientos_pt (producto_id, deposito_id, tipo, cantidad, motivo, registrado_por)
     values ($1,$2,'ENTRADA_DEVOLUCION',1000,'stock de prueba',(select id from core.usuarios where email='gg@x'))`,
    [p, BER],
  );
await db.exec('set session_replication_role = origin');
await q(`update comercial.configuracion_fiscal set vigente=false`);
const saldo = async (p) =>
  Number(
    (
      await uno(
        `select sum(cantidad) s from comercial.movimientos_pt where producto_id=$1 and deposito_id=$2`,
        [p, BER],
      )
    ).s,
  );
await como('gg@x');
const emisor = async (cuit) => {
  const e =
    (await uno(
      `select id from comercial.configuracion_fiscal where ambiente='PRODUCCION' and cuit_emisor=$1`,
      [cuit],
    )) ??
    (await uno(
      `insert into comercial.configuracion_fiscal (ambiente, cuit_emisor, razon_social, condicion_iva, domicilio, localidad, provincia, iibb, inicio_actividades, vigente)
       values ('PRODUCCION',$1,'E','RESPONSABLE_INSCRIPTO','Calle 1','La Plata','Buenos Aires','1','2016-02-05',false) returning id`,
      [cuit],
    ));
  await q(`select comercial.fijar_punto_venta($1,'MAYORISTA',4)`, [e.id]);
  await q(`update comercial.configuracion_fiscal set vigente=true where id=$1`, [e.id]);
  return e.id;
};
const athene = await emisor('30717978575');
const nailshow = await emisor('30715187821');
await como('mati@x');
const cli = (
  await uno(
    `insert into comercial.clientes (razon_social, condicion_iva, tipo_documento, numero_documento)
     values ('Final','CONSUMIDOR_FINAL','DNI','30111222') returning id`,
  )
).id;
let n = 0;
/** 10 × 101 a $5.000 (no habilitado) y 2 × 393 a $3.000 (sí): $56.000. */
const pedido = async () => {
  const v = (
    await uno(
      `insert into comercial.pedidos (numero, cliente, cliente_id, es_venta, deposito_origen_id, forma_pago, descuento_pct)
       values ($1,'Final',$2,true,$3,'Transferencia',0) returning id`,
      [`V-K-${++n}`, cli, BER],
    )
  ).id;
  for (const [p, c, precio] of [
    [p101, 10, 5000],
    [p393, 2, 3000],
  ])
    await q(
      `insert into comercial.pedido_renglones (pedido_id, producto_id, cantidad, precio_unitario, alicuota_iva, precio_base, precio_final)
       values ($1,$2,$3,round($4::numeric/1.21,4),21,$4,$4)`,
      [v, p, c, precio],
    );
  await db.exec('reset role');
  await db.exec('set session_replication_role = replica');
  await q(`update comercial.pedidos set estado='CONFIRMADO' where id=$1`, [v]);
  await db.exec('set session_replication_role = origin');
  await como('mati@x');
  await q(`select comercial.cambiar_reserva_pedido($1,$2,$3,10)`, [v, p101, BER]);
  return v;
};
const R = (...l) =>
  JSON.stringify(
    l.map(([producto_id, cantidad, subtotal]) => ({ producto_id, cantidad, subtotal })),
  );
// Los 2 × 393 quedan; los $50.000 del 101 van en 1 × 102 (18.600) y 1 × 103 (31.900), con $500 de descuento.
const BUENA = R([p393, 2, 6000], [p102, 1, 18400], [p103, 1, 31600]);
const PROPONER = `select comercial.proponer_cambio($1,$2,$3::jsonb) id`;
const proponer = async (p, r = BUENA) => (await uno(PROPONER, [p, nailshow, r])).id;
const RESOLVER = `select comercial.resolver_cambio($1,$2,$3)`;
const PREPARAR = `select comercial.preparar_factura_venta($1,$2,$3::jsonb,null) j`;
const X = `select comercial.emitir_factura_x(p_pedido_id=>$1, p_cantidades=>$2::jsonb) j`;
const XR = `select comercial.emitir_factura_x(p_pedido_id=>$1, p_renglones=>$2::jsonb) j`;
const TODO = JSON.stringify({ [p393]: 2, [p102]: 1, [p103]: 1 });
let numero = 0;
const autorizar = async (f) => {
  await q(`select comercial.fijar_numero_factura($1,$2,$3)`, [f, ++numero, CLAVE_ARCA]);
  await q(
    `select comercial.registrar_resultado_factura($1,'{}'::jsonb,$2::jsonb,null,$3)`,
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
  );
};
const reservado = async (p) =>
  Object.fromEntries(
    (
      await q(
        `select pr.codigo_interno c, sum(r.cantidad-r.consumido)::float s from comercial.reservas_pt r join gmp.productos pr on pr.id=r.producto_id
          where r.pedido_id=$1 and not r.liberada group by 1 order by 1`,
        [p],
      )
    ).map((r) => [r.c, r.s]),
  );
const dif = async (p) =>
  (
    await q(
      `select codigo c, facturado::float f, entregado::float e from comercial.diferencias_factura($1)`,
      [p],
    )
  ).map((r) => [r.c, r.f, r.e]);

const v1 = await pedido();
await rechaza(
  'Nail Show no factura lo no habilitado',
  PREPARAR,
  /no puede facturar: 101/,
  [v1, nailshow, JSON.stringify({ [p101]: 10, [p393]: 2 })],
);
await prueba('sí lo habilitado del pedido, sin cambio', async () => {
  await db.exec('savepoint z');
  await uno(PREPARAR, [v1, nailshow, JSON.stringify({ [p393]: 2 })]);
  await db.exec('rollback to savepoint z');
});
await prueba('Athene factura todo', async () => {
  await db.exec('savepoint z');
  await uno(PREPARAR, [v1, athene, JSON.stringify({ [p101]: 10, [p393]: 2 })]);
  await db.exec('rollback to savepoint z');
});
await prueba('datos para sugerir', async () => {
  const d = (await uno(`select comercial.datos_cambio_pedido($1,$2) d`, [v1, nailshow]))
    .d;
  igual(d.restringido, true);
  igual(
    d.pedido.map((x) => [x.codigo, x.habilitado]),
    [
      ['101', false],
      ['393', true],
    ],
  );
  igual(d.ofrecibles.find((x) => x.codigo === '102').precio, 18600);
  igual(d.ofrecibles.find((x) => x.codigo === '102').en_deposito, 1000);
});
await rechaza('otro importe no', PROPONER, /mismo importe/, [
  v1,
  nailshow,
  R([p393, 2, 6000], [p102, 1, 18600], [p103, 1, 31900]),
]);
await rechaza('no habilitado no', PROPONER, /no puede facturar: 101/, [
  v1,
  nailshow,
  R([p101, 10, 50000], [p393, 2, 6000]),
]);
await rechaza('un precio lejos de la lista no', PROPONER, /más de 10 %/, [
  v1,
  nailshow,
  R([p393, 2, 6000], [p102, 1, 50000]),
]);
const c1 = await proponer(v1);
await rechaza('una propuesta por vez', PROPONER, /esperando/, [v1, nailshow, BUENA]);
await rechaza('sin respuesta no hay A/B', PREPARAR, /Falta la respuesta/, [
  v1,
  nailshow,
  JSON.stringify({ [p393]: 2 }),
]);
await rechaza('ni X', X, /Falta la respuesta/, [v1, JSON.stringify({ [p393]: 2 })]);
await prueba('rechazada: el pedido sigue igual', async () => {
  await q(RESOLVER, [c1, false, 'no le sirve']);
  igual(await reservado(v1), { 101: 10 });
});
await rechaza('una respuesta no se cambia', RESOLVER, /ya tiene respuesta/, [
  c1,
  true,
  null,
]);
const c2 = await proponer(v1);
await prueba('confirmada: se factura y se reserva lo nuevo', async () => {
  await q(RESOLVER, [c2, true, null]);
  igual(await reservado(v1), { 102: 1, 103: 1, 393: 2 });
  igual(
    (
      await q(
        `select codigo_interno c, pendiente::float p from comercial.v_pendientes_despacho where pedido_id=$1 order by 1`,
        [v1],
      )
    ).map((r) => [r.c, r.p]),
    [
      ['102', 1],
      ['103', 1],
      ['393', 2],
    ],
  );
});
await prueba('el pedido queda con lo que pidió', async () =>
  igual(
    (
      await uno(
        `select count(*)::int n from comercial.pedido_renglones where pedido_id=$1 and producto_id=$2 and not anulado and cantidad=10`,
        [v1, p101],
      )
    ).n,
    1,
  ),
);
let fa;
await prueba('la A/B sale por el importe exacto', async () => {
  fa = (await uno(PREPARAR, [v1, nailshow, TODO])).j.factura_id;
  igual(
    (await uno(`select importe_total::float t from comercial.facturas where id=$1`, [fa]))
      .t,
    56000,
  );
  await autorizar(fa);
});
await rechaza('con la A/B hecha no se vuelve atrás', RESOLVER, /ya tiene una factura/, [
  c2,
  false,
  null,
]);
await prueba('la X por lo confirmado: mismo importe, stock de lo nuevo', async () => {
  await db.exec('savepoint z');
  const [s101, s102] = [await saldo(p101), await saldo(p102)];
  const r = (await uno(X, [v1, TODO])).j;
  igual(Number(r.total), 56000);
  igual([await saldo(p101), await saldo(p102)], [s101, s102 - 1]);
  igual(await dif(v1), []);
  igual(
    (await q(`select codigo from comercial.v_faltantes_pedido where pedido_id=$1`, [v1]))
      .length,
    0,
  );
  const h = await uno(
    `select bonificacion_general_pct::float g, (select sum((x->>'subtotal')::numeric)::float from jsonb_array_elements(renglones_impresos) x) s
       from comercial.facturas_x_emitidas where factura_x_id=$1`,
    [r.factura_id],
  );
  igual([h.g, h.s], [0, 56000]);
  await db.exec('rollback to savepoint z');
});
await prueba(
  'la X con un producto cambiado por dos y un regalo baja eso del stock',
  async () => {
    const antes = [
      await saldo(p101),
      await saldo(p102),
      await saldo(p103),
      await saldo(p393),
    ];
    await como('johi@x');
    // El 103 se cambió por 2 × 102 más; va un 101 de regalo y otro 393 regalado aparte.
    const r = (
      await uno(XR, [
        v1,
        JSON.stringify([
          { producto_id: p393, cantidad: 2, precio: 3000, bonificacion: 0 },
          { producto_id: p393, cantidad: 1, precio: 3000, bonificacion: 100 },
          { producto_id: p102, cantidad: 3, precio: 16000, bonificacion: 0 },
          { producto_id: p101, cantidad: 1, precio: 5000, bonificacion: 100 },
        ]),
      ])
    ).j;
    igual(Number(r.total), 54000);
    igual(
      [await saldo(p101), await saldo(p102), await saldo(p103), await saldo(p393)],
      [antes[0] - 1, antes[1] - 3, antes[2], antes[3] - 3],
    );
    igual(await reservado(v1), {});
  },
);
await prueba('diferencias: lo que hay que acreditar y lo que falta facturar', async () =>
  igual(await dif(v1), [
    ['102', 1, 3],
    ['103', 1, 0],
  ]),
);
await prueba('nota de crédito por lo no entregado', async () => {
  await como('mati@x');
  const nota = (
    await uno(`select comercial.preparar_nota($1,$2::jsonb) j`, [
      fa,
      JSON.stringify({
        comprobante: 'NOTA_CREDITO',
        concepto: 'NO_ENTREGADO',
        cantidades: { [p103]: 1 },
        motivo: 'Se cambió por dos de 102',
      }),
    ])
  ).j.factura_id;
  igual(
    (
      await uno(`select importe_total::float t from comercial.facturas where id=$1`, [
        nota,
      ])
    ).t,
    31600,
  );
  await autorizar(nota);
  igual(await dif(v1), [['102', 1, 3]]);
});

// La X primero, con productos no habilitados: la A/B no puede decir otra cosa.
const v2 = await pedido();
const x2 = (await uno(X, [v2, JSON.stringify({ [p101]: 10, [p393]: 2 })])).j.factura_id;
await rechaza(
  'si ya salió lo no habilitado, no se cambia en el papel',
  PROPONER,
  /ya entregó productos que .*101/,
  [v2, nailshow, BUENA],
);
await prueba('anulada la X, sí; y la X nueva manda', async () => {
  await q(`select comercial.anular_factura_venta($1,'no salió')`, [x2]);
  await q(RESOLVER, [await proponer(v2), true, null]);
  await uno(XR, [
    v2,
    JSON.stringify([
      { producto_id: p102, cantidad: 3, precio: 18600, bonificacion: 0 },
      { producto_id: p101, cantidad: 1, precio: 5000, bonificacion: 100 },
    ]),
  ]);
});
await rechaza('la A/B no dice más de lo que salió', PREPARAR, /entregó otra cosa: 103/, [
  v2,
  nailshow,
  JSON.stringify({ [p103]: 1 }),
]);
await prueba(
  'con la X hecha, la propuesta copia lo que salió, sin el regalo',
  async () => {
    const id = await proponer(v2, null);
    igual(
      (
        await q(
          `select p.codigo_interno c, r.cantidad::float n, r.subtotal_iva::float s from comercial.cambios_pedido_renglones r join gmp.productos p on p.id=r.producto_id where cambio_id=$1`,
          [id],
        )
      ).map((r) => [r.c, r.n, r.s]),
      [['102', 3, 55800]],
    );
    await q(RESOLVER, [id, true, null]);
    const f = (await uno(PREPARAR, [v2, nailshow, JSON.stringify({ [p102]: 3 })])).j
      .factura_id;
    igual(
      (
        await uno(`select importe_total::float t from comercial.facturas where id=$1`, [
          f,
        ])
      ).t,
      55800,
    );
    await autorizar(f);
  },
);
const v3 = await pedido();
await prueba('el cliente se arrepiente antes de facturar: vuelve lo pedido', async () => {
  const id = await proponer(v3);
  await q(RESOLVER, [id, true, null]);
  await q(RESOLVER, [id, false, 'se arrepintió']);
  igual(await reservado(v3), { 101: 10, 393: 2 });
});
await prueba('despachado a mano con baja de stock: sale lo confirmado', async () => {
  await db.exec('savepoint z');
  await q(RESOLVER, [await proponer(v3), true, null]);
  const antes = [await saldo(p101), await saldo(p102)];
  await q(`select comercial.despachar_pedido_reservado($1,null,true)`, [v3]);
  igual([await saldo(p101), await saldo(p102)], [antes[0], antes[1] - 1]);
  await db.exec('rollback to savepoint z');
});
await prueba('se aparta lo confirmado y no lo que ya no va', async () => {
  await db.exec('savepoint z');
  await q(RESOLVER, [await proponer(v3), true, null]);
  const RES = `select comercial.cambiar_reserva_pedido($1,$2,$3,$4)`;
  await q(RES, [v3, p102, BER, 0]);
  await q(RES, [v3, p102, BER, 1]);
  igual((await reservado(v3))['102'], 1);
  let e;
  await db.exec('savepoint y');
  await q(RES, [v3, p101, BER, 5]).catch((x) => (e = x.message));
  await db.exec('rollback to savepoint y');
  if (!/lleva 0/.test(e ?? '')) throw new Error('dejó apartar el 101: ' + e);
  await db.exec('rollback to savepoint z');
});
{
  await db.exec('savepoint fuera');
  const id = await proponer(v3);
  await q(`select comercial.despachar_pedido_reservado($1,null,false)`, [v3]);
  await rechaza(
    'si ya se despachó lo pedido, no se confirma otra cosa',
    RESOLVER,
    /ya figura despachado/,
    [id, true, null],
  );
  await prueba('pero sí se puede rechazar', () => q(RESOLVER, [id, false, null]));
  await db.exec('rollback to savepoint fuera');
}
await prueba('el pedido vuelve a borrador: lo acordado queda sin efecto', async () => {
  await db.exec('savepoint z');
  await q(RESOLVER, [await proponer(v3), true, null]);
  await q(`update comercial.pedidos set estado='BORRADOR' where id=$1`, [v3]);
  igual(
    (
      await uno(
        `select count(*)::int n from comercial.cambios_pedido where pedido_id=$1 and estado='CONFIRMADO'`,
        [v3],
      )
    ).n,
    0,
  );
  await db.exec('rollback to savepoint z');
});
{
  await db.exec('savepoint fuera');
  const v4 = await pedido();
  const parcial = (await uno(X, [v4, JSON.stringify({ [p393]: 2 })])).j.factura_id;
  await prueba(
    'X parcial: la A/B va por lo que salió y lo que falta sigue pendiente',
    async () => {
      const id = await proponer(v4, null);
      await q(RESOLVER, [id, true, null]);
      igual(
        (
          await q(
            `select codigo, faltante::float f from comercial.v_faltantes_pedido where pedido_id=$1`,
            [v4],
          )
        ).map((r) => [r.codigo, r.f]),
        [['101', 10]],
      );
      igual(
        (
          await q(
            `select codigo from comercial.renglones_por_facturar($1) where pedido > facturado`,
            [v4],
          )
        ).map((r) => r.codigo),
        ['101'],
      );
      await db.exec('savepoint y');
      await uno(PREPARAR, [v4, nailshow, JSON.stringify({ [p393]: 2 })]);
      await db.exec('rollback to savepoint y');
    },
  );
  await prueba('anulada esa X, su copia no vale', async () => {
    await q(`select comercial.anular_factura_venta($1,'x')`, [parcial]);
    igual(
      (
        await q(`select codigo from comercial.renglones_por_facturar($1) order by 1`, [
          v4,
        ])
      ).map((r) => r.codigo),
      ['101', '393'],
    );
  });
  const LIBRE = JSON.stringify([
    { producto_id: p102, cantidad: 1, precio: 18600, bonificacion: 0 },
  ]);
  await uno(XR, [v4, LIBRE]);
  await rechaza('la misma X dos veces no', XR, /ya tiene una factura X igual/, [
    v4,
    LIBRE,
  ]);
  await rechaza(
    'sin cambio acordado, tampoco se factura lo que la X no entregó',
    PREPARAR,
    /entregó otra cosa: 393/,
    [v4, athene, JSON.stringify({ [p393]: 2 })],
  );
  await db.exec('rollback to savepoint fuera');
}
await prueba('cantidades grandes: el importe cierra al centavo', async () => {
  await db.exec('savepoint z');
  await db.exec('reset role');
  await db.exec('set session_replication_role = replica');
  await q(
    `update comercial.pedido_renglones set cantidad=301, precio_final=3333.33, precio_base=3333.33, precio_unitario=round(3333.33/1.21,4) where pedido_id=$1 and producto_id=$2`,
    [v3, p101],
  );
  await db.exec('set session_replication_role = origin');
  await como('mati@x');
  // 301 × 3333.33 = 1.003.332,33 + 6.000
  await q(RESOLVER, [await proponer(v3, R([p393, 347, 1009332.33])), true, null]);
  const f = (await uno(PREPARAR, [v3, nailshow, JSON.stringify({ [p393]: 347 })])).j
    .factura_id;
  igual(
    (await uno(`select importe_total::text t from comercial.facturas where id=$1`, [f]))
      .t,
    '1009332.33',
  );
  await db.exec('rollback to savepoint z');
});

await como('johi@x');
await rechaza('Despacho no propone', PROPONER, /es de Administración/, [
  v3,
  nailshow,
  BUENA,
]);
await rechaza(
  'nadie escribe la tabla directo',
  `insert into comercial.cambios_pedido (pedido_id, cuit_emisor, total) values ($1,'30715187821',1)`,
  /permission denied/,
  [v3],
);
const HAB = `select comercial.habilitar_producto($1,$2,$3)`;
await rechaza('Despacho no habilita', HAB, /Administración o Gerencia/, [
  '30715187821',
  p101,
  true,
]);
await prueba('Gerencia habilita y saca', async () => {
  await como('gg@x');
  const c = async () =>
    (
      await uno(
        `select count(*)::int n from comercial.productos_habilitados where habilitado`,
      )
    ).n;
  await q(HAB, ['30715187821', p101, true]);
  igual(await c(), 8);
  await q(HAB, ['30715187821', p101, false]);
  igual(await c(), 7);
});
await rechaza('Athene sigue sin lista', HAB, /todos los productos/, [
  '30717978575',
  p101,
  true,
]);
await db.exec('reset role');
await rechaza(
  'lo propuesto no se edita',
  `update comercial.cambios_pedido_renglones set cantidad=9`,
  /no se edita/,
);
await invariantes();
await fin();
