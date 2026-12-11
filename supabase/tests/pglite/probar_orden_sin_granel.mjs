// Orden de un producto que no lleva granel (2026-12-11): una toalla es la
// toalla y la estampa. Se arma con sus materiales, sin fórmula ni granel.
import { banco } from './lib.mjs';
const { db, q, uno, prueba, rechaza, como, usuario, fin, invariantes } = await banco();
await usuario('naza@x', 'GERENCIA_PRODUCCION');
const DT = 'salta.agustin@gmail.com';
const N = (x) => Number(x ?? 0);
await db.exec('reset role');
await q(`update core.usuarios set rol='DIRECCION_TECNICA' where email=$1`, [DT]);

await como('naza@x');
const toalla = (
  await uno(
    `insert into gmp.productos (codigo_interno, nombre, vida_util_meses) values ('TOA1','Toalla',24) returning id`,
  )
).id;
const insumo = async (codigo, tipo) =>
  (
    await uno(
      `insert into gmp.insumos_catalogo (codigo_interno, nombre, tipo, unidad_medida, requiere_protocolo)
       values ($1, $1, $2, 'UNIDAD', false) returning id`,
      [codigo, tipo],
    )
  ).id;
const tela = await insumo('TOALLA-BL', 'MATERIAL_ENVASE');
const estampa = await insumo('ESTAMPA', 'ETIQUETA');
for (const [i, rol] of [
  [tela, 'ENVASE'],
  [estampa, 'ETIQUETA'],
])
  await q(
    `insert into gmp.materiales_acondicionamiento (producto_id, insumo_id, cantidad_por_unidad, rol) values ($1,$2,1,$3)`,
    [toalla, i, rol],
  );
await db.exec('reset role');
const prov = (
  await uno(`insert into gmp.proveedores (razon_social) values ('P') returning id`)
).id;
await como('naza@x');
const rec = (
  await uno(
    `insert into gmp.recepciones (proveedor_id, numero_remito, coincide_con_pedido) values ($1,'R',true) returning id`,
    [prov],
  )
).id;
const lotes = [];
for (const ins of [tela, estampa])
  lotes.push(
    (
      await uno(
        `insert into gmp.lotes_insumo (recepcion_id, insumo_id, lote_proveedor, cantidad_bultos, cantidad_unidades, unidad, contenedores_limpiados)
         values ($1,$2,'L',1,500,'UNIDAD',true) returning id`,
        [rec, ins],
      )
    ).id,
  );
await q(`select * from comercial.cargar_recepcion_a_stock($1)`, [rec]);
await db.exec('reset role');
await db.exec('set session_replication_role = replica');
await q(`update gmp.lotes_insumo set estado='APROBADO' where id = any($1)`, [lotes]);
await db.exec('set session_replication_role = origin');
const saldo = async (ins) =>
  N(
    (
      await uno(
        `select coalesce(sum(s.saldo),0) s from comercial.v_saldos_stock s join comercial.articulos a on a.id=s.articulo_id where a.insumo_id=$1`,
        [ins],
      )
    ).s,
  );

let f, o;
await como('naza@x');
await prueba('Naza crea la fórmula vacía de armado', async () => {
  f = (
    await uno(
      `insert into gmp.formulas_fabricacion (producto_id, version, estado) values ($1,'Armado','BORRADOR') returning id`,
      [toalla],
    )
  ).id;
});
await prueba('abre la orden por unidades', async () => {
  o = (
    await uno(
      `insert into gmp.ordenes_produccion (formula_id, producto_id, jornada, partida, cantidad_teorica, unidad, unidades_previstas)
       values ($1,$2,current_date,1,100,'unidades',100) returning id`,
      [f, toalla],
    )
  ).id;
});
await rechaza(
  'Naza no registra por su cuenta el control del granel como no aplica',
  `insert into gmp.op_etapas (orden_id, etapa, datos) values ('${o}', 'CC_GRANEL', '{"no_aplica": true}')`,
  /Control de Calidad/,
);
await prueba('marca las etapas del granel como no aplica', async () => {
  await q(`select gmp.marcar_orden_sin_granel($1)`, [o]);
  const e = await q(
    `select etapa from gmp.op_etapas where orden_id=$1 and (datos->>'no_aplica')::boolean`,
    [o],
  );
  if (e.length !== 4) throw new Error(JSON.stringify(e));
});
await prueba('carga lo armado y descuenta toalla y estampa', async () => {
  await q(`select comercial.registrar_tanda($1, current_date, $2::jsonb)`, [
    o,
    JSON.stringify([{ producto_id: toalla, unidades: 100 }]),
  ]);
  if ((await saldo(tela)) !== 400 || (await saldo(estampa)) !== 400)
    throw new Error(`${await saldo(tela)} ${await saldo(estampa)}`);
});
await rechaza(
  'no se marca dos veces',
  `select gmp.marcar_orden_sin_granel('${o}')`,
  /ya tiene etapas/,
);
await prueba('la última tanda termina la orden', async () => {
  await q(
    `insert into gmp.op_etapas (orden_id, etapa, datos) values ($1,'FRACCIONAMIENTO','{}')`,
    [o],
  );
  await q(
    `select comercial.registrar_tanda($1, current_date, $2::jsonb, 'último', true, 150)`,
    [o, JSON.stringify([{ producto_id: toalla, unidades: 50 }])],
  );
  const r = await uno(
    `select estado, unidades_obtenidas from gmp.ordenes_produccion where id=$1`,
    [o],
  );
  if (r.estado !== 'TERMINADA' || N(r.unidades_obtenidas) !== 150)
    throw new Error(JSON.stringify(r));
  if ((await saldo(tela)) !== 350 || (await saldo(estampa)) !== 350)
    throw new Error('materiales');
});
// Una orden con granel no se saltea su control.
await como(DT);
const base = await insumo('BASE', 'MATERIA_PRIMA');
const f2 = (
  await uno(
    `insert into gmp.formulas_fabricacion (producto_id, version) values ($1,'01') returning id`,
    [toalla],
  )
).id;
await q(
  `insert into gmp.formula_componentes (formula_id, orden, insumo_id, porcentaje_pp) values ($1,1,$2,100)`,
  [f2, base],
);
await como('naza@x');
const o2 = (
  await uno(
    `insert into gmp.ordenes_produccion (formula_id, producto_id, jornada, partida, cantidad_teorica, unidades_previstas) values ($1,$2,current_date,2,1,10) returning id`,
    [f2, toalla],
  )
).id;
await rechaza(
  'una orden con granel no se marca sin granel',
  `select gmp.marcar_orden_sin_granel('${o2}')`,
  /componentes/,
);
await invariantes();
fin();
