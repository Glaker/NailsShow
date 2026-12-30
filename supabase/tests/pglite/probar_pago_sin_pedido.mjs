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
await prueba('recibo sin pedido: numerado, con los datos del cliente', async () => {
  const antes = await debe(beto);
  const r = (await uno(RECIBO, [2500, beto])).j;
  const r2 = (await uno(RECIBO, [10, beto])).j;
  igual([r.numero, r2.numero], ['00102-00000001', '00102-00000002']);
  igual(await debe(beto), antes - 2510);
  igual(
    await uno(
      `select pedido_id p, receptor_datos->>'razon_social' n from comercial.cobros_cliente where id=$1`,
      [r.recibo_id],
    ),
    { p: null, n: 'Cliente Dos' },
  );
});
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
