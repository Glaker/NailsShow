// Facturas X emitidas por la app y stock de la electrónica (D-factura-x-app-1).
import { banco, CLAVE_ARCA } from './lib.mjs';
const { db, q, uno, prueba, rechaza, como, usuario, fin, invariantes } = await banco();
await usuario('mati@x', 'VENTAS');
await usuario('gg@x', 'GERENCIA');
await usuario('cc@x', 'CONTROL_CALIDAD');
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

let p1, x1;
await prueba(
  'X parcial: baja lo facturado, con numeración y precio del pedido',
  async () => {
    p1 = await pedido();
    const [s1, s2] = [await saldo(a), await saldo(b)];
    x1 = await emitir(p1, { [a]: 4, [b]: 5 });
    igual([x1.numero, Number(x1.total)], ['00101-00000001', 4 * 1210 + 5 * 1800]);
    igual([await saldo(a), await saldo(b)], [s1 - 4, s2 - 5]);
    const e = await uno(
      `select e.factura_id, e.condicion_venta c, e.receptor_datos->>'razon_social' r, f.canal, f.pedido_id
       from comercial.facturas_x_emitidas e join comercial.facturas_x f on f.id=e.factura_x_id where f.id=$1`,
      [x1.factura_id],
    );
    igual(
      [e.factura_id, e.c, e.r, e.canal, e.pedido_id],
      [null, 'Transferencia', 'Final', 'MAYORISTA', p1],
    );
    const r = await uno(
      `select precio_unitario::float l, bonificacion_pct::float b, subtotal::float s from comercial.facturas_x_renglones where factura_id=$1 and producto_id=$2`,
      [x1.factura_id, b],
    );
    igual(r, { l: 2000, b: 10, s: 9000 });
  },
);
await prueba('lo que falta sale en otra X, con el número siguiente', async () => {
  const s = await saldo(a);
  const x = await emitir(p1, { [a]: 6 });
  igual([x.numero, await saldo(a)], ['00101-00000002', s - 6]);
});
await rechaza(
  'no se factura dos veces lo mismo',
  `select comercial.emitir_factura_x($1,$2::jsonb)`,
  /quedan 0 por facturar/,
  [p1, JSON.stringify({ [a]: 1 })],
);
const p2 = await pedido();
await rechaza(
  'ni más de lo pedido',
  `select comercial.emitir_factura_x($1,$2::jsonb)`,
  /se pidieron/,
  [p2, JSON.stringify({ [a]: 11 })],
);
await rechaza(
  'ni en cero',
  `select comercial.emitir_factura_x($1,$2::jsonb)`,
  /no tiene productos/,
  [p2, JSON.stringify({ [a]: 0 })],
);
await prueba('un rechazo no saltea números (RN-55)', async () => {
  igual((await uno(`select ultimo from comercial.contadores_factura_x`)).ultimo, 2);
});
await prueba('anulada, devuelve el stock y se puede volver a emitir', async () => {
  const s = await saldo(b);
  await q(`select comercial.anular_factura_venta($1,'mal hecha')`, [x1.factura_id]);
  igual(await saldo(b), s + 5);
  igual((await emitir(p1, { [b]: 5 })).numero, '00101-00000003');
  igual(await saldo(b), s);
});

const sin = (r, extra = '') =>
  `select comercial.emitir_factura_x(p_renglones => '${JSON.stringify(r)}'::jsonb, p_canal => 'MINORISTA' ${extra}) j`;
await como('gg@x');
await prueba('Gerencia emite una X sin pedido, con bonificación', async () => {
  const s = await saldo(a);
  const x = (
    await uno(
      sin(
        [{ producto_id: a, cantidad: 2, precio: 1000, bonificacion: 25 }],
        `, p_cliente => 'Mostrador'`,
      ),
    )
  ).j;
  igual([Number(x.total), await saldo(a)], [1500, s - 2]);
});
await rechaza(
  'sin cliente no sale',
  sin([{ producto_id: a, cantidad: 2, precio: 1000 }]),
  /Falta el cliente/,
);
await rechaza(
  'sin precio tampoco',
  sin([{ producto_id: a, cantidad: 2 }], `, p_cliente => 'x'`),
  /Revisá los productos/,
);
await como('cc@x');
await rechaza(
  'Calidad no emite',
  sin([{ producto_id: a, cantidad: 2, precio: 1 }], `, p_cliente => 'x'`),
  /es de Despacho/,
);
await como('mati@x');
await rechaza(
  'nadie escribe la emisión a mano',
  `insert into comercial.facturas_x_emitidas (factura_x_id) values ('${x1.factura_id}')`,
  /permission denied/,
);

// ---- Electrónica ----------------------------------------------------------
await db.exec('reset role');
await q(`update comercial.configuracion_fiscal set vigente=false`);
await como('gg@x');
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

const homo = await emisor('HOMOLOGACION', '20409378472');
await como('mati@x');
await prueba('en homologación no baja stock', async () => {
  const s = await saldo(a);
  const f = await preparar(await pedido(), homo, { [a]: 3 });
  igual(Number(f.importe_total), 3630);
  igual((await autorizar(f.factura_id)).estado, 'AUTORIZADA');
  igual(await saldo(a), s);
});
await db.exec('reset role');
await q(`update comercial.configuracion_fiscal set vigente=false`);
await como('gg@x');
const real = await emisor('PRODUCCION', '30715187821');
await como('mati@x');
let pe, fe;
await prueba('en producción, autorizada baja lo facturado', async () => {
  pe = await pedido();
  const [s1, s2] = [await saldo(a), await saldo(b)];
  fe = (await preparar(pe, real, { [a]: 7, [b]: 5 })).factura_id;
  igual(await saldo(a), s1);
  await autorizar(fe);
  igual([await saldo(a), await saldo(b)], [s1 - 7, s2 - 5]);
  const x = await uno(
    `select f.tipo, f.numero, f.emisor_cuit c from comercial.facturas_x f join comercial.facturas_x_emitidas e on e.factura_x_id=f.id where e.factura_id=$1`,
    [fe],
  );
  igual([x.tipo, x.numero, x.c], ['B', `00004-0000000${numero}`, '30-71518782-1']);
});
await rechaza(
  'no baja dos veces',
  `select comercial.descontar_stock_factura($1)`,
  /ya tiene una factura de venta/,
  [fe],
);
await rechaza(
  'la autorizada no se anula sin nota de crédito',
  `select comercial.anular_factura_venta((select factura_x_id from comercial.facturas_x_emitidas where factura_id=$1),'x')`,
  /nota de crédito/,
  [fe],
);
await prueba('la nota de crédito devuelve el stock', async () => {
  const s = await saldo(a);
  const nc = (await uno(`select comercial.preparar_nota_credito($1,'error') j`, [fe])).j;
  await autorizar(nc.factura_id);
  igual(await saldo(a), s + 7);
});
await prueba(
  'con una X previa, la electrónica copia sus cantidades y no baja de nuevo',
  async () => {
    const p = await pedido();
    await emitir(p, { [a]: 2 });
    const s = await saldo(a);
    const f = await preparar(p, real, null);
    igual(Number(f.importe_total), 2420);
    await autorizar(f.factura_id);
    igual(await saldo(a), s);
  },
);
await prueba('si el stock falla, el CAE queda y se descuenta después', async () => {
  const p = await pedido();
  const f = (await preparar(p, real, { [a]: 1 })).factura_id;
  await db.exec('reset role');
  await db.exec(
    `create function comercial.zz_falla() returns trigger language plpgsql as $f$ begin raise exception 'falla'; end $f$;
     create trigger zz_falla before insert on comercial.despachos_pt for each row execute function comercial.zz_falla();`,
  );
  await como('mati@x');
  const s = await saldo(a);
  igual((await autorizar(f)).estado, 'AUTORIZADA');
  igual(await saldo(a), s);
  await db.exec('reset role');
  await db.exec(
    'drop trigger zz_falla on comercial.despachos_pt; drop function comercial.zz_falla();',
  );
  await como('mati@x');
  await q(`select comercial.descontar_stock_factura($1)`, [f]);
  igual(await saldo(a), s - 1);
});
const px = await pedido();
await emitir(px, { [a]: 2 });
await rechaza(
  'con una X previa, la electrónica no acepta otras cantidades',
  `select comercial.preparar_factura_venta($1,$2,$3::jsonb)`,
  /esas mismas cantidades/,
  [px, real, JSON.stringify({ [a]: 7 })],
);
await prueba('y sí las mismas', async () => {
  const f = await preparar(px, real, { [a]: 2 });
  igual(Number(f.importe_total), 2420);
  await autorizar(f.factura_id);
});
const pc = await pedido();
const enCurso = await preparar(pc, real, { [a]: 1 });
await rechaza(
  'con una electrónica en curso no se emite una X',
  `select comercial.emitir_factura_x($1,$2::jsonb)`,
  /en curso/,
  [pc, JSON.stringify({ [a]: 1 })],
);
await rechaza(
  'ni se cambian las cantidades de la que está en curso',
  `select comercial.preparar_factura_venta($1,$2,$3::jsonb)`,
  /en curso con otras cantidades/,
  [pc, real, JSON.stringify({ [a]: 2 })],
);
await prueba('el reintento devuelve la misma', async () => {
  igual((await preparar(pc, real, { [a]: 1 })).factura_id, enCurso.factura_id);
});
await rechaza(
  'una X del punto 101 que la app no emitió no se carga',
  `select comercial.cargar_factura_venta('{"numero":"00101-00000999","tipo":"X","emisor_cuit":"","fecha":"2026-12-23","canal":"MINORISTA","cliente":"x","total":1,"renglones":[{"codigo":"101","descripcion":"x","cantidad":1}]}'::jsonb)`,
  /punto de venta 101 es de la app/,
);
await invariantes();
await fin();
