// Avisos de poco stock en Berna, la campanita (D-avisos-stock-1).
import { banco } from './lib.mjs';
const { db, q, uno, prueba, rechaza, como, usuario, fin, invariantes } = await banco();
await usuario('mati@x', 'VENTAS');
await usuario('naza@x', 'GERENCIA_PRODUCCION');
await usuario('joha@x', 'DESPACHO');
await usuario('cc@x', 'CONTROL_CALIDAD');
const igual = (a, b) => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
};
const prod = async (c) =>
  (await uno(`select id from gmp.productos where codigo_interno=$1`, [c])).id;
const dep = async (n) =>
  (await uno(`select id from gmp.depositos where numero=$1`, [n])).id;
const [a, b, c] = [await prod('101'), await prod('102'), await prod('103')];
const [BER, PTF] = [await dep('BER'), await dep('PTF')];

/** Movimiento de preparación, sin las guardas del circuito. */
const mover = async (p, d, tipo, cantidad, { hace = 0, doc = false } = {}) => {
  await db.exec('reset role');
  await db.exec('set session_replication_role = replica');
  await q(
    `insert into comercial.movimientos_pt (producto_id, deposito_id, tipo, cantidad, motivo, registrado_por, ocurrido_en, documento_tipo, documento_id)
     values ($1,$2,$3,$4,'prueba',(select id from core.usuarios where email='mati@x'), now() - make_interval(days => $5),
             case when $6 then 'FACTURA_X' end, case when $6 then gen_random_uuid() end)`,
    [p, d, tipo, cantidad, hace, doc],
  );
  await db.exec('set session_replication_role = origin');
};
const actualizar = async (quien = 'mati@x') => {
  await como(quien);
  await q(`select comercial.actualizar_avisos_stock()`);
};
const avisos = (p) =>
  q(
    `select libre::float l, dias_cobertura::float d, libre_hoy::float h, libre_fabrica_hoy::float f, resuelto_en is not null r, leido
       from comercial.v_avisos_stock where producto_id=$1 order by r desc`,
    [p],
  );

// Parte de cero en Berna y fábrica para no depender de lo que siembran las migraciones.
await db.exec('reset role');
await db.exec('set session_replication_role = replica');
await db.exec('delete from comercial.movimientos_pt');
await db.exec('set session_replication_role = origin');

// A: vende 600 en 60 días (10 por día), quedan 100 → 10 días. Hay 40 en fábrica.
await mover(a, BER, 'ENTRADA_AJUSTE', 700, { hace: 70 });
await mover(a, BER, 'SALIDA_VENTA', -600, { hace: 5, doc: true });
await mover(a, PTF, 'ENTRADA_AJUSTE', 40);
// B: vende lo mismo y le queda para 30 días.
await mover(b, BER, 'ENTRADA_AJUSTE', 900, { hace: 70 });
await mover(b, BER, 'SALIDA_VENTA', -600, { hace: 5, doc: true });
// C: la venta es de hace más de 60 días.
await mover(c, BER, 'SALIDA_VENTA', -600, { hace: 61, doc: true });

await prueba('avisa del que cubre menos de 15 días, y solo de ese', async () => {
  await actualizar();
  igual(await avisos(a), [{ l: 100, d: 10, h: 100, f: 40, r: false, leido: false }]);
  igual((await q(`select 1 from comercial.v_avisos_stock`)).length, 1);
});
await prueba('repetirlo, con cualquiera de los tres, no duplica', async () => {
  await actualizar('naza@x');
  await actualizar('joha@x');
  igual((await avisos(a)).length, 1);
});
await prueba('cada uno marca lo suyo', async () => {
  await como('mati@x');
  await q(
    `insert into comercial.avisos_stock_leidos (aviso_id) select id from comercial.v_avisos_stock
     on conflict (aviso_id, usuario_id) do nothing`,
  );
  igual((await avisos(a))[0].leido, true);
  await como('naza@x');
  igual((await avisos(a))[0].leido, false);
});
await prueba('con 18 días sigue abierto; con 20 se cierra y queda guardado', async () => {
  await mover(a, BER, 'ENTRADA_AJUSTE', 80);
  await actualizar();
  igual((await avisos(a))[0].r, false);
  await mover(a, BER, 'ENTRADA_AJUSTE', 20);
  await actualizar();
  igual(await avisos(a), [{ l: 100, d: 10, h: 200, f: 40, r: true, leido: true }]);
});
await prueba('lo reservado no cuenta como libre: vuelve a avisar', async () => {
  await db.exec('reset role');
  await db.exec('set session_replication_role = replica');
  await q(
    `insert into comercial.reservas_pt (producto_id, deposito_id, cliente_id, cantidad, observacion, creado_por)
     values ($1,$2,gen_random_uuid(),150,'prueba',(select id from core.usuarios where email='mati@x'))`,
    [a, BER],
  );
  await db.exec('set session_replication_role = origin');
  await actualizar();
  const l = await avisos(a);
  igual([l.length, l[1].l, l[1].r, l[1].leido], [2, 50, false, false]);
});
await prueba(
  'una carga a mano como «devolución» no tapa la venta; la de una factura sí resta',
  async () => {
    await mover(b, BER, 'ENTRADA_DEVOLUCION', 600);
    await mover(b, BER, 'SALIDA_AJUSTE', -800);
    await actualizar();
    igual((await avisos(b))[0].d, 10); // libre 100, venta 10 por día
    await mover(b, BER, 'ENTRADA_DEVOLUCION', 600, { doc: true });
    await actualizar();
    igual((await avisos(b))[0].r, true); // ya no se vende: deja de ser candidato
  },
);
await prueba('agotado y sin ventas nuevas, el aviso sigue abierto', async () => {
  const l = (await avisos(a))[1];
  await db.exec('reset role');
  await db.exec('set session_replication_role = replica');
  await db.exec(
    `update comercial.movimientos_pt set ocurrido_en = ocurrido_en - interval '90 days'`,
  );
  await db.exec('set session_replication_role = origin');
  await actualizar();
  igual([l.r, (await avisos(a))[1].r], [false, false]);
});
await db.exec('reset role');
await rechaza(
  'un aviso no se edita',
  `update comercial.avisos_stock set libre = 1 where resuelto_en is null`,
  /solo se cierra/,
);
await rechaza(
  'ni se reabre',
  `update comercial.avisos_stock set resuelto_en = null where resuelto_en is not null`,
  /solo se cierra/,
);
await rechaza('ni se borra', `delete from comercial.avisos_stock`);
await como('mati@x');
await rechaza(
  'Ventas no escribe avisos a mano',
  `update comercial.avisos_stock set resuelto_en = now()`,
  /permission denied/,
);
await rechaza(
  'ni marca a nombre de otro',
  `insert into comercial.avisos_stock_leidos (aviso_id, usuario_id)
   select id, (select id from core.usuarios where email='naza@x') from comercial.avisos_stock`,
  /permission denied/,
);
await como('cc@x');
await rechaza(
  'otro rol no los actualiza',
  `select comercial.actualizar_avisos_stock()`,
  /son de Ventas/,
);
await prueba('ni los ve', async () => {
  igual((await q(`select 1 from comercial.v_avisos_stock`)).length, 0);
});
await invariantes();
fin();
