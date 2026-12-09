-- Propósito : Correcciones de la auditoría de la lógica comercial (2026-12-08):
--             1. cargar_factura_venta, cargar_factura_x y reservar_producto_venta usaban
--                current_date (UTC): entre las 21:00 y las 24:00 de Buenos Aires la
--                fecha de la factura y de la propuesta quedaba un día adelantada.
--                Se usa comercial.hoy() (hora de Argentina), como el resto.
--             2. v_escala_descuento comparaba vigente_desde con CURRENT_DATE (UTC): una
--                escala cargada para «mañana» empezaba a regir a las 21:00 de hoy.
--             3. eliminar_pedido borraba pedidos con SALIDA_VENTA ya registrada (despacho
--                parcial) y dejaba la salida de stock huérfana. Ahora lo impide.
--             4. fn_jornada_trabajo: al anular una jornada también se podían cambiar
--                inicio, fin y modalidad en el mismo UPDATE; ahora la anulada queda como
--                estaba. Y una jornada abierta con inicio un minuto a futuro rompía el
--                chequeo de superposición con «range lower bound must be less than or
--                equal to range upper bound».
--             5. Textos de error al usuario sin referencias internas (RN-54, RN-56, RN-63,
--                D-04, §3.3), que no le dicen nada a quien opera.
-- Reglas    : RN-51 (sin cambios), RN-54, RN-55 (sin cambios), RN-56, RN-63; invariantes 1 y 8
--             intactas (solo cambian textos y guardas, no hay datos).
-- Fecha     : 2026-12-08
-- Prueba    : probada en seco contra la base alojada entre begin/rollback.

-- comercial.cargar_factura_venta: va en 20261208100400 (db-stock-unidades), sobre la definición vigente.

-- comercial.cargar_factura_x: va en 20261208100400 (db-stock-unidades), sobre la definición vigente.

CREATE OR REPLACE FUNCTION comercial.reservar_producto_venta(p_pedido_id uuid, p_producto_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_pedido comercial.pedidos%rowtype;
  v_dep    uuid;
  v_pide   numeric;
  v_ya     numeric;
  v_libre  numeric;
  v_toma   numeric;
  v_todo   boolean;
  v_aprob  jsonb;
begin
  -- Solo GP: la propuesta de fecha que deja al reservar todo es suya
  -- (propuestas_fecha_insert_gerencia_produccion).
  if not core.es_rol('GERENCIA_PRODUCCION') then
    raise exception 'Reservar al proponer fecha es de Gerencia de Producción.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_pedido from comercial.pedidos where id = p_pedido_id for update;
  if not found or not v_pedido.es_venta or v_pedido.estado <> 'ESPERANDO_FECHA' then
    raise exception 'Se reserva un pedido de venta que espera fecha.' using errcode = 'check_violation';
  end if;
  v_dep := comercial.deposito_de_venta(p_pedido_id);
  perform pg_advisory_xact_lock(hashtext('comercial.enviar_venta'));

  select coalesce(sum(cantidad), 0) into v_pide from comercial.pedido_renglones
   where pedido_id = p_pedido_id and producto_id = p_producto_id and not anulado;
  if v_pide = 0 then
    raise exception 'El pedido % no lleva ese producto.', v_pedido.numero using errcode = 'check_violation';
  end if;
  select coalesce(sum(cantidad - consumido), 0) into v_ya from comercial.reservas_pt
   where pedido_id = p_pedido_id and producto_id = p_producto_id and deposito_id = v_dep and not liberada;
  select coalesce(disponible, 0) into v_libre from comercial.v_disponible_pt
   where deposito_id = v_dep and producto_id = p_producto_id;
  if v_pide - v_ya <= 0 then
    raise exception 'Ese producto ya está todo reservado para el pedido %.', v_pedido.numero
      using errcode = 'check_violation';
  end if;
  v_toma := least(v_pide - v_ya, coalesce(v_libre, 0));
  if v_toma <= 0 then
    raise exception 'No hay stock libre de ese producto en %.', (select nombre from gmp.depositos where id = v_dep)
      using errcode = 'check_violation';
  end if;
  insert into comercial.reservas_pt (producto_id, deposito_id, pedido_id, cantidad, observacion)
  values (p_producto_id, v_dep, p_pedido_id, v_toma,
          format('Reservado por Gerencia de Producción para el pedido %s', v_pedido.numero));

  -- Todo reservado: no hay nada que producir ni fecha que proponer. Sale hoy
  -- y queda aprobado (pedido del 2026-10-27).
  v_todo := comercial.venta_toda_reservada(p_pedido_id);
  if v_todo then
    insert into comercial.propuestas_fecha (pedido_id, fecha_pedido, nota)
    values (p_pedido_id, comercial.hoy(), 'Todo en stock: reservado por Gerencia de Producción.');
    v_aprob := comercial.aprobar_venta_interna(p_pedido_id, null);
  end if;

  return jsonb_build_object('reservado', v_toma, 'aprobado', v_todo);
end;
$function$;

CREATE OR REPLACE FUNCTION comercial.eliminar_pedido(p_pedido_id uuid, p_motivo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_pedido comercial.pedidos%rowtype;
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA_PRODUCCION', 'DIRECCION_TECNICA', 'VENTAS') then
    raise exception 'Tu rol no puede borrar pedidos.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_pedido from comercial.pedidos where id = p_pedido_id for update;
  if not found then
    raise exception 'El pedido no existe.';
  end if;
  if v_pedido.eliminado_en is not null then
    raise exception 'El pedido % ya estaba borrado.', v_pedido.numero using errcode = 'check_violation';
  end if;
  if v_pedido.estado = 'CUMPLIDO' then
    raise exception 'El pedido % está terminado: su consumo ya bajó el stock y no se borra.', v_pedido.numero
      using errcode = 'check_violation';
  end if;
  -- NUEVO (auditoria 2026-12-08): lo que ya salió por el pedido no queda huérfano.
  if exists (select 1 from comercial.movimientos_pt m
              where m.documento_tipo = 'PEDIDO' and m.documento_id = p_pedido_id and m.tipo = 'SALIDA_VENTA'
                and not exists (select 1 from comercial.movimientos_pt a where a.anula_a_movimiento_id = m.id)) then
    raise exception 'El pedido % ya despachó mercadería: no se borra. Finalizalo, o anulá antes los movimientos de salida.', v_pedido.numero
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from comercial.facturas
              where pedido_id = p_pedido_id and estado in ('AUTORIZADA', 'PENDIENTE')) then
    raise exception 'El pedido % tiene una factura emitida o en curso: se anula con nota de crédito, no se borra.', v_pedido.numero
      using errcode = 'check_violation';
  end if;

  update comercial.reservas_stock set liberada = true
   where pedido_id = p_pedido_id and not liberada;
  -- D-pedidos-por-deposito-1: también lo reservado de producto terminado.
  update comercial.reservas_pt
     set liberada = true, liberada_en = now(), liberada_por = core.usuario_actual(),
         motivo_liberacion = format('Pedido %s descartado.', v_pedido.numero)
   where pedido_id = p_pedido_id and not liberada;
  update comercial.avisos_compra set estado = 'DESCARTADO'
   where pedido_id = p_pedido_id and estado = 'PENDIENTE';

  if v_pedido.estado = 'CANCELADO' then
    update comercial.pedidos
       set eliminado_en = now(), eliminado_por = core.usuario_actual(),
           motivo_eliminacion = nullif(btrim(coalesce(p_motivo, '')), '')
     where id = p_pedido_id;
  else
    update comercial.pedidos
       set estado = 'CANCELADO',
           eliminado_en = now(), eliminado_por = core.usuario_actual(),
           motivo_eliminacion = nullif(btrim(coalesce(p_motivo, '')), '')
     where id = p_pedido_id;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION comercial.fn_jornada_trabajo()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'UPDATE' then
    if old.anulada_en is not null then
      raise exception 'La jornada está anulada: no se edita.' using errcode = 'check_violation';
    end if;
    if comercial.mes_sueldo_cerrado(old.empleado_id, (old.inicio at time zone 'America/Argentina/Buenos_Aires')::date) then
      raise exception 'El mes de esa jornada ya se cerró: no se modifica.' using errcode = 'check_violation';
    end if;
    new.empleado_id := old.empleado_id;
    new.cargada_por := old.cargada_por;
    new.cargada_en := old.cargada_en;
    if new.anulada_en is not null then
      -- NUEVO (auditoria 2026-12-08): anular no es editar; queda como estaba.
      new.inicio := old.inicio;
      new.fin := old.fin;
      new.modalidad := old.modalidad;
      new.anulada_en := now();
      new.anulada_por := core.usuario_actual();
      return new;
    end if;
  else
    new.cargada_por := core.usuario_actual();
    new.cargada_en := now();
    new.anulada_en := null;
    new.anulada_por := null;
  end if;

  if comercial.mes_sueldo_cerrado(new.empleado_id, (new.inicio at time zone 'America/Argentina/Buenos_Aires')::date) then
    raise exception 'El mes de esa jornada ya se cerró: no se carga ni se modifica.' using errcode = 'check_violation';
  end if;
  if new.inicio > now() + interval '1 minute' or new.fin > now() + interval '1 minute' then
    raise exception 'No se cargan horas a futuro.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from comercial.jornadas_trabajo o
              where o.empleado_id = new.empleado_id and o.id <> new.id and o.anulada_en is null
                and tstzrange(o.inicio, coalesce(o.fin, greatest(now(), o.inicio))) && tstzrange(new.inicio, coalesce(new.fin, greatest(now(), new.inicio)))) then
    raise exception 'Ese horario se superpone con otra jornada cargada.' using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION comercial.anular_movimiento(p_movimiento_id uuid, p_motivo text)
 RETURNS comercial.movimientos_stock
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_original comercial.movimientos_stock%rowtype;
  v_inverso  comercial.movimientos_stock%rowtype;
  v_tipo     comercial.tipo_movimiento_enum;
begin
  if length(btrim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'La anulación de un movimiento exige motivo escrito.'
      using errcode = 'check_violation';
  end if;

  select * into v_original from comercial.movimientos_stock where id = p_movimiento_id;
  if not found then
    raise exception 'El movimiento % no existe.', p_movimiento_id;
  end if;

  if exists (select 1 from comercial.movimientos_stock
              where anula_a_movimiento_id = p_movimiento_id) then
    raise exception 'Ese movimiento ya fue anulado.'
      using errcode = 'check_violation';
  end if;

  -- El inverso tiene que ser de un tipo cuyo signo admita la cantidad opuesta,
  -- porque movimientos_stock_signo_segun_tipo no hace excepciones con las
  -- anulaciones. Una entrada se anula con un ajuste de salida y viceversa; una
  -- transferencia se anula con una transferencia, que admite los dos signos.
  v_tipo := case
              when v_original.tipo = 'TRANSFERENCIA_ENTRE_DEPOSITOS'
                then 'TRANSFERENCIA_ENTRE_DEPOSITOS'
              when v_original.cantidad > 0 then 'SALIDA_AJUSTE'
              else 'ENTRADA_AJUSTE'
            end::comercial.tipo_movimiento_enum;

  insert into comercial.movimientos_stock (
    articulo_id, lote_insumo_id, deposito_id, tipo, cantidad,
    motivo, motivo_tipo, documento_tipo, documento_id, transferencia_id, anula_a_movimiento_id
  )
  values (
    v_original.articulo_id, v_original.lote_insumo_id, v_original.deposito_id,
    v_tipo, -v_original.cantidad,
    p_motivo,
    case when v_tipo <> 'TRANSFERENCIA_ENTRE_DEPOSITOS'
         then 'ERROR_DE_REGISTRO'::comercial.motivo_ajuste_enum end,
    v_original.documento_tipo, v_original.documento_id,
    case when v_original.tipo = 'TRANSFERENCIA_ENTRE_DEPOSITOS'
         then v_original.transferencia_id end,
    v_original.id
  )
  returning * into v_inverso;

  return v_inverso;
end;
$function$;

CREATE OR REPLACE FUNCTION comercial.deshacer_apertura(p_migracion_id uuid, p_motivo text)
 RETURNS SETOF comercial.movimientos_stock
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_movimiento comercial.movimientos_stock%rowtype;
  v_inverso    comercial.movimientos_stock%rowtype;
  v_anulados   integer := 0;
begin
  if length(btrim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Deshacer una carga de apertura exige motivo escrito.'
      using errcode = 'check_violation';
  end if;

  if not exists (select 1 from gmp.migracion_apertura where id = p_migracion_id) then
    raise exception 'La migración de apertura % no existe.', p_migracion_id;
  end if;

  for v_movimiento in
    select m.*
      from comercial.movimientos_stock m
      join gmp.lotes_insumo l on l.id = m.lote_insumo_id
     where l.migracion_apertura_id = p_migracion_id
       and m.tipo = 'ENTRADA_SALDO_APERTURA'
       and not exists (
             select 1 from comercial.movimientos_stock x
              where x.anula_a_movimiento_id = m.id
           )
     order by m.orden
  loop
    v_inverso := comercial.anular_movimiento(v_movimiento.id, p_motivo);
    v_anulados := v_anulados + 1;
    return next v_inverso;
  end loop;

  if v_anulados = 0 then
    raise notice 'La migración de apertura % no tenía movimientos vigentes para deshacer.', p_migracion_id;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION comercial.fn_factura_inmutable()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if old.estado <> 'PENDIENTE' then
    raise exception
      'La factura % está %, no se modifica. Se corrige con una nota de crédito que la referencie.',
      coalesce(old.numero::text, old.id::text), old.estado
      using errcode = 'restrict_violation';
  end if;

  if (to_jsonb(new) - array['numero','estado','cae','cae_vencimiento','motivo_rechazo',
                            'solicitud_arca','respuesta_arca','resuelta_en'])
     is distinct from
     (to_jsonb(old) - array['numero','estado','cae','cae_vencimiento','motivo_rechazo',
                            'solicitud_arca','respuesta_arca','resuelta_en']) then
    raise exception 'De una factura pendiente solo cambian su número y el resultado de ARCA.'
      using errcode = 'restrict_violation';
  end if;

  if old.numero is not null and new.numero is distinct from old.numero then
    raise exception 'El número de la factura ya se fijó y no cambia.'
      using errcode = 'restrict_violation';
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION comercial.fn_movimiento_inmutable()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  raise exception
    'Un movimiento de stock no se modifica. La corrección genera un movimiento inverso vinculado '
    '(comercial.anular_movimiento).'
    using errcode = 'restrict_violation';
end;
$function$;

CREATE OR REPLACE FUNCTION comercial.fn_validar_imputacion_cobro()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_cobro comercial.cobros_cliente%rowtype;
  v_fac   comercial.facturas%rowtype;
  v_pend  numeric;
  v_usado numeric;
begin
  select * into v_cobro from comercial.cobros_cliente where id = new.cobro_id for update;
  select * into v_fac from comercial.facturas where id = new.factura_id for update;
  if v_cobro.anulado_en is not null then
    raise exception 'No se imputa un cobro anulado.' using errcode = 'check_violation';
  end if;
  if v_fac.comprobante <> 'FACTURA' then
    raise exception 'Un cobro se imputa a una factura, no a una nota de crédito.' using errcode = 'check_violation';
  end if;
  if v_fac.estado <> 'AUTORIZADA' then
    raise exception 'Se imputa contra una factura autorizada.' using errcode = 'check_violation';
  end if;
  if v_fac.cliente_id <> v_cobro.cliente_id then
    raise exception 'La factura es de otro cliente que el cobro.' using errcode = 'check_violation';
  end if;
  select pendiente into v_pend from comercial.v_facturas_pendientes_cobro where factura_id = new.factura_id;
  if new.importe > coalesce(v_pend, 0) then
    raise exception 'A la factura le quedan % por cobrar; no se imputan %.', coalesce(v_pend, 0), new.importe
      using errcode = 'check_violation';
  end if;
  select coalesce(sum(importe), 0) into v_usado from comercial.imputaciones_cobro where cobro_id = new.cobro_id;
  if v_usado + new.importe > v_cobro.importe then
    raise exception 'El cobro es de % y ya tiene % imputados.', v_cobro.importe, v_usado using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION comercial.fn_validar_imputacion_pago()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_pago  comercial.pagos_proveedor%rowtype;
  v_comp  comercial.comprobantes_proveedor%rowtype;
  v_pend  numeric;
  v_usado numeric;
begin
  select * into v_pago from comercial.pagos_proveedor where id = new.pago_id for update;
  select * into v_comp from comercial.comprobantes_proveedor where id = new.comprobante_id for update;
  if v_pago.anulado_en is not null or v_comp.anulado_en is not null then
    raise exception 'No se imputa un pago o un comprobante anulado.' using errcode = 'check_violation';
  end if;
  if v_pago.proveedor_id <> v_comp.proveedor_id then
    raise exception 'El comprobante es de otro proveedor que el pago.' using errcode = 'check_violation';
  end if;
  if v_comp.tipo::text like 'NOTA_CREDITO%' then
    raise exception 'Una nota de crédito no se paga: descuenta de la factura que corrige.' using errcode = 'check_violation';
  end if;
  select pendiente into v_pend from comercial.v_comprobantes_proveedor_pendientes where comprobante_id = new.comprobante_id;
  if v_pend is null or new.importe > v_pend then
    raise exception 'Al comprobante le quedan % por pagar; no se imputan %.', coalesce(v_pend, 0), new.importe
      using errcode = 'check_violation';
  end if;
  select coalesce(sum(importe), 0) into v_usado from comercial.imputaciones_pago where pago_id = new.pago_id;
  if v_usado + new.importe > v_pago.importe then
    raise exception 'El pago es de % y ya tiene % imputados.', v_pago.importe, v_usado using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION comercial.fn_validar_movimiento()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_articulo    comercial.articulos%rowtype;
  v_lote        gmp.lotes_insumo%rowtype;
  v_deposito    gmp.depositos%rowtype;
  v_impedimento text;
  v_saldo       numeric(16,4);
  v_anulado     comercial.movimientos_stock%rowtype;
  v_consumo     comercial.pedido_consumos%rowtype;
  v_etq         comercial.etiquetado_consumos%rowtype;
  v_oc          comercial.orden_consumos%rowtype;
  v_ya_bajado   numeric(16,4);
begin
  -- ---- Tipos que todavía no tienen circuito -------------------------------
  if new.tipo = 'ENTRADA_PRODUCCION' then
    raise exception
      'El tipo % exige lote de producto terminado, que todavía no existe.', new.tipo
      using errcode = 'feature_not_supported';
  end if;

  if new.tipo in ('SALIDA_VENTA', 'ENTRADA_DEVOLUCION') then
    raise exception
      'El tipo % exige clientes y pedidos, que son de la fase comercial y todavía no existen.', new.tipo
      using errcode = 'feature_not_supported';
  end if;

  if new.tipo = 'SALIDA_RETIRO_MERCADO' then
    raise exception
      'El tipo SALIDA_RETIRO_MERCADO lo produce el módulo de retiro de mercado (PG.60.4), que todavía no existe. '
      'Para detener material hoy corresponde registrar un bloqueo en gmp.bloqueos_lote.'
      using errcode = 'feature_not_supported';
  end if;

  -- ---- Coherencia de las tres referencias ---------------------------------
  select * into v_articulo from comercial.articulos where id = new.articulo_id;
  if not found then
    raise exception 'El artículo % no existe.', new.articulo_id;
  end if;
  if not v_articulo.activo then
    raise exception 'El artículo % está desactivado y no admite movimientos.', v_articulo.sku
      using errcode = 'check_violation';
  end if;

  select * into v_lote from gmp.lotes_insumo where id = new.lote_insumo_id;
  if not found then
    raise exception 'El lote % no existe.', new.lote_insumo_id;
  end if;

  if v_lote.insumo_id <> v_articulo.insumo_id then
    raise exception
      'El lote % no pertenece al artículo % : es de otro insumo.',
      v_lote.numero_registro_interno, v_articulo.sku
      using errcode = 'check_violation';
  end if;

  select * into v_deposito from gmp.depositos where id = new.deposito_id;
  if not found then
    raise exception 'El depósito % no existe.', new.deposito_id;
  end if;
  if not v_deposito.activo then
    raise exception 'El depósito % está desactivado.', v_deposito.numero
      using errcode = 'check_violation';
  end if;

  new.unidad := v_lote.unidad;
  new.ocurrido_en := now();

  -- ---- Titular del lote (NUEVO en 20260924150200) -------------------------
  if new.tipo = 'ENTRADA_COMPRA' and v_lote.tercero_id is not null then
    raise exception 'El lote % es material de un cliente tercerizado: no entra como compra de Nail Show.',
      v_lote.numero_registro_interno
      using errcode = 'check_violation';
  end if;
  if new.tipo = 'ENTRADA_PROVISTO_TERCERO' then
    if v_lote.tercero_id is null then
      raise exception 'El lote % es de Nail Show: no entra como material provisto por un tercero.',
        v_lote.numero_registro_interno
        using errcode = 'check_violation';
    end if;
    if new.documento_tipo is distinct from 'RECEPCION' or new.documento_id is distinct from v_lote.recepcion_id then
      raise exception 'El material de un tercero entra a stock con su recepción (comercial.ingresar_stock_tercero).'
        using errcode = 'check_violation';
    end if;
  end if;

  -- ---- RN-51 y RN-52 ------------------------------------------------------
  if new.tipo = 'SALIDA_MUESTRA' then
    v_impedimento := gmp.impedimento_despacho(new.lote_insumo_id);
    if v_impedimento is not null then
      raise exception 'No se puede disponer de este lote. %', v_impedimento
        using errcode = 'check_violation';
    end if;
  end if;

  -- ---- Consumo de producción ----------------------------------------------
  if new.tipo = 'SALIDA_CONSUMO_PRODUCCION' and new.documento_tipo = 'ETIQUETADO_CONSUMO' then
    -- NUEVO en 20261021120000: el envase y la etiqueta que consume un etiquetado.
    select * into v_etq from comercial.etiquetado_consumos where id = new.documento_id;
    if not found or v_etq.insumo_id <> v_articulo.insumo_id then
      raise exception 'El movimiento de consumo no corresponde a un etiquetado registrado de este insumo.'
        using errcode = 'check_violation';
    end if;
    if v_lote.tercero_id is not null then
      raise exception 'El etiquetado usa material de Nail Show; el lote % es de un tercero.', v_lote.numero_registro_interno
        using errcode = 'check_violation';
    end if;
    -- NUEVO (2026-11-26): cada movimiento en la unidad del consumo (el lote puede estar en otra).
    select coalesce(-sum(coalesce(comercial.convertir_cantidad(m.cantidad, l.unidad, v_etq.unidad, comercial.densidad_insumo(v_etq.insumo_id)), m.cantidad)), 0)
      into v_ya_bajado
      from comercial.movimientos_stock m
      join gmp.lotes_insumo l on l.id = m.lote_insumo_id
     where m.documento_id = v_etq.id and m.tipo = 'SALIDA_CONSUMO_PRODUCCION';
    if v_ya_bajado - coalesce(comercial.convertir_cantidad(new.cantidad, v_lote.unidad, v_etq.unidad, comercial.densidad_insumo(v_etq.insumo_id)), new.cantidad)
       > v_etq.cantidad + 0.0001 then
      raise exception 'El etiquetado consume % % y los movimientos ya suman %: no se puede bajar más.',
        v_etq.cantidad, v_etq.unidad, v_ya_bajado
        using errcode = 'check_violation';
    end if;
    v_impedimento := gmp.impedimento_consumo(new.lote_insumo_id);
    if v_impedimento is not null then
      raise exception 'No se puede consumir de este lote. %', v_impedimento
        using errcode = 'check_violation';
    end if;
  elsif new.tipo = 'SALIDA_CONSUMO_PRODUCCION' and new.documento_tipo = 'ORDEN_CONSUMO' then
    -- NUEVO en 20261028120000: la materia prima que consume una orden.
    select * into v_oc from comercial.orden_consumos where id = new.documento_id;
    if not found or v_oc.insumo_id <> v_articulo.insumo_id then
      raise exception 'El movimiento de consumo no corresponde a un consumo registrado de esta orden.'
        using errcode = 'check_violation';
    end if;
    if v_lote.tercero_id is not null then
      raise exception 'La orden usa materia prima de Nail Show; el lote % es de un tercero.', v_lote.numero_registro_interno
        using errcode = 'check_violation';
    end if;
    -- NUEVO (2026-11-26): cada movimiento en la unidad del consumo (el lote puede estar en otra).
    select coalesce(-sum(coalesce(comercial.convertir_cantidad(m.cantidad, l.unidad, v_oc.unidad, comercial.densidad_insumo(v_oc.insumo_id)), m.cantidad)), 0)
      into v_ya_bajado
      from comercial.movimientos_stock m
      join gmp.lotes_insumo l on l.id = m.lote_insumo_id
     where m.documento_id = v_oc.id and m.tipo = 'SALIDA_CONSUMO_PRODUCCION';
    if v_ya_bajado - coalesce(comercial.convertir_cantidad(new.cantidad, v_lote.unidad, v_oc.unidad, comercial.densidad_insumo(v_oc.insumo_id)), new.cantidad)
       > v_oc.cantidad + 0.0001 then
      raise exception 'La orden consume % % y los movimientos ya suman %: no se puede bajar más.',
        v_oc.cantidad, v_oc.unidad, v_ya_bajado
        using errcode = 'check_violation';
    end if;
    v_impedimento := gmp.impedimento_consumo(new.lote_insumo_id);
    if v_impedimento is not null then
      raise exception 'No se puede consumir de este lote. %', v_impedimento
        using errcode = 'check_violation';
    end if;
  elsif new.tipo = 'SALIDA_CONSUMO_PRODUCCION' then
    if new.documento_tipo is distinct from 'PEDIDO_CONSUMO' or new.documento_id is null then
      raise exception
        'El consumo de producción se registra terminando el pedido (comercial.terminar_pedido), no como movimiento suelto.'
        using errcode = 'check_violation';
    end if;

    select * into v_consumo from comercial.pedido_consumos where id = new.documento_id;
    if not found or v_consumo.insumo_id <> v_articulo.insumo_id then
      raise exception 'El movimiento de consumo no corresponde a un consumo registrado de este insumo.'
        using errcode = 'check_violation';
    end if;

    -- NUEVO en 20260924150200: se consume del stock que el consumo declara.
    if v_lote.tercero_id is distinct from v_consumo.tercero_id then
      raise exception 'El lote % no es del stock del que se declaró el consumo.', v_lote.numero_registro_interno
        using errcode = 'check_violation';
    end if;

    -- NUEVO (2026-11-26): cada movimiento en la unidad del consumo (el lote puede estar en otra).
    select coalesce(-sum(coalesce(comercial.convertir_cantidad(m.cantidad, l.unidad, v_consumo.unidad, comercial.densidad_insumo(v_consumo.insumo_id)), m.cantidad)), 0)
      into v_ya_bajado
      from comercial.movimientos_stock m
      join gmp.lotes_insumo l on l.id = m.lote_insumo_id
     where m.documento_id = v_consumo.id and m.tipo = 'SALIDA_CONSUMO_PRODUCCION';

    if v_ya_bajado - coalesce(comercial.convertir_cantidad(new.cantidad, v_lote.unidad, v_consumo.unidad, comercial.densidad_insumo(v_consumo.insumo_id)), new.cantidad)
       > v_consumo.cantidad_real + 0.0001 then
      raise exception
        'El consumo registrado es de % % y los movimientos ya suman %: no se puede bajar más.',
        v_consumo.cantidad_real, v_consumo.unidad, v_ya_bajado
        using errcode = 'check_violation';
    end if;

    v_impedimento := gmp.impedimento_consumo(new.lote_insumo_id);
    if v_impedimento is not null then
      raise exception 'No se puede consumir de este lote. %', v_impedimento
        using errcode = 'check_violation';
    end if;
  end if;

  -- ---- Anulación (RN-54) --------------------------------------------------
  if new.anula_a_movimiento_id is not null then
    select * into v_anulado
      from comercial.movimientos_stock
     where id = new.anula_a_movimiento_id;

    if not found then
      raise exception 'El movimiento que se pretende anular no existe.';
    end if;
    if v_anulado.anula_a_movimiento_id is not null then
      raise exception
        'No se anula una anulación. Si la corrección estuvo mal, corresponde un movimiento de ajuste con su motivo.'
        using errcode = 'check_violation';
    end if;
    if (new.articulo_id, new.lote_insumo_id, new.deposito_id)
       is distinct from
       (v_anulado.articulo_id, v_anulado.lote_insumo_id, v_anulado.deposito_id) then
      raise exception
        'El movimiento inverso tiene que caer sobre la misma posición (artículo, lote y depósito) que el que anula.'
        using errcode = 'check_violation';
    end if;
    if new.cantidad <> -v_anulado.cantidad then
      raise exception
        'El movimiento inverso tiene que ser exactamente el opuesto del original (% esperado, % recibido).',
        -v_anulado.cantidad, new.cantidad
        using errcode = 'check_violation';
    end if;
  end if;

  -- ---- El saldo no queda negativo -----------------------------------------
  perform pg_advisory_xact_lock(
    hashtextextended(
      new.articulo_id::text || '|' || new.lote_insumo_id::text || '|' || new.deposito_id::text,
      0
    )
  );

  select coalesce(sum(cantidad), 0) into v_saldo
    from comercial.movimientos_stock
   where articulo_id    = new.articulo_id
     and lote_insumo_id = new.lote_insumo_id
     and deposito_id    = new.deposito_id;

  if v_saldo + new.cantidad < 0 then
    raise exception
      'El movimiento dejaría el saldo en % (hay % y se quieren mover %) para el lote % en el depósito %. '
      'Si la existencia física no coincide con la registrada, corresponde un ajuste por diferencia de inventario.',
      v_saldo + new.cantidad, v_saldo, new.cantidad,
      v_lote.numero_registro_interno, v_deposito.numero
      using errcode = 'check_violation';
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION comercial.pasar_a_produccion(p_pedido_id uuid, p_origenes jsonb DEFAULT '[]'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_pedido  comercial.pedidos%rowtype;
  r         record;
  v_titular uuid;
begin
  if not core.es_rol('GERENCIA_PRODUCCION', 'DIRECCION_TECNICA') then
    raise exception 'Pasar un pedido a producción es de Gerencia de Producción.'
      using errcode = 'insufficient_privilege';
  end if;

  select * into v_pedido from comercial.pedidos where id = p_pedido_id for update;
  if not found then
    raise exception 'El pedido no existe.';
  end if;
  if v_pedido.estado <> 'CONFIRMADO' then
    raise exception 'Pasa a producción un pedido enviado (este está %).', v_pedido.estado
      using errcode = 'check_violation';
  end if;

  if v_pedido.tercero_id is not null then
    for r in
      select n.insumo_id,
             (select e ->> 'origen'
                from jsonb_array_elements(coalesce(p_origenes, '[]'::jsonb)) e
               where (e ->> 'insumo_id')::uuid = n.insumo_id
               limit 1) as origen
        from comercial.necesidad_pedido(p_pedido_id) n
    loop
      v_titular := case r.origen
                     when 'NAILSHOW' then null
                     when 'TERCERO'  then v_pedido.tercero_id
                     else comercial.origen_insumo(p_pedido_id, r.insumo_id)
                   end;
      insert into comercial.pedido_origen_insumos (pedido_id, insumo_id, tercero_id)
      values (p_pedido_id, r.insumo_id, v_titular)
      on conflict (pedido_id, insumo_id) do nothing;
    end loop;
  end if;

  update comercial.pedidos set estado = 'EN_PRODUCCION' where id = p_pedido_id;
end;
$function$;

-- comercial.registrar_conteo: va en 20261208100400 (db-stock-unidades), sobre la definición vigente.

CREATE OR REPLACE FUNCTION comercial.terminar_pedido(p_pedido_id uuid, p_consumos jsonb DEFAULT '[]'::jsonb, p_produccion jsonb DEFAULT NULL::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_pedido    comercial.pedidos%rowtype;
  r           record;
  v_consumo   uuid;
  v_articulo  uuid;
  v_restante  numeric(16,4);
  v_toma      numeric(16,4);
  v_saldo_ficha numeric;  -- NUEVO (2026-11-26)
  v_titular   uuid;
  v_propio    uuid;
  v_nombre_titular text;
  pos         record;
  res         record;
  ep          record;
  v_dep       uuid;
  ren         record;
  et          record;
  v_falta_et  numeric(14,4);
begin
  if not core.es_rol('GERENCIA_PRODUCCION', 'DIRECCION_TECNICA') then
    raise exception 'Terminar un pedido es de Gerencia de Producción.'
      using errcode = 'insufficient_privilege';
  end if;

  select * into v_pedido from comercial.pedidos where id = p_pedido_id for update;
  if not found then
    raise exception 'El pedido no existe.';
  end if;
  if v_pedido.estado not in ('CONFIRMADO', 'EN_PRODUCCION') then
    raise exception 'Solo se termina un pedido enviado o en producción (este está %).', v_pedido.estado
      using errcode = 'check_violation';
  end if;
  if not exists (select 1 from comercial.pedido_renglones where pedido_id = p_pedido_id and not anulado) then
    raise exception 'El pedido no tiene productos.' using errcode = 'check_violation';
  end if;
  -- NUEVO en 20261028140000: con una orden que se envasa por tandas, el
  -- pedido se termina cuando termina la orden (si no, se descuenta y se carga
  -- dos veces).
  if exists (select 1 from comercial.pedido_ordenes po
               join gmp.ordenes_produccion o on o.id = po.orden_id
              where po.pedido_id = p_pedido_id and o.estado = 'ABIERTA'
                and exists (select 1 from gmp.orden_tandas t where t.orden_id = o.id)) then
    raise exception 'La orden de este pedido se está envasando por días: terminá la orden y después el pedido.'
      using errcode = 'check_violation';
  end if;

  -- NUEVO en 20261021120000: los envases etiquetados que cubren el pedido.
  if v_pedido.tercero_id is null then
    for ren in
      select producto_id, cantidad
        from comercial.pedido_renglones
       where pedido_id = p_pedido_id and not anulado
    loop
      -- Dos pedidos del mismo producto terminándose a la vez no toman el
      -- mismo etiquetado. Lock por producto: etiquetados no admite UPDATE,
      -- así que FOR UPDATE no es posible.
      perform pg_advisory_xact_lock(hashtextextended('etiquetado|' || ren.producto_id::text, 0));
      -- NUEVO en 20261028140000: lo que envasaron las tandas ya tiene envase y etiqueta.
      v_falta_et := greatest(ren.cantidad - comercial.unidades_por_tandas(p_pedido_id, ren.producto_id), 0);
      for et in
        select s.etiquetado_id, s.saldo
          from comercial.v_etiquetados_saldo s
         where s.producto_id = ren.producto_id and s.saldo > 0
         order by s.fecha, s.registrado_en
      loop
        exit when v_falta_et <= 0;
        insert into comercial.pedido_etiquetados (pedido_id, etiquetado_id, producto_id, cantidad)
        values (p_pedido_id, et.etiquetado_id, ren.producto_id, least(v_falta_et, et.saldo));
        v_falta_et := v_falta_et - least(v_falta_et, et.saldo);
      end loop;
    end loop;
  end if;

  for r in
    with teorico as (
      select n.insumo_id, n.necesario from comercial.necesidad_pedido_neta(p_pedido_id) n
    ),
    informado as (
      select (e ->> 'insumo_id')::uuid        as insumo_id,
             (e ->> 'cantidad')::numeric      as cantidad,
             nullif(btrim(e ->> 'motivo'), '') as motivo,
             nullif(e ->> 'origen', '')        as origen
        from jsonb_array_elements(coalesce(p_consumos, '[]'::jsonb)) e
    )
    select
      coalesce(t.insumo_id, i.insumo_id)       as insumo_id,
      coalesce(t.necesario, 0)                 as teorica,
      coalesce(i.cantidad, t.necesario)        as usada,
      i.motivo,
      i.origen,
      c.nombre,
      c.unidad_medida,
      c.tercero_id                             as propio
    from teorico t
    full join informado i on i.insumo_id = t.insumo_id
    join gmp.insumos_catalogo c on c.id = coalesce(t.insumo_id, i.insumo_id)
    order by c.nombre
  loop
    if r.usada is null or r.usada < 0 then
      raise exception 'La cantidad usada de % no es válida.', r.nombre using errcode = 'check_violation';
    end if;
    if r.usada <> r.teorica and r.motivo is null then
      raise exception 'Usaste % % de % y la receta dice %: escribí el motivo de la diferencia.',
        r.usada, coalesce(r.unidad_medida, ''), r.nombre, r.teorica
        using errcode = 'check_violation';
    end if;
    if r.unidad_medida is null then
      raise exception 'El insumo % no tiene unidad de medida confirmada en el catálogo.', r.nombre
        using errcode = 'check_violation';
    end if;

    v_titular := case r.origen
                   when 'NAILSHOW' then null
                   when 'TERCERO'  then v_pedido.tercero_id
                   else comercial.origen_insumo(p_pedido_id, r.insumo_id)
                 end;
    if v_titular is not null and v_titular is distinct from v_pedido.tercero_id then
      raise exception 'No se consume material de un cliente tercerizado para otro (%).', r.nombre
        using errcode = 'check_violation';
    end if;
    if r.propio is not null and v_titular is distinct from r.propio then
      raise exception '«%» es propio del cliente tercerizado: sale de su stock.', r.nombre
        using errcode = 'check_violation';
    end if;
    v_nombre_titular := coalesce((select nombre from gmp.terceros where id = v_titular), 'Nail Show');

    insert into comercial.pedido_consumos
      (pedido_id, insumo_id, unidad, cantidad_teorica, cantidad_real, motivo_diferencia, tercero_id)
    values
      (p_pedido_id, r.insumo_id, r.unidad_medida, r.teorica, r.usada, r.motivo, v_titular)
    returning id into v_consumo;

    continue when r.usada = 0;

    v_articulo := comercial.articulo_de_insumo(r.insumo_id);
    v_restante := r.usada;

    for pos in
      select s.lote_insumo_id, s.deposito_id, s.saldo, l.unidad
        from comercial.v_saldos_stock s
        join gmp.lotes_insumo l on l.id = s.lote_insumo_id
       where s.articulo_id = v_articulo
         and s.saldo > 0
         and l.tercero_id is not distinct from v_titular
         and gmp.lote_consumible(s.lote_insumo_id)
       order by l.plazo_validez nulls last, l.creado_en, l.numero_registro_interno, s.deposito_id
    loop
      -- NUEVO (2026-11-26): lote en otra unidad que la ficha: se convierte.
      v_saldo_ficha := comercial.convertir_cantidad(pos.saldo, pos.unidad, r.unidad_medida,
                         comercial.densidad_insumo(r.insumo_id));
      if v_saldo_ficha is null then
        raise exception 'El lote de % está en % y la receta en %: para convertirlo hace falta la densidad. Cargala en Densidades y volvé a intentar.',
          r.nombre, pos.unidad, r.unidad_medida using errcode = 'check_violation';
      end if;

      v_toma := least(v_restante, v_saldo_ficha);
      insert into comercial.movimientos_stock
        (articulo_id, lote_insumo_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id)
      values
        (v_articulo, pos.lote_insumo_id, pos.deposito_id, 'SALIDA_CONSUMO_PRODUCCION', -(case when v_toma >= round(v_saldo_ficha, 4) then pos.saldo
                else least(pos.saldo, round(comercial.convertir_cantidad(v_toma, r.unidad_medida, pos.unidad,
                           comercial.densidad_insumo(r.insumo_id)), 4)) end),
         format('Pedido %s — %s', v_pedido.numero, v_pedido.cliente), 'PEDIDO_CONSUMO', v_consumo);
      v_restante := v_restante - v_toma;
      exit when v_restante <= 0;
    end loop;

    if v_restante > 0 then
      raise exception
        'No alcanza el stock de % de % (%): faltan % %. No se descontó nada del pedido. '
        'Si el material está en planta, falta registrarlo: recepción o ajuste de inventario.',
        v_nombre_titular, r.nombre, (select codigo_interno from gmp.insumos_catalogo where id = r.insumo_id),
        v_restante, r.unidad_medida
        using errcode = 'check_violation';
    end if;

    v_restante := r.usada;
    for res in
      select id, cantidad - consumido as pendiente
        from comercial.reservas_stock
       where insumo_id = r.insumo_id
         and tercero_id is not distinct from v_titular
         and para_tercero_id is not distinct from v_pedido.tercero_id
         and (pedido_id is null or pedido_id = p_pedido_id)
         and not liberada and vence_en > now()
       order by (pedido_id is null), vence_en, creado_en
       for update
    loop
      exit when v_restante <= 0;
      v_toma := least(v_restante, res.pendiente);
      update comercial.reservas_stock set consumido = consumido + v_toma where id = res.id;
      v_restante := v_restante - v_toma;
    end loop;
  end loop;

  update comercial.reservas_stock
     set liberada = true
   where pedido_id = p_pedido_id and not liberada;

  update comercial.pedidos set estado = 'CUMPLIDO' where id = p_pedido_id;

  -- NUEVO en 20260929110000: cuánto se produjo y adónde va.
  if v_pedido.tercero_id is null then
    perform set_config('comercial.terminando_pedido', p_pedido_id::text, true);

    if p_produccion is null or jsonb_array_length(p_produccion) = 0 then
      insert into comercial.movimientos_pt (producto_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id)
      select rr.producto_id,
             coalesce(v_pedido.destino_deposito_id, (select id from gmp.depositos where numero = 'PTF')),
             'ENTRADA_PRODUCCION',
             sum(rr.cantidad),
             format('Producción del pedido %s — %s', v_pedido.numero, v_pedido.cliente),
             'PEDIDO',
             p_pedido_id
        from comercial.pedido_renglones rr
       where rr.pedido_id = p_pedido_id and not rr.anulado
       group by rr.producto_id;
    else
      for ep in
        select (x ->> 'producto_id')::uuid                    as producto_id,
               (x ->> 'cantidad')::numeric                    as cantidad,
               coalesce(nullif(x ->> 'deposito', ''), 'PTF')  as deposito
          from jsonb_array_elements(p_produccion) x
      loop
        if ep.cantidad is null or ep.cantidad < 0 then
          raise exception 'La cantidad producida no es válida.' using errcode = 'check_violation';
        end if;
        continue when ep.cantidad = 0;
        select id into v_dep from gmp.depositos where numero = ep.deposito and numero in ('PTF', 'C5') and activo;
        if v_dep is null then
          raise exception 'Lo producido va a la fábrica (PTF) o a Calle 5 (C5).' using errcode = 'check_violation';
        end if;
        insert into comercial.movimientos_pt (producto_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id)
        values (ep.producto_id, v_dep, 'ENTRADA_PRODUCCION', ep.cantidad,
                format('Producción del pedido %s — %s', v_pedido.numero, v_pedido.cliente), 'PEDIDO', p_pedido_id);
      end loop;
    end if;

    -- Lo producido para un cliente que va a Calle 5 queda reservado para su
    -- pedido, hasta lo pedido: si no, se lo puede llevar otro.
    if not v_pedido.para_stock then
      insert into comercial.reservas_pt (producto_id, deposito_id, pedido_id, cantidad, observacion)
      select m.producto_id, m.deposito_id, p_pedido_id,
             least(sum(m.cantidad), (select sum(rr.cantidad) from comercial.pedido_renglones rr
                                      where rr.pedido_id = p_pedido_id and rr.producto_id = m.producto_id and not rr.anulado)),
             format('Producido para el pedido %s', v_pedido.numero)
        from comercial.movimientos_pt m
        join gmp.depositos d on d.id = m.deposito_id and d.numero = 'C5'
       where m.documento_tipo = 'PEDIDO' and m.documento_id = p_pedido_id and m.tipo = 'ENTRADA_PRODUCCION'
       group by m.producto_id, m.deposito_id;
    end if;

    perform set_config('comercial.terminando_pedido', '', true);
  end if;
end;
$function$;

-- v_escala_descuento con la fecha de Argentina (CURRENT_DATE es UTC).
create or replace view comercial.v_escala_descuento as
 SELECT desde_monto,
    porcentaje,
    cargado_en,
    vigente_desde,
    carga
   FROM comercial.escalas_descuento
  WHERE (carga = ( SELECT escalas_descuento_1.carga
           FROM comercial.escalas_descuento escalas_descuento_1
          WHERE (escalas_descuento_1.vigente_desde <= comercial.hoy())
          ORDER BY escalas_descuento_1.vigente_desde DESC, escalas_descuento_1.carga DESC
         LIMIT 1))
  ORDER BY desde_monto;

-- CREATE OR REPLACE VIEW descarta las opciones de la vista: se restituye security_invoker
-- (la vista respeta RLS de quien consulta, igual que antes de este cambio).
alter view comercial.v_escala_descuento set (security_invoker = true);
