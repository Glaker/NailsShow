-- Propósito: cuando el stock no deja guardar un movimiento o una reserva, el
--            mensaje dice qué producto es, en qué depósito y para qué pedidos
--            está reservado (pedido del 2026-12-29: con varios productos no se
--            sabía cuál frenaba). Las reglas no cambian.
-- Reglas:    RN-54 (movimientos de stock), D-35 (reservas).
-- Fecha:     2026-12-29

create or replace function comercial.fn_reservas_pt_alcanzan()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_saldo     numeric;
  v_reservado numeric;
  v_producto  text;
  v_deposito  text;
  v_para      text;
begin
  -- Solo las salidas que dependen de una decisión: venta y transferencia. Un
  -- ajuste o un descarte registran lo que pasó y no se bloquean; si dejan la
  -- reserva sin respaldo, la pantalla lo muestra.
  if tg_table_name = 'movimientos_pt' then
    if not (new.cantidad < 0 and new.tipo in ('SALIDA_VENTA', 'TRANSFERENCIA_ENTRE_DEPOSITOS'))
       or comercial.es_movimiento_factura_x(new.despacho_id, new.documento_tipo, new.documento_id) then
      return null;
    end if;
  elsif new.liberada then
    return null;
  end if;

  select coalesce(sum(cantidad), 0) into v_saldo
    from comercial.movimientos_pt where deposito_id = new.deposito_id and producto_id = new.producto_id;
  v_reservado := comercial.reservado_pt(new.deposito_id, new.producto_id);

  if v_reservado > v_saldo then
    select codigo_interno || ' ' || nombre into v_producto from gmp.productos where id = new.producto_id;
    select nombre into v_deposito from gmp.depositos where id = new.deposito_id;
    select string_agg(x.para || ': ' || trim_scale(x.n), ', ' order by x.para) into v_para
      from (select coalesce(p.numero, 'sin pedido') as para, sum(r.cantidad - r.consumido) as n
              from comercial.reservas_pt r
              left join comercial.pedidos p on p.id = r.pedido_id
             where r.deposito_id = new.deposito_id and r.producto_id = new.producto_id
               and not r.liberada and r.cantidad > r.consumido
             group by 1) x;
    if tg_table_name = 'reservas_pt' then
      raise exception '%: en % hay % unidades y con esta reserva quedarían % reservadas (%). No se puede reservar más de lo que hay libre.',
        v_producto, v_deposito, trim_scale(v_saldo), trim_scale(v_reservado), v_para
        using errcode = 'check_violation';
    end if;
    raise exception '%: en % hay % reservadas (%) y con esta salida quedarían %. Lo que sale no puede tocar lo reservado para otro cliente.',
      v_producto, v_deposito, trim_scale(v_reservado), v_para, trim_scale(v_saldo)
      using errcode = 'check_violation';
  end if;
  return null;
end;
$$;

create or replace function comercial.fn_stock_pt_no_negativo()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_saldo numeric;
begin
  if new.cantidad >= 0
     or comercial.es_movimiento_factura_x(new.despacho_id, new.documento_tipo, new.documento_id) then
    return null;
  end if;

  select coalesce(sum(cantidad), 0) into v_saldo
    from comercial.movimientos_pt
   where deposito_id = new.deposito_id and producto_id = new.producto_id
     and orden_id is not distinct from new.orden_id;

  if v_saldo < 0 then
    raise exception
      '%: el movimiento dejaría el stock en % unidades en %. No se puede sacar lo que no hay.',
      (select codigo_interno || ' ' || nombre from gmp.productos where id = new.producto_id),
      trim_scale(v_saldo),
      (select nombre from gmp.depositos where id = new.deposito_id)
        || case when new.orden_id is null then ' (sin lote)' else ' para ese lote' end
      using errcode = 'check_violation';
  end if;

  return null;
end;
$$;
