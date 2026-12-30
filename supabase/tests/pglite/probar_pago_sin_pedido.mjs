// Pago sin pedido, recibo numerado y depósito de la X (D-pago-sin-pedido-1).
import { banco, CLAVE_ARCA } from './lib.mjs';
const { db, q, uno, prueba, rechaza, como, usuario, fin, invariantes } = await banco();
await usuario('mati@x', 'VENTAS');
await usuario('gg@x', 'GERENCIA');
await usuario('op@x', 'OPERARIO');
const igual = (a, b) => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
};
const prod = (await uno(`select id from gmp.productos where codigo_interno='101'`)).id;
const dep = async (n) =>
  (await uno(`select id from gmp.depositos where numero=$1`, [n])).id;
const [PTF, BER, MP] = [await dep('PTF'), await dep('BER'), await dep('05')];

await db.exec('reset role');
await q(`update comercial.configuracion_fiscal set vigente=false`);
await db.exec('set session_replication_role = replica');
await q(
  `insert into comercial.movimientos_pt (producto_id, deposito_id, tipo, cantidad, motivo, registrado_por)
   select $1, d, 'ENTRADA_DEVOLUCION', 100, 'stock de prueba', (select id from core.usuarios where email='gg@x')
     from unnest($2::uuid[]) d`,
  [prod, [PTF, BER]],
);
await db.exec('set session_replication_role = origin');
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
const cliente = async (nombre, doc) =>
  (
    await uno(
      `insert into comercial.clientes (razon_social, condicion_iva, tipo_documento, numero_documento)
       values ($1,'CONSUMIDOR_FINAL','DNI',$2) returning id`,
      [nombre, doc],
    )
  ).id;
const ana = await cliente('Cliente Uno', '30111222');
const beto = await cliente('Cliente Dos', '30111333');
const debe = async (c) =>
  Number(
    (
      await uno(`select saldo_x s from comercial.v_saldos_clientes where cliente_id=$1`, [
        c,
      ])
    )?.s ?? 0,
  );
const stock = async (d) =>
  Number(
    (
      await uno(
        `select sum(cantidad) s from comercial.movimientos_pt where producto_id=$1 and deposito_id=$2`,
        [prod, d],
      )
    ).s,
  );
const PREPARAR = `select comercial.preparar_factura_pago($1,$2,$3,null,$4) j`;
const preparar = async (c, e, importe, otro = false) =>
  (await uno(PREPARAR, [c, e, importe, otro])).j;
let numero = 0;
const autorizar = async (f) => {
  await q(`select comercial.fijar_numero_factura($1,$2,$3)`, [f, ++numero, CLAVE_ARCA]);
  const respuesta = {
    FECAESolicitarResult: {
      FeCabResp: { Resultado: 'A' },
      FeDetResp: {
        FECAEDetResponse: [
          { Resultado: 'A', CAE: String(70000000000000 + numero), CAEFchVto: '20270110' },
        ],
      },
    },
  };
  return (
    await uno(
      `select comercial.registrar_resultado_factura($1,'{}'::jsonb,$2::jsonb,null,$3) j`,
      [f, JSON.stringify(respuesta), CLAVE_ARCA],
    )
  ).j;
};
const X = `select comercial.emitir_factura_x(p_renglones => $1::jsonb, p_cliente_id => $2, p_cliente => 'x', p_deposito_id => $3) j`;
const ren = (cantidad) =>
  JSON.stringify([{ producto_id: prod, cantidad, precio: 1000, bonificacion: 0 }]);

let fa;
await prueba(
  'Athene sin pedido: por el importe, un concepto, deja saldo a favor',
  async () => {
    const s = await stock(BER);
    fa = (await preparar(ana, athene, 500000)).factura_id;
    igual(
      await uno(
        `select pedido_id p, es_pago e, por_importe i, concepto_impreso c, importe_total::float t, (importe_neto+importe_iva)::float n
         from comercial.facturas where id=$1`,
        [fa],
      ),
      {
        p: null,
        e: true,
        i: true,
        c: 'PRODUCTOS DE BELLEZA PARA UÑAS',
        t: 500000,
        n: 500000,
      },
    );
    igual((await preparar(ana, athene, 500000)).factura_id, fa);
    igual((await autorizar(fa)).estado, 'AUTORIZADA');
    igual([await debe(ana), await stock(BER)], [-500000, s]);
  },
);
await rechaza('el mismo importe otra vez, sin confirmar', PREPARAR, /confirmalo/, [
  ana,
  athene,
  500000,
  false,
]);
await prueba('es otro pago por el mismo importe: va', async () => {
  await autorizar((await preparar(ana, athene, 500000, true)).factura_id);
  igual(await debe(ana), -1000000);
});
await prueba('su nota de crédito la deshace', async () => {
  const nc = (await uno(`select comercial.preparar_nota_credito($1,'error') j`, [fa])).j;
  await autorizar(nc.factura_id);
  igual(await debe(ana), -500000);
});
await prueba('nota por una parte sobre una sin pedido', async () => {
  const f = (await preparar(ana, athene, 1000)).factura_id;
  await autorizar(f);
  const n = (
    await uno(`select comercial.preparar_nota($1,$2::jsonb) j`, [
      f,
      JSON.stringify({
        comprobante: 'NOTA_CREDITO',
        concepto: 'AJUSTE_PRECIO',
        importe: 400,
        motivo: 'x',
      }),
    ])
  ).j;
  await autorizar(n.factura_id);
  igual(await debe(ana), -500600);
});
await prueba('Nail Show sin deuda: anticipo', async () => {
  const f = (await preparar(ana, nailshow, 2000)).factura_id;
  igual(
    (await uno(`select concepto_impreso c from comercial.facturas where id=$1`, [f])).c,
    'ANTICIPO A CUENTA DE MERCADERÍA',
  );
  await autorizar(f);
});
await prueba('X sin pedido: baja del depósito elegido y no de Berna', async () => {
  const [p, b] = [await stock(PTF), await stock(BER)];
  await uno(X, [ren(5), beto, PTF]);
  igual([await stock(PTF), await stock(BER), await debe(beto)], [p - 5, b, 5000]);
});
await prueba('X sin decir depósito: Berna, como siempre', async () => {
  const b = await stock(BER);
  await uno(X, [ren(1), beto, null]);
  igual(await stock(BER), b - 1);
});
await rechaza('X desde un depósito de materia prima', X, /Fábrica, Berna/, [
  ren(1),
  beto,
  MP,
]);
await rechaza('Nail Show a quien debe: no es anticipo', PREPARAR, /no un anticipo/, [
  beto,
  nailshow,
  6000,
  false,
]);
await prueba(
  'consumidor final: X y B de Athene por lo mismo, no queda debiendo',
  async () => {
    const c = await cliente('Cliente Tres', '30111444');
    const x = (await uno(X, [ren(3), c, BER])).j;
    await autorizar((await preparar(c, athene, Number(x.total))).factura_id);
    igual(await debe(c), 0);
  },
);

// Consumidor final (D-consumidor-final-1): la cuenta no se toca.
const XCF = `select comercial.emitir_factura_x(p_renglones => $1::jsonb, p_cliente_id => $2, p_cliente => 'x', p_deposito_id => $3, p_consumidor_final => true) j`;
const PCF = `select comercial.preparar_factura_pago($1,$2,$3,null,$4,true) j`;
await prueba('X a consumidor final: baja el stock y no suma deuda', async () => {
  const [s, d] = [await stock(BER), await debe(beto)];
  const x = (await uno(XCF, [ren(2), beto, BER])).j;
  igual([await stock(BER), await debe(beto)], [s - 2, d]);
  // La marca no queda puesta para la siguiente.
  await uno(X, [ren(1), beto, BER]);
  igual(await debe(beto), d + 1000);
  const nc = (
    await uno(`select comercial.emitir_nota_x($1,$2::jsonb) j`, [
      x.factura_id,
      JSON.stringify({
        comprobante: 'NOTA_CREDITO',
        concepto: 'AJUSTE_PRECIO',
        importe: 100,
        motivo: 'ajuste',
      }),
    ])
  ).j;
  igual(
    (
      await uno(`select consumidor_final c from comercial.facturas_x where id=$1`, [
        nc.factura_id,
      ])
    ).c,
    true,
  );
  igual(await debe(beto), d + 1000);
});
await prueba('su factura de Athene y la nota tampoco la bajan', async () => {
  const d = await debe(beto);
  const f = (await uno(PCF, [beto, athene, 1234, false])).j.factura_id;
  await autorizar(f);
  igual(await debe(beto), d);
  await autorizar(
    (await uno(`select comercial.preparar_nota_credito($1,'error') j`, [f])).j.factura_id,
  );
  igual(await debe(beto), d);
  await autorizar((await preparar(beto, athene, 1235)).factura_id);
  igual(await debe(beto), d - 1235);
});
await prueba('la A o B lleva impreso el depósito elegido', async () => {
  const f = (
    await uno(`select comercial.preparar_factura_pago($1,$2,777,p_deposito_id => $3) j`, [
      beto,
      athene,
      BER,
    ])
  ).j.factura_id;
  const h = await uno(
    `select deposito_id d, deposito_impreso i from comercial.facturas where id=$1`,
    [f],
  );
  igual([h.d, /Berna/.test(h.i)], [BER, true]);
  await autorizar(f);
});
await rechaza(
  'y no uno de materia prima',
  `select comercial.preparar_factura_pago($1,$2,778,p_deposito_id => $3) j`,
  /Fábrica, Berna/,
  [beto, athene, MP],
);
await rechaza('consumidor final por importe, solo Athene', PCF, /va por Athene/, [
  ana,
  nailshow,
  50,
  false,
]);

let nroPedido = 0;
const pedido = async (c) => {
  const v = (
    await uno(
      `insert into comercial.pedidos (numero, cliente, cliente_id, es_venta, deposito_origen_id, forma_pago)
       values ($1,'x',$2,true,$3,'Efectivo') returning id`,
      [`V-CF-${++nroPedido}`, c, BER],
    )
  ).id;
  await q(
    `insert into comercial.pedido_renglones (pedido_id, producto_id, cantidad, precio_unitario, alicuota_iva, precio_base, precio_final)
     values ($1,$2,3,1000,21,1210,1210)`,
    [v, prod],
  );
  await db.exec('reset role');
  await db.exec('set session_replication_role = replica');
  await q(`update comercial.pedidos set estado='CONFIRMADO' where id=$1`, [v]);
  await db.exec('set session_replication_role = origin');
  await como('mati@x');
  return v;
};
const XP = `select comercial.emitir_factura_x(p_pedido_id => $1, p_cantidades => $2::jsonb, p_deposito_id => $3, p_consumidor_final => $4) j`;
const van = (n) => JSON.stringify({ [prod]: n });
await prueba('X de un pedido desde otro depósito: baja del elegido', async () => {
  const p = await pedido(ana);
  const [f, b, d] = [await stock(PTF), await stock(BER), await debe(ana)];
  await uno(XP, [p, van(3), PTF, false]);
  igual([await stock(PTF), await stock(BER), await debe(ana)], [f - 3, b, d + 3630]);
});
await rechaza('X de un pedido desde materia prima', XP, /Fábrica, Berna/, [
  await pedido(ana),
  van(1),
  MP,
  false,
]);
const pcf = await pedido(ana);
await prueba('pedido a consumidor final: la factura lo hereda sola', async () => {
  const [b, d] = [await stock(BER), await debe(ana)];
  await uno(XP, [pcf, van(3), null, true]);
  const f = (
    await uno(`select comercial.preparar_factura_venta($1,$2,null,null,2000) j`, [
      pcf,
      athene,
    ])
  ).j.factura_id;
  await autorizar(f);
  igual([await stock(BER), await debe(ana)], [b - 3, d]);
});
await rechaza(
  'y no lleva recibo',
  `select comercial.registrar_recibo(p_pedido_id => $1, p_importe => 10)`,
  /consumidor final/,
  [pcf],
);

await prueba('corregir su X: la nueva sigue siendo a consumidor final', async () => {
  const d = await debe(ana);
  const x = (
    await uno(
      `select id from comercial.facturas_x where pedido_id=$1 and anulada_en is null`,
      [pcf],
    )
  ).id;
  await q(`select comercial.anular_factura_venta($1,'mal cargada')`, [x]);
  await uno(XP, [pcf, van(2), null, false]);
  igual(await debe(ana), d);
});
const pagado = await pedido(ana);
await q(`select comercial.registrar_recibo(p_pedido_id => $1, p_importe => 10)`, [
  pagado,
]);
await rechaza(
  'con un pago en la cuenta no pasa a consumidor final',
  XP,
  /ya tiene ventas o pagos/,
  [pagado, van(3), null, true],
);
const mixto = await pedido(ana);
await uno(XP, [mixto, van(1), null, false]);
await rechaza('ni se mezclan las X de un pedido', XP, /ya tiene ventas o pagos/, [
  mixto,
  van(2),
  null,
  true,
]);

await rechaza('importe cero', PREPARAR, /cuánto pagó/, [ana, athene, 0, false]);
await prueba('en curso con otro importe: primero esa', async () => {
  const f = (await preparar(ana, athene, 77)).factura_id;
  let m = '';
  await db.exec('savepoint s');
  try {
    await preparar(ana, athene, 78);
  } catch (e) {
    m = e.message;
    await db.exec('rollback to savepoint s');
  }
  if (!/en curso/.test(m)) throw new Error(m || 'no frenó');
  await autorizar(f);
});

const RECIBO = `select comercial.registrar_recibo(p_importe => $1, p_cliente_id => $2) j`;
const CON_MEDIO = `select comercial.registrar_recibo(p_importe => 5, p_cliente_id => $1, p_medio => $2) j`;
await prueba('recibo sin pedido: numerado, con los datos del cliente', async () => {
  const antes = await debe(beto);
  const r = (await uno(RECIBO, [2500, beto])).j;
  const r2 = (await uno(RECIBO, [10, beto])).j;
  igual([r.numero, r2.numero], ['00102-00000002', '00102-00000003']);
  igual(await debe(beto), antes - 2510);
  igual(
    await uno(
      `select pedido_id p, receptor_datos->>'razon_social' n from comercial.cobros_cliente where id=$1`,
      [r.recibo_id],
    ),
    { p: null, n: 'Cliente Dos' },
  );
});
await prueba('el recibo dice cómo se cobró, también en la cuenta', async () => {
  for (const m of ['TRANSFERENCIA', 'DEPOSITO', 'EFECTIVO']) {
    const id = (await uno(CON_MEDIO, [beto, m])).j.recibo_id;
    igual(
      await uno(
        `select k.medio::text m, c.detalle_tipo d from comercial.cobros_cliente k
           join comercial.v_cuenta_corriente_clientes c on c.cobro_id = k.id where k.id=$1`,
        [id],
      ),
      { m, d: m },
    );
  }
});
await rechaza('otro tipo de cobro no', CON_MEDIO, /transferencia, depósito o efectivo/, [
  beto,
  'CHEQUE',
]);
await rechaza(
  'recibo sin pedido ni cliente',
  `select comercial.registrar_recibo(p_importe => 5)`,
  /un pedido o a la cuenta/,
  [],
);
await como('op@x');
await rechaza('un operario no factura un pago', PREPARAR, /Emitir facturas es/, [
  ana,
  athene,
  5,
  false,
]);
await rechaza('ni carga recibos', RECIBO, /Cargar un recibo es/, [5, ana]);
await invariantes?.();
fin();
