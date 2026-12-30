// Athene factura por concepto y fecha elegida (D-factura-concepto-1).
import { banco, CLAVE_ARCA } from './lib.mjs';
const { db, q, uno, prueba, rechaza, como, usuario, fin, invariantes } = await banco();
await usuario('mati@x', 'VENTAS');
await usuario('gg@x', 'GERENCIA');
const igual = (a, b) => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
};
const CONCEPTO = 'PRODUCTOS DE BELLEZA PARA UÑAS';
const a = (await uno(`select id from gmp.productos where codigo_interno='101'`)).id;
const BER = (await uno(`select id from gmp.depositos where numero='BER'`)).id;
await db.exec('reset role');
await db.exec('set session_replication_role = replica');
await q(
  `insert into comercial.movimientos_pt (producto_id, deposito_id, tipo, cantidad, motivo, registrado_por)
   values ($1,$2,'ENTRADA_DEVOLUCION',100,'stock de prueba',(select id from core.usuarios where email='gg@x'))`,
  [a, BER],
);
await db.exec('set session_replication_role = origin');
await q(`update comercial.configuracion_fiscal set vigente=false`);
const saldo = async () =>
  Number(
    (
      await uno(
        `select sum(cantidad) s from comercial.movimientos_pt where producto_id=$1 and deposito_id=$2`,
        [a, BER],
      )
    ).s,
  );
/** Fecha de Argentina corrida en días, como la ve la base. */
const dia = async (n) => (await uno(`select (comercial.hoy() + $1::int)::text d`, [n])).d;

await como('gg@x');
const emisor = async (cuit) => {
  // La migración 20261224120000 ya puede haber cargado el emisor.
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

// Acá no se prueba qué puede facturar cada empresa (probar_cambio_cliente).
await db.exec('reset role');
await q(
  `insert into comercial.productos_habilitados (cuit_emisor, producto_id, cambiado_por)
   select '30715187821', id, null from gmp.productos on conflict do nothing`,
);
await como('mati@x');
const cli = (
  await uno(
    `insert into comercial.clientes (razon_social, condicion_iva, tipo_documento, numero_documento)
     values ('Final','CONSUMIDOR_FINAL','DNI','30111222') returning id`,
  )
).id;
let n = 0;
/** Pedido de venta aprobado: 10 de A a $1210. */
const pedido = async () => {
  const v = (
    await uno(
      `insert into comercial.pedidos (numero, cliente, cliente_id, es_venta, deposito_origen_id, forma_pago)
       values ($1,'Final',$2,true,$3,'Transferencia') returning id`,
      [`V-C-${++n}`, cli, BER],
    )
  ).id;
  await q(
    `insert into comercial.pedido_renglones (pedido_id, producto_id, cantidad, precio_unitario, alicuota_iva, precio_base, precio_final)
     values ($1,$2,10,1000,21,1210,1210)`,
    [v, a],
  );
  await db.exec('reset role');
  await db.exec('set session_replication_role = replica');
  await q(`update comercial.pedidos set estado='CONFIRMADO' where id=$1`, [v]);
  await db.exec('set session_replication_role = origin');
  await como('mati@x');
  return v;
};
const PREPARAR = `select comercial.preparar_factura_venta($1,$2,$3::jsonb,$4::date) j`;
const cant = (c) => JSON.stringify({ [a]: c });
const preparar = async (p, e, c, fecha = null) =>
  (await uno(PREPARAR, [p, e, cant(c), fecha])).j.factura_id;
const hoja = (id) =>
  uno(
    `select f.concepto_impreso c, f.fecha::text d, f.importe_total::float t,
            (select json_agg(json_build_array(r.codigo, r.cantidad::float)) from comercial.factura_renglones r where r.factura_id=f.id) r
       from comercial.facturas f where f.id=$1`,
    [id],
  );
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

let fa;
await prueba(
  'Athene: un concepto en la hoja; los renglones, los productos; sin mover stock',
  async () => {
    const [s, d] = [await saldo(), await dia(-3)];
    fa = await preparar(await pedido(), athene, 4, d);
    igual(await hoja(fa), { c: CONCEPTO, d, t: 4840, r: [['101', 4]] });
    await autorizar(fa);
    igual(await saldo(), s);
  },
);
const p2 = await pedido();
await rechaza(
  'fecha anterior a la última del mismo punto',
  PREPARAR,
  /con fecha posterior/,
  [p2, athene, cant(1), await dia(-4)],
);
await rechaza('más de 5 días atrás', PREPARAR, /La fecha de la factura va del/, [
  p2,
  nailshow,
  cant(1),
  await dia(-6),
]);
await rechaza('fecha futura', PREPARAR, /La fecha de la factura va del/, [
  p2,
  nailshow,
  cant(1),
  await dia(1),
]);
await prueba(
  'Nail Show: sin concepto, y la última de Athene no le pone tope',
  async () => {
    const d = await dia(-5);
    igual(await hoja(await preparar(p2, nailshow, 1, d)), {
      c: null,
      d,
      t: 1210,
      r: [['101', 1]],
    });
  },
);
await rechaza('en curso, otra fecha se rechaza', PREPARAR, /en curso con otra fecha/, [
  p2,
  nailshow,
  cant(1),
  await dia(0),
]);
await prueba('en curso, sin fecha o con la misma vuelve la misma', async () => {
  igual(await preparar(p2, nailshow, 1), await preparar(p2, nailshow, 1, await dia(-5)));
});
let hoy;
await prueba('sin fecha es la de hoy, aunque antes se haya elegido otra', async () => {
  hoy = await preparar(await pedido(), athene, 2);
  igual((await hoja(hoy)).d, await dia(0));
});
await rechaza(
  'una pendiente también cuenta como última',
  PREPARAR,
  /con fecha posterior/,
  [await pedido(), athene, cant(1), await dia(-1)],
);
let parcial;
await prueba('la nota por una parte hereda el concepto', async () => {
  const j = (
    await uno(`select comercial.preparar_nota($1,$2::jsonb) j`, [
      fa,
      JSON.stringify({
        comprobante: 'NOTA_CREDITO',
        concepto: 'DEVOLUCION_FALLADA',
        cantidades: { [a]: 1 },
        motivo: 'rota',
      }),
    ])
  ).j;
  parcial = j.factura_id;
  const h = await hoja(parcial);
  igual([h.c, h.t, h.r], [CONCEPTO, 1210, [['101', 1]]]);
});
await prueba('y la anulación también', async () => {
  // Una sola nota en curso por punto y comprobante: la de antes se autoriza primero.
  await autorizar(parcial);
  await autorizar(hoy);
  const nc = (await uno(`select comercial.preparar_nota_credito($1,'x') j`, [hoy])).j;
  igual((await hoja(nc.factura_id)).c, CONCEPTO);
});

// Por importe (D-factura-por-importe-1). Primero se cierra lo que quedó en curso.
for (const f of await q(`select id from comercial.facturas where estado='PENDIENTE'`))
  await autorizar(f.id);
const IMPORTE = `select comercial.preparar_factura_venta($1,$2,null,null,$3) j`;
const debe = async () =>
  Number(
    (
      await uno(
        `select coalesce(sum(debe-haber),0) s from comercial.v_cuenta_corriente_clientes where cliente_id=$1`,
        [cli],
      )
    ).s,
  );
const porImporte = async (p, i) => (await uno(IMPORTE, [p, athene, i])).j;
const pi = await pedido();
let pago1;
await prueba(
  'por importe: solo el concepto, el IVA cierra y baja la deuda por lo que pagó',
  async () => {
    const [s, d] = [await saldo(), await debe()];
    const j = await porImporte(pi, 5000.01);
    pago1 = j.factura_id;
    igual(
      [Number(j.importe_neto), Number(j.importe_iva), Number(j.importe_total)],
      [4132.24, 867.77, 5000.01],
    );
    igual(j.alicuotas, [{ Id: 5, BaseImp: 4132.24, Importe: 867.77, alicuota: 21 }]);
    igual(await hoja(pago1), { c: CONCEPTO, d: await dia(0), t: 5000.01, r: null });
    igual((await porImporte(pi, 5000.01)).factura_id, pago1);
    await db.exec('savepoint y');
    let e;
    await porImporte(pi, 6000).catch((x) => (e = x.message));
    await db.exec('rollback to savepoint y');
    if (!/en curso con otro importe/.test(e ?? '')) throw new Error('otro importe: ' + e);
    await autorizar(pago1);
    igual([await saldo(), Math.round((d - (await debe())) * 100) / 100], [s, 5000.01]);
  },
);
await rechaza(
  'el mismo importe dos veces no, sin confirmarlo',
  IMPORTE,
  /ya tiene una factura por ese importe/,
  [pi, athene, 5000.01],
);
await prueba('confirmado que es otro pago, sí', async () => {
  await db.exec('savepoint y');
  await q(`select comercial.preparar_factura_venta($1,$2,null,null,$3,true)`, [
    pi,
    athene,
    5000.01,
  ]);
  await db.exec('rollback to savepoint y');
});
await prueba('otro pago del mismo pedido: otra factura', async () => {
  const f = (await porImporte(pi, 300)).factura_id;
  await autorizar(f);
  igual((await hoja(f)).t, 300);
});
await prueba(
  'las de por importe no traban la de productos ni figuran como diferencia',
  async () => {
    await db.exec('savepoint y');
    igual((await hoja(await preparar(pi, nailshow, 2))).t, 2420);
    await db.exec('rollback to savepoint y');
    igual(await q(`select * from comercial.diferencias_factura($1)`, [pi]), []);
    await db.exec('reset role');
    await q(`select comercial.fn_exigir_pedido_sin_factura($1)`, [pi]);
    await como('mati@x');
  },
);
await prueba('se corrige con nota por importe', async () => {
  const j = (
    await uno(`select comercial.preparar_nota($1,$2::jsonb) j`, [
      pago1,
      JSON.stringify({
        comprobante: 'NOTA_CREDITO',
        concepto: 'AJUSTE_PRECIO',
        importe: 100,
        motivo: 'pagó menos',
      }),
    ])
  ).j;
  igual(Number(j.importe_total), 100);
});
const pn = await pedido();
await prueba(
  'Nail Show: por lo que pagó, a cuenta del pedido, sin mover stock',
  async () => {
    const [s, d] = [await saldo(), await debe()];
    const f = (await uno(IMPORTE, [pn, nailshow, 100])).j.factura_id;
    const h = await hoja(f);
    if (!/^PAGO A CUENTA DE MERCADERÍA, PEDIDO V-C-/.test(h.c)) throw new Error(h.c);
    igual([h.t, h.r], [100, null]);
    await autorizar(f);
    igual([await saldo(), await debe()], [s, d - 100]);
  },
);
await rechaza('y después no factura además el pedido entero', PREPARAR, /por importe/, [
  pn,
  nailshow,
  cant(10),
  null,
]);
await prueba('sin el producto habilitado, por importe tampoco', async () => {
  const p = await pedido();
  await db.exec('savepoint y');
  await db.exec('reset role');
  await db.exec('set session_replication_role = replica');
  await q(
    `update comercial.productos_habilitados set habilitado=false where cuit_emisor='30715187821' and producto_id=$1`,
    [a],
  );
  await db.exec('set session_replication_role = origin');
  await como('mati@x');
  let e;
  await uno(IMPORTE, [p, nailshow, 100]).catch((x) => (e = x.message));
  await db.exec('rollback to savepoint y');
  await como('mati@x');
  if (!/no puede facturar: 101/.test(e ?? '')) throw new Error(e ?? 'la dejó pasar');
});
await rechaza('importe con más de dos decimales', IMPORTE, /cuánto pagó/, [
  await pedido(),
  athene,
  1.005,
]);
await rechaza('importe cero', IMPORTE, /cuánto pagó/, [await pedido(), athene, 0]);
await rechaza(
  'importe y productos a la vez',
  `select comercial.preparar_factura_venta($1,$2,$3::jsonb,null,100)`,
  /por importe o por productos/,
  [await pedido(), athene, cant(1)],
);
await db.exec('reset role');
await rechaza(
  'el concepto guardado no se cambia',
  `update comercial.facturas set concepto_impreso='otro' where id=$1`,
  /no se modifica/,
  [fa],
);
await invariantes();
await fin();
