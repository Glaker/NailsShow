// Nota de crédito X (20261211140000): si la mercadería volvió, entra al
// depósito elegido; si es un ajuste de precio, no mueve stock. Nunca descuenta.
import { banco } from './lib.mjs';
const { db, q, uno, prueba, rechaza, como, usuario, fin, invariantes } = await banco();
await usuario('johana@x', 'DESPACHO');
await usuario('cc@x', 'CONTROL_CALIDAD');
const N = (x) => Number(x ?? 0);
const p101 = (await uno(`select id from gmp.productos where codigo_interno='101'`)).id;
const BER = (await uno(`select id from gmp.depositos where numero='BER'`)).id;
const saldo = async () =>
  N(
    (
      await uno(
        `select coalesce(sum(cantidad),0) s from comercial.movimientos_pt where producto_id=$1 and deposito_id=$2`,
        [p101, BER],
      )
    ).s,
  );
const nota = (numero, h) =>
  JSON.stringify({
    numero,
    tipo: 'X',
    emisor_cuit: '27-30958059-7',
    fecha: '2026-12-10',
    cliente: 'YAMILA SOL FERNÁNDEZ',
    total: 14630,
    pdf_sha256: h.repeat(64),
    renglones: [{ codigo: '101', cantidad: 4, descripcion: '101', subtotal: 20900 }],
  });

await como('johana@x');
let n1;
await prueba('la mercadería volvió: entran 4 a Berna', async () => {
  const antes = await saldo();
  const r = (
    await uno(`select comercial.cargar_nota_credito_x($1::jsonb, $2) r`, [
      nota('00100-00001335', 'a'),
      BER,
    ])
  ).r;
  n1 = r.factura_id;
  if (!r.devuelve || (await saldo()) !== antes + 4) throw new Error(JSON.stringify(r));
  const f = await uno(
    `select comprobante, pedido_id from comercial.facturas_x where id=$1`,
    [n1],
  );
  if (f.comprobante !== 'NOTA_CREDITO' || f.pedido_id !== null)
    throw new Error(JSON.stringify(f));
});
await prueba('solo ajuste de precio: no mueve stock', async () => {
  const antes = await saldo();
  const r = (
    await uno(`select comercial.cargar_nota_credito_x($1::jsonb, null) r`, [
      nota('00100-00001336', 'b'),
    ])
  ).r;
  if (r.devuelve || (await saldo()) !== antes) throw new Error(JSON.stringify(r));
});
await rechaza(
  'no se carga dos veces',
  `select comercial.cargar_nota_credito_x('${nota('00100-00001335', 'c')}'::jsonb, null)`,
  /ya está cargada/,
);
await como('cc@x');
await rechaza(
  'Calidad no carga notas de crédito',
  `select comercial.cargar_nota_credito_x('${nota('00100-00001399', 'd')}'::jsonb, null)`,
  /Despacho, Ventas/,
);
await como('johana@x');
await prueba('anularla saca lo que había entrado', async () => {
  const antes = await saldo();
  await q(`select comercial.anular_factura_venta($1, 'Cargada por error')`, [n1]);
  if ((await saldo()) !== antes - 4) throw new Error(String(await saldo()));
});
await invariantes();
fin();
