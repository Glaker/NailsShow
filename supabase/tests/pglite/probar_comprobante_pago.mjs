// Comprobante con que pagó un cliente (D-comprobante-pago-1).
import { banco } from './lib.mjs';
const { db, q, uno, prueba, rechaza, como, usuario, fin, invariantes } = await banco();
await usuario('mati@x', 'VENTAS');
await usuario('ana@x', 'VENTAS');
await usuario('naza@x', 'DESPACHO');
const igual = (a, b) => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
};
const ruta = (c) => `${c.repeat(64)}.jpg`;
const SUBIR = `insert into storage.objects (bucket_id, name) values ('comprobantes-pago', $1)`;
const GUARDAR = `select comercial.guardar_comprobante_pago($1,$2,$3,$4,$5::date,'Otra persona','20-30111222-3','Mercado Pago',$6,'{"monto":1}'::jsonb,$7) id`;
const ASOCIAR = `select comercial.asociar_comprobante_pago($1,$2)`;
const RECIBO = `select comercial.recibo_de_comprobante($1) j`;
const guardar = async (...p) => (await uno(GUARDAR, p)).id;
const recibo = async (pedido, importe, fecha) =>
  (
    await uno(`select comercial.registrar_recibo($1,$2,$3::date) j`, [
      pedido,
      importe,
      fecha,
    ])
  ).j.recibo_id;
const estado = (id) =>
  uno(
    `select tiene_documento t, cliente c, importe::float i from comercial.v_comprobantes_pago where id=$1`,
    [id],
  );

await como('mati@x');
const hoy = (await uno(`select comercial.hoy()::text d`)).d;
let doc = 30111221;
const pedido = async (cliente) => {
  const c = (
    await uno(
      `insert into comercial.clientes (razon_social, condicion_iva, tipo_documento, numero_documento)
       values ($1,'CONSUMIDOR_FINAL','DNI',$2) returning id`,
      [cliente, String(++doc)],
    )
  ).id;
  return (
    await uno(
      `insert into comercial.pedidos (numero, cliente, cliente_id, es_venta) values ($1,$2,$3,true) returning id`,
      [`V-P-${doc}`, cliente, c],
    )
  ).id;
};
const p1 = await pedido('Cliente Uno');
const p2 = await pedido('Cliente Dos');

await prueba('el almacén es privado', async () => {
  await db.exec('reset role');
  igual(
    (await uno(`select public p from storage.buckets where id='comprobantes-pago'`)).p,
    false,
  );
  await como('mati@x');
});
await rechaza('un nombre que no es la huella', SUBIR, /row-level security/, ['pago.jpg']);
await rechaza('sin el archivo guardado', GUARDAR, /no está guardado/, [
  ruta('9'),
  'PAGO_FACIL',
  p1,
  1000,
  hoy,
  null,
  false,
]);
for (const c of ['a', 'b', 'c', 'd']) await q(SUBIR, [ruta(c)]);

let id;
await prueba('se guarda con el cliente del pedido, aunque pagó otro', async () => {
  id = await guardar(ruta('a'), 'PAGO_FACIL', p1, 1000, hoy, 'op 1', false);
  igual(await estado(id), { t: false, c: 'Cliente Uno', i: 1000 });
});
await prueba('sin documento todavía, se corrige sobre el mismo', async () => {
  igual(await guardar(ruta('a'), 'PAGO_FACIL', p1, 1500, hoy, 'op 1', false), id);
  igual((await estado(id)).i, 1500);
});
await rechaza('un importe en cero', GUARDAR, /cuánto pagó/, [
  ruta('b'),
  'PAGO_FACIL',
  p1,
  0,
  hoy,
  null,
  false,
]);
await rechaza('una fecha futura', GUARDAR, /futura/, [
  ruta('b'),
  'PAGO_FACIL',
  p1,
  10,
  '2999-01-01',
  null,
  false,
]);
await rechaza('una empresa cualquiera', GUARDAR, /destino/, [
  ruta('b'),
  'OTRA',
  p1,
  10,
  hoy,
  null,
  false,
]);
await rechaza(
  'la misma operación en otra captura, de otro cliente',
  GUARDAR,
  /ya se cargó/,
  [ruta('b'), 'PAGO_FACIL', p2, 700, hoy, 'OP1', false],
);
await rechaza('el mismo pago sin número de operación', GUARDAR, /pago igual/, [
  ruta('b'),
  'PAGO_FACIL',
  p1,
  1500,
  hoy,
  null,
  false,
]);

let rec;
await prueba('el recibo sale por lo verificado y queda asociado', async () => {
  const j = (await uno(RECIBO, [id])).j;
  rec = j.recibo_id;
  igual((await estado(id)).t, true);
  igual(
    await uno(
      `select importe::float i, fecha::text f from comercial.cobros_cliente where id=$1`,
      [rec],
    ),
    { i: 1500, f: hoy },
  );
});
await rechaza(
  'un segundo recibo por el mismo comprobante',
  RECIBO,
  /ya tiene su factura o recibo/,
  [id],
);
await rechaza(
  'el mismo archivo no se carga otra vez, ni confirmando',
  GUARDAR,
  /ya se cargó y tiene/,
  [ruta('a'), 'PAGO_FACIL', p1, 1500, hoy, 'OP1', true],
);
await prueba('confirmado, otro pago igual entra', async () => {
  await guardar(ruta('b'), 'PAGO_FACIL', p1, 1500, hoy, null, true);
});
await prueba('si lo empezó otra persona, avisa', async () => {
  await como('ana@x');
  await db.exec('savepoint u');
  let e = {};
  await uno(GUARDAR, [ruta('b'), 'PAGO_FACIL', p1, 1500, hoy, null, false]).catch(
    (x) => (e = x),
  );
  await db.exec('rollback to savepoint u');
  await como('mati@x');
  igual([e.code, /lo empezó a cargar/.test(e.message)], ['23505', true]);
});
await prueba('un recibo cargado a mano también avisa', async () => {
  await recibo(p2, 333, hoy);
  await db.exec('savepoint u');
  let e = {};
  await uno(GUARDAR, [ruta('c'), 'PAGO_FACIL', p2, 333, hoy, null, false]).catch(
    (x) => (e = x),
  );
  await db.exec('rollback to savepoint u');
  igual(e.code, '23505');
});
const factura = async (
  pedidoId,
  cuit,
  n,
  { ambiente = 'PRODUCCION', estado = 'AUTORIZADA' } = {},
) => {
  await db.exec('reset role');
  await db.exec('set session_replication_role = replica');
  const f = await uno(
    `insert into comercial.facturas (pedido_id, cliente_id, ambiente, cuit_emisor, emisor_datos, tipo, codigo_arca, punto_venta, numero, fecha,
       receptor_doc_tipo, receptor_doc_numero, receptor_condicion_iva, receptor_datos, importe_neto, importe_iva, importe_total, alicuotas, estado, emitida_por, por_importe, concepto_impreso, cae, cae_vencimiento, resuelta_en, respuesta_arca)
     select p.id, p.cliente_id, $4, $2, '{}', 'B', 6, 4, $3, comercial.hoy(), 96, '1', 5, '{}', 100, 21, 121, '[]', $5::text::comercial.estado_factura_enum, u.id, true, 'CONCEPTO', case when $5::text='AUTORIZADA' then '70000000000001' end, case when $5::text='AUTORIZADA' then comercial.hoy() end, case when $5::text='AUTORIZADA' then now() end, '{}'
       from comercial.pedidos p, core.usuarios u where p.id=$1 and u.email='mati@x' returning id`,
    [pedidoId, cuit, n, ambiente, estado],
  );
  await db.exec('set session_replication_role = origin');
  await como('mati@x');
  return f.id;
};
await prueba('la factura: de la empresa que cobró y por ese importe', async () => {
  const c = await guardar(ruta('c'), 'ATHENE', p2, 121, hoy, 'X9', false);
  const [ns, at, otra, prueba] = [
    await factura(p2, '30715187821', 1),
    await factura(p2, '30717978575', 2),
    await factura(p1, '30717978575', 3),
    await factura(p2, '30717978575', 4, { ambiente: 'HOMOLOGACION' }),
  ];
  for (const mala of [ns, otra, prueba]) {
    await db.exec('savepoint u');
    let e = '';
    await q(ASOCIAR, [c, mala]).catch((x) => (e = x.message));
    await db.exec('rollback to savepoint u');
    if (!/no es de este pago/.test(e)) throw new Error(`aceptó otra: ${e}`);
  }
  await db.exec('savepoint u');
  let e = '';
  await uno(RECIBO, [c]).catch((x) => (e = x.message));
  await db.exec('rollback to savepoint u');
  if (!/no va con recibo/.test(e)) throw new Error(`recibo de Athene: ${e}`);
  await q(ASOCIAR, [c, at]);
  await q(ASOCIAR, [c, at]);
  igual((await estado(c)).t, true);
});
await prueba('con una factura en curso no se cambia de pedido ni a recibo', async () => {
  const c = await guardar(ruta('d'), 'ATHENE', p1, 50, hoy, 'X10', false);
  await factura(p1, '30717978575', 5, { estado: 'PENDIENTE' });
  for (const [dest, ped] of [
    ['PAGO_FACIL', p1],
    ['ATHENE', p2],
  ]) {
    await db.exec('savepoint u');
    let e = '';
    await uno(GUARDAR, [ruta('d'), dest, ped, 50, hoy, 'X10', true]).catch(
      (x) => (e = x.message),
    );
    await db.exec('rollback to savepoint u');
    if (!/en curso/.test(e)) throw new Error(`dejó: ${e}`);
  }
  igual(await guardar(ruta('d'), 'ATHENE', p1, 50, hoy, 'X10', false), c);
});
await prueba('anulado el recibo, el comprobante se puede volver a usar', async () => {
  await db.exec('reset role');
  await db.exec('set session_replication_role = replica');
  await q(
    `update comercial.cobros_cliente set anulado_en=now(), anulado_por=registrado_por, motivo_anulacion='mal' where id=$1`,
    [rec],
  );
  await db.exec('set session_replication_role = origin');
  await como('mati@x');
  igual((await estado(id)).t, false);
  igual(await guardar(ruta('a'), 'PAGO_FACIL', p1, 1500, hoy, 'OP1', true), id);
});
await rechaza(
  'no se escribe directo',
  `update comercial.comprobantes_pago set importe = 1`,
  /permission denied/,
);
await rechaza(
  'ni se borra',
  `delete from comercial.comprobantes_pago`,
  /permission denied/,
);
await prueba('quedó auditado', async () => {
  await db.exec('reset role');
  const { n } = await uno(
    `select count(*)::int n from core.auditoria where tabla like '%comprobantes_pago'`,
  );
  if (n < 4) throw new Error(`${n} filas`);
});
await como('naza@x');
await rechaza('Despacho no lo carga', GUARDAR, /es de Administración/, [
  ruta('b'),
  'PAGO_FACIL',
  p1,
  10,
  hoy,
  null,
  false,
]);
await rechaza('ni sube el archivo', SUBIR, /row-level security/, [ruta('e')]);
await prueba('ni ve nada', async () => {
  igual((await q(`select 1 from comercial.v_comprobantes_pago`)).length, 0);
  igual(
    (await q(`select 1 from storage.objects where bucket_id='comprobantes-pago'`)).length,
    0,
  );
});
await invariantes();
fin();
