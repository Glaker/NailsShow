// Documento adjunto del comprobante de proveedor (20261217180000).
import { banco } from './lib.mjs';
const { db, q, uno, prueba, rechaza, como, usuario, fin, invariantes } = await banco();
await usuario('adm@x', 'ADMINISTRACION', 'ADMINISTRACION');
await usuario('ventas@x', 'VENTAS', 'ADMINISTRACION');
await usuario('cliente@x', 'CLIENTE', 'ADMINISTRACION');
const A = `${'a'.repeat(64)}.pdf`;
const subir = (nombre, bucket = 'comprobantes-proveedor') =>
  q(`insert into storage.objects (bucket_id, name) values ($1,$2)`, [bucket, nombre]);
const SUBIR = `insert into storage.objects (bucket_id, name) values ('comprobantes-proveedor', $1)`;
const cuantos = async () => (await q(`select 1 from storage.objects`)).length;
const igual = (a, b) => {
  if (a !== b) throw new Error(`${a} ≠ ${b}`);
};

await prueba('el almacén es privado', async () => {
  await db.exec('reset role');
  igual(
    (await uno(`select public from storage.buckets where id='comprobantes-proveedor'`))
      .public,
    false,
  );
});
await como('adm@x');
await prueba('Administración sube el documento y lo ve', async () => {
  await subir(A);
  igual(await cuantos(), 1);
});
await rechaza('un nombre que no es la huella', SUBIR, /row-level security/, [
  'factura.pdf',
]);
await prueba('no se reemplaza ni se borra', async () => {
  await q(`update storage.objects set name = $1`, [`${'b'.repeat(64)}.pdf`]);
  await q(`delete from storage.objects`);
  igual((await uno(`select name from storage.objects`)).name, A);
});
const prov = (
  await uno(`insert into gmp.proveedores (razon_social) values ('Prov X') returning id`)
).id;
const CARGAR = `insert into comercial.comprobantes_proveedor
  (proveedor_id, tipo, punto_venta, numero, importe_total, adjunto_ruta)
  values ($1,'FACTURA_B',1,$2,500,$3) returning id`;
await prueba('el comprobante guarda la huella y no se cambia', async () => {
  const { id } = await uno(CARGAR, [prov, 1, A]);
  await db.exec('savepoint x');
  let error = null;
  await q(`update comercial.comprobantes_proveedor set adjunto_ruta = null where id=$1`, [
    id,
  ]).catch((e) => (error = e.message));
  await db.exec('rollback to savepoint x');
  if (!/no se edita/.test(error ?? '')) throw new Error(`editó: ${error}`);
});
await prueba('sin adjunto se carga igual', async () => {
  await uno(CARGAR, [prov, 2, null]);
});
await rechaza('una ruta cualquiera', CARGAR, /comprobantes_proveedor_adjunto/, [
  prov,
  3,
  '../otro.pdf',
]);
await como('ventas@x');
await rechaza('Ventas no sube', SUBIR, /row-level security/, [`${'c'.repeat(64)}.pdf`]);
await prueba('Ventas lo ve, como al comprobante', async () => igual(await cuantos(), 1));
await como('cliente@x');
await prueba('un cliente del portal no lo ve', async () => igual(await cuantos(), 0));
await rechaza('ni sube', SUBIR, /row-level security/, [`${'d'.repeat(64)}.pdf`]);
await invariantes();
fin();
