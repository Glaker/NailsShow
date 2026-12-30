// Equivalente de supabase/tests/reconstruir.sh sobre PGlite (Postgres en WASM).
// Uso: node reconstruir.mjs [hasta_prefijo] [--dump ruta]
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// La raíz del repo, a tres carpetas de acá (supabase/tests/pglite).
const RAIZ = fileURLToPath(new URL('../../../', import.meta.url)).replace(/[\/]$/, '');
const MIG = `${RAIZ}/supabase/migrations`;

// Migraciones que corrigen una fila puntual de la base real y fallan a
// propósito si no la encuentran. En una base de prueba esa fila no existe:
// se saltean, y lo que prueban las suites no depende de ellas.
const SOLO_PRODUCCION = new Set([
  '20261224120000_comercial_activar_emisores_arca.sql', // los emisores reales
  '20261020130000_comercial_restituye_recepcion_00003.sql', // la recepción 00003/2026 real
  // Cargas de stock e insumos con códigos que solo existen en la base real.
  '20261104150000_carga_inventario_etiquetas.sql',
  '20261105130000_ingreso_etiquetas_polimeros.sql',
  '20261105140000_removedor_120_sin_granel_duplicado.sql',
  '20261106120100_comercial_ventas_casiopea_berna.sql',
  '20261106140000_ingreso_etiquetas_cleanser_removedor_monomero.sql',
  '20261106150000_comercial_stock_berna_casiopea_06_11.sql',
  '20261110110000_ingreso_etiqueta_192et.sql',
  '20261110150100_carga_lista_codigos_pack_a_unidad.sql', // lista real: los PACK pasan a unidad
  '20261112130100_carga_cuenta_cliente_prueba.sql', // cuenta de demostración real
  '20261112160000_anula_ajustes_romero_lotes_reales.sql', // ajustes de la carga Romero sobre lotes reales
  '20261113120000_baja_alcohol_sanitizante.sql', // carga de datos de la base real
  '20261112170000_sanitizantes_alcohol_cleanser.sql', // carga de datos de la base real
  '20261113150000_tandas_sin_mp_duplicada.sql', // anula bajas dobles de OP-2026-0020/21/22 (datos reales)
  '20261218120000_humectante_paz_240_etiqueta.sql', // etiqueta del 372 y bajas de OP-2026-0029 (datos reales)
  '20261113170000_carga_cuenta_cliente_1.sql', // cuenta de demostración real
  '20261116100000_comercial_stock_berna_casiopea_13_11.sql', // stock real de Berna (productos dados de alta desde la pantalla)
  '20261116130000_comercial_stock_berna_casiopea_16_11.sql', // ídem, 16/11
  '20261116140000_comercial_stock_fabrica_conteo_16_11.sql', // conteo real de fábrica
  '20261118130000_comercial_stock_fabrica_ceros_16_11.sql', // ídem, los que no estaban en la lista
  '20261118140000_comercial_libera_reserva_duo01_v0111.sql', // reserva real del V-0111
  '20261118150000_carga_lista_mayorista_46_15.sql', // lista 46.15 sobre el catálogo real
  '20261125120200_comercial_fabrica_91_no_estaba.sql', // 91 real fuera de PTF
  '20261201170000_clarificador_250_sin_granel_duplicado.sql', // datos de la base real (falla en PGlite)
]);

export async function reconstruir({ silencioso = false } = {}) {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create role supabase_auth_admin nologin;
    create role supabase_admin nologin bypassrls;
  `);
  try {
    await db.exec(readFileSync(`${RAIZ}/supabase/tests/andamio.sql`, 'utf8'));
  } catch (e) {
    console.log('FALLA andamio', e.message);
    throw new Error('andamio');
  }
  // Borradores opcionales: migraciones en preparación, que se prueban antes de
  // escribirlas en supabase/migrations (una migración escrita no se edita).
  const BOR = new URL('./borradores/', import.meta.url);
  const borradores = existsSync(BOR)
    ? readdirSync(BOR).filter((x) => x.endsWith('.sql'))
    : [];
  const todos = [
    ...readdirSync(MIG)
      .filter((x) => x.endsWith('.sql'))
      .map((f) => [f, `${MIG}/${f}`]),
    ...borradores.map((f) => [f, new URL(f, BOR)]),
  ].sort((a, b) => a[0].localeCompare(b[0]));
  for (const [f, ruta] of todos) {
    if (SOLO_PRODUCCION.has(f)) {
      if (!silencioso) console.log('omit ', f, '(corrige datos de la base real)');
      continue;
    }
    if (f.startsWith('20260910140000_')) {
      await db.exec(`insert into core.usuarios (id, nombre_completo, email, rol, sector, es_dt_titular)
        values ('a5898868-e25d-4123-bcd9-fbe217f6ca19','Cuenta de verificación',
                'verificacion@nailshow.com.ar','ADMINISTRADOR_SISTEMA','ADMINISTRACION',false);`);
    }
    if (f.startsWith('20260924120000_')) {
      await db.exec(`insert into core.usuarios (nombre_completo, email, rol, sector)
        values ('Mati','corporativo.nailshow@gmail.com','OPERARIO','ADMINISTRACION');`);
    }
    // 20261020120000_comercial_vaciar_stock_viejo anula a nombre de la cuenta
    // real de Administración: tiene que existir activa.
    if (f === '20261020120000_comercial_vaciar_stock_viejo.sql') {
      await db.exec(`insert into core.usuarios (nombre_completo, email, rol, sector)
        values ('Administración','nailshowargentina@hotmail.com','ADMINISTRACION','ADMINISTRACION')
        on conflict (email) do nothing;`);
    }
    if (f.startsWith('20260922190000_')) {
      await db.exec(`insert into core.usuarios (nombre_completo, email, rol, sector)
        values ('Suplente DT','salta.agustin@gmail.com','OPERARIO','PRODUCCION');`);
    }
    // La carga de Romero (y la de cajas, 20261102130000) cita productos que en la base real se dieron de alta
    // desde la pantalla, sin migración.
    if (f.startsWith('20261030120100_')) {
      await db.exec(`insert into gmp.productos (codigo_interno, nombre, vida_util_meses)
        values ('NS-399','Sanitizante PAZ 1L',36), ('NS-397','Sanitizante AMOR 1L',36), ('NS-398','Sanitizante AIRE 1L',36),
               ('NST - 512','NAIL TIPS NATURAL CURVA C X100',36),
               ('195','REMOVEDOR DE LITRO',36), ('79','VIA LACTEA 45GR',36)
        on conflict (codigo_interno) do nothing;`);
    }
    // psql abre una sesión por archivo; PGlite es una sola. Se reinicia el
    // claim para que ningún archivo herede el de otro.
    // Igual que supabase db push: una sola sesión, sin reiniciar el claim entre
    // archivos. Reiniciarlo escondió el defecto que corrige 20260922205000.
    await db.exec('reset role');
    let sql = readFileSync(ruta, 'utf8').replaceAll('\r\n', '\n');
    // Mezcla esquema con el arreglo de OP-2026-0008, que en PGlite no existe: solo el esquema.
    if (f === '20261113130000_gmp_sustitucion_insumo_orden.sql')
      sql = sql.slice(0, sql.indexOf('-- Órdenes con 135SAN'));
    try {
      await db.exec(`begin;\n${sql}\ncommit;`);
      if (!silencioso) console.log('ok   ', f);
    } catch (e) {
      await db.exec('rollback;').catch(() => {});
      console.log(
        'FALLA',
        f,
        '\n     ',
        e.message,
        e.position ? `(pos ${e.position})` : '',
        e.where ?? '',
      );
      throw new Error(f);
    }
  }
  return db;
}

if (process.argv[1].endsWith('reconstruir.mjs')) {
  const db = await reconstruir();
  const r = await db.query('select version()');
  console.log(r.rows[0].version);
}
