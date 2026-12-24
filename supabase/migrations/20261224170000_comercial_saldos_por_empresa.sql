-- Propósito: 1. cada comprobante de compra, pago y cobro dice de qué empresa es
--               (el CUIT del emisor, o X), para que la cuenta siga separada
--               después del saldo inicial;
--            2. las cuentas y los saldos se leen por empresa;
--            3. Gerencia de Producción también ve las cuentas de clientes.
-- Reglas:    RN-63 (imputaciones), D-notas-y-saldos-1 (pedidos del 2026-12-24:
--            ver cuánto es de Nail Show, cuánto de Athene y cuánto de X; y quién
--            ve las cuentas de clientes).
-- Fecha:     2026-12-24
--
-- «empresa» queda nula en lo anterior y en lo que mande una pantalla vieja: se
-- muestra como «Sin empresa», no se le inventa una.

alter table comercial.comprobantes_proveedor
  add column empresa text check (empresa = 'X' or empresa ~ '^[0-9]{11}$');
alter table comercial.pagos_proveedor
  add column empresa text check (empresa = 'X' or empresa ~ '^[0-9]{11}$');
alter table comercial.cobros_cliente
  add column empresa text check (empresa = 'X' or empresa ~ '^[0-9]{11}$'),
  add constraint cobros_cliente_empresa_deuda check (empresa is null or (empresa = 'X') = (deuda = 'X'));
comment on column comercial.comprobantes_proveedor.empresa is 'A nombre de quién es: CUIT del emisor, o X. Nulo: no se dijo.';
comment on column comercial.pagos_proveedor.empresa is 'De quién es la deuda que se paga: CUIT del emisor, o X. Nulo: no se dijo.';
comment on column comercial.cobros_cliente.empresa is 'A quién le paga el cliente: CUIT del emisor, o X. Nulo: no se dijo.';

do $$
declare
  v_def text;
  v_new text;
  r     record;
begin
  -- La nota de crédito es de la misma empresa que la factura que corrige.
  v_def := pg_get_functiondef('comercial.fn_validar_comprobante_proveedor()'::regprocedure);
  v_new := replace(v_def, 'if v_asoc.anulado_en is not null then',
    'new.empresa := v_asoc.empresa; if v_asoc.anulado_en is not null then');
  if v_new = v_def then raise exception 'fn_validar_comprobante_proveedor no es la esperada.'; end if;
  execute v_new;

  v_def := pg_get_functiondef('comercial.fn_validar_imputacion_pago()'::regprocedure);
  v_new := replace(v_def, $r$  if v_comp.tipo::text like 'NOTA_CREDITO%' then$r$, $r$  if v_pago.empresa is distinct from v_comp.empresa then
    -- Un comprobante sin empresa no cambia: se anula y se carga de nuevo con ella.
    raise exception 'El comprobante es de otra empresa que el pago, o no dice de cuál es.' using errcode = 'check_violation';
  end if;
  if v_comp.tipo::text like 'NOTA_CREDITO%' then$r$);
  if v_new = v_def then raise exception 'fn_validar_imputacion_pago no es la esperada.'; end if;
  execute v_new;

  v_def := pg_get_functiondef('comercial.fn_validar_imputacion_cobro()'::regprocedure);
  v_new := replace(v_def, $r$  if v_fac.comprobante = 'NOTA_CREDITO' then$r$, $r$  if v_cobro.empresa is distinct from v_fac.cuit_emisor then
    raise exception 'La factura es de otra empresa que el cobro.' using errcode = 'check_violation';
  end if;
  if v_fac.comprobante = 'NOTA_CREDITO' then$r$);
  if v_new = v_def then raise exception 'fn_validar_imputacion_cobro no es la esperada.'; end if;
  execute v_new;

  -- registrar_*: un parámetro más. Sin él (pantalla vieja), la empresa sale de lo que cancela.
  --  Cambia la firma: se borra la anterior y se crea de nuevo.
  for r in
    select * from (values
      ('registrar_pago_proveedor', 'p_solicitud_id uuid DEFAULT NULL::uuid)',
       'referencia, observacion)', $s$nullif(btrim(p_observacion), ''))$s$,
       'referencia, observacion, empresa)', $s$nullif(btrim(p_observacion), ''),
          coalesce(p_empresa, (select c.empresa from comercial.comprobantes_proveedor c
                                where c.id = (p_imputaciones -> 0 ->> 'comprobante_id')::uuid)))$s$),
      ('registrar_cobro_cliente', $s$p_deuda text DEFAULT 'AB'::text)$s$,
       'observacion, deuda)', $s$''), p_deuda)$s$,
       'observacion, deuda, empresa)',
       $s$''), case when p_empresa is null then p_deuda when p_empresa = 'X' then 'X' else 'AB' end,
          coalesce(p_empresa, case when p_deuda = 'X' then 'X' end,
                   (select f.cuit_emisor from comercial.facturas f
                     where f.id = (p_imputaciones -> 0 ->> 'factura_id')::uuid)))$s$)
    ) v(fn, firma, cols, vals, cols_n, vals_n)
  loop
    select pg_get_functiondef(p.oid) into strict v_def
      from pg_proc p where p.pronamespace = 'comercial'::regnamespace and p.proname = r.fn;
    if position(r.firma in v_def) = 0 or position(r.cols in v_def) = 0 or position(r.vals in v_def) = 0 then
      raise exception 'comercial.% no es la esperada.', r.fn;
    end if;
    v_new := replace(v_def, r.firma, left(r.firma, -1) || ', p_empresa text DEFAULT NULL::text)');
    v_new := replace(replace(v_new, r.cols, r.cols_n), r.vals, r.vals_n);
    execute (select format('drop function %s', p.oid::regprocedure)
               from pg_proc p where p.pronamespace = 'comercial'::regnamespace and p.proname = r.fn);
    execute v_new;
    execute format('revoke execute on function comercial.%I from public, anon', r.fn);
    execute format('grant execute on function comercial.%I to authenticated', r.fn);
  end loop;

  comment on function comercial.registrar_pago_proveedor is
    'Pago a proveedor con imputación a sus comprobantes, de una empresa: el pago, su egreso de caja o banco y las imputaciones, en una transacción.';

  -- Las mismas vistas, con la empresa al final.
  for r in
    select * from (values
      ('v_cuenta_corriente_clientes',
       $s$coalesce(c.empresa, case when z.deuda = 'X' then 'X' else z.emisor_cuit end)$s$,
       'left join comercial.cobros_cliente c on c.id = z.cobro_id'),
      ('v_cuenta_corriente_proveedores',
       $s$coalesce(c.empresa, p.empresa, case when z.deuda = 'X' then 'X' else z.emisor_cuit end)$s$,
       'left join comercial.comprobantes_proveedor c on c.id = z.comprobante_id
        left join comercial.pagos_proveedor p on p.id = z.pago_id'),
      ('v_facturas_pendientes_cobro', 'c.cuit_emisor', 'join comercial.facturas c on c.id = z.factura_id'),
      ('v_comprobantes_proveedor_pendientes', 'c.empresa',
       'join comercial.comprobantes_proveedor c on c.id = z.comprobante_id')
    ) v(vista, expr, uniones)
  loop
    v_def := rtrim(pg_get_viewdef(('comercial.' || r.vista)::regclass), E'; \n');
    execute format('create or replace view comercial.%I with (security_invoker = true) as select z.*, %s as empresa from (%s) z %s',
                   r.vista, r.expr, v_def, r.uniones);
  end loop;

  for r in
    select * from (values
      ('v_saldos_clientes', 'v_cuenta_corriente_clientes', 'cliente_id',
       $s$where ambiente is distinct from 'HOMOLOGACION'$s$),
      ('v_saldos_proveedores', 'v_cuenta_corriente_proveedores', 'proveedor_id', '')
    ) v(vista, cuenta, clave, filtro)
  loop
    v_def := rtrim(pg_get_viewdef(('comercial.' || r.vista)::regclass), E'; \n');
    execute format($s$create or replace view comercial.%1$I with (security_invoker = true) as
      select z.*, coalesce(e.por_empresa, '{}'::jsonb) as por_empresa
        from (%2$s) z
        left join (select q.%4$I, jsonb_object_agg(q.empresa, q.saldo) as por_empresa
                     from (select %4$I, coalesce(empresa, '') as empresa, sum(debe - haber) as saldo
                             from comercial.%3$I %5$s group by 1, 2) q
                    group by q.%4$I) e on e.%4$I = z.%4$I$s$, r.vista, v_def, r.cuenta, r.clave, r.filtro);
    execute format('comment on column comercial.%I.por_empresa is %L', r.vista,
                   'Saldo por empresa: {CUIT del emisor o X: importe}. La clave vacía es lo que no dice de quién es.');
  end loop;
end;
$$;

-- Quién ve las cuentas de clientes: se suma Gerencia de Producción, solo lectura.
-- De proveedores sigue sin leer saldos iniciales.
alter policy cobros_cliente_select_administracion on comercial.cobros_cliente
  using (core.es_rol('ADMINISTRACION', 'GERENCIA', 'VENTAS', 'ADMINISTRADOR_SISTEMA', 'GERENCIA_PRODUCCION'));
alter policy imputaciones_cobro_select_administracion on comercial.imputaciones_cobro
  using (core.es_rol('ADMINISTRACION', 'GERENCIA', 'VENTAS', 'ADMINISTRADOR_SISTEMA', 'GERENCIA_PRODUCCION'));
alter policy saldos_iniciales_select_administracion on comercial.saldos_iniciales
  using (core.es_rol('ADMINISTRACION', 'GERENCIA')
         or (cliente_id is not null
             and core.es_rol('VENTAS', 'ADMINISTRADOR_SISTEMA', 'GERENCIA_PRODUCCION')));
