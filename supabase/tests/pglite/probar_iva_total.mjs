// IVA sobre el total: dos facturas reales de Holistor al centavo, y la C.
import { banco } from './lib.mjs';
const { db, q, uno, prueba, como, usuario, fin, invariantes } = await banco();
await usuario('diego@x', 'ADMINISTRACION', 'ADMINISTRACION');
await usuario('gg@x', 'GERENCIA', 'ADMINISTRACION');
const igual = (a, b) => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
};
await como('gg@x');
const naza = (
  await uno(
    `insert into comercial.configuracion_fiscal (ambiente, cuit_emisor, razon_social, condicion_iva)
     values ('HOMOLOGACION','27423520219','BAKAS NAZARENA MARIEL','MONOTRIBUTO') returning id`,
  )
).id;
await q(`select comercial.fijar_punto_venta($1,'MAYORISTA',2)`, [naza]);
const ri = (
  await uno(
    `select id from comercial.configuracion_fiscal where vigente and condicion_iva='RESPONSABLE_INSCRIPTO'`,
  )
).id;
await como('diego@x');
const cliente = async (nombre, iva, tipo, n) =>
  (
    await uno(
      `insert into comercial.clientes (razon_social, condicion_iva, tipo_documento, numero_documento)
       values ($1,$2,$3,$4) returning id`,
      [nombre, iva, tipo, n],
    )
  ).id;
const inscripto = await cliente(
  'Inscripto',
  'RESPONSABLE_INSCRIPTO',
  'CUIT',
  '30711111111',
);
const final = await cliente('Final', 'CONSUMIDOR_FINAL', 'DNI', '30111222');
const prods = (
  await q(
    `select id from gmp.productos where activo and tercero_id is null order by codigo_interno limit 7`,
  )
).map((r) => r.id);

/** renglones: [cantidad, precio de lista con IVA, % de bonificación, alícuota]. */
let n = 0;
const facturar = async (cli, emisor, renglones, venta = true) => {
  const ped = (
    await uno(
      `insert into comercial.pedidos (numero, cliente, cliente_id) values ($1,'x',$2) returning id`,
      [`P-IVA-${++n}`, cli],
    )
  ).id;
  for (const [i, [cant, lista, bonif, alic = 21]] of renglones.entries()) {
    const final = Math.round(lista * (100 - bonif)) / 100;
    await q(
      `insert into comercial.pedido_renglones (pedido_id, producto_id, cantidad, precio_unitario, alicuota_iva, precio_base, precio_final)
       values ($1,$2,$3,round($4::numeric/(1+$5::numeric/100),4),$5,$6,$7)`,
      [ped, prods[i], cant, final, alic, venta ? lista : null, venta ? final : null],
    );
  }
  await q(`update comercial.pedidos set estado='CONFIRMADO' where id=$1`, [ped]);
  const f = (await uno(`select comercial.preparar_factura($1,$2) f`, [ped, emisor])).f;
  const r = await uno(
    `select sum(importe_neto)::text neto, sum(subtotal_iva)::text total,
            array_agg(bonificacion_pct::float order by subtotal_iva) bonif
       from comercial.factura_renglones where factura_id=$1`,
    [f.factura_id],
  );
  // Una sola en vuelo por punto de venta: se resuelve para poder seguir.
  await db.exec('reset role');
  await q(
    `update comercial.facturas set estado='RECHAZADA', motivo_rechazo='prueba', resuelta_en=now() where id=$1`,
    [f.factura_id],
  );
  await como('diego@x');
  return { f, r };
};

await prueba(
  'Factura A de Holistor: neto 111.900,83, IVA 23.499,17, total 135.400,00',
  async () => {
    const { f, r } = await facturar(inscripto, ri, [
      [4, 8500, 2],
      [4, 31900, 20],
    ]);
    igual(
      [f.tipo, f.importe_neto, f.importe_iva, f.importe_total],
      ['A', 111900.83, 23499.17, 135400],
    );
    igual([r.neto, r.total, r.bonif], ['111900.83', '135400.00', [2, 20]]);
  },
);
await prueba(
  'Factura B de Holistor: total 1.057.630,00, IVA contenido 183.555,62',
  async () => {
    const { f } = await facturar(final, ri, [
      [13, 18600, 13],
      [32, 31900, 17],
    ]);
    igual([f.tipo, f.importe_iva, f.importe_total], ['B', 183555.62, 1057630]);
  },
);
await prueba('Factura C: total igual a los subtotales, sin IVA', async () => {
  const { f, r } = await facturar(final, naza, [
    [3, 8500, 2],
    [7, 1999.99, 0],
    [2, 500.05, 0, 10.5],
    [1, 0, 0],
  ]);
  igual([f.tipo, f.importe_iva, f.importe_total, f.alicuotas], ['C', 0, 39990.03, []]);
  igual([r.neto, r.total], ['39990.03', '39990.03']);
});
await prueba('sin precio de lista (pedido común) da lo mismo', async () => {
  const { f } = await facturar(
    inscripto,
    ri,
    [
      [4, 8500, 2],
      [4, 31900, 20],
    ],
    false,
  );
  igual([f.importe_neto, f.importe_total], [111900.83, 135400]);
});
await prueba(
  'muchos renglones y dos alícuotas: cierra exacto y ARCA lo tolera',
  async () => {
    const { f, r } = await facturar(inscripto, ri, [
      [3, 1234.57, 0],
      [7, 999.99, 3],
      [11, 333.33, 7],
      [1, 0.01, 0],
      [13, 101.01, 0, 10.5],
      [17, 77.77, 11, 10.5],
      [19, 55.55, 0],
    ]);
    igual([Number(r.neto), Number(r.total)], [f.importe_neto, f.importe_total]);
    for (const a of f.alicuotas)
      if (Math.abs((a.BaseImp * a.alicuota) / 100 - a.Importe) > 0.01)
        throw new Error(`alícuota ${a.alicuota}: ${a.BaseImp} / ${a.Importe}`);
  },
);
await invariantes();
fin();
