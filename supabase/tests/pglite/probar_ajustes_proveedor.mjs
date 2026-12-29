// Ajuste acreedor, ajuste deudor y resumen bancario (D-ajustes-proveedores-1).
import { banco } from './lib.mjs';
const { db, q, uno, prueba, rechaza, como, usuario, fin, invariantes } = await banco();
await usuario('adm@x', 'ADMINISTRACION', 'ADMINISTRACION');
await usuario('gp@x', 'GERENCIA_PRODUCCION');
await usuario('op@x', 'OPERARIO');
const igual = (a, b) => {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
};
const NS = '30715187821';
const AT = '30717978575';
await como('adm@x');
const alta = async (n) =>
  (await uno(`insert into gmp.proveedores (razon_social) values ($1) returning id`, [n]))
    .id;
const [prov, otro, banca] = [
  await alta('Prov Uno'),
  await alta('Prov Dos'),
  await alta('Banco Uno'),
];
const caja = (
  await uno(
    `insert into comercial.cuentas_fondos (nombre, tipo) values ('Caja prueba','CAJA') returning id`,
  )
).id;
const factura = async (numero, total) =>
  (
    await uno(
      `insert into comercial.comprobantes_proveedor (proveedor_id, tipo, punto_venta, numero, importe_total, empresa, vencimiento_pago)
       values ($1,'FACTURA_B',3,$2,$3,$4,comercial.hoy() - 1) returning id`,
      [prov, numero, total, NS],
    )
  ).id;
const pagar = async (de, importe, comprobante) =>
  (
    await uno(
      `select comercial.registrar_pago_proveedor($1,$2,$3,'EFECTIVO',$4::jsonb, p_empresa => $5) id`,
      [de, caja, importe, JSON.stringify([{ comprobante_id: comprobante, importe }]), NS],
    )
  ).id;
const f1 = await factura(1, 1000);
const pago = await pagar(prov, 400, f1);
const AJUSTE = `insert into comercial.ajustes_proveedor (proveedor_id, tipo, empresa, importe, motivo, pago_id, comprobante_id)
  values ($1,$2,$3,$4,$5,$6,$7)`;
const datos = (tipo, importe, o = {}) => [
  o.prov ?? prov,
  tipo,
  'emp' in o ? o.emp : NS,
  importe,
  o.motivo ?? 'prueba',
  o.pago ?? null,
  o.comp ?? null,
];
const ajustar = (...a) => q(AJUSTE, datos(...a));
const saldos = async (p = prov) => {
  const s = await uno(
    `select saldo, vencido, por_empresa from comercial.v_saldos_proveedores where proveedor_id=$1`,
    [p],
  );
  const e = s.por_empresa;
  return [s.saldo, s.vencido, e[NS] ?? 0, e[AT] ?? 0, e.X ?? 0].map(Number);
};
const pendiente = async (id) =>
  Number(
    (
      await uno(
        `select pendiente from comercial.v_comprobantes_proveedor_pendientes where comprobante_id=$1`,
        [id],
      )
    ).pendiente,
  );
const fondos = () =>
  uno(`select count(*)::int n, sum(importe) s from comercial.movimientos_fondos`);
/** El mensaje con que falla, sin romper la transacción. */
const falla = async (sql, params) => {
  await db.exec('savepoint z');
  const m = await q(sql, params).then(
    () => 'no falló',
    (e) => e.message,
  );
  await db.exec('rollback to savepoint z');
  return m;
};

const antes = await fondos();
await prueba('ajuste acreedor sobre un pago: sube lo que le debemos', async () => {
  igual(await saldos(), [600, 600, 600, 0, 0]);
  await ajustar('ACREEDOR', 50, { pago });
  igual(await saldos(), [650, 600, 650, 0, 0]);
});
await prueba('ajuste deudor sobre una factura: baja la deuda y lo vencido', async () => {
  await ajustar('DEUDOR', 100, { comp: f1 });
  igual(await saldos(), [550, 500, 550, 0, 0]);
  igual(await pendiente(f1), 500);
});
await prueba('sin decir qué corrige, y en la cuenta de otra empresa', async () => {
  await ajustar('DEUDOR', 30, { emp: 'X' });
  await ajustar('ACREEDOR', 20, { emp: AT });
  igual(await saldos(), [540, 500, 550, 20, -30]);
});
await prueba('no mueven caja, y la cuenta dice qué corrigen', async () => {
  igual(await fondos(), antes);
  const filas = await q(
    `select movimiento, referencia, debe, haber, ajuste_id is not null a, comprobante_id c, pago_id p
       from comercial.v_cuenta_corriente_proveedores
      where proveedor_id=$1 and movimiento like 'AJUSTE%' and empresa=$2 order by 1`,
    [prov, NS],
  );
  igual(
    filas.map((f) => [f.movimiento, Number(f.debe), Number(f.haber), f.a, f.c, f.p]),
    [
      ['AJUSTE_ACREEDOR', 50, 0, true, null, null],
      ['AJUSTE_DEUDOR', 0, 100, true, null, null],
    ],
  );
  if (!/^prueba · corrige el pago del \d\d\//.test(filas[0].referencia))
    throw new Error(filas[0].referencia);
  igual(filas[1].referencia, 'prueba · corrige 0003-00000001');
});
for (const [nombre, patron, args] of [
  ['más que la factura', /como mucho \$900/, ['DEUDOR', 901, { comp: f1 }]],
  ['más que el pago', /como mucho \$350/, ['ACREEDOR', 351, { pago }]],
  ['de otra empresa', /otra empresa/, ['DEUDOR', 1, { comp: f1, emp: AT }]],
  ['de otro proveedor', /otro proveedor/, ['ACREEDOR', 1, { pago, prov: otro }]],
  [
    'un acreedor no corrige una factura',
    /que_corrige|empresa/,
    ['ACREEDOR', 1, { comp: f1 }],
  ],
  ['sin motivo', /motivo/, ['DEUDOR', 1, { motivo: '  ' }]],
  ['sin empresa', /empresa/, ['DEUDOR', 1, { emp: null }]],
  ['importe cero', /importe/, ['DEUDOR', 0]],
])
  await rechaza(nombre, AJUSTE, patron, datos(...args));
await rechaza(
  'fecha futura',
  `insert into comercial.ajustes_proveedor (proveedor_id, tipo, empresa, importe, motivo, fecha)
   values ($1,'DEUDOR','X',1,'prueba', comercial.hoy() + 1)`,
  /futura/,
  [prov],
);
await rechaza(
  'no se edita',
  `update comercial.ajustes_proveedor set importe = 1`,
  /permission denied/,
);
await rechaza(
  'no se borra',
  `delete from comercial.ajustes_proveedor`,
  /permission denied/,
);
await rechaza(
  'el autor no se elige',
  `insert into comercial.ajustes_proveedor (proveedor_id, tipo, empresa, importe, motivo, registrado_por)
   values ($1,'DEUDOR','X',1,'prueba',$1)`,
  /permission denied/,
  [prov],
);
const ANULAR_COMP = `select comercial.anular_comprobante_proveedor($1, 'mal')`;
const ANULAR_PAGO = `select comercial.anular_pago_proveedor($1, 'mal')`;
const ANULAR = `select comercial.anular_ajuste_proveedor($1, 'error')`;
const f2 = await factura(2, 10);
await ajustar('DEUDOR', 5, { comp: f2 });
await rechaza('factura con ajuste: no se anula', ANULAR_COMP, /ajuste vigente/, [f2]);
await rechaza('pago con ajuste: no se anula', ANULAR_PAGO, /ajuste vigente/, [pago]);
await como('gp@x');
await prueba('Gerencia de Producción no los ve', async () => {
  igual((await q(`select 1 from comercial.ajustes_proveedor`)).length, 0);
});
await rechaza('ni anula la factura ajustada', ANULAR_COMP, /ajuste vigente/, [f2]);
await rechaza('ni carga ajustes', AJUSTE, /row-level security/, datos('DEUDOR', 1));
await como('adm@x');
await prueba('se anula con motivo, una vez, y el saldo vuelve', async () => {
  const previo = (await saldos())[0];
  await ajustar('ACREEDOR', 7777);
  igual((await saldos())[0], previo + 7777);
  const { id } = await uno(
    `select id from comercial.ajustes_proveedor where importe=7777`,
  );
  await q(ANULAR, [id]);
  igual((await saldos())[0], previo);
  const a = await uno(
    `select anulado_por = core.usuario_actual() yo, motivo_anulacion m from comercial.ajustes_proveedor where id=$1`,
    [id],
  );
  igual([a.yo, a.m], [true, 'error']);
  if (!/no se edita/.test(await falla(ANULAR, [id])))
    throw new Error('se anuló dos veces');
});
await prueba('anulado el ajuste, el pago se puede anular', async () => {
  const { id } = await uno(
    `select id from comercial.ajustes_proveedor where pago_id=$1`,
    [pago],
  );
  await q(ANULAR, [id]);
  await q(ANULAR_PAGO, [pago]);
  igual(await pendiente(f1), 900);
});
await prueba('no se paga más de lo que queda después del ajuste', async () => {
  const m = await falla(
    `select comercial.registrar_pago_proveedor($1,$2,950,'EFECTIVO',$3::jsonb, p_empresa => $4)`,
    [prov, caja, JSON.stringify([{ comprobante_id: f1, importe: 950 }]), NS],
  );
  if (!/quedan 900/.test(m)) throw new Error(m);
});
await prueba('antes del saldo inicial no se ajusta', async () => {
  await q(
    `select comercial.cargar_saldo_inicial('[{"deuda":"X","importe":10}]'::jsonb, p_proveedor_id => $1)`,
    [otro],
  );
  const m = await falla(
    `insert into comercial.ajustes_proveedor (proveedor_id, tipo, empresa, importe, motivo, fecha)
     values ($1,'DEUDOR','X',1,'prueba', comercial.hoy() - 1)`,
    [otro],
  );
  if (!/saldo inicial/.test(m)) throw new Error(m);
});

/* ---------------------------- Resumen bancario ---------------------------- */
// Un mes ya cerrado: v_resultado_mensual no muestra los futuros.
const MES = '2026-08-01';
const RESUMEN = `insert into comercial.comprobantes_proveedor
  (proveedor_id, tipo, empresa, fecha, vencimiento_pago, referencia, detalle, importe_total)
  values ($1,'RESUMEN_BANCARIO',$2,'2026-08-10','2026-08-20',$3,$4::jsonb,$5) returning *`;
const DETALLE = [
  { concepto: 'MANTENIMIENTO', importe: 10000, alicuota: 21, iva: 2100 },
  { concepto: 'INTERESES', importe: 1000, alicuota: 10.5, iva: 105 },
  { concepto: 'PERCEPCION_IVA', importe: 300 },
  { concepto: 'PERCEPCION_IIBB', importe: 200 },
  { concepto: 'SELLOS', importe: 120.5 },
  { concepto: 'OTROS', importe: 74.5 },
];
const resumen = (detalle, o = {}) => [
  banca,
  'emp' in o ? o.emp : NS,
  'ref' in o ? o.ref : '4321',
  JSON.stringify(detalle),
  o.total ?? null,
];
const informes = async () => {
  const i = await uno(
    `select credito_fiscal c, neto_compras_a n, compras_sin_factura s from comercial.v_iva_mensual where periodo=$1`,
    [MES],
  );
  const g = await uno(
    `select compras from comercial.v_resultado_mensual where periodo=$1`,
    [MES],
  );
  return [i?.c, i?.n, i?.s, g?.compras].map((x) => Number(x ?? 0));
};
await prueba('suma renglones, la deuda con el banco y el IVA crédito', async () => {
  const a = await informes();
  const r = await uno(RESUMEN, resumen(DETALLE, { ref: ' 4321 ' }));
  igual(
    [r.importe_neto, r.importe_iva, r.importe_otros, r.importe_total].map(Number),
    [11000, 2205, 695, 13900],
  );
  igual((await saldos(banca))[0], 13900);
  igual(
    (await informes()).map((x, i) => Math.round((x - a[i]) * 100) / 100),
    [2205, 11000, 0, 11695],
  );
  const m = await uno(
    `select detalle_tipo t, referencia r from comercial.v_cuenta_corriente_proveedores where proveedor_id=$1`,
    [banca],
  );
  igual([m.t, m.r], ['RESUMEN_BANCARIO', '4321']);
});
await prueba('se paga como cualquier comprobante', async () => {
  const p = await uno(
    `select comprobante_id id, referencia r from comercial.v_comprobantes_proveedor_pendientes where proveedor_id=$1`,
    [banca],
  );
  igual(p.r, '4321');
  await pagar(banca, 13900, p.id);
  igual((await saldos(banca))[0], 0);
});
const otros = [{ concepto: 'OTROS', importe: 10 }];
for (const [nombre, patron, params] of [
  ['dos veces el mismo', /resumen_unico/, resumen(DETALLE)],
  [
    'un total que no es la suma',
    /no es la suma/,
    resumen(otros, { ref: '1', total: 11 }),
  ],
  [
    'IVA sin alícuota',
    /alícuota/,
    resumen([{ concepto: 'MANTENIMIENTO', importe: 10, iva: 2 }], { ref: '1' }),
  ],
  [
    'IVA en una percepción',
    /El IVA va en/,
    resumen([{ concepto: 'PERCEPCION_IVA', importe: 10, alicuota: 21, iva: 2.1 }], {
      ref: '1',
    }),
  ],
  [
    'un consumo no es un renglón',
    /desconocido/,
    resumen([{ concepto: 'CONSUMO', importe: 10 }], { ref: '1' }),
  ],
  ['vacío', /con_total/, resumen([], { ref: '1' })],
  ['sin referencia', /proveedor_resumen/, resumen(otros, { ref: null })],
  ['sin empresa', /proveedor_resumen/, resumen(otros, { ref: '1', emp: null })],
])
  await rechaza(`resumen: ${nombre}`, RESUMEN, patron, params);
await rechaza(
  'una factura no lleva referencia de resumen',
  `insert into comercial.comprobantes_proveedor (proveedor_id, tipo, punto_venta, numero, importe_total, referencia)
   values ($1,'FACTURA_B',1,99,10,'x')`,
  /proveedor_resumen/,
  [prov],
);
await como('op@x');
await rechaza(
  'un operario no carga el resumen',
  RESUMEN,
  /row-level security/,
  resumen(otros, { ref: '9' }),
);
await prueba('y sigue cargando la factura de una recepción', async () => {
  await q(
    `insert into comercial.comprobantes_proveedor (proveedor_id, tipo, punto_venta, numero, importe_total)
     values ($1,'FACTURA_B',1,100,10)`,
    [prov],
  );
});

/* ------------------- Correcciones de la revisión (150000) ------------------- */
const NC = `insert into comercial.comprobantes_proveedor
  (proveedor_id, tipo, punto_venta, numero, importe_total, comprobante_asociado_id) values ($1,'NOTA_CREDITO_B',3,$2,$3,$4)`;
await como('adm@x');
const f3 = await factura(3, 1000);
const f4 = await factura(4, 1000);
await ajustar('DEUDOR', 300, { comp: f3 });
await como('op@x');
await rechaza(
  'NC que no entra tras el ajuste, aunque el rol no lo lea',
  NC,
  /anulá primero el ajuste/,
  [prov, 50, 701, f3],
);
await prueba('NC que entra, y NC sin ajustes como antes', async () => {
  await q(NC, [prov, 51, 700, f3]);
  await q(NC, [prov, 52, 600, f4]);
  await q(NC, [prov, 53, 600, f4]);
});
await rechaza('y la siguiente ya no', NC, /anulá primero el ajuste/, [prov, 54, 1, f3]);

const A = `${'a'.repeat(64)}.pdf`;
const B = `${'b'.repeat(64)}.pdf`;
const RESUMEN_PDF = `insert into comercial.comprobantes_proveedor
  (proveedor_id, tipo, empresa, fecha, referencia, detalle, adjunto_ruta)
  values ($1,'RESUMEN_BANCARIO',$2,'2026-08-11','9999',$3::jsonb,$4) returning id`;
await como('adm@x');
await q(
  `insert into storage.objects (bucket_id, name) values ('comprobantes-proveedor',$1), ('comprobantes-proveedor',$2)`,
  [A, B],
);
const reservado = (await uno(RESUMEN_PDF, [banca, NS, JSON.stringify(otros), A])).id;
await q(
  `insert into comercial.comprobantes_proveedor (proveedor_id, tipo, punto_venta, numero, importe_total, adjunto_ruta)
   values ($1,'FACTURA_B',3,60,10,$2)`,
  [prov, B],
);
const lee = async () => [
  (
    await q(
      `select 1 from comercial.comprobantes_proveedor where tipo::text='RESUMEN_BANCARIO'`,
    )
  ).length > 0,
  (await q(`select name from storage.objects order by 1`)).map((o) => o.name[0]).join(''),
];
await prueba(
  'el resumen y su PDF: Administración sí, el resto solo lo demás',
  async () => {
    igual(await lee(), [true, 'ab']);
    for (const quien of ['gp@x', 'op@x']) {
      await como(quien);
      igual(await lee(), [false, 'b']);
      // Las vistas responden igual.
      for (const v of [
        'v_iva_mensual',
        'v_resultado_mensual',
        'v_saldos_proveedores',
        'v_cash_flow_proyectado',
        'v_compras_trazadas',
      ])
        await q(`select * from comercial.${v}`);
    }
  },
);
await como('gp@x');
await rechaza(
  'Gerencia de Producción no anula el resumen',
  ANULAR_COMP,
  /no existe o tu rol/,
  [reservado],
);
await prueba(
  'la política de UPDATE también lo excluye; una factura sí la anula',
  async () => {
    await db.exec('reset role');
    const p = await uno(
      `select qual from pg_policies where policyname='comprobantes_proveedor_update_administracion'`,
    );
    if (!/RESUMEN_BANCARIO/.test(p.qual)) throw new Error(p.qual);
    await como('gp@x');
    const id = (
      await uno(`select id from comercial.comprobantes_proveedor where numero=60`)
    ).id;
    await q(ANULAR_COMP, [id]);
  },
);
await como('adm@x');
const conIva = (iva) =>
  resumen([{ concepto: 'MANTENIMIENTO', importe: 10000, alicuota: 21, iva }], {
    ref: 'iva',
  });
await rechaza(
  'IVA lejos de la alícuota',
  RESUMEN,
  /no coincide con su alícuota/,
  conIva(2101.01),
);
await prueba('IVA a $1 por redondeo', async () => {
  await q(RESUMEN, conIva(2101));
});
const viejo = (
  await uno(
    `insert into comercial.comprobantes_proveedor (proveedor_id, tipo, punto_venta, numero, importe_total) values ($1,'FACTURA_B',3,70,10) returning id`,
    [prov],
  )
).id;
await rechaza(
  'factura sin empresa',
  AJUSTE,
  /no dice de qué empresa/,
  datos('DEUDOR', 1, { comp: viejo }),
);
const pagoViejo = (
  await uno(`select comercial.registrar_pago_proveedor($1,$2,10,'EFECTIVO') id`, [
    prov,
    caja,
  ])
).id;
await rechaza(
  'pago sin empresa',
  AJUSTE,
  /no dice de qué empresa/,
  datos('ACREEDOR', 1, { pago: pagoViejo }),
);
const f5 = await factura(5, 100);
const pago5 = await pagar(prov, 100, f5);
for (const [tipo, col, id] of [
  ['DEUDOR', 'comprobante_id', f5],
  ['ACREEDOR', 'pago_id', pago5],
])
  await rechaza(
    `${tipo}: antes de lo que corrige`,
    `insert into comercial.ajustes_proveedor (proveedor_id, tipo, empresa, importe, motivo, fecha, ${col})
     values ($1,$2,$3,1,'prueba', comercial.hoy() - 1, $4)`,
    /no puede ser anterior/,
    [prov, tipo, NS, id],
  );
await prueba('las vistas cuentan el resumen las veces justas', async () => {
  const r = await uno(
    `select (select count(*)::int from regexp_matches(pg_get_viewdef('comercial.v_iva_mensual'::regclass),'RESUMEN_BANCARIO','g')) i,
            (select count(*)::int from regexp_matches(pg_get_viewdef('comercial.v_resultado_mensual'::regclass),'RESUMEN_BANCARIO','g')) r`,
  );
  igual([r.i, r.r], [2, 1]);
});
await invariantes();
fin();
