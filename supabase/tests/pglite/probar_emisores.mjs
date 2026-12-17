// Emisores, punto de venta por canal, sugerencia por cobro y tope (D-37).
import { banco, CLAVE_ARCA } from './lib.mjs';
const { q, uno, prueba, rechaza, como, usuario, fin, invariantes } = await banco();
await usuario('diego@x', 'ADMINISTRACION', 'ADMINISTRACION');
await usuario('gg@x', 'GERENCIA', 'ADMINISTRACION');
const igual = (a, b) => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
};

await como('gg@x');
const emisor = async (cuit, nombre, iva, tope = null) =>
  (
    await uno(
      `insert into comercial.configuracion_fiscal (ambiente, cuit_emisor, razon_social, condicion_iva, tope_anual)
       values ('HOMOLOGACION', $1, $2, $3, $4) returning id`,
      [cuit, nombre, iva, tope],
    )
  ).id;
const ns = await emisor('30715187821', 'NAIL SHOW S.R.L.', 'RESPONSABLE_INSCRIPTO');
const naza = await emisor(
  '27423520219',
  'BAKAS NAZARENA MARIEL',
  'MONOTRIBUTO',
  24670494.31,
);
await rechaza(
  'el tope anual es solo del monotributo',
  `insert into comercial.configuracion_fiscal (ambiente, cuit_emisor, razon_social, condicion_iva, tope_anual)
   values ('HOMOLOGACION','30717978575','ATHENE','RESPONSABLE_INSCRIPTO', 1)`,
  /tope_monotributo/,
);

await prueba('dos canales del mismo emisor pueden tener el mismo número', async () => {
  await q(`select comercial.fijar_punto_venta($1,'MAYORISTA',4)`, [ns]);
  await q(`select comercial.fijar_punto_venta($1,'MINORISTA_EDUCADORES',4)`, [ns]);
  igual((await uno(`select comercial.punto_venta_de($1,'EDUCADORES') p`, [ns])).p, 4);
});
await prueba('cambiar el punto de venta deja el anterior como no vigente', async () => {
  await q(`select comercial.fijar_punto_venta($1,'MAYORISTA',20)`, [ns]);
  await q(`select comercial.fijar_punto_venta($1,'MAYORISTA',4)`, [ns]);
  const r = await q(
    `select punto_venta, vigente from comercial.puntos_venta where emisor_id=$1 and canal='MAYORISTA' and vigente`,
    [ns],
  );
  igual(r, [{ punto_venta: 4, vigente: true }]);
});
await rechaza(
  'el CUIT de un emisor no se cambia',
  `update comercial.configuracion_fiscal set cuit_emisor='30717978575' where id=$1`,
  /permission denied/,
  [ns],
);
await como('diego@x');
await rechaza(
  'Administración no configura puntos de venta (§3.3)',
  `select comercial.fijar_punto_venta($1,'MAYORISTA',9)`,
  /Gerencia/,
  [ns],
);

const cli = (
  await uno(
    `insert into comercial.clientes (razon_social, condicion_iva, tipo_documento, numero_documento)
     values ('Ana','CONSUMIDOR_FINAL','DNI','30111222') returning id`,
  )
).id;
const duo = (await uno(`select id from gmp.productos where codigo_interno='DUO01'`)).id;
const ped = (
  await uno(
    `insert into comercial.pedidos (numero, cliente, cliente_id) values ('P-EM','Ana',$1) returning id`,
    [cli],
  )
).id;
await q(
  `insert into comercial.pedido_renglones (pedido_id, producto_id, cantidad, precio_unitario) values ($1,$2,10,1000)`,
  [ped, duo],
);
await q(`update comercial.pedidos set estado='CONFIRMADO' where id=$1`, [ped]);

await rechaza(
  'sin punto de venta no se factura, y dice a quién le falta',
  `select comercial.preparar_factura($1,$2)`,
  /BAKAS NAZARENA MARIEL no tiene punto de venta para Mayorista/,
  [ped, naza],
);

await prueba('el cobro del cliente sugiere el emisor de su cuenta', async () => {
  const cta = (
    await uno(
      `insert into comercial.cuentas_fondos (nombre, tipo, emisor_cuit) values ('Santander','BANCO','30715187821') returning id`,
    )
  ).id;
  await q(
    `insert into comercial.cobros_cliente (cliente_id, cuenta_id, importe, medio) values ($1,$2,500,'TRANSFERENCIA')`,
    [cli, cta],
  );
  igual(
    await q(
      `select cuenta, emisor_cuit, imputado from comercial.v_cobros_de_pedido where pedido_id=$1`,
      [ped],
    ),
    [{ cuenta: 'Santander', emisor_cuit: '30715187821', imputado: false }],
  );
});

let fac;
await prueba(
  'la factura toma el punto de venta del canal y guarda el canal',
  async () => {
    fac = (await uno(`select comercial.preparar_factura($1,$2) f`, [ped, ns])).f;
    igual([fac.punto_venta, fac.tipo], [4, 'B']);
    igual(
      (await uno(`select canal from comercial.facturas where id=$1`, [fac.factura_id]))
        .canal,
      'MAYORISTA',
    );
  },
);
const autorizar = async (id, numero) => {
  await q(`select comercial.fijar_numero_factura($1,$2,$3)`, [id, numero, CLAVE_ARCA]);
  await q(
    `select comercial.registrar_resultado_factura($1,'{}'::jsonb,$2::jsonb,null,$3)`,
    [
      id,
      JSON.stringify({
        FECAESolicitarResult: {
          FeCabResp: { Resultado: 'A' },
          FeDetResp: {
            FECAEDetResponse: [
              { Resultado: 'A', CAE: '12345678901234', CAEFchVto: '20271231' },
            ],
          },
        },
      }),
      CLAVE_ARCA,
    ],
  );
};
const facturado = async () =>
  Number(
    (
      await uno(
        `select facturado_12_meses f from comercial.v_facturado_emisores where emisor_id=$1`,
        [ns],
      )
    ).f,
  );
await prueba(
  'lo facturado en 12 meses suma la autorizada y resta su nota de crédito',
  async () => {
    igual(await facturado(), 0);
    await autorizar(fac.factura_id, 1);
    igual(await facturado(), 12100);
    const nc = (
      await uno(`select comercial.preparar_nota_credito($1,'prueba') f`, [fac.factura_id])
    ).f;
    igual(nc.punto_venta, 4);
    await autorizar(nc.factura_id, 1);
    igual(await facturado(), 0);
  },
);
await invariantes();
fin();
