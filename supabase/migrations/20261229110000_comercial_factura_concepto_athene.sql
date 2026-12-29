-- Propósito: 1. la factura A/B de Athene se imprime con un solo concepto,
--               «PRODUCTOS DE BELLEZA PARA UÑAS», en vez de los productos. Es
--               solo de impresión: factura_renglones sigue guardando los
--               productos y cantidades reales, de los que salen la baja de
--               stock, las notas y los reportes;
--            2. la fecha de la factura se puede elegir, con cualquier emisor:
--               hasta 5 días atrás (lo que acepta ARCA para productos) y nunca
--               anterior a la última del mismo punto de venta y comprobante.
-- Reglas:    RN-55 (numeración correlativa), RN-56 (la autorizada no cambia),
--            RN-57. D-factura-concepto-1.
-- Fecha:     2026-12-29

alter table comercial.facturas
  add column concepto_impreso text check (length(btrim(concepto_impreso)) > 0);
comment on column comercial.facturas.concepto_impreso is
  'Si está, la hoja lleva este único concepto por el total en vez de los productos (D-factura-concepto-1). Lo decide la base al preparar; las notas toman el de su factura.';

do $$
declare
  v_def text;
  v_par text[];
begin
  -- preparar_factura: fecha elegida y concepto.
  v_def := pg_get_functiondef('comercial.preparar_factura(uuid,uuid)'::regprocedure);
  foreach v_par slice 1 in array array[
    [$r$  if v_clase = 'C' then$r$,
     $r$  if exists (select 1 from comercial.facturas f
              where f.cuit_emisor = v_config.cuit_emisor and f.ambiente = v_config.ambiente and f.punto_venta = v_punto
                and f.codigo_arca = comercial.codigo_comprobante_arca(v_clase, 'FACTURA')
                and f.estado in ('AUTORIZADA', 'PENDIENTE')
                and f.fecha > nullif(current_setting('comercial.fecha_factura', true), '')::date) then
    raise exception 'Ya hay una factura % de ese emisor con fecha posterior: elegí esa fecha o una más nueva.', v_clase
      using errcode = 'check_violation';
  end if;

  if v_clase = 'C' then$r$],
    [$r$    importe_neto, importe_iva, importe_total, alicuotas$r$,
     $r$    importe_neto, importe_iva, importe_total, alicuotas, fecha, concepto_impreso$r$],
    [$r$    v_neto, v_iva, v_neto + v_iva, v_alic$r$,
     $r$    v_neto, v_iva, v_neto + v_iva, v_alic,
    coalesce(nullif(current_setting('comercial.fecha_factura', true), '')::date, comercial.hoy()),
    -- Athene factura por concepto (D-factura-concepto-1).
    case when v_config.cuit_emisor = '30717978575' then 'PRODUCTOS DE BELLEZA PARA UÑAS' end$r$]
  ] loop
    if (length(v_def) - length(replace(v_def, v_par[1], ''))) <> length(v_par[1]) then
      raise exception 'comercial.preparar_factura no es la esperada: %', v_par[1];
    end if;
    v_def := replace(v_def, v_par[1], v_par[2]);
  end loop;
  execute v_def;

  -- La nota se imprime como su factura.
  v_def := pg_get_functiondef('comercial.fn_factura_foto_partes()'::regprocedure);
  v_par := array['    select f.emisor_datos, f.receptor_datos into new.emisor_datos, new.receptor_datos',
                 '    select f.emisor_datos, f.receptor_datos, f.concepto_impreso into new.emisor_datos, new.receptor_datos, new.concepto_impreso'];
  if (length(v_def) - length(replace(v_def, v_par[1], ''))) <> length(v_par[1]) then
    raise exception 'comercial.fn_factura_foto_partes no es la esperada.';
  end if;
  execute replace(v_def, v_par[1], v_par[2]);
end;
$$;

-- La de 20261223190000 más la fecha.
drop function comercial.preparar_factura_venta(uuid, uuid, jsonb);
create function comercial.preparar_factura_venta(
  p_pedido_id uuid, p_emisor_id uuid, p_cantidades jsonb, p_fecha date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pendiente uuid;
  v_fecha     date;
begin
  -- Los mismos candados y en el mismo orden que emitir_factura_x.
  perform pg_advisory_xact_lock(hashtextextended('factura|' || p_pedido_id::text, 0));
  perform 1 from comercial.pedidos where id = p_pedido_id for update;
  perform comercial.fn_fijar_cantidades_factura(p_pedido_id, p_cantidades);
  select f.id, f.fecha into v_pendiente, v_fecha from comercial.facturas f
   where f.pedido_id = p_pedido_id and f.comprobante = 'FACTURA' and f.estado = 'PENDIENTE' limit 1;
  if p_cantidades is not null then
    if exists (select 1 from comercial.facturas_x x
                where x.pedido_id = p_pedido_id and x.anulada_en is null and x.comprobante = 'FACTURA')
       and exists (select 1 from comercial.renglones_por_facturar(p_pedido_id) r
                    where least(r.pedido, r.facturado) <> coalesce((p_cantidades ->> r.producto_id::text)::numeric, 0)) then
      raise exception 'El pedido ya tiene una factura de venta que bajó el stock: la de ARCA lleva esas mismas cantidades.'
        using errcode = 'check_violation';
    end if;
    if v_pendiente is not null
       and exists (select 1 from comercial.renglones_por_facturar(p_pedido_id) r
                    where coalesce((select sum(fr.cantidad) from comercial.factura_renglones fr
                                     where fr.factura_id = v_pendiente and fr.codigo = r.codigo), 0)
                          <> coalesce((p_cantidades ->> r.producto_id::text)::numeric, 0)) then
      raise exception 'Ya hay una factura en curso con otras cantidades: recargá la página y tocá «Reintentar emisión».'
        using errcode = 'check_violation';
    end if;
  end if;
  if v_pendiente is not null then
    if p_fecha <> v_fecha then
      raise exception 'Ya hay una factura en curso con otra fecha (%): recargá la página y tocá «Reintentar emisión».',
        to_char(v_fecha, 'DD/MM/YYYY') using errcode = 'check_violation';
    end if;
  elsif p_fecha not between comercial.hoy() - 5 and comercial.hoy() then
    raise exception 'La fecha de la factura va del % al %: ARCA no acepta más de 5 días atrás.',
      to_char(comercial.hoy() - 5, 'DD/MM/YYYY'), to_char(comercial.hoy(), 'DD/MM/YYYY')
      using errcode = 'check_violation';
  end if;
  -- Siempre, también vacía: no queda la de otra llamada de la misma transacción.
  perform set_config('comercial.fecha_factura', coalesce(p_fecha::text, ''), true);
  return comercial.preparar_factura(p_pedido_id, p_emisor_id);
end;
$$;
comment on function comercial.preparar_factura_venta(uuid, uuid, jsonb, date) is
  'preparar_factura con las cantidades elegidas, {producto_id: cantidad} (lo que no figura no se factura), y la fecha: sin ella, hoy.';
revoke execute on function comercial.preparar_factura_venta(uuid, uuid, jsonb, date) from public, anon;
grant execute on function comercial.preparar_factura_venta(uuid, uuid, jsonb, date) to authenticated;
