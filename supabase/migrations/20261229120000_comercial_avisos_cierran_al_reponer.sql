-- Propósito: un aviso de stock se cierra solo al reponerse. Antes también se
--            cerraba al salir de los 30 más vendidos: un producto agotado deja
--            de venderse, baja de puesto y figuraba «Resuelto» sin mercadería.
-- Reglas:    D-avisos-stock-1.
-- Fecha:     2026-12-29

do $$
declare
  v_def  text := pg_get_functiondef('comercial.actualizar_avisos_stock()'::regprocedure);
  v_mira constant text := 'and not exists (select 1 from medidos m where m.producto_id = a.producto_id and m.dias < c_cierra)';
begin
  if position(v_mira in v_def) = 0 then
    raise exception 'comercial.actualizar_avisos_stock no es la esperada.';
  end if;
  -- Con la venta diaria del aviso: sin stock, la de hoy baja sola.
  execute replace(v_def, v_mira, $r$and coalesce((select d.disponible from comercial.v_disponible_pt d
                      where d.producto_id = a.producto_id and d.deposito_id = v_ber), 0) >= c_cierra * a.venta_diaria$r$);
end;
$$;

-- Claves foráneas sin índice propio.
create index avisos_stock_deposito_idx on comercial.avisos_stock (deposito_id);
create index avisos_stock_producto_idx on comercial.avisos_stock (producto_id);
create index avisos_stock_leidos_usuario_idx on comercial.avisos_stock_leidos (usuario_id);
