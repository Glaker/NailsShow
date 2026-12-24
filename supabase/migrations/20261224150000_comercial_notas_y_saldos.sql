-- Propósito: 1. notas de crédito A/B/C por una parte de la factura: devolución
--               de mercadería útil (vuelve al stock), devolución de mercadería
--               fallada (no vuelve) o ajuste de precio (no mueve stock);
--            2. notas de débito A/B/C: intereses, diferencia de precio, cheque
--               rechazado o gastos, y flete;
--            3. las mismas notas sobre una factura X, numeradas por la app;
--            4. la cuenta corriente suma las facturas X, separadas de las A/B,
--               y arranca de un saldo inicial; la de proveedores, también;
--            5. Despacho también emite remitos.
-- Reglas:    RN-54 y RN-56 (se corrige con otro comprobante, nunca editando),
--            RN-55 (contador con FOR UPDATE), RN-63 (imputaciones). Invariante 8.
--            D-notas-y-saldos-1 (respuestas del 2026-12-24).
-- Fecha:     2026-12-24
--
-- «ANULADA» quiere decir una nota de crédito con concepto ANULACION: la que
-- acredita la factura entera, devuelve su stock y deja refacturar el pedido.
-- Las notas por una parte no anulan: la factura sigue valiendo por el resto.

-- ===========================================================================
-- 1. Qué es cada nota
-- ===========================================================================

create or replace function comercial.codigo_comprobante_arca(p_clase text, p_comprobante text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_comprobante
           when 'FACTURA'      then case p_clase when 'A' then 1 when 'B' then 6 when 'C' then 11 end
           when 'NOTA_DEBITO'  then case p_clase when 'A' then 2 when 'B' then 7 when 'C' then 12 end
           when 'NOTA_CREDITO' then case p_clase when 'A' then 3 when 'B' then 8 when 'C' then 13 end
         end;
$$;

create function comercial.concepto_de_nota_valido(p_comprobante text, p_concepto text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(case p_comprobante
    when 'NOTA_CREDITO' then p_concepto in ('ANULACION', 'DEVOLUCION_UTIL', 'DEVOLUCION_FALLADA', 'AJUSTE_PRECIO')
    when 'NOTA_DEBITO'  then p_concepto in ('INTERESES', 'DIFERENCIA_PRECIO', 'CHEQUE_GASTOS', 'FLETE')
  end, false);
$$;
comment on function comercial.concepto_de_nota_valido(text, text) is
  'Por qué se hace una nota de crédito o de débito (D-notas-y-saldos-1).';

alter table comercial.facturas
  add column concepto text,
  add column deposito_devolucion_id uuid references gmp.depositos(id),
  drop constraint facturas_comprobante_check,
  add constraint facturas_comprobante_check check (comprobante in ('FACTURA', 'NOTA_CREDITO', 'NOTA_DEBITO')),
  drop constraint facturas_nota_credito_asociada,
  add constraint facturas_nota_asociada check (
    num_nonnulls(factura_asociada_id, factura_externa_id) = case comprobante when 'FACTURA' then 0 else 1 end
    and (factura_externa_id is null or comprobante = 'NOTA_CREDITO')
    and (comprobante = 'FACTURA' or length(btrim(coalesce(motivo, ''))) > 0)
  ),
  add constraint facturas_concepto check (
    case when comprobante = 'FACTURA' or factura_externa_id is not null then concepto is null
         else comercial.concepto_de_nota_valido(comprobante, concepto) end
  ),
  add constraint facturas_deposito_devolucion check (
    (concepto is not distinct from 'DEVOLUCION_UTIL') = (deposito_devolucion_id is not null)
  );
comment on column comercial.facturas.comprobante is
  'FACTURA, NOTA_CREDITO (resta en toda suma) o NOTA_DEBITO (suma).';
comment on column comercial.facturas.concepto is
  'Por qué es la nota. ANULACION acredita la factura entera; las demás, una parte. Nulo en facturas y en notas sobre Holistor.';
comment on column comercial.facturas.deposito_devolucion_id is
  'A qué depósito vuelve la mercadería de una DEVOLUCION_UTIL cuando ARCA autoriza la nota.';
create index facturas_deposito_devolucion_idx on comercial.facturas (deposito_devolucion_id)
  where deposito_devolucion_id is not null;

-- Una factura se anula una vez, y lleva una sola nota en curso a la vez.
drop index comercial.facturas_una_nota_credito_idx;
create index facturas_asociada_idx on comercial.facturas (factura_asociada_id) where factura_asociada_id is not null;
create unique index facturas_una_anulacion_idx on comercial.facturas (factura_asociada_id)
  where concepto = 'ANULACION' and estado in ('PENDIENTE', 'AUTORIZADA');
create unique index facturas_una_nota_en_curso_idx on comercial.facturas (factura_asociada_id)
  where factura_asociada_id is not null and estado = 'PENDIENTE';

-- Lo que preguntaba «¿tiene una nota de crédito autorizada?» quería decir
-- «¿está anulada?». Con notas por una parte ya no es lo mismo.
do $$
declare
  f     text;
  v_def text;
  v_new text;
begin
  foreach f in array array['fn_factura_arca_no_se_anula_suelta()', 'fn_electronica_debe_stock(uuid)',
                           'descontar_stock_factura(uuid)', 'preparar_factura(uuid,uuid)'] loop
    v_def := pg_get_functiondef(('comercial.' || f)::regprocedure);
    if (length(v_def) - length(replace(v_def, 'nc.factura_asociada_id', ''))) <> length('nc.factura_asociada_id') then
      raise exception 'comercial.% no es la esperada.', f;
    end if;
    execute replace(v_def, 'nc.factura_asociada_id', $r$nc.concepto = 'ANULACION' and nc.factura_asociada_id$r$);
  end loop;

  -- La de ARCA reemplaza a la X por las mismas cantidades: con notas encima, el
  -- stock y el crédito volverían dos veces.
  v_def := pg_get_functiondef('comercial.preparar_factura(uuid,uuid)'::regprocedure);
  v_new := replace(v_def, $r$  if v_pedido.estado in ('BORRADOR', 'CANCELADO') then$r$,
    $r$  if exists (select 1 from comercial.facturas_x n
               join comercial.facturas_x x on x.id = n.factura_x_asociada_id
              where x.pedido_id = p_pedido_id and x.anulada_en is null and n.anulada_en is null) then
    raise exception 'La factura X de este pedido tiene notas de crédito o de débito: anulalas antes de facturar por ARCA.'
      using errcode = 'check_violation';
  end if;
  if v_pedido.estado in ('BORRADOR', 'CANCELADO') then$r$);
  if v_new = v_def then
    raise exception 'comercial.preparar_factura no es la esperada.';
  end if;
  execute v_new;

  -- El cliente elegido viaja por id: dos con el mismo nombre no se confunden.
  v_def := pg_get_functiondef('comercial.cargar_factura_venta(jsonb)'::regprocedure);
  v_new := replace(v_def, 'cliente, total, tipo, emisor_cuit, canal)', 'cliente, total, tipo, emisor_cuit, canal, cliente_id)');
  v_new := replace(v_new, 'v_tipo, v_emisor, v_canal)', $r$v_tipo, v_emisor, v_canal, (p_factura ->> 'cliente_id')::uuid)$r$);
  if length(v_new) - length(v_def) <> length(', cliente_id') + length($r$, (p_factura ->> 'cliente_id')::uuid$r$) then
    raise exception 'comercial.cargar_factura_venta no es la esperada.';
  end if;
  execute v_new;
  v_def := pg_get_functiondef('comercial.emitir_factura_x(uuid,jsonb,jsonb,text,uuid,text,text)'::regprocedure);
  v_new := replace(v_def, $r$'cliente', v_nombre, 'total', v_total$r$, $r$'cliente', v_nombre, 'cliente_id', v_cliente.id, 'total', v_total$r$);
  if v_new = v_def then
    raise exception 'comercial.emitir_factura_x no es la esperada.';
  end if;
  execute v_new;

  v_def := pg_get_viewdef('comercial.v_ventas'::regclass, true);
  v_new := replace(v_def, 'nc.factura_asociada_id', $r$nc.concepto = 'ANULACION' and nc.factura_asociada_id$r$);
  if v_new = v_def then
    raise exception 'comercial.v_ventas no es la esperada.';
  end if;
  execute 'create or replace view comercial.v_ventas with (security_invoker = true) as ' || v_new;

  -- Solo la anulación copia todos los renglones; las otras notas traen los suyos.
  v_def := pg_get_functiondef('comercial.fn_factura_renglones()'::regprocedure);
  v_new := replace(v_def, $r$if new.comprobante = 'NOTA_CREDITO' then$r$, $r$if new.comprobante <> 'FACTURA' then$r$);
  v_new := replace(v_new, 'where r.factura_id = new.factura_asociada_id;',
                   $r$where r.factura_id = new.factura_asociada_id and new.concepto = 'ANULACION';$r$);
  if position($r$<> 'FACTURA' then$r$ in v_new) = 0 or position($r$new.concepto = 'ANULACION'$r$ in v_new) = 0 then
    raise exception 'comercial.fn_factura_renglones no es la esperada.';
  end if;
  execute v_new;

  -- Un cobro también cancela una nota de débito.
  v_def := pg_get_functiondef('comercial.fn_validar_imputacion_cobro()'::regprocedure);
  v_new := replace(v_def, $r$if v_fac.comprobante <> 'FACTURA' then$r$, $r$if v_fac.comprobante = 'NOTA_CREDITO' then$r$);
  if v_new = v_def then
    raise exception 'comercial.fn_validar_imputacion_cobro no es la esperada.';
  end if;
  execute v_new;
end;
$$;

-- ===========================================================================
-- 2. Notas electrónicas
-- ===========================================================================

create or replace function comercial.preparar_nota_credito(p_factura_id uuid, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_f  comercial.facturas%rowtype;
  v_nc comercial.facturas%rowtype;
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS') then
    raise exception 'Emitir notas de crédito es de Administración, Gerencia, Gerencia de Producción o Ventas.'
      using errcode = 'insufficient_privilege';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('nota_credito|' || p_factura_id::text, 0));

  select * into v_f from comercial.facturas where id = p_factura_id;
  if not found then
    raise exception 'La factura no existe.';
  end if;

  -- Reintento: la que está en curso vuelve tal cual, sea cual sea la nota.
  select * into v_nc from comercial.facturas
   where factura_asociada_id = p_factura_id and estado = 'PENDIENTE';
  if found then
    return comercial.fn_factura_para_arca(v_nc.id);
  end if;

  if length(btrim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Indicá por qué se anula la factura.' using errcode = 'check_violation';
  end if;
  if v_f.comprobante <> 'FACTURA' then
    raise exception 'Una nota de crédito no se anula con otra.' using errcode = 'check_violation';
  end if;
  if v_f.estado <> 'AUTORIZADA' then
    raise exception 'Solo se anula una factura autorizada (esta está %).', v_f.estado
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from comercial.facturas
              where factura_asociada_id = p_factura_id and estado = 'AUTORIZADA' and concepto = 'ANULACION') then
    raise exception 'La factura ya tiene una nota de crédito autorizada.' using errcode = 'unique_violation';
  end if;
  if exists (select 1 from comercial.facturas
              where factura_asociada_id = p_factura_id and estado = 'AUTORIZADA' and comprobante = 'NOTA_CREDITO') then
    raise exception 'La factura ya tiene notas de crédito por una parte: no se anula entera. Hacé otra por lo que queda.'
      using errcode = 'check_violation';
  end if;

  insert into comercial.facturas (
    pedido_id, cliente_id, ambiente, cuit_emisor, tipo, codigo_arca, punto_venta, canal,
    receptor_doc_tipo, receptor_doc_numero, receptor_condicion_iva,
    importe_neto, importe_iva, importe_total, alicuotas,
    comprobante, factura_asociada_id, motivo, concepto
  ) values (
    v_f.pedido_id, v_f.cliente_id, v_f.ambiente, v_f.cuit_emisor, v_f.tipo,
    comercial.codigo_comprobante_arca(v_f.tipo, 'NOTA_CREDITO'), v_f.punto_venta, v_f.canal,
    v_f.receptor_doc_tipo, v_f.receptor_doc_numero, v_f.receptor_condicion_iva,
    v_f.importe_neto, v_f.importe_iva, v_f.importe_total, v_f.alicuotas,
    'NOTA_CREDITO', v_f.id, btrim(p_motivo), 'ANULACION'
  ) returning * into v_nc;

  return comercial.fn_factura_para_arca(v_nc.id);
end;
$$;

-- Lo que queda por devolver de una factura electrónica y a qué precio.
create function comercial.renglones_por_devolver(p_factura_id uuid)
returns table (producto_id uuid, codigo text, descripcion text, cantidad numeric, precio_iva numeric)
language sql
stable
set search_path = ''
as $$
  select r.producto_id, r.codigo, r.descripcion,
         r.cantidad - coalesce((select sum(n.cantidad)
                                  from comercial.factura_renglones n
                                  join comercial.facturas f on f.id = n.factura_id
                                 where f.factura_asociada_id = p_factura_id and f.estado = 'AUTORIZADA'
                                   and f.comprobante = 'NOTA_CREDITO' and n.producto_id = r.producto_id), 0),
         r.precio_iva
    from comercial.factura_renglones r
   where r.factura_id = p_factura_id;
$$;
comment on function comercial.renglones_por_devolver(uuid) is
  'Por producto de una factura electrónica: lo facturado menos lo ya devuelto con notas de crédito, y su precio con IVA.';
revoke execute on function comercial.renglones_por_devolver(uuid) from public, anon;
grant execute on function comercial.renglones_por_devolver(uuid) to authenticated;

-- {producto_id: cantidad} contra lo que queda por devolver. Compartida con la X.
create function comercial.fn_validar_devolucion(p_cantidades jsonb, p_quedan jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  r record;
begin
  if jsonb_typeof(coalesce(p_cantidades, 'null'::jsonb)) <> 'object' or p_cantidades = '{}'::jsonb then
    raise exception 'Indicá qué productos se devuelven.' using errcode = 'check_violation';
  end if;
  for r in
    select k.value, q.e ->> 'codigo' as codigo, (q.e ->> 'cantidad')::numeric as queda
      from jsonb_each(p_cantidades) k
      left join lateral (select x as e from jsonb_array_elements(p_quedan) x where x ->> 'producto_id' = k.key) q on true
  loop
    if r.codigo is null then
      raise exception 'Hay un producto que no está en la factura.' using errcode = 'check_violation';
    elsif jsonb_typeof(r.value) <> 'number' or (r.value #>> '{}')::numeric <= 0 then
      raise exception 'La cantidad de % no es válida.', r.codigo using errcode = 'check_violation';
    elsif (r.value #>> '{}')::numeric > r.queda then
      raise exception 'De % quedan % por devolver en esta factura.', r.codigo, trim_scale(r.queda)
        using errcode = 'check_violation';
    end if;
  end loop;
end;
$$;
revoke execute on function comercial.fn_validar_devolucion(jsonb, jsonb) from public, anon, authenticated;

-- RN-51 y RN-52: lo que salió de un lote hoy bloqueado no vuelve a quedar para la venta.
create function comercial.fn_validar_reingreso(p_cantidades jsonb, p_pedido_id uuid, p_factura_x_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_codigo text;
begin
  select p.codigo_interno into v_codigo
    from comercial.movimientos_pt m
    join gmp.productos p on p.id = m.producto_id
   where p_cantidades ? m.producto_id::text and m.cantidad < 0 and m.orden_id is not null
     and ((m.documento_tipo = 'PEDIDO' and m.documento_id = p_pedido_id)
          or (m.documento_tipo = 'FACTURA_X' and m.documento_id in (
                select x.id from comercial.facturas_x x
                 where x.anulada_en is null and (x.id = p_factura_x_id or x.pedido_id = p_pedido_id))))
     and not gmp.lote_despachable(m.orden_id)
   limit 1;
  if found then
    raise exception 'De % salió un lote que hoy está bloqueado: no puede volver al stock para la venta. Hacé la nota como mercadería fallada y avisá a Dirección Técnica.', v_codigo
      using errcode = 'check_violation';
  end if;
end;
$$;
revoke execute on function comercial.fn_validar_reingreso(jsonb, uuid, uuid) from public, anon, authenticated;

create function comercial.preparar_nota(p_factura_id uuid, p_nota jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_f        comercial.facturas%rowtype;
  v_comp     text := p_nota ->> 'comprobante';
  v_concepto text := p_nota ->> 'concepto';
  v_motivo   text := btrim(coalesce(p_nota ->> 'motivo', ''));
  v_importe  numeric := (p_nota ->> 'importe')::numeric;
  v_dep      uuid;
  v_devuelve boolean := v_concepto in ('DEVOLUCION_UTIL', 'DEVOLUCION_FALLADA');
  v_queda    numeric;
  v_neto     numeric(16,2);
  v_iva      numeric(16,2);
  v_alic     jsonb;
  v_renglones jsonb;
  v_tasa     numeric;
  v_nota     uuid;
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS') then
    raise exception 'Emitir notas de crédito y de débito es de Administración, Gerencia, Gerencia de Producción o Ventas.'
      using errcode = 'insufficient_privilege';
  end if;
  if v_concepto = 'ANULACION' or not comercial.concepto_de_nota_valido(v_comp, v_concepto) then
    raise exception 'Elegí qué nota es y por qué se hace.' using errcode = 'check_violation';
  end if;
  if v_motivo = '' then
    raise exception 'Escribí el detalle de la nota.' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('nota_credito|' || p_factura_id::text, 0));
  select * into v_f from comercial.facturas where id = p_factura_id;
  if not found then
    raise exception 'La factura no existe.' using errcode = 'check_violation';
  end if;
  if v_f.estado <> 'AUTORIZADA' then
    raise exception 'La nota va sobre una factura autorizada (esta está %).', v_f.estado using errcode = 'check_violation';
  end if;
  if v_f.comprobante = 'NOTA_CREDITO' or (v_f.comprobante = 'NOTA_DEBITO' and v_concepto <> 'AJUSTE_PRECIO') then
    raise exception 'Sobre una nota de débito solo se hace una nota de crédito por importe; sobre una de crédito, ninguna.'
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from comercial.facturas where factura_asociada_id = v_f.id and estado = 'PENDIENTE') then
    raise exception 'Ya hay una nota en curso para esa factura: primero reintentala.' using errcode = 'unique_violation';
  end if;
  if exists (select 1 from comercial.facturas
              where factura_asociada_id = v_f.id and estado = 'AUTORIZADA' and concepto = 'ANULACION') then
    raise exception 'Esa factura está anulada.' using errcode = 'check_violation';
  end if;

  if v_devuelve then
    perform comercial.fn_validar_devolucion(p_nota -> 'cantidades',
      (select jsonb_agg(to_jsonb(q)) from comercial.renglones_por_devolver(v_f.id) q));
    if v_concepto = 'DEVOLUCION_UTIL' then
      select id into v_dep from gmp.depositos where id = (p_nota ->> 'deposito_id')::uuid and activo;
      if v_dep is null then
        raise exception 'Elegí a qué depósito vuelve la mercadería.' using errcode = 'check_violation';
      end if;
      -- Si nunca salió del stock, devolverla sumaría unidades que no existen.
      if comercial.fn_electronica_debe_stock(v_f.pedido_id)
         and exists (select 1 from comercial.pedidos p where p.id = v_f.pedido_id and p.es_venta) then
        raise exception 'Esa factura todavía no bajó el stock: primero tocá «Descontar stock» en el pedido.'
          using errcode = 'check_violation';
      end if;
      -- Un pedido que no es de venta no baja stock al facturarse: solo vuelve lo que se despachó.
      if exists (select 1 from comercial.pedidos p where p.id = v_f.pedido_id and not p.es_venta)
         and exists (select 1 from jsonb_each_text(p_nota -> 'cantidades') k
                      where k.value::numeric > coalesce((
                              select -sum(m.cantidad) from comercial.movimientos_pt m
                               where m.producto_id = k.key::uuid
                                 and ((m.documento_tipo = 'PEDIDO' and m.documento_id = v_f.pedido_id)
                                      or (m.documento_tipo = 'NOTA_CREDITO' and m.documento_id in (
                                            select n.id from comercial.facturas n where n.factura_asociada_id = v_f.id)))), 0)) then
        raise exception 'Esa mercadería no salió del stock con este pedido: no puede volver. Hacé la nota como mercadería fallada.'
          using errcode = 'check_violation';
      end if;
      perform comercial.fn_validar_reingreso(p_nota -> 'cantidades', v_f.pedido_id, null);
    end if;
    -- Neto e IVA sobre el total con IVA de cada alícuota, como la factura; el
    -- centavo del redondeo, al renglón más grande.
    with devueltos as (
      select r.*, k.cant, round(k.cant * r.precio_iva, 2) as sub,
             case when v_f.tipo = 'C' then 1 else 1 + r.alicuota_iva / 100 end as divisor
        from comercial.factura_renglones r
        cross join lateral (select (p_nota -> 'cantidades' ->> r.producto_id::text)::numeric as cant) k
       where r.factura_id = v_f.id and k.cant > 0
    ), n as (
      select d.*, round(sub / divisor, 2) as neto_r,
             round(sum(sub) over (partition by alicuota_iva) / divisor, 2) as neto_alic,
             sum(round(sub / divisor, 2)) over (partition by alicuota_iva) as suma_netos,
             row_number() over (partition by alicuota_iva order by sub desc, producto_id) as pos
        from devueltos d
    ), c as (
      select n.*, neto_r + case when pos = 1 then neto_alic - suma_netos else 0 end as neto from n
    ), a as (
      select alicuota_iva, sum(sub) as total, sum(neto) as neto from c group by alicuota_iva
    )
    select (select sum(total) from a), (select sum(neto) from a),
           case when v_f.tipo = 'C' then '[]'::jsonb else
             (select jsonb_agg(jsonb_build_object('Id', comercial.alicuota_iva_arca(alicuota_iva), 'BaseImp', neto,
                                                  'Importe', total - neto, 'alicuota', alicuota_iva) order by alicuota_iva)
                from a) end,
           (select jsonb_agg(jsonb_build_object('producto_id', producto_id, 'codigo', codigo, 'descripcion', descripcion,
                      'cantidad', cant, 'precio_unitario', precio_unitario, 'alicuota_iva', alicuota_iva,
                      'precio_lista_iva', precio_lista_iva, 'bonificacion_pct', bonificacion_pct,
                      'precio_iva', precio_iva, 'subtotal_iva', sub, 'importe_neto', neto)) from c)
      into v_importe, v_neto, v_alic, v_renglones;
  else
    if v_importe is null or v_importe <= 0 or v_importe <> round(v_importe, 2) then
      raise exception 'Poné el importe de la nota, con IVA incluido.' using errcode = 'check_violation';
    end if;
    -- El accesorio (interés, gasto, flete) sigue el IVA de la factura (Ley de IVA, art. 10).
    if v_f.tipo = 'C' then
      v_neto := v_importe;
      v_alic := '[]'::jsonb;
    elsif jsonb_array_length(v_f.alicuotas) <> 1 then
      raise exception 'La factura tiene más de una alícuota de IVA: no se puede hacer una nota por importe.'
        using errcode = 'check_violation';
    else
      v_tasa := (v_f.alicuotas -> 0 ->> 'alicuota')::numeric;
      v_neto := round(v_importe / (1 + v_tasa / 100), 2);
      v_alic := jsonb_build_array((v_f.alicuotas -> 0)
                  || jsonb_build_object('BaseImp', v_neto, 'Importe', v_importe - v_neto));
    end if;
  end if;
  v_iva := v_importe - v_neto;

  if v_comp = 'NOTA_CREDITO' then
    select v_f.importe_total - coalesce(sum(importe_total), 0) into v_queda
      from comercial.facturas
     where factura_asociada_id = v_f.id and estado = 'AUTORIZADA' and comprobante = 'NOTA_CREDITO';
    -- Devolver de a una puede pasarse por centavos de redondeo.
    if v_importe > v_queda + v_devuelve::integer * 0.05 then
      raise exception 'La nota de crédito es de % y de la factura quedan %.', v_importe, v_queda
        using errcode = 'check_violation';
    end if;
  end if;

  insert into comercial.facturas (
    pedido_id, cliente_id, ambiente, cuit_emisor, tipo, codigo_arca, punto_venta, canal,
    receptor_doc_tipo, receptor_doc_numero, receptor_condicion_iva,
    importe_neto, importe_iva, importe_total, alicuotas,
    comprobante, factura_asociada_id, motivo, concepto, deposito_devolucion_id
  ) values (
    v_f.pedido_id, v_f.cliente_id, v_f.ambiente, v_f.cuit_emisor, v_f.tipo,
    comercial.codigo_comprobante_arca(v_f.tipo, v_comp), v_f.punto_venta, v_f.canal,
    v_f.receptor_doc_tipo, v_f.receptor_doc_numero, v_f.receptor_condicion_iva,
    v_neto, v_iva, v_importe, v_alic,
    v_comp, v_f.id, v_motivo, v_concepto, v_dep
  ) returning id into v_nota;
  insert into comercial.factura_renglones (factura_id, producto_id, codigo, descripcion, cantidad, precio_unitario,
                                           alicuota_iva, precio_lista_iva, bonificacion_pct, precio_iva, subtotal_iva, importe_neto)
  select v_nota, r.producto_id, r.codigo, r.descripcion, r.cantidad, r.precio_unitario, r.alicuota_iva,
         r.precio_lista_iva, r.bonificacion_pct, r.precio_iva, r.subtotal_iva, r.importe_neto
    from jsonb_to_recordset(coalesce(v_renglones, '[]'::jsonb)) as r(
      producto_id uuid, codigo text, descripcion text, cantidad numeric, precio_unitario numeric, alicuota_iva numeric,
      precio_lista_iva numeric, bonificacion_pct numeric, precio_iva numeric, subtotal_iva numeric, importe_neto numeric);
  return comercial.fn_factura_para_arca(v_nota);
end;
$$;
comment on function comercial.preparar_nota(uuid, jsonb) is
  'Nota de crédito por una parte, o de débito, sobre una factura electrónica de la app. p_nota: comprobante, concepto, motivo y '
  '{cantidades, deposito_id} o importe con IVA. Queda PENDIENTE; la emite la Edge Function emitir-factura.';
revoke execute on function comercial.preparar_nota(uuid, jsonb) from public, anon;
grant execute on function comercial.preparar_nota(uuid, jsonb) to authenticated;

create function comercial.fn_ingresar_devolucion(p_nota_id uuid)
returns void
language sql
set search_path = ''
as $$
  insert into comercial.movimientos_pt (producto_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id)
  select r.producto_id, f.deposito_devolucion_id, 'ENTRADA_DEVOLUCION', r.cantidad,
         format('Nota de crédito %s %s-%s: la mercadería volvió', f.tipo, lpad(f.punto_venta::text, 5, '0'),
                lpad(f.numero::text, 8, '0')), 'NOTA_CREDITO', f.id
    from comercial.facturas f
    join comercial.factura_renglones r on r.factura_id = f.id
   where f.id = p_nota_id and f.concepto = 'DEVOLUCION_UTIL' and f.estado = 'AUTORIZADA'
     and not exists (select 1 from comercial.movimientos_pt m
                      where m.documento_tipo = 'NOTA_CREDITO' and m.documento_id = f.id)
   order by r.producto_id;
$$;
revoke execute on function comercial.fn_ingresar_devolucion(uuid) from public, anon, authenticated;

-- Si el stock no entró al autorizarse (un candado, por ejemplo), entra acá. La
-- pantalla la llama después de cada nota: no queda ninguna colgada.
create function comercial.ingresar_devoluciones_pendientes()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS') then
    raise exception 'Es de Administración, Gerencia, Gerencia de Producción o Ventas.' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('devoluciones_pendientes', 0));
  perform comercial.fn_ingresar_devolucion(f.id)
     from comercial.facturas f where f.concepto = 'DEVOLUCION_UTIL' and f.estado = 'AUTORIZADA' and f.ambiente = 'PRODUCCION';
end;
$$;
comment on function comercial.ingresar_devoluciones_pendientes() is
  'Ingresa al stock las notas de crédito por mercadería útil ya autorizadas que no hubieran movido stock. Repetirla no duplica.';
revoke execute on function comercial.ingresar_devoluciones_pendientes() from public, anon;
grant execute on function comercial.ingresar_devoluciones_pendientes() to authenticated;

-- El stock se mueve cuando ARCA autoriza, no antes.
create or replace function comercial.fn_factura_autorizada_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_x uuid;
begin
  begin
    -- Esperar un candado hasta el límite de la consulta haría perder el CAE.
    perform set_config('lock_timeout', '3s', true);
    if new.comprobante = 'FACTURA' then
      perform 1 from comercial.pedidos p where p.id = new.pedido_id and p.es_venta for update;
      if found and not exists (select 1 from comercial.facturas_x x
                                where x.pedido_id = new.pedido_id and x.anulada_en is null and x.comprobante = 'FACTURA') then
        perform comercial.descontar_stock_factura(new.id);
      end if;
    elsif new.concepto = 'ANULACION' then
      select e.factura_x_id into v_x
        from comercial.facturas_x_emitidas e
        join comercial.facturas_x x on x.id = e.factura_x_id and x.anulada_en is null
       where e.factura_id = new.factura_asociada_id;
      if v_x is not null then
        perform comercial.anular_factura_venta(v_x, 'Nota de crédito: ' || coalesce(new.motivo, 'sin motivo'));
      end if;
    elsif new.concepto = 'DEVOLUCION_UTIL' then
      perform comercial.fn_ingresar_devolucion(new.id);
    end if;
    -- El control de saldo es diferido: acá, para que falle dentro de este bloque
    -- y no al confirmar, cuando ya se llevaría puesto el CAE.
    set constraints comercial.trg_stock_pt_no_negativo immediate;
    set constraints comercial.trg_stock_pt_no_negativo deferred;
  exception when others then
    raise warning 'La factura % quedó autorizada, pero su stock no se movió: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

-- ===========================================================================
-- 3. Notas sobre una factura X
-- ===========================================================================

create function comercial.cliente_por_nombre(p_nombre text)
returns uuid
language sql
stable
set search_path = ''
as $$
  select case when count(*) = 1 then (array_agg(c.id))[1] end
    from comercial.clientes c
   where upper(btrim(regexp_replace(c.razon_social, '\s+', ' ', 'g'))) = upper(btrim(regexp_replace(p_nombre, '\s+', ' ', 'g')));
$$;
comment on function comercial.cliente_por_nombre(text) is
  'El cliente del padrón con ese nombre. Con ninguno o más de uno no adivina: nulo.';

alter table comercial.facturas_x
  add column cliente_id uuid references comercial.clientes(id),
  add column factura_x_asociada_id uuid references comercial.facturas_x(id),
  add column concepto text,
  add column motivo text,
  drop constraint facturas_x_comprobante_check,
  add constraint facturas_x_comprobante_check check (comprobante in ('FACTURA', 'NOTA_CREDITO', 'NOTA_DEBITO')),
  drop constraint facturas_x_mayorista_con_pedido,
  add constraint facturas_x_mayorista_con_pedido
    check (comprobante <> 'FACTURA' or pedido_id is null or canal = 'MAYORISTA'),
  -- La que se carga de un PDF no dice sobre qué factura es: sin concepto ni asociada.
  add constraint facturas_x_nota check (
    (factura_x_asociada_id is null and concepto is null and motivo is null)
    or (factura_x_asociada_id is not null and concepto <> 'ANULACION'
        and comercial.concepto_de_nota_valido(comprobante, concepto) and length(btrim(coalesce(motivo, ''))) > 0)
  );
comment on column comercial.facturas_x.cliente_id is 'El cliente del padrón, si se pudo saber al cargarla.';
comment on column comercial.facturas_x.concepto is 'Por qué es la nota que emitió la app; como en comercial.facturas.';
create index facturas_x_cliente_idx on comercial.facturas_x (cliente_id) where cliente_id is not null;
create index facturas_x_asociada_idx on comercial.facturas_x (factura_x_asociada_id) where factura_x_asociada_id is not null;

create function comercial.fn_factura_x_cliente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.cliente_id := coalesce(new.cliente_id,
                             (select p.cliente_id from comercial.pedidos p where p.id = new.pedido_id),
                             comercial.cliente_por_nombre(new.cliente));
  return new;
end;
$$;
revoke execute on function comercial.fn_factura_x_cliente() from public, anon, authenticated;
create trigger trg_facturas_x_cliente before insert on comercial.facturas_x
  for each row execute function comercial.fn_factura_x_cliente();

-- Facturas y notas llevan numeraciones distintas: el control de repetidas mira
-- también qué comprobante es (lo anticipaba 20261211140000).
drop index comercial.facturas_x_comprobante_normalizado_key;
create unique index facturas_x_comprobante_normalizado_key
  on comercial.facturas_x (emisor_cuit, tipo, comprobante, numero_normalizado) where anulada_en is null;

drop function comercial.factura_vigente_igual(text, text, text, text);
create function comercial.factura_vigente_igual(
  p_pdf_sha256 text, p_tipo text, p_emisor_cuit text, p_numero text, p_comprobante text default 'FACTURA'
)
returns uuid
language sql
stable
set search_path = ''
as $$
  select f.id
    from comercial.facturas_x f
   where f.anulada_en is null
     and ((p_pdf_sha256 is not null and f.pdf_sha256 = p_pdf_sha256)
          or (f.tipo = upper(coalesce(nullif(btrim(p_tipo), ''), 'X'))
              and f.comprobante = p_comprobante
              and f.numero_normalizado = comercial.numero_comprobante_normalizado(p_numero)
              and (f.emisor_cuit = coalesce(btrim(p_emisor_cuit), '')
                   or f.emisor_cuit = ''
                   or coalesce(btrim(p_emisor_cuit), '') = '')))
   order by f.cargada_en
   limit 1;
$$;

drop function comercial.factura_ya_cargada(text, text, text, text);
create function comercial.factura_ya_cargada(
  p_pdf_sha256 text, p_tipo text, p_emisor_cuit text, p_numero text, p_comprobante text default 'FACTURA'
)
returns table (tipo text, numero text, cargada_en timestamptz, cargada_por text, pdf_igual boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select f.tipo, f.numero, f.cargada_en, u.nombre_completo, f.pdf_sha256 = p_pdf_sha256
    from comercial.facturas_x f
    left join core.usuarios u on u.id = f.cargada_por
   where core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION', 'GERENCIA')
     and f.id = comercial.factura_vigente_igual(p_pdf_sha256, p_tipo, p_emisor_cuit, p_numero, p_comprobante);
$$;
comment on function comercial.factura_ya_cargada(text, text, text, text, text) is
  'Si ese comprobante (o ese PDF) ya está cargado y vigente: cuál es, quién lo cargó y cuándo.';
revoke execute on function comercial.factura_vigente_igual(text, text, text, text, text),
                           comercial.factura_ya_cargada(text, text, text, text, text) from public, anon;
grant execute on function comercial.factura_vigente_igual(text, text, text, text, text),
                          comercial.factura_ya_cargada(text, text, text, text, text) to authenticated;

drop function comercial.renglones_factura_cargada(text, text, text, text);
create function comercial.renglones_factura_cargada(
  p_pdf_sha256 text, p_tipo text, p_emisor_cuit text, p_numero text, p_comprobante text default 'FACTURA')
returns table (codigo text, descripcion text, cantidad numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select upper(btrim(r.codigo)), min(r.descripcion), sum(r.cantidad)
    from comercial.facturas_x_renglones r
   where core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION')
     and r.factura_id = comercial.factura_vigente_igual(p_pdf_sha256, p_tipo, p_emisor_cuit, p_numero, p_comprobante)
   group by upper(btrim(r.codigo));
$$;
comment on function comercial.renglones_factura_cargada(text, text, text, text, text) is
  'Renglones por código del comprobante vigente igual al que se está por cargar (mismo criterio que factura_ya_cargada).';
revoke execute on function comercial.renglones_factura_cargada(text, text, text, text, text) from public, anon;
grant execute on function comercial.renglones_factura_cargada(text, text, text, text, text) to authenticated;

do $$
declare
  v_def text := pg_get_functiondef('comercial.fn_factura_no_repetida()'::regprocedure);
  v_old constant text := 'factura_vigente_igual(new.pdf_sha256, new.tipo, new.emisor_cuit, new.numero)';
begin
  if position(v_old in v_def) = 0 then
    raise exception 'comercial.fn_factura_no_repetida no es la esperada.';
  end if;
  execute replace(v_def, v_old, 'factura_vigente_igual(new.pdf_sha256, new.tipo, new.emisor_cuit, new.numero, new.comprobante)');
end;
$$;

create table comercial.contadores_nota_x (
  comprobante text primary key check (comprobante in ('NOTA_CREDITO', 'NOTA_DEBITO')),
  ultimo      integer not null default 0 check (ultimo >= 0)
);
comment on table comercial.contadores_nota_x is
  'Último número de nota de crédito y de débito X emitida por la app, en el punto 101 (RN-55).';
insert into comercial.contadores_nota_x (comprobante) values ('NOTA_CREDITO'), ('NOTA_DEBITO');
alter table comercial.contadores_nota_x enable row level security;
alter table comercial.contadores_nota_x force  row level security;
grant select on comercial.contadores_nota_x to authenticated;
create policy contadores_nota_x_select_authenticated on comercial.contadores_nota_x
  for select to authenticated using (core.rol() is not null);
comment on policy contadores_nota_x_select_authenticated on comercial.contadores_nota_x is
  'RN-55: se lee; solo lo mueve comercial.emitir_nota_x.';
select core.adjuntar_auditoria('comercial.contadores_nota_x');

-- El punto 101 lo numera la app, también en las notas.
create or replace function comercial.fn_factura_x_punto_app()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if split_part(new.numero, '-', 2)::integer
     > (case when new.comprobante = 'FACTURA'
             then (select c.ultimo from comercial.contadores_factura_x c where c.punto_venta = 101)
             else (select c.ultimo from comercial.contadores_nota_x c where c.comprobante = new.comprobante) end) then
    raise exception 'El punto de venta 101 es de la app: esa factura X no se emitió.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
drop trigger trg_facturas_x_punto_app on comercial.facturas_x;
create trigger trg_facturas_x_punto_app before insert on comercial.facturas_x
  for each row when (new.tipo = 'X' and new.numero ~ '^0*101-[0-9]{1,8}$')
  execute function comercial.fn_factura_x_punto_app();

-- La X de un pedido que después se facturó por ARCA con las mismas cantidades:
-- es la misma venta. La que se emitió por el resto, después, no.
create function comercial.factura_x_reemplazada_por(p_id uuid)
returns uuid
language sql
stable
set search_path = ''
as $$
  select f.id
    from comercial.facturas_x x
    join comercial.facturas f on f.pedido_id = x.pedido_id
   where x.id = p_id and x.comprobante = 'FACTURA' and x.anulada_en is null
     and f.ambiente = 'PRODUCCION' and f.comprobante = 'FACTURA' and f.estado = 'AUTORIZADA'
     -- La primera X del pedido es la que bajó el stock por la de ARCA, aunque se
     -- haya cargado mientras ARCA contestaba.
     and (f.creado_en > x.cargada_en
          or not exists (select 1 from comercial.facturas_x o
                          where o.pedido_id = x.pedido_id and o.comprobante = 'FACTURA' and o.anulada_en is null
                            and o.id <> x.id and o.cargada_en <= x.cargada_en))
     and not exists (select 1 from comercial.facturas nc
                      where nc.factura_asociada_id = f.id and nc.estado = 'AUTORIZADA' and nc.concepto = 'ANULACION')
     and not exists (select 1 from comercial.facturas_x_emitidas e where e.factura_id = f.id)
   order by f.creado_en
   limit 1;
$$;
comment on function comercial.factura_x_reemplazada_por(uuid) is
  'La factura de ARCA hecha por la misma mercadería que esa X, si la hay: se debe una sola vez, por la de ARCA.';
revoke execute on function comercial.factura_x_reemplazada_por(uuid), comercial.cliente_por_nombre(text) from public, anon;
grant execute on function comercial.factura_x_reemplazada_por(uuid), comercial.cliente_por_nombre(text) to authenticated;

create function comercial.renglones_por_devolver_x(p_factura_x_id uuid)
returns table (producto_id uuid, codigo text, descripcion text, cantidad numeric, precio_iva numeric)
language sql
stable
set search_path = ''
as $$
  with vendido as (
    select r.producto_id, min(r.codigo) as codigo, min(r.descripcion) as descripcion, sum(r.cantidad) as cantidad,
           sum(coalesce(r.subtotal, r.cantidad * r.precio_unitario * (1 - coalesce(r.bonificacion_pct, 0) / 100))) as importe
      from comercial.facturas_x_renglones r
     where r.factura_id = p_factura_x_id and r.producto_id is not null
     group by r.producto_id
    having sum(r.cantidad) > 0
  ), ajuste as (
    -- Un descuento al pie: lo devuelto vale en la misma proporción.
    select least(1, f.total / nullif((select sum(importe) from vendido), 0)) as factor
      from comercial.facturas_x f where f.id = p_factura_x_id
  )
  select v.producto_id, v.codigo, v.descripcion,
         v.cantidad - coalesce((select sum(n.cantidad)
                                  from comercial.facturas_x_renglones n
                                  join comercial.facturas_x f on f.id = n.factura_id
                                 where f.factura_x_asociada_id = p_factura_x_id and f.anulada_en is null
                                   and n.producto_id = v.producto_id), 0),
         v.importe * coalesce(a.factor, 1) / v.cantidad
    from vendido v cross join ajuste a;
$$;
comment on function comercial.renglones_por_devolver_x(uuid) is
  'Por producto de una factura X: lo vendido menos lo ya devuelto con notas de crédito de la app, y su precio final.';
revoke execute on function comercial.renglones_por_devolver_x(uuid) from public, anon;
grant execute on function comercial.renglones_por_devolver_x(uuid) to authenticated;

create function comercial.emitir_nota_x(p_factura_x_id uuid, p_nota jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_f        comercial.facturas_x%rowtype;
  v_comp     text := p_nota ->> 'comprobante';
  v_concepto text := p_nota ->> 'concepto';
  v_motivo   text := btrim(coalesce(p_nota ->> 'motivo', ''));
  v_importe  numeric := (p_nota ->> 'importe')::numeric;
  v_devuelve boolean := v_concepto in ('DEVOLUCION_UTIL', 'DEVOLUCION_FALLADA');
  v_dep      uuid;
  v_queda    numeric;
  v_n        integer;
  v_numero   text;
  v_nota     uuid;
  v_c        comercial.clientes%rowtype;
begin
  if not core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION', 'GERENCIA') then
    raise exception 'Emitir una nota X es de Despacho, Ventas, Administración, Gerencia o Gerencia de Producción.'
      using errcode = 'insufficient_privilege';
  end if;
  if v_concepto = 'ANULACION' or not comercial.concepto_de_nota_valido(v_comp, v_concepto) then
    raise exception 'Elegí qué nota es y por qué se hace.' using errcode = 'check_violation';
  end if;
  if v_motivo = '' then
    raise exception 'Escribí el detalle de la nota.' using errcode = 'check_violation';
  end if;

  -- El candado del pedido, antes que la fila: el mismo orden que al facturar.
  select x.pedido_id into v_f.pedido_id from comercial.facturas_x x where x.id = p_factura_x_id;
  if v_f.pedido_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('factura|' || v_f.pedido_id::text, 0));
  end if;
  select * into v_f from comercial.facturas_x where id = p_factura_x_id for update;
  if not found or v_f.anulada_en is not null then
    raise exception 'La factura no existe o está anulada.' using errcode = 'check_violation';
  end if;
  if v_f.tipo in ('A', 'B', 'C') then
    raise exception 'La factura % es de ARCA: su nota también va por ARCA.', v_f.tipo using errcode = 'check_violation';
  end if;
  if v_f.comprobante = 'NOTA_CREDITO' or (v_f.comprobante = 'NOTA_DEBITO' and v_concepto <> 'AJUSTE_PRECIO') then
    raise exception 'Sobre una nota de débito solo se hace una nota de crédito por importe; sobre una de crédito, ninguna.'
      using errcode = 'check_violation';
  end if;
  if comercial.factura_x_reemplazada_por(v_f.id) is not null
     or exists (select 1 from comercial.facturas f
                 where f.pedido_id = v_f.pedido_id and f.ambiente = 'PRODUCCION' and f.comprobante = 'FACTURA'
                   and f.estado = 'PENDIENTE') then
    raise exception 'Esa venta ya tiene factura de ARCA, o la está pidiendo: hacé la nota sobre la de ARCA, desde el pedido.'
      using errcode = 'check_violation';
  end if;

  v_dep := v_f.deposito_id;
  if v_devuelve then
    perform comercial.fn_validar_devolucion(p_nota -> 'cantidades',
      (select jsonb_agg(to_jsonb(q)) from comercial.renglones_por_devolver_x(v_f.id) q));
    if v_concepto = 'DEVOLUCION_UTIL' then
      select id into v_dep from gmp.depositos where id = (p_nota ->> 'deposito_id')::uuid and activo;
      if v_dep is null then
        raise exception 'Elegí a qué depósito vuelve la mercadería.' using errcode = 'check_violation';
      end if;
      perform comercial.fn_validar_reingreso(p_nota -> 'cantidades', v_f.pedido_id, v_f.id);
    end if;
    select sum(round((p_nota -> 'cantidades' ->> q.producto_id::text)::numeric * q.precio_iva, 2)) into v_importe
      from comercial.renglones_por_devolver_x(v_f.id) q;
  end if;
  if v_importe is null or v_importe <= 0 or v_importe <> round(v_importe, 2) then
    raise exception 'Poné el importe de la nota.' using errcode = 'check_violation';
  end if;
  if v_comp = 'NOTA_CREDITO' then
    select coalesce(v_f.total, 0) - coalesce(sum(total), 0) into v_queda
      from comercial.facturas_x
     where factura_x_asociada_id = v_f.id and anulada_en is null and comprobante = 'NOTA_CREDITO';
    -- Devolver de a una puede pasarse por centavos de redondeo.
    if v_devuelve and v_importe - v_queda between 0 and 0.05 then
      v_importe := v_queda;
    end if;
    if v_importe > v_queda then
      raise exception 'La nota de crédito es de % y de la factura quedan %.', v_importe, v_queda
        using errcode = 'check_violation';
    end if;
  end if;

  select * into v_c from comercial.clientes where id = coalesce(v_f.cliente_id,
    (select p.cliente_id from comercial.pedidos p where p.id = v_f.pedido_id), comercial.cliente_por_nombre(v_f.cliente));

  -- RN-55: el número se toma con la fila bloqueada y en la misma transacción.
  select ultimo + 1 into v_n from comercial.contadores_nota_x where comprobante = v_comp for update;
  update comercial.contadores_nota_x set ultimo = v_n where comprobante = v_comp;
  v_numero := '00101-' || lpad(v_n::text, 8, '0');

  insert into comercial.facturas_x (numero, fecha, pedido_id, deposito_id, cliente, cliente_id, total, tipo, emisor_cuit,
                                    canal, comprobante, factura_x_asociada_id, concepto, motivo)
  values (v_numero, comercial.hoy(), null, v_dep, v_f.cliente, v_c.id, v_importe, 'X', '',
          v_f.canal, v_comp, v_f.id, v_concepto, v_motivo)
  returning id into v_nota;

  if v_devuelve then
    insert into comercial.facturas_x_renglones
      (factura_id, orden, codigo, producto_id, descripcion, cantidad, precio_unitario, bonificacion_pct, subtotal)
    select v_nota, row_number() over (order by q.codigo), q.codigo, q.producto_id, q.descripcion, k.cant,
           round(q.precio_iva, 2), 0, round(k.cant * q.precio_iva, 2)
      from comercial.renglones_por_devolver_x(v_f.id) q
      cross join lateral (select (p_nota -> 'cantidades' ->> q.producto_id::text)::numeric as cant) k
     where k.cant > 0;
    if v_concepto = 'DEVOLUCION_UTIL' then
      insert into comercial.movimientos_pt (producto_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id)
      select r.producto_id, v_dep, 'ENTRADA_DEVOLUCION', r.cantidad,
             format('Nota de crédito X %s — %s: la mercadería volvió', v_numero, coalesce(v_f.cliente, 'sin cliente')),
             'FACTURA_X', v_nota
        from comercial.facturas_x_renglones r where r.factura_id = v_nota order by r.producto_id;
    end if;
  end if;

  insert into comercial.facturas_x_emitidas (factura_x_id, receptor_datos)
  values (v_nota, coalesce(
    (select e.receptor_datos from comercial.facturas_x_emitidas e where e.factura_x_id = v_f.id),
    jsonb_strip_nulls(jsonb_build_object(
      'razon_social', coalesce(v_c.razon_social, v_f.cliente), 'condicion_iva', v_c.condicion_iva,
      'tipo_documento', v_c.tipo_documento, 'numero_documento', v_c.numero_documento,
      'domicilio', v_c.domicilio, 'localidad', v_c.localidad, 'provincia', v_c.provincia))));
  return jsonb_build_object('factura_id', v_nota, 'numero', v_numero, 'total', v_importe, 'comprobante', v_comp);
end;
$$;
comment on function comercial.emitir_nota_x(uuid, jsonb) is
  'Nota de crédito o de débito X sobre una factura X vigente, emitida o cargada. Mismos datos que preparar_nota. No va a ARCA. '
  'Se anula con anular_factura_venta.';
revoke execute on function comercial.emitir_nota_x(uuid, jsonb) from public, anon;
grant execute on function comercial.emitir_nota_x(uuid, jsonb) to authenticated;

-- Con notas vigentes encima, la factura no se anula: el stock volvería dos veces.
create or replace function comercial.fn_factura_arca_no_se_anula_suelta()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from comercial.facturas_x_emitidas e
              where e.factura_x_id = new.id and e.factura_id is not null
                and not exists (select 1 from comercial.facturas nc
                                 where nc.concepto = 'ANULACION' and nc.factura_asociada_id = e.factura_id
                                   and nc.estado = 'AUTORIZADA')) then
    raise exception 'La factura % % está autorizada por ARCA: se anula con nota de crédito, desde el pedido.', new.tipo, new.numero
      using errcode = 'restrict_violation';
  end if;
  if new.comprobante = 'FACTURA'
     and exists (select 1 from comercial.facturas n join comercial.facturas f on f.id = n.factura_asociada_id
                  where f.pedido_id = new.pedido_id and n.concepto = 'DEVOLUCION_UTIL'
                    and n.estado in ('PENDIENTE', 'AUTORIZADA')) then
    raise exception 'La factura de ARCA de este pedido ya devolvió mercadería al stock: anular la % % la devolvería otra vez.', new.tipo, new.numero
      using errcode = 'restrict_violation';
  end if;
  if exists (select 1 from comercial.facturas_x n where n.factura_x_asociada_id = new.id and n.anulada_en is null) then
    raise exception 'La factura % % tiene notas de crédito o de débito: anulá primero esas.', new.tipo, new.numero
      using errcode = 'restrict_violation';
  end if;
  return new;
end;
$$;

-- ===========================================================================
-- 4. Cuenta corriente: A/B y X por separado, con saldo inicial
-- ===========================================================================

create table comercial.saldos_iniciales (
  id               uuid primary key default gen_random_uuid(),
  cliente_id       uuid references comercial.clientes(id),
  proveedor_id     uuid references gmp.proveedores(id),
  deuda            text not null check (deuda in ('AB', 'X')),
  emisor_cuit      text check (emisor_cuit ~ '^[0-9]{11}$'),
  fecha            date not null default comercial.hoy(),
  importe          numeric(16,2) not null,
  observacion      text,
  registrado_por   uuid not null references core.usuarios(id) default core.usuario_actual(),
  registrado_en    timestamptz not null default now(),
  anulado_en       timestamptz,
  anulado_por      uuid references core.usuarios(id),
  motivo_anulacion text,
  constraint saldos_iniciales_de_quien check (num_nonnulls(cliente_id, proveedor_id) = 1),
  constraint saldos_iniciales_x_sin_empresa check (deuda = 'AB' or emisor_cuit is null),
  constraint saldos_iniciales_anulacion check (
    (anulado_en is null and anulado_por is null and motivo_anulacion is null)
    or (anulado_en is not null and anulado_por is not null and length(btrim(coalesce(motivo_anulacion, ''))) > 0)
  )
);
comment on table comercial.saldos_iniciales is
  'Lo que un cliente nos debía, o le debíamos a un proveedor, al empezar el día «fecha»: por empresa en A/B, y en X. '
  'Reemplaza a todo lo anterior: desde ese día suman los comprobantes y los pagos. Negativo: saldo a favor del otro lado. '
  'No se edita: se anula y se carga otro.';
create unique index saldos_iniciales_vigente_idx
  on comercial.saldos_iniciales (coalesce(cliente_id, proveedor_id), deuda, coalesce(emisor_cuit, '')) where anulado_en is null;
create index saldos_iniciales_cliente_idx on comercial.saldos_iniciales (cliente_id) where cliente_id is not null;
create index saldos_iniciales_proveedor_idx on comercial.saldos_iniciales (proveedor_id) where proveedor_id is not null;
create index saldos_iniciales_registrado_por_idx on comercial.saldos_iniciales (registrado_por);
create index saldos_iniciales_anulado_por_idx on comercial.saldos_iniciales (anulado_por) where anulado_por is not null;
alter table comercial.saldos_iniciales enable row level security;
alter table comercial.saldos_iniciales force  row level security;
grant select, insert, update on comercial.saldos_iniciales to authenticated;
create policy saldos_iniciales_select_administracion on comercial.saldos_iniciales
  for select to authenticated
  using (core.es_rol('ADMINISTRACION', 'GERENCIA') or (cliente_id is not null and core.es_rol('VENTAS', 'ADMINISTRADOR_SISTEMA')));
create policy saldos_iniciales_insert_administracion on comercial.saldos_iniciales
  for insert to authenticated
  with check (core.es_rol('ADMINISTRACION', 'GERENCIA') and registrado_por = core.usuario_actual());
create policy saldos_iniciales_update_administracion on comercial.saldos_iniciales
  for update to authenticated using (core.es_rol('ADMINISTRACION', 'GERENCIA'))
  with check (core.es_rol('ADMINISTRACION', 'GERENCIA'));
comment on policy saldos_iniciales_select_administracion on comercial.saldos_iniciales is
  'Los mismos que ven los cobros (D-clientes-cc-1) y, los de proveedores, los que ven sus pagos.';
comment on policy saldos_iniciales_insert_administracion on comercial.saldos_iniciales is
  'D-notas-y-saldos-1: el saldo de arranque lo cargan Administración y Gerencia.';
comment on policy saldos_iniciales_update_administracion on comercial.saldos_iniciales is
  'Solo para anularlo: fn_saldo_inicial rechaza cualquier otro cambio.';
select core.adjuntar_auditoria('comercial.saldos_iniciales');

create function comercial.fn_saldo_inicial()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.fecha > comercial.hoy() then
      raise exception 'La fecha del saldo no puede ser futura.' using errcode = 'check_violation';
    end if;
    return new;
  end if;
  if old.anulado_en is not null
     or (to_jsonb(new) - array['anulado_en', 'anulado_por', 'motivo_anulacion'])
        is distinct from (to_jsonb(old) - array['anulado_en', 'anulado_por', 'motivo_anulacion']) then
    raise exception 'Un saldo inicial no se edita: se carga el correcto y el anterior queda anulado.'
      using errcode = 'restrict_violation';
  end if;
  new.anulado_por := core.usuario_actual();
  return new;
end;
$$;
revoke execute on function comercial.fn_saldo_inicial() from public, anon, authenticated;
create trigger trg_saldo_inicial before insert or update on comercial.saldos_iniciales
  for each row execute function comercial.fn_saldo_inicial();

create function comercial.cargar_saldo_inicial(
  p_saldos jsonb, p_cliente_id uuid default null, p_proveedor_id uuid default null,
  p_fecha date default null, p_observacion text default null
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA') then
    raise exception 'El saldo inicial lo cargan Administración y Gerencia.' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(coalesce(p_saldos, 'null'::jsonb)) <> 'array' or p_saldos = '[]'::jsonb then
    raise exception 'Falta el saldo.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('saldo_inicial|' || coalesce(p_cliente_id, p_proveedor_id)::text, 0));
  update comercial.saldos_iniciales
     set anulado_en = now(), anulado_por = core.usuario_actual(), motivo_anulacion = 'Reemplazado por otro saldo inicial'
   where (cliente_id = p_cliente_id or proveedor_id = p_proveedor_id) and anulado_en is null;
  insert into comercial.saldos_iniciales (cliente_id, proveedor_id, deuda, emisor_cuit, importe, fecha, observacion)
  select p_cliente_id, p_proveedor_id, e ->> 'deuda', nullif(e ->> 'emisor_cuit', ''), (e ->> 'importe')::numeric,
         coalesce(p_fecha, comercial.hoy()), nullif(btrim(p_observacion), '')
    from jsonb_array_elements(p_saldos) e;
end;
$$;
comment on function comercial.cargar_saldo_inicial(jsonb, uuid, uuid, date, text) is
  'El saldo entero de un cliente o de un proveedor al empezar ese día: [{deuda: AB|X, emisor_cuit, importe}]. Reemplaza al '
  'que tuviera, que queda anulado.';
revoke execute on function comercial.cargar_saldo_inicial(jsonb, uuid, uuid, date, text) from public, anon;
grant execute on function comercial.cargar_saldo_inicial(jsonb, uuid, uuid, date, text) to authenticated;

-- Desde cuándo cuentan los movimientos de cada uno.
create view comercial.v_arranque_cuenta
with (security_invoker = true) as
select cliente_id, proveedor_id, max(fecha) as fecha
  from comercial.saldos_iniciales where anulado_en is null group by cliente_id, proveedor_id;
comment on view comercial.v_arranque_cuenta is 'Fecha del saldo inicial vigente de cada cliente y proveedor.';
grant select on comercial.v_arranque_cuenta to authenticated;

-- Qué deuda paga cada cobro.
alter table comercial.cobros_cliente
  add column deuda text not null default 'AB' check (deuda in ('AB', 'X'));
comment on column comercial.cobros_cliente.deuda is
  'AB: facturas de ARCA, se imputa a cada una. X: facturas X, a cuenta, sin imputar.';

do $$
declare
  v_def text := pg_get_functiondef('comercial.fn_validar_imputacion_cobro()'::regprocedure);
  v_old constant text := $r$  if v_fac.comprobante = 'NOTA_CREDITO' then$r$;
begin
  if position(v_old in v_def) = 0 then
    raise exception 'comercial.fn_validar_imputacion_cobro no es la esperada.';
  end if;
  execute replace(v_def, v_old, $r$  if v_cobro.deuda <> 'AB' then
    raise exception 'Un cobro de la cuenta X no se imputa a facturas de ARCA.' using errcode = 'check_violation';
  end if;
$r$ || v_old);
end;
$$;

drop function comercial.registrar_cobro_cliente(uuid, uuid, numeric, comercial.medio_pago_enum, jsonb, date, text, text);
create function comercial.registrar_cobro_cliente(
  p_cliente_id   uuid,
  p_cuenta_id    uuid,
  p_importe      numeric,
  p_medio        comercial.medio_pago_enum,
  p_imputaciones jsonb default '[]'::jsonb,
  p_fecha        date default null,
  p_referencia   text default null,
  p_observacion  text default null,
  p_deuda        text default 'AB'
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_cobro uuid;
  e       record;
begin
  insert into comercial.cobros_cliente (cliente_id, fecha, cuenta_id, medio, importe, referencia, observacion, deuda)
  values (p_cliente_id, coalesce(p_fecha, comercial.hoy()),
          p_cuenta_id, p_medio, p_importe, nullif(btrim(p_referencia), ''), nullif(btrim(p_observacion), ''), p_deuda)
  returning id into v_cobro;
  for e in
    select (x ->> 'factura_id')::uuid as factura_id, (x ->> 'importe')::numeric as importe
      from jsonb_array_elements(coalesce(p_imputaciones, '[]'::jsonb)) x
  loop
    continue when coalesce(e.importe, 0) = 0;
    insert into comercial.imputaciones_cobro (cobro_id, factura_id, importe) values (v_cobro, e.factura_id, e.importe);
  end loop;
  return v_cobro;
end;
$$;
revoke execute on function comercial.registrar_cobro_cliente(uuid, uuid, numeric, comercial.medio_pago_enum, jsonb, date, text, text, text) from public, anon;
grant execute on function comercial.registrar_cobro_cliente(uuid, uuid, numeric, comercial.medio_pago_enum, jsonb, date, text, text, text) to authenticated;

-- Las que se cargan o emiten fuera de comercial.facturas: X, J y las A/B/C de
-- Holistor cargadas en PDF. La baja de stock de una electrónica no es otra deuda.
create view comercial.v_facturas_x_cuenta
with (security_invoker = true) as
select x.id as factura_x_id, x.tipo, x.numero, x.fecha, x.cargada_en, x.comprobante, x.cliente, x.canal,
       coalesce(x.total, 0) as total, c.cliente_id,
       case when x.tipo in ('A', 'B', 'C') then 'AB' else 'X' end as deuda,
       nullif(regexp_replace(x.emisor_cuit, '\D', '', 'g'), '') as emisor_cuit
  from comercial.facturas_x x
  left join comercial.pedidos p on p.id = x.pedido_id
  cross join lateral (select coalesce(x.cliente_id, p.cliente_id, comercial.cliente_por_nombre(x.cliente)) as cliente_id) c
  left join comercial.v_arranque_cuenta s on s.cliente_id = c.cliente_id
 where x.anulada_en is null
   -- Sin saldo inicial, arranca con esta migración: no se sabe qué quedó
   -- impago de lo anterior, porque los cobros no se cargaban.
   and x.fecha >= coalesce(s.fecha, date '2026-12-24')
   and not exists (select 1 from comercial.facturas_x_emitidas e where e.factura_x_id = x.id and e.factura_id is not null)
   and comercial.factura_x_reemplazada_por(x.id) is null
   -- El PDF de un comprobante que emitió la app es el mismo comprobante.
   and not exists (select 1 from comercial.facturas f
                    where f.estado = 'AUTORIZADA' and f.ambiente = 'PRODUCCION' and f.tipo = x.tipo
                      and f.comprobante = x.comprobante and f.punto_venta || '-' || f.numero = x.numero_normalizado
                      and regexp_replace(x.emisor_cuit, '\D', '', 'g') in ('', f.cuit_emisor));
comment on view comercial.v_facturas_x_cuenta is
  'Facturas y notas cargadas o emitidas como X (y las A/B/C de Holistor en PDF) que cuentan en la cuenta corriente. Sin '
  'cliente_id: el nombre no está en el padrón, y no se le suma a nadie.';
grant select on comercial.v_facturas_x_cuenta to authenticated;

create or replace view comercial.v_facturas_pendientes_cobro
with (security_invoker = true) as
select f.id as factura_id, f.cliente_id, f.pedido_id, f.ambiente, f.tipo, f.punto_venta, f.numero, f.fecha,
       f.importe_total,
       coalesce(im.total, 0) as cobrado,
       greatest(f.importe_total - coalesce(im.total, 0) - coalesce(nc.total, 0), 0) as pendiente,
       ((now() at time zone 'America/Argentina/Buenos_Aires')::date - f.fecha) as dias,
       coalesce(nc.total, 0) as acreditado,
       f.comprobante
  from comercial.facturas f
  left join comercial.v_arranque_cuenta s on s.cliente_id = f.cliente_id
  left join lateral (
    select sum(i.importe) as total from comercial.imputaciones_cobro i
      join comercial.cobros_cliente c on c.id = i.cobro_id and c.anulado_en is null
     where i.factura_id = f.id
  ) im on true
  left join lateral (
    select sum(n.importe_total) as total from comercial.facturas n
     where n.factura_asociada_id = f.id and n.estado = 'AUTORIZADA' and n.comprobante = 'NOTA_CREDITO'
  ) nc on true
 where f.estado = 'AUTORIZADA' and f.comprobante in ('FACTURA', 'NOTA_DEBITO')
   and (s.fecha is null or f.fecha >= s.fecha);

create or replace view comercial.v_cuenta_corriente_clientes
with (security_invoker = true) as
select f.cliente_id, f.fecha, f.creado_en as momento, f.comprobante as movimiento, f.tipo as detalle_tipo,
       lpad(f.punto_venta::text, 4, '0') || '-' || lpad(coalesce(f.numero, 0)::text, 8, '0') as referencia,
       f.id as factura_id, null::uuid as cobro_id,
       case when f.comprobante = 'NOTA_CREDITO' then 0 else f.importe_total end as debe,
       case when f.comprobante = 'NOTA_CREDITO' then f.importe_total else 0 end as haber,
       f.ambiente::text as ambiente, 'AB'::text as deuda, null::uuid as factura_x_id, f.cuit_emisor as emisor_cuit
  from comercial.facturas f
  left join comercial.facturas_externas x on x.id = f.factura_externa_id
  left join comercial.v_arranque_cuenta s on s.cliente_id = f.cliente_id
 where f.estado = 'AUTORIZADA' and (s.fecha is null or f.fecha >= s.fecha)
   -- Una nota sobre Holistor resta si su factura está en la cuenta: adentro del
   -- saldo de arranque o cargada en PDF.
   and (x.id is null or x.fecha < coalesce(s.fecha, date '2026-12-24') or exists (
         select 1 from comercial.v_facturas_x_cuenta v
           join comercial.facturas_x fx on fx.id = v.factura_x_id
          where v.comprobante = 'FACTURA' and v.tipo = x.tipo and v.cliente_id = f.cliente_id
            and fx.numero_normalizado = x.punto_venta || '-' || x.numero
            and regexp_replace(fx.emisor_cuit, '\D', '', 'g') in ('', x.cuit_emisor)))
union all
select v.cliente_id, v.fecha, v.cargada_en, v.comprobante, v.tipo, v.numero, null, null,
       case when v.comprobante = 'NOTA_CREDITO' then 0 else v.total end,
       case when v.comprobante = 'NOTA_CREDITO' then v.total else 0 end,
       null, v.deuda, v.factura_x_id, case when v.deuda = 'AB' then v.emisor_cuit end
  from comercial.v_facturas_x_cuenta v
 where v.cliente_id is not null
union all
-- Una X de antes del arranque que después se facturó por ARCA: su importe ya
-- está en la X (en el saldo inicial o cobrado) y ahora se debe en A/B.
select f.cliente_id, f.fecha, f.creado_en, 'PASO_A_ARCA', x.tipo, x.numero, null, null, 0, coalesce(x.total, 0),
       null, 'X', x.id, null
  from comercial.facturas_x x
  join comercial.facturas f on f.id = comercial.factura_x_reemplazada_por(x.id)
  left join comercial.v_arranque_cuenta s on s.cliente_id = f.cliente_id
 where x.tipo not in ('A', 'B', 'C')
   and x.fecha < coalesce(s.fecha, date '2026-12-24') and f.fecha >= coalesce(s.fecha, date '2026-12-24')
union all
select c.cliente_id, c.fecha, c.registrado_en, 'COBRO', c.medio::text, coalesce(c.referencia, ''),
       null, c.id, 0, c.importe, null, c.deuda, null, null
  from comercial.cobros_cliente c
  left join comercial.v_arranque_cuenta s on s.cliente_id = c.cliente_id
 where c.anulado_en is null and (s.fecha is null or c.fecha >= s.fecha)
union all
-- Va primero en su día.
select s.cliente_id, s.fecha, '-infinity'::timestamptz, 'SALDO_INICIAL', '', coalesce(s.observacion, ''), null, null,
       greatest(s.importe, 0), greatest(-s.importe, 0), null, s.deuda, null, s.emisor_cuit
  from comercial.saldos_iniciales s
 where s.anulado_en is null and s.cliente_id is not null;
comment on view comercial.v_cuenta_corriente_clientes is
  'Movimientos de la cuenta de cada cliente. «deuda»: AB (ARCA) o X. Arranca del saldo inicial, si lo tiene.';

-- La de proveedores, igual: saldo inicial y, desde ese día, los comprobantes y pagos.
create or replace view comercial.v_cuenta_corriente_proveedores
with (security_invoker = true) as
select c.proveedor_id, c.fecha, c.registrado_en as momento,
       case when c.tipo::text like 'NOTA_CREDITO%' then 'NOTA_CREDITO' else 'COMPROBANTE' end as movimiento,
       c.tipo::text as detalle_tipo,
       case when c.punto_venta is null then 'solo remito'
            else lpad(c.punto_venta::text, 4, '0') || '-' || lpad(c.numero::text, 8, '0') end as referencia,
       c.id as comprobante_id, null::uuid as pago_id,
       case when c.tipo::text like 'NOTA_CREDITO%' then 0::numeric else c.importe_total end as debe,
       case when c.tipo::text like 'NOTA_CREDITO%' then c.importe_total else 0::numeric end as haber,
       c.vencimiento_pago, null::text as deuda, null::text as emisor_cuit
  from comercial.comprobantes_proveedor c
  left join comercial.v_arranque_cuenta s on s.proveedor_id = c.proveedor_id
 where c.anulado_en is null and c.importe_total is not null and c.importe_total > 0
   and (s.fecha is null or c.fecha >= s.fecha)
union all
select p.proveedor_id, p.fecha, p.registrado_en, 'PAGO', p.medio::text, coalesce(p.referencia, ''), null, p.id,
       0, p.importe, null, null, null
  from comercial.pagos_proveedor p
  left join comercial.v_arranque_cuenta s on s.proveedor_id = p.proveedor_id
 where p.anulado_en is null and (s.fecha is null or p.fecha >= s.fecha)
union all
select s.proveedor_id, s.fecha, '-infinity'::timestamptz, 'SALDO_INICIAL', '', coalesce(s.observacion, ''), null, null,
       greatest(s.importe, 0), greatest(-s.importe, 0), null, s.deuda, s.emisor_cuit
  from comercial.saldos_iniciales s
 where s.anulado_en is null and s.proveedor_id is not null;

create or replace view comercial.v_saldos_clientes
with (security_invoker = true) as
with fac as (
  select cliente_id,
         sum(importe_total - acreditado) filter (where ambiente = 'PRODUCCION') as facturado,
         sum(pendiente) filter (where ambiente = 'PRODUCCION') as pendiente,
         sum(pendiente) filter (where ambiente = 'PRODUCCION' and dias <= 30) as a_30,
         sum(pendiente) filter (where ambiente = 'PRODUCCION' and dias between 31 and 60) as a_60,
         sum(pendiente) filter (where ambiente = 'PRODUCCION' and dias between 61 and 90) as a_90,
         sum(pendiente) filter (where ambiente = 'PRODUCCION' and dias > 90) as mas_90,
         sum(pendiente) filter (where ambiente = 'HOMOLOGACION') as pendiente_homologacion
    from comercial.v_facturas_pendientes_cobro
   group by cliente_id
),
cob as (
  select c.cliente_id, sum(c.importe) as cobrado,
         sum(c.importe - coalesce(i.imputado, 0)) filter (where c.deuda = 'AB') as sin_imputar
    from comercial.cobros_cliente c
    left join lateral (select sum(importe) as imputado from comercial.imputaciones_cobro where cobro_id = c.id) i on true
   where c.anulado_en is null
   group by c.cliente_id
),
cc as (
  select cliente_id,
         sum(debe - haber) filter (where deuda = 'AB') as ab,
         sum(debe - haber) filter (where deuda = 'X')  as x
    from comercial.v_cuenta_corriente_clientes
   where ambiente is distinct from 'HOMOLOGACION'
   group by cliente_id
)
select cl.id as cliente_id, cl.razon_social, cl.condicion_iva,
       coalesce(f.facturado, 0) as facturado,
       coalesce(c.cobrado, 0)   as cobrado,
       coalesce(cc.ab, 0) + coalesce(cc.x, 0) as saldo,
       coalesce(f.pendiente, 0) as facturas_pendientes,
       coalesce(c.sin_imputar, 0) as cobrado_sin_imputar,
       coalesce(f.a_30, 0) as a_30, coalesce(f.a_60, 0) as a_60, coalesce(f.a_90, 0) as a_90,
       coalesce(f.mas_90, 0) as mas_90,
       coalesce(f.pendiente_homologacion, 0) as pendiente_homologacion,
       coalesce(cc.ab, 0) as saldo_ab,
       coalesce(cc.x, 0)  as saldo_x
  from comercial.clientes cl
  left join fac f on f.cliente_id = cl.id
  left join cob c on c.cliente_id = cl.id
  left join cc on cc.cliente_id = cl.id
 where f.cliente_id is not null or c.cliente_id is not null or cc.cliente_id is not null;
comment on view comercial.v_saldos_clientes is
  'Por cliente: saldo por facturas de ARCA (saldo_ab), por facturas X (saldo_x) y el total; y las de ARCA pendientes por '
  'antigüedad, con lo cobrado sin imputar.';

-- ===========================================================================
-- 5. Cobros que orientan a nombre de quién facturar, y remitos de Despacho
-- ===========================================================================
do $$
declare
  v_def text := pg_get_viewdef('comercial.v_cobros_de_pedido'::regclass, true);
  v_new text := replace(v_def, 'c.anulado_en IS NULL', $r$c.anulado_en IS NULL AND c.deuda = 'AB'$r$);
begin
  if v_new = v_def then
    raise exception 'comercial.v_cobros_de_pedido no es la esperada.';
  end if;
  execute 'create or replace view comercial.v_cobros_de_pedido with (security_invoker = true) as ' || v_new;
end;
$$;

alter policy remitos_insert_stock on comercial.remitos
  with check (core.es_rol('ENCARGADA_STOCK', 'GERENCIA_PRODUCCION', 'GERENCIA', 'ADMINISTRACION', 'VENTAS', 'DESPACHO'));
alter policy remito_renglones_insert_stock on comercial.remito_renglones
  with check (core.es_rol('ENCARGADA_STOCK', 'GERENCIA_PRODUCCION', 'GERENCIA', 'ADMINISTRACION', 'VENTAS', 'DESPACHO')
              and exists (select 1 from comercial.remitos r
                           where r.id = remito_id and r.confeccionado_por = core.usuario_actual() and r.creado_en = now()));
