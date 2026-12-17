// La factura se imprime con los datos del día en que se emitió.
import { banco, CLAVE_ARCA } from './lib.mjs';
const { db, q, uno, prueba, rechaza, como, usuario, fin, invariantes } = await banco();
await usuario('diego@x', 'ADMINISTRACION', 'ADMINISTRACION');
await usuario('gg@x', 'GERENCIA', 'ADMINISTRACION');
const igual = (a, b) => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
};
await como('gg@x');
await q(
  `update comercial.configuracion_fiscal set domicilio='Calle 37 N° 1648', iibb='123', inicio_actividades='2016-02-05' where vigente`,
);
await como('diego@x');
const cli = (
  await uno(
    `insert into comercial.clientes (razon_social, condicion_iva, tipo_documento, numero_documento, domicilio, localidad, provincia)
     values ('Ana','CONSUMIDOR_FINAL','DNI','30111222','Calle 1','La Plata','Buenos Aires') returning id`,
  )
).id;
const prod = (
  await uno(`select id from gmp.productos where activo and tercero_id is null limit 1`)
).id;
const pedido = async (numero) => {
  const { id } = await uno(
    `insert into comercial.pedidos (numero, cliente, cliente_id, forma_pago) values ($1,'Ana',$2,'Transferencia') returning id`,
    [numero, cli],
  );
  await q(
    `insert into comercial.pedido_renglones (pedido_id, producto_id, cantidad, precio_unitario) values ($1,$2,2,1000)`,
    [id, prod],
  );
  await q(`update comercial.pedidos set estado='CONFIRMADO' where id=$1`, [id]);
  return id;
};
const respuesta = JSON.stringify({
  FECAESolicitarResult: {
    FeDetResp: {
      FECAEDetResponse: [
        { Resultado: 'A', CAE: '12345678901234', CAEFchVto: '20261231' },
      ],
    },
  },
});
const autorizar = async (id, numero) => {
  await q(`select comercial.fijar_numero_factura($1,$2,$3)`, [id, numero, CLAVE_ARCA]);
  await q(
    `select comercial.registrar_resultado_factura($1,'{}'::jsonb,$2::jsonb,null,$3)`,
    [id, respuesta, CLAVE_ARCA],
  );
};
const foto = (id) =>
  uno(`select emisor_datos e, receptor_datos r from comercial.facturas where id=$1`, [
    id,
  ]);

let fac;
let original;
await prueba('guarda emisor, receptor y condición de venta', async () => {
  const ped = await pedido('P-IMP-1');
  fac = (await uno(`select comercial.preparar_factura($1) f`, [ped])).f.factura_id;
  original = await foto(fac);
  igual(
    [original.e.domicilio, original.e.inicio_actividades, original.r.localidad],
    ['Calle 37 N° 1648', '2016-02-05', 'La Plata'],
  );
  igual(
    [original.r.condicion_venta, original.r.condicion_iva],
    ['Transferencia', 'CONSUMIDOR_FINAL'],
  );
  await autorizar(fac, 1);
});
await prueba('mudar al cliente y al emisor no cambia la factura', async () => {
  await q(`update comercial.clientes set domicilio='Otra 99' where id=$1`, [cli]);
  await como('gg@x');
  await q(`update comercial.configuracion_fiscal set domicilio='Otra 1' where vigente`);
  await como('diego@x');
  igual(await foto(fac), original);
});
await prueba('la nota de crédito lleva los datos de su factura', async () => {
  const nc = (
    await uno(`select comercial.preparar_nota_credito($1,'prueba') f`, [fac])
  ).f.factura_id;
  igual(await foto(nc), original);
  await autorizar(nc, 1);
});
const otro = await pedido('P-IMP-2');
await db.exec('reset role');
await rechaza(
  'los datos guardados no se cambian',
  `update comercial.facturas set receptor_datos='{}' where id='${fac}'`,
  /no se modifica/,
);
await como('gg@x');
await q(`update comercial.configuracion_fiscal set vigente=false where vigente`);
const produccion = (
  await uno(
    `insert into comercial.configuracion_fiscal (ambiente, cuit_emisor, razon_social, condicion_iva, vigente)
     values ('PRODUCCION','30715187821','NAIL SHOW S.R.L.','RESPONSABLE_INSCRIPTO',false) returning id`,
  )
).id;
await q(`select comercial.fijar_punto_venta($1,'MAYORISTA',4)`, [produccion]);
await q(`update comercial.configuracion_fiscal set vigente=true where id=$1`, [
  produccion,
]);
await como('diego@x');
await rechaza(
  'en producción no se emite con el emisor incompleto',
  `select comercial.preparar_factura('${otro}')`,
  /le faltan datos/,
);
await invariantes();
fin();
