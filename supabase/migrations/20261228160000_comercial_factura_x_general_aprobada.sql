-- Propósito: ajustes de la revisión de 20261228150000, antes de usarla:
--            1. la bonificación general es la que se aplicó al aprobar el pedido
--               (comercial.fotos_pedido), no la de la escala de hoy;
--            2. una caja sin descuento no parte el producto en dos renglones.
-- Reglas:    D-factura-x-impresa-1.
-- Fecha:     2026-12-28
do $$
declare
  v_def text;
  v_old text;
begin
  v_def := pg_get_functiondef('comercial.emitir_factura_x(uuid,jsonb,jsonb,text,uuid,text,text,numeric)'::regprocedure);
  v_old := 'v_general := coalesce(v_pedido.descuento_pct,';
  if position(v_old in v_def) = 0 then
    raise exception 'comercial.emitir_factura_x no es la esperada.';
  end if;
  execute replace(v_def, v_old,
    'v_general := coalesce((select fp.descuento_aplicado from comercial.fotos_pedido fp '
    || 'where fp.pedido_id = p_pedido_id order by fp.orden desc limit 1), v_pedido.descuento_pct,');

  v_def := pg_get_functiondef('comercial.fn_renglones_impresos_x(uuid,numeric)'::regprocedure);
  v_old := 'coalesce(r.cantidad_caja, r.cantidad) as en_caja';
  if position(v_old in v_def) = 0 then
    raise exception 'comercial.fn_renglones_impresos_x no es la esperada.';
  end if;
  execute replace(v_def, v_old,
    'case when coalesce(r.descuento_caja_pct, 0) = 0 then 0 else coalesce(r.cantidad_caja, r.cantidad) end as en_caja');
end;
$$;
