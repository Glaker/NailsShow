// Una factura no se carga dos veces (20261125140000): mismo PDF (huella) o
// mismo comprobante con el número escrito distinto; el stock baja una sola vez.
import { banco } from './lib.mjs';
const { db, q, uno, prueba, rechaza, como, usuario, fin, invariantes } = await banco();
await usuario('agus@x', 'ADMINISTRACION');
await usuario('naza@x', 'GERENCIA_PRODUCCION');
const N = (x) => Number(x ?? 0);
const p101 = (await uno(`select id from gmp.productos where codigo_interno='101'`)).id;
const BER = (await uno(`select id from gmp.depositos where numero='BER'`)).id;
await db.exec('reset role');
await db.exec('set session_replication_role = replica');
await q(
  `insert into comercial.movimientos_pt (producto_id, deposito_id, tipo, cantidad, motivo, registrado_por)
   values ($1,$2,'ENTRADA_DEVOLUCION',20,'stock de prueba',(select id from core.usuarios where email='naza@x'))`,
  [p101, BER],
);
await db.exec('set session_replication_role = origin');
const saldo = async () =>
  N(
    (
      await uno(
        `select sum(cantidad) s from comercial.movimientos_pt where producto_id=$1 and deposito_id=$2`,
        [p101, BER],
      )
    ).s,
  );
const H1 = 'a'.repeat(64);
const H2 = 'b'.repeat(64);
const fact = (numero, sha) =>
  JSON.stringify({
    numero,
    tipo: 'X',
    emisor_cuit: '27-30958059-7',
    canal: 'MINORISTA',
    fecha: '2026-11-20',
    cliente: 'CLIENTE OCASIONAL',
    total: 100,
    pdf_sha256: sha,
    renglones: [{ codigo: '101', cantidad: 2, descripcion: '101' }],
  });
const cargar = (numero, sha) =>
  `select comercial.cargar_factura_venta('${fact(numero, sha)}'::jsonb)`;

await como('agus@x');
await prueba('la primera carga baja 2', async () => {
  await q(cargar('0008-00002818', H1));
  if ((await saldo()) !== 18) throw new Error(String(await saldo()));
});
await como('naza@x');
await rechaza(
  'el mismo PDF con otro número leído',
  cargar('0008-00009999', H1),
  /ya está cargada/,
);
await rechaza(
  'el mismo número sin ceros, otro PDF',
  cargar('8-2818', H2),
  /ya está cargada/,
);
await prueba('el stock bajó una sola vez', async () => {
  if ((await saldo()) !== 18) throw new Error(String(await saldo()));
});
await prueba('aviso antes de confirmar: dice quién y que es el mismo PDF', async () => {
  const r = await uno(
    `select * from comercial.factura_ya_cargada($1, 'X', '27-30958059-7', '0008-02818')`,
    [H1],
  );
  if (!r || r.cargada_por !== 'agus@x' || r.pdf_igual !== true)
    throw new Error(JSON.stringify(r));
});
await prueba('otra factura sí entra', async () => {
  await q(cargar('0008-00002819', H2));
  if ((await saldo()) !== 16) throw new Error(String(await saldo()));
});
await prueba('normalizado', async () => {
  const r = await uno(
    `select comercial.numero_comprobante_normalizado('0008-00002818') a,
            comercial.numero_comprobante_normalizado(' 00100-0005862 ') b,
            comercial.numero_comprobante_normalizado('0000-0000') c`,
  );
  if (r.a !== '8-2818' || r.b !== '100-5862' || r.c !== '0-0')
    throw new Error(JSON.stringify(r));
});

// 20261209100000: las cargadas con pedido antes del arreglo quedaron sin CUIT.
// El PDF modificado trae el CUIT: tiene que verse repetida y poder actualizarse.
const H3 = 'c'.repeat(64);
const H4 = 'd'.repeat(64);
await db.exec('reset role');
await db.exec('set session_replication_role = replica');
await q(
  `insert into comercial.facturas_x (pdf_sha256, numero, fecha, deposito_id, cliente, total, tipo, emisor_cuit, canal, cargada_por)
   values ($1, '00100-00005874', '2026-11-30', $2, 'BEAUTYSIS SAS', 100, 'X', '', 'MINORISTA',
           (select id from core.usuarios where email='naza@x'))`,
  [H3, BER],
);
await db.exec('set session_replication_role = origin');
await como('naza@x');
await prueba(
  'sin CUIT guardado: el PDF modificado se ve repetido y actualizable',
  async () => {
    const r = await uno(
      `select * from comercial.factura_ya_cargada($1, 'X', '27-30958059-7', '00100-00005874')`,
      [H4],
    );
    if (!r || r.pdf_igual !== false) throw new Error(JSON.stringify(r));
  },
);
await rechaza(
  'y cargarla de nuevo se rechaza',
  cargar('00100-00005874', H4),
  /Actualizar la factura cargada/,
);
await prueba('actualizar anula la vieja y carga la nueva con CUIT', async () => {
  await q(
    `select comercial.actualizar_factura_venta('${fact('00100-00005874', H4)}'::jsonb)`,
  );
  const r = await q(
    `select emisor_cuit, anulada_en is not null anulada from comercial.facturas_x
      where numero_normalizado = '100-5874' order by cargada_en`,
  );
  if (
    r.length !== 2 ||
    !r[0].anulada ||
    r[1].anulada ||
    r[1].emisor_cuit !== '27-30958059-7'
  )
    throw new Error(JSON.stringify(r));
});

await invariantes();
fin();
