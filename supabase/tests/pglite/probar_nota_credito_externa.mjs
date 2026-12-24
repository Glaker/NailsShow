// Nota de crédito sobre una factura emitida fuera de la app (Holistor).
import { banco, CLAVE_ARCA } from './lib.mjs';
const { db, q, uno, prueba, rechaza, como, usuario, fin, invariantes } = await banco();
await usuario('diego@x', 'ADMINISTRACION', 'ADMINISTRACION');
await usuario('gg@x', 'GERENCIA', 'ADMINISTRACION');
await usuario('op@x', 'PRODUCCION');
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
await q(`select comercial.fijar_punto_venta($1,'MAYORISTA',5)`, [naza]);
const ri = (
  await uno(
    `select id, cuit_emisor from comercial.configuracion_fiscal where vigente and condicion_iva='RESPONSABLE_INSCRIPTO'`,
  )
).id;
await q(`select comercial.fijar_punto_venta($1,'MAYORISTA',4)`, [ri]);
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
const ana = await cliente('Ana', 'CONSUMIDOR_FINAL', 'DNI', '30111222');

// Con la forma de FECompConsultar.
const consulta = (g = {}) => ({
  FECompConsultarResult: {
    ResultGet: {
      Resultado: 'A',
      CodAutorizacion: '76000000000001',
      CbteTipo: 1,
      PtoVta: 20,
      CbteDesde: 1500,
      CbteHasta: 1500,
      CbteFch: '20261210',
      DocTipo: 80,
      DocNro: 30711111111,
      ImpTotal: 135400,
      ImpTotConc: 0,
      ImpNeto: 111900.83,
      ImpOpEx: 0,
      ImpTrib: 0,
      ImpIVA: 23499.17,
      MonId: 'PES',
      CondicionIVAReceptorId: 1,
      Iva: { AlicIva: [{ Id: 5, BaseImp: 111900.83, Importe: 23499.17 }] },
      ...g,
    },
  },
});
const base = {
  emisor: ri,
  cliente: inscripto,
  tipo: 'A',
  punto: 20,
  numero: 1500,
  fecha: '2026-12-10',
  importe: 135400,
  motivo: 'Devolución',
  arca: consulta(),
  clave: CLAVE_ARCA,
};
const args = (v) => {
  const x = { ...base, ...v };
  return [
    x.emisor,
    x.cliente,
    x.tipo,
    x.punto,
    x.numero,
    x.fecha,
    x.importe,
    x.motivo,
    JSON.stringify(x.arca),
    x.clave,
  ];
};
const SQL = `select comercial.preparar_nota_credito_externa($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10) f`;
const preparar = async (v) => (await uno(SQL, args(v))).f;
const literal = (x) => (typeof x === 'number' ? String(x) : `'${x}'`);
const no = (nombre, v, patron) => {
  const a = args(v);
  return rechaza(
    nombre,
    SQL.replace(/\$(\d+)/g, (_, k) => literal(a[k - 1])),
    patron,
  );
};
let cbte = 0;
const autorizar = async (id) => {
  await q(`select comercial.fijar_numero_factura($1,$2,$3)`, [id, ++cbte, CLAVE_ARCA]);
  await q(
    `select comercial.registrar_resultado_factura($1,'{}'::jsonb,$2::jsonb,null,$3)`,
    [
      id,
      JSON.stringify({
        FECAESolicitarResult: {
          FeDetResp: {
            FECAEDetResponse: [
              { Resultado: 'A', CAE: '12345678901234', CAEFchVto: '20261231' },
            ],
          },
        },
      }),
      CLAVE_ARCA,
    ],
  );
};

await prueba('arma la consulta a ARCA por la original', async () => {
  const c = (
    await uno(`select comercial.consulta_factura_externa($1,'A',20,1500) c`, [ri])
  ).c;
  igual(
    [c.codigo_arca, c.punto_venta, c.numero, c.ambiente],
    [1, 20, 1500, 'HOMOLOGACION'],
  );
});
await rechaza(
  'un Responsable Inscripto no tiene facturas C',
  `select comercial.consulta_factura_externa('${ri}','C',20,1)`,
  /no emite facturas C/,
);

await no('sin la clave de la emisión no se registra', { clave: 'x' }, /llamada suelta/);
await no('no existe en ARCA', { arca: { FECompConsultarResult: {} } }, /no encuentra/);
await no(
  'no está aprobada',
  { arca: consulta({ Resultado: 'R' }) },
  /no encuentra autorizada/,
);
await no('otra fecha', { fecha: '2026-12-11' }, /es del 10\/12\/2026/);
await no('otro cliente', { cliente: ana }, /es del documento 30711111111/);
await no('más que el total', { importe: 135400.01 }, /supera lo que queda/);
await no('importe cero', { importe: 0 }, /Poné el importe/);
await no('sin motivo', { motivo: ' ' }, /motivo/);
await no('con exentos', { arca: consulta({ ImpOpEx: 10 }) }, /exentos/);
await no(
  'parcial con dos alícuotas',
  {
    importe: 100,
    arca: consulta({
      Iva: {
        AlicIva: [
          { Id: 5, BaseImp: 1, Importe: 1 },
          { Id: 4, BaseImp: 1, Importe: 1 },
        ],
      },
    }),
  },
  /más de una alícuota/,
);
await prueba('los rechazos no dejan nada guardado', async () => {
  igual((await uno(`select count(*)::int n from comercial.facturas_externas`)).n, 0);
});

let parcial;
await prueba('parcial: punto de venta de la app, asociada al 20', async () => {
  parcial = await preparar({ importe: 12100 });
  igual(
    [parcial.codigo_arca, parcial.punto_venta, parcial.importe_neto, parcial.importe_iva],
    [3, 4, 10000, 2100],
  );
  igual(parcial.alicuotas, [{ Id: 5, BaseImp: 10000, Importe: 2100, alicuota: 21 }]);
  igual(
    [
      parcial.asociado.codigo_arca,
      parcial.asociado.punto_venta,
      parcial.asociado.numero,
      parcial.asociado.fecha,
    ],
    [1, 20, 1500, '20261210'],
  );
});
await no('con una en curso no se prepara otra', { importe: 1 }, /en curso/);
await prueba('la que quedó en curso se reintenta', async () => {
  const r = (
    await uno(`select comercial.reintentar_nota_credito_externa($1) r`, [
      parcial.factura_id,
    ])
  ).r;
  igual(r, parcial);
  await autorizar(parcial.factura_id);
});
await no('la suma no supera la original', {}, /ya emitidas 12100/);
await prueba('el resto sí', async () => {
  const f = await preparar({ importe: 123300 });
  await autorizar(f.factura_id);
});
await prueba('total: copia los importes de ARCA', async () => {
  const f = await preparar({ numero: 1501, arca: consulta({ CbteDesde: 1501 }) });
  igual([f.importe_neto, f.importe_iva, f.importe_total], [111900.83, 23499.17, 135400]);
  await autorizar(f.factura_id);
});
await prueba('B sin identificar: vale el cliente elegido y va como en ARCA', async () => {
  const f = await preparar({
    tipo: 'B',
    cliente: ana,
    importe: 1210,
    arca: consulta({ CbteTipo: 6, DocTipo: 99, DocNro: 0, CondicionIVAReceptorId: 5 }),
  });
  igual([f.codigo_arca, f.doc_tipo, f.doc_numero, f.condicion_iva], [8, 99, '0', 5]);
  await autorizar(f.factura_id);
});
await prueba('C de monotributo: sin IVA', async () => {
  const f = await preparar({
    emisor: naza,
    tipo: 'C',
    importe: 5000,
    arca: consulta({ CbteTipo: 11, ImpNeto: 135400, ImpIVA: 0, Iva: null }),
  });
  igual([f.codigo_arca, f.importe_neto, f.importe_iva, f.alicuotas], [13, 5000, 0, []]);
  await autorizar(f.factura_id);
});
await prueba(
  'sobre una factura anterior al arranque resta en la cuenta, y guarda los datos para imprimir',
  async () => {
    igual(
      (
        await uno(
          `select count(*) filter (where haber > 0 and debe = 0 and movimiento='NOTA_CREDITO')::int - count(*)::int n, count(*)::int c from comercial.v_cuenta_corriente_clientes where cliente_id=$1`,
          [inscripto],
        )
      ).n,
      0,
    );
    const r = await uno(
      `select receptor_datos->>'razon_social' a, respuesta_arca is not null b
       from comercial.facturas f where id=$1`,
      [parcial.factura_id],
    );
    igual([r.a, r.b], ['Inscripto', true]);
  },
);
await prueba('no descuenta del tope del monotributo', async () => {
  const { t } = await uno(
    `select facturado_12_meses::float t from comercial.v_facturado_emisores where emisor_id=$1`,
    [naza],
  );
  igual(t, 0);
});
await prueba(
  'el CUIT de ARCA contiene el DNI del cliente: es la misma persona',
  async () => {
    const f = await preparar({
      tipo: 'B',
      cliente: ana,
      numero: 1502,
      importe: 121,
      arca: consulta({
        CbteTipo: 6,
        CbteDesde: 1502,
        DocTipo: 80,
        DocNro: '20301112223',
      }),
    });
    igual([f.doc_tipo, f.doc_numero], [80, '20301112223']);
    await autorizar(f.factura_id);
  },
);
await prueba(
  'una factura de la app que quedó pendiente no pasa por externa',
  async () => {
    const ped = (
      await uno(
        `insert into comercial.pedidos (numero, cliente, cliente_id) values ('P-EXT','x',$1) returning id`,
        [ana],
      )
    ).id;
    await q(
      `insert into comercial.pedido_renglones (pedido_id, producto_id, cantidad, precio_unitario)
     values ($1,(select id from gmp.productos where activo and tercero_id is null limit 1),1,1000)`,
      [ped],
    );
    await q(`update comercial.pedidos set estado='CONFIRMADO' where id=$1`, [ped]);
    const f = (await uno(`select comercial.preparar_factura($1,$2) f`, [ped, ri])).f;
    await q(`select comercial.fijar_numero_factura($1,77,$2)`, [
      f.factura_id,
      CLAVE_ARCA,
    ]);
  },
);
await rechaza(
  'y lo dice',
  `select comercial.consulta_factura_externa('${ri}','B',4,77)`,
  /se emitió desde la app/,
);
await rechaza(
  'la original no se escribe a mano',
  `update comercial.facturas_externas set importe_total=1`,
  /permission denied|permiso/,
);
await como('op@x');
await rechaza(
  'Producción no emite',
  `select comercial.consulta_factura_externa('${ri}','A',20,1500)`,
  /Emitir notas de crédito/,
);
await db.exec('reset role');
await rechaza(
  'ni el dueño de la base la cambia',
  `update comercial.facturas_externas set importe_total=1`,
  /no se modifica/,
);
await rechaza(
  'una factura sin pedido no existe',
  `insert into comercial.facturas (cliente_id, ambiente, cuit_emisor, tipo, codigo_arca, punto_venta, receptor_doc_tipo, receptor_doc_numero, receptor_condicion_iva, importe_neto, importe_iva, importe_total, alicuotas, emitida_por)
   values ('${ana}','HOMOLOGACION','20409378472','B',6,9,96,'1',5,1,0,1,'[]',(select id from core.usuarios limit 1))`,
  /pedido/,
);
await invariantes();
fin();
