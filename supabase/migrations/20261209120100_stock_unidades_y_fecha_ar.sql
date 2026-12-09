-- Propósito: corregir errores de cálculo de stock y unidades hallados en la auditoría
--   db-stock-unidades (2026-12-08):
--   1) Los saldos agregados por insumo (v_saldo_consumible, v_stock_por_articulo,
--      v_stock_tercero) sumaban lotes en unidades distintas como si fueran la misma
--      (136PRE mostraba 10 546 «l» cuando son ~51,9 L; VAS001 63 kg cuando son ~56,9 kg).
--      Ahora cada lote se pasa a la unidad de la ficha (con la densidad del insumo).
--      Esto alcanza a disponible_para, fn_validar_reserva, faltantes_por_titular,
--      v_disponible_por_insumo y al aviso de stock mínimo.
--   2) registrar_conteo comparaba la unidad del lote con la de la ficha sin normalizar
--      («Unidades» ≠ «UNIDAD»): impedía contar 9382GT30 y 9382TP20-. Se normaliza.
--   3) La base corre en UTC: current_date daba «mañana» entre las 21:00 y las 24:00
--      de Buenos Aires. Afectaba el vencimiento de lotes (impedimento_*), la fecha por
--      defecto de facturas, la fecha_pedido al reservar todo y los defaults de
--      pedidos.fecha, escalas_descuento.vigente_desde y usuarios.fecha_alta.
-- Reglas: RN-51 (solo se usa/vende lo despachable y no vencido), RN-52, RN-54.
-- Fecha: 2026-12-08
-- Nota: no toca datos ni firmas; solo definiciones de funciones/vistas y defaults.

-- ===== 1. Helpers de unidad ======================================================
create or replace function comercial.unidad_canonica(p_unidad text)
returns text language sql immutable set search_path to ''
as $f$
  select case lower(btrim(p_unidad)) when 'unidades' then 'unidad' when 'u' then 'unidad' when 'un' then 'unidad'
              else lower(btrim(p_unidad)) end;
$f$;

-- Saldo de un lote en la unidad de la ficha. Sin densidad (o dimensión incompatible)
-- queda el número tal cual, como antes: nunca se pierde stock del conteo.
create or replace function comercial.saldo_en_ficha(p_saldo numeric, p_unidad_lote text, p_unidad_ficha text, p_insumo_id uuid)
returns numeric language sql stable set search_path to ''
as $f$
  select case
           when comercial.unidad_canonica(p_unidad_lote) is not distinct from comercial.unidad_canonica(p_unidad_ficha) then p_saldo
           else coalesce(comercial.convertir_cantidad(p_saldo, p_unidad_lote, p_unidad_ficha, comercial.densidad_insumo(p_insumo_id)), p_saldo)
         end;
$f$;

revoke all on function comercial.unidad_canonica(text) from public, anon;
revoke all on function comercial.saldo_en_ficha(numeric, text, text, uuid) from public, anon;
grant execute on function comercial.unidad_canonica(text) to authenticated;
grant execute on function comercial.saldo_en_ficha(numeric, text, text, uuid) to authenticated;

-- ===== 2. Vistas de saldo en la unidad de la ficha ===============================
create or replace view comercial.v_saldo_consumible with (security_invoker = true) as
SELECT a.insumo_id,
    l.tercero_id,
    sum(comercial.saldo_en_ficha(s.saldo, s.unidad, i.unidad_medida, a.insumo_id)) AS saldo,
    COALESCE(sum(comercial.saldo_en_ficha(s.saldo, s.unidad, i.unidad_medida, a.insumo_id)) FILTER (WHERE (l.estado = 'SALDO_APERTURA'::gmp.estado_calidad_enum)), (0)::numeric) AS saldo_apertura
   FROM (((comercial.v_saldos_stock s
     JOIN comercial.articulos a ON ((a.id = s.articulo_id)))
     JOIN gmp.insumos_catalogo i ON ((i.id = a.insumo_id)))
     JOIN gmp.lotes_insumo l ON ((l.id = s.lote_insumo_id)))
  WHERE ((s.saldo > (0)::numeric) AND gmp.lote_consumible(s.lote_insumo_id))
  GROUP BY a.insumo_id, l.tercero_id;

create or replace view comercial.v_stock_por_articulo with (security_invoker = true) as
SELECT a.id AS articulo_id,
    a.sku,
    a.stock_minimo,
    a.activo,
    i.id AS insumo_id,
    i.codigo_interno,
    i.nombre AS insumo_nombre,
    i.tipo AS insumo_tipo,
    i.unidad_medida,
    i.es_inflamable,
    COALESCE(sum(comercial.saldo_en_ficha(s.saldo, s.unidad, i.unidad_medida, i.id)), (0)::numeric) AS saldo_total,
    COALESCE(sum(comercial.saldo_en_ficha(s.saldo, s.unidad, i.unidad_medida, i.id)) FILTER (WHERE (l.estado = 'APROBADO'::gmp.estado_calidad_enum)), (0)::numeric) AS saldo_aprobado,
    COALESCE(sum(comercial.saldo_en_ficha(s.saldo, s.unidad, i.unidad_medida, i.id)) FILTER (WHERE ((l.estado = 'APROBADO'::gmp.estado_calidad_enum) AND gmp.lote_despachable(l.id))), (0)::numeric) AS saldo_despachable,
    count(DISTINCT s.lote_insumo_id) FILTER (WHERE (s.saldo > (0)::numeric)) AS lotes_con_saldo,
    count(DISTINCT s.deposito_id) FILTER (WHERE (s.saldo > (0)::numeric)) AS depositos,
    min(l.plazo_validez) FILTER (WHERE (s.saldo > (0)::numeric)) AS vence_primero,
    max(s.ultimo_movimiento) AS ultimo_movimiento,
    ((a.stock_minimo IS NOT NULL) AND (COALESCE(sum(comercial.saldo_en_ficha(s.saldo, s.unidad, i.unidad_medida, i.id)), (0)::numeric) < a.stock_minimo)) AS bajo_minimo
   FROM ((comercial.articulos a
     JOIN gmp.insumos_catalogo i ON ((i.id = a.insumo_id)))
     LEFT JOIN (comercial.v_saldos_stock s
     JOIN gmp.lotes_insumo l ON (((l.id = s.lote_insumo_id) AND (l.tercero_id IS NULL)))) ON ((s.articulo_id = a.id)))
  WHERE (i.tercero_id IS NULL)
  GROUP BY a.id, a.sku, a.stock_minimo, a.activo, i.id, i.codigo_interno, i.nombre, i.tipo, i.unidad_medida, i.es_inflamable;

create or replace view comercial.v_stock_tercero with (security_invoker = true) as
WITH saldos AS (
         SELECT l.tercero_id,
            a.insumo_id,
            sum(comercial.saldo_en_ficha(s_1.saldo, s_1.unidad, ic.unidad_medida, a.insumo_id)) AS saldo_total,
            sum(comercial.saldo_en_ficha(s_1.saldo, s_1.unidad, ic.unidad_medida, a.insumo_id)) FILTER (WHERE gmp.lote_consumible(s_1.lote_insumo_id)) AS saldo_consumible,
            count(DISTINCT s_1.lote_insumo_id) FILTER (WHERE (s_1.saldo > (0)::numeric)) AS lotes,
            min(l.plazo_validez) FILTER (WHERE (s_1.saldo > (0)::numeric)) AS vence_primero
           FROM (((comercial.v_saldos_stock s_1
             JOIN comercial.articulos a ON ((a.id = s_1.articulo_id)))
             JOIN gmp.insumos_catalogo ic ON ((ic.id = a.insumo_id)))
             JOIN gmp.lotes_insumo l ON ((l.id = s_1.lote_insumo_id)))
          WHERE (l.tercero_id IS NOT NULL)
          GROUP BY l.tercero_id, a.insumo_id
        ), reservado AS (
         SELECT reservas_stock.tercero_id,
            reservas_stock.insumo_id,
            sum((reservas_stock.cantidad - reservas_stock.consumido)) AS reservado
           FROM comercial.reservas_stock
          WHERE ((NOT reservas_stock.liberada) AND (reservas_stock.vence_en > now()) AND (reservas_stock.tercero_id IS NOT NULL))
          GROUP BY reservas_stock.tercero_id, reservas_stock.insumo_id
        )
 SELECT s.tercero_id,
    s.insumo_id,
    i.codigo_interno,
    i.nombre AS insumo_nombre,
    i.tipo AS insumo_tipo,
    i.unidad_medida,
    (i.tercero_id IS NOT NULL) AS propio,
    s.saldo_total,
    COALESCE(s.saldo_consumible, (0)::numeric) AS saldo_consumible,
    (s.saldo_total - COALESCE(s.saldo_consumible, (0)::numeric)) AS saldo_no_disponible,
    COALESCE(r.reservado, (0)::numeric) AS reservado,
    GREATEST((COALESCE(s.saldo_consumible, (0)::numeric) - COALESCE(r.reservado, (0)::numeric)), (0)::numeric) AS disponible,
    s.lotes,
    s.vence_primero
   FROM ((saldos s
     JOIN gmp.insumos_catalogo i ON ((i.id = s.insumo_id)))
     LEFT JOIN reservado r ON (((r.tercero_id = s.tercero_id) AND (r.insumo_id = s.insumo_id))));

create or replace view comercial.v_existencias with (security_invoker = true) as
SELECT s.articulo_id,
    a.sku,
    a.stock_minimo,
    i.id AS insumo_id,
    i.codigo_interno,
    i.nombre AS insumo_nombre,
    i.tipo AS insumo_tipo,
    i.es_inflamable,
    s.lote_insumo_id,
    l.numero_registro_interno,
    l.lote_proveedor,
    l.estado,
    gmp.color_rotulo(l.estado) AS color_rotulo,
    l.plazo_validez,
    s.deposito_id,
    d.numero AS deposito_numero,
    d.nombre AS deposito_nombre,
    d.es_exterior AS deposito_es_exterior,
    s.unidad,
    s.saldo,
    s.movimientos,
    s.ultimo_movimiento,
    gmp.impedimento_despacho(s.lote_insumo_id) AS impedimento_despacho,
    ((l.plazo_validez IS NOT NULL) AND (l.plazo_validez <= (comercial.hoy() + 90))) AS vence_en_90_dias,
    l.tercero_id,
    t.nombre AS tercero_nombre
   FROM (((((comercial.v_saldos_stock s
     JOIN comercial.articulos a ON ((a.id = s.articulo_id)))
     JOIN gmp.insumos_catalogo i ON ((i.id = a.insumo_id)))
     JOIN gmp.lotes_insumo l ON ((l.id = s.lote_insumo_id)))
     JOIN gmp.depositos d ON ((d.id = s.deposito_id)))
     LEFT JOIN gmp.terceros t ON ((t.id = l.tercero_id)));

-- ===== 3. registrar_conteo: unidades normalizadas ================================
CREATE OR REPLACE FUNCTION comercial.registrar_conteo(p_insumo_id uuid, p_cantidad numeric, p_observacion text DEFAULT NULL::text, p_provisorio boolean DEFAULT false)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_insumo      gmp.insumos_catalogo%rowtype;
  v_lote        gmp.lotes_insumo%rowtype;
  v_migracion   uuid;
  v_articulo    uuid;
  v_total       numeric(16,4);
  v_otra_unidad numeric(16,4);
  v_en_apertura numeric(16,4);
  v_diferencia  numeric(16,4);
  v_resto       numeric(16,4);
  v_toma        numeric(16,4);
  v_conteo      uuid;
  v_motivo      text;
  r             record;
begin
  if not core.es_rol('DIRECCION_TECNICA', 'ADMINISTRACION', 'GERENCIA_PRODUCCION', 'GERENCIA') then
    raise exception 'Actualizar el stock de un insumo es de DT, Administración, Gerencia o Gerencia de Producción.'
      using errcode = 'insufficient_privilege';
  end if;
  if p_cantidad is null or p_cantidad < 0 then
    raise exception 'La cantidad contada tiene que ser cero o más.' using errcode = 'check_violation';
  end if;

  select * into v_insumo from gmp.insumos_catalogo where id = p_insumo_id;
  if not found then
    raise exception 'El insumo no existe.';
  end if;
  if v_insumo.unidad_medida is null then
    raise exception 'El insumo % no tiene unidad de medida confirmada: no se puede contar.', v_insumo.codigo_interno
      using errcode = 'check_violation';
  end if;

  select * into v_lote
    from gmp.lotes_insumo
   where insumo_id = p_insumo_id
     and estado = 'SALDO_APERTURA'
     and comercial.unidad_canonica(unidad) = comercial.unidad_canonica(v_insumo.unidad_medida)
   order by creado_en desc
   limit 1;
  if not found then
    select id into v_migracion from gmp.migracion_apertura order by ejecutada_en limit 1;
    if v_migracion is null then
      raise exception 'No hay carga de saldo de apertura: el stock no tiene lote donde asentarse.';
    end if;
    insert into gmp.lotes_insumo (
      insumo_id, estado, migracion_apertura_id, cantidad_unidades, cantidad_no_declarada,
      lote_proveedor, unidad
    ) values (
      p_insumo_id, 'SALDO_APERTURA', v_migracion, 0, true,
      'SALDO DE APERTURA — creado al actualizar el stock desde Stock', v_insumo.unidad_medida
    )
    returning * into v_lote;
  end if;

  v_articulo := comercial.articulo_de_insumo(p_insumo_id);

  select coalesce(sum(s.saldo) filter (where comercial.unidad_canonica(l.unidad) = comercial.unidad_canonica(v_insumo.unidad_medida)), 0),
         coalesce(sum(s.saldo) filter (where comercial.unidad_canonica(l.unidad) <> comercial.unidad_canonica(v_insumo.unidad_medida)), 0),
         coalesce(sum(s.saldo) filter (where s.lote_insumo_id = v_lote.id and s.deposito_id = v_lote.deposito_actual_id), 0)
    into v_total, v_otra_unidad, v_en_apertura
    from comercial.v_saldos_stock s
    join gmp.lotes_insumo l on l.id = s.lote_insumo_id
   where s.articulo_id = v_articulo;

  if v_otra_unidad <> 0 then
    raise exception
      'El insumo % tiene saldo registrado en otra unidad que la del catálogo (%): hay que llevar ese lote a cero antes de contar.',
      v_insumo.codigo_interno, v_insumo.unidad_medida
      using errcode = 'check_violation';
  end if;

  v_diferencia := p_cantidad - v_total;

  insert into comercial.conteos_inventario
    (insumo_id, unidad, cantidad_contada, saldo_previo, provisorio, observacion)
  values
    (p_insumo_id, v_insumo.unidad_medida, p_cantidad, v_total, p_provisorio, nullif(btrim(p_observacion), ''))
  returning id into v_conteo;

  if v_diferencia = 0 then
    return 0;
  end if;

  v_motivo := case when p_provisorio then 'Saldo provisorio' else 'Conteo físico' end
              || format(': %s %s contados, había %s', p_cantidad, v_insumo.unidad_medida, v_total)
              || coalesce('. ' || nullif(btrim(p_observacion), ''), '');

  -- Sobra, o falta y el saldo de apertura alcanza: un ajuste sobre ese lote.
  if v_diferencia > 0 or v_en_apertura + v_diferencia >= 0 then
    insert into comercial.movimientos_stock
      (articulo_id, lote_insumo_id, deposito_id, tipo, cantidad, motivo, motivo_tipo,
       documento_tipo, documento_id)
    values
      (v_articulo, v_lote.id, v_lote.deposito_actual_id,
       case when v_diferencia > 0 then 'ENTRADA_AJUSTE' else 'SALIDA_AJUSTE' end::comercial.tipo_movimiento_enum,
       v_diferencia, v_motivo, 'DIFERENCIA_DE_INVENTARIO', 'CONTEO', v_conteo);
    return v_diferencia;
  end if;

  -- Falta más de lo que hay en el saldo de apertura: se vacía ese y el resto
  -- sale de los demás lotes con saldo, del más viejo al más nuevo.
  v_resto := -v_diferencia;
  for r in
    select s.lote_insumo_id, s.deposito_id, s.saldo
      from comercial.v_saldos_stock s
      join gmp.lotes_insumo l on l.id = s.lote_insumo_id
     where s.articulo_id = v_articulo and s.saldo > 0
     order by (s.lote_insumo_id = v_lote.id and s.deposito_id = v_lote.deposito_actual_id) desc,
              l.creado_en, s.deposito_id
  loop
    exit when v_resto <= 0;
    v_toma := least(v_resto, r.saldo);
    insert into comercial.movimientos_stock
      (articulo_id, lote_insumo_id, deposito_id, tipo, cantidad, motivo, motivo_tipo,
       documento_tipo, documento_id)
    values
      (v_articulo, r.lote_insumo_id, r.deposito_id, 'SALIDA_AJUSTE', -v_toma, v_motivo,
       'DIFERENCIA_DE_INVENTARIO', 'CONTEO', v_conteo);
    v_resto := v_resto - v_toma;
  end loop;

  return v_diferencia;
end;
$function$;

-- ===== 4. Fecha de Buenos Aires en vez de la UTC del servidor ===================
CREATE OR REPLACE FUNCTION comercial.cargar_factura_venta(p_factura jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dep      uuid;
  v_factura  uuid;
  v_numero   text := nullif(btrim(p_factura ->> 'numero'), '');
  v_tipo     text := upper(coalesce(nullif(btrim(p_factura ->> 'tipo'), ''), 'X'));
  v_emisor   text := coalesce(btrim(p_factura ->> 'emisor_cuit'), '');
  v_canal    text := upper(btrim(p_factura ->> 'canal'));
  v_motivo   text;
  r          record;
  v_ok       numeric;
  v_hay      numeric;
  v_negativos jsonb;
  v_sin_catalogo text;
begin
  if not core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION') then
    raise exception 'Cargar una factura de venta es de Despacho, Ventas, Administración o Gerencia de Producción.'
      using errcode = 'insufficient_privilege';
  end if;
  if v_numero is null then
    raise exception 'Falta el número de la factura.' using errcode = 'check_violation';
  end if;
  if v_canal is null or v_canal not in ('EDUCADORES', 'MINORISTA') then
    raise exception 'Sin pedido, la factura es de Educadores o Minorista; la mayorista va con su pedido.'
      using errcode = 'check_violation';
  end if;
  -- NUEVO (2026-12-09): criterio único en factura_vigente_igual.
  if comercial.factura_vigente_igual(null, v_tipo, v_emisor, v_numero) is not null then
    raise exception 'La factura % % ya está cargada. Si la modificaste, usá «Actualizar la factura cargada».', v_tipo, v_numero
      using errcode = 'unique_violation';
  end if;
  if jsonb_array_length(coalesce(p_factura -> 'renglones', '[]'::jsonb)) = 0 then
    raise exception 'La factura no tiene renglones.' using errcode = 'check_violation';
  end if;

  -- Educadores y Minorista salen de Berna (pedido del 2026-11-18).
  select id into v_dep from gmp.depositos where numero = 'BER' and activo;
  if v_dep is null then
    raise exception 'No existe el depósito de Berna (BER).';
  end if;
  v_motivo := format('Factura %s %s — %s, %s', v_tipo, v_numero, initcap(v_canal),
                     coalesce(nullif(btrim(p_factura ->> 'cliente'), ''), 'sin cliente'));

  -- NUEVO (2026-11-25): la huella del PDF.
  insert into comercial.facturas_x (pdf_sha256, numero, fecha, pedido_id, deposito_id, cliente, total, tipo, emisor_cuit, canal)
  values (nullif(p_factura ->> 'pdf_sha256', ''), v_numero, coalesce((p_factura ->> 'fecha')::date, comercial.hoy()), null, v_dep,
          nullif(btrim(p_factura ->> 'cliente'), ''), (p_factura ->> 'total')::numeric, v_tipo, v_emisor, v_canal)
  returning id into v_factura;

  insert into comercial.facturas_x_renglones
    (factura_id, orden, codigo, producto_id, descripcion, cantidad, precio_unitario, bonificacion_pct, subtotal)
  select v_factura, x.ord::integer, btrim(x.e ->> 'codigo'),
         (select p.id from gmp.productos p
           where replace(upper(p.codigo_interno), ' ', '') = replace(upper(x.e ->> 'codigo'), ' ', '')
             and p.tercero_id is null
           limit 1),
         x.e ->> 'descripcion', (x.e ->> 'cantidad')::numeric, (x.e ->> 'precio_unitario')::numeric,
         (x.e ->> 'bonificacion_pct')::numeric, (x.e ->> 'subtotal')::numeric
    from jsonb_array_elements(p_factura -> 'renglones') with ordinality as x(e, ord);

  select string_agg(distinct codigo, ', ') into v_sin_catalogo
    from comercial.facturas_x_renglones where factura_id = v_factura and producto_id is null;

  -- Sale todo lo facturado: primero de lotes despachables (RN-51, el criterio
  -- de asignar_lotes_pt, con su lock); lo que no alcanza, sin lote y marcado.
  for r in
    select producto_id, sum(cantidad) as cantidad
      from comercial.facturas_x_renglones
     where factura_id = v_factura and producto_id is not null and cantidad > 0
     group by producto_id
     order by producto_id
  loop
    perform pg_advisory_xact_lock(hashtextextended('pt|' || v_dep::text || '|' || r.producto_id::text, 0));
    select coalesce(sum(s), 0) into v_ok
      from (select sum(m.cantidad) s, m.orden_id
              from comercial.movimientos_pt m
             where m.deposito_id = v_dep and m.producto_id = r.producto_id
             group by m.orden_id
            having sum(m.cantidad) > 0) g
     where g.orden_id is null or gmp.lote_despachable(g.orden_id);
    v_hay := least(r.cantidad, v_ok);
    if v_hay > 0 then
      insert into comercial.movimientos_pt
        (producto_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id)
      values (r.producto_id, v_dep, 'SALIDA_VENTA', -v_hay, v_motivo, 'FACTURA_X', v_factura);
    end if;
    if r.cantidad > v_hay then
      perform set_config('comercial.lote_pt_asignado', '1', true);
      insert into comercial.movimientos_pt
        (producto_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id)
      values (r.producto_id, v_dep, 'SALIDA_VENTA', -(r.cantidad - v_hay),
              v_motivo || ': sin stock en el sistema, queda para contar', 'FACTURA_X', v_factura);
      perform set_config('comercial.lote_pt_asignado', '', true);
    end if;
  end loop;

  select jsonb_agg(jsonb_build_object('producto_id', s.producto_id, 'codigo', p.codigo_interno,
                                      'producto', p.nombre, 'saldo', s.saldo) order by p.codigo_interno)
    into v_negativos
    from (select m.producto_id, sum(m.cantidad) as saldo
            from comercial.movimientos_pt m
           where m.deposito_id = v_dep
             and m.producto_id in (select producto_id from comercial.facturas_x_renglones
                                    where factura_id = v_factura and producto_id is not null)
           group by m.producto_id
          having sum(m.cantidad) < 0) s
    join gmp.productos p on p.id = s.producto_id;

  return jsonb_build_object('factura_id', v_factura, 'deposito_id', v_dep,
                            'negativos', coalesce(v_negativos, '[]'::jsonb),
                            'sin_catalogo', v_sin_catalogo);
end;
$function$;

CREATE OR REPLACE FUNCTION comercial.cargar_factura_x(p_pedido_id uuid, p_factura jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_pedido   comercial.pedidos%rowtype;
  v_dep      uuid;
  v_factura  uuid;
  v_despacho uuid;
  v_numero   text := nullif(btrim(p_factura ->> 'numero'), '');
  -- NUEVO (2026-12-09): tipo y CUIT del emisor, como cargar_factura_venta.
  v_tipo     text := upper(coalesce(nullif(btrim(p_factura ->> 'tipo'), ''), 'X'));
  v_emisor   text := coalesce(btrim(p_factura ->> 'emisor_cuit'), '');
  v_motivo   text;
  r          record;
  res        record;
  v_dif      numeric;
  v_ok       numeric;
  v_hay      numeric;
  v_rest     numeric;
  v_toma     numeric;
  v_negativos jsonb;
  v_sin_catalogo text;
  v_dev      uuid;
  v_dev_lote uuid;
begin
  -- Ventas también puede cargarla: sigue haciendo todo lo que hacía (D-factura-x-1).
  -- D-factura-x-2: también Gerencia de Producción (Naza, pedido del 2026-11-24).
  if not core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION') then
    raise exception 'Cargar una factura X es de Despacho, Ventas, Administración o Gerencia de Producción.' using errcode = 'insufficient_privilege';
  end if;
  if v_numero is null then
    raise exception 'Falta el número de la factura.' using errcode = 'check_violation';
  end if;
  -- NUEVO (2026-11-25): con el número normalizado (0008-00002818 = 8-2818).
  -- NUEVO (2026-11-27): sin las anuladas (también en la conciliación de abajo).
  -- NUEVO (2026-12-09): el mismo criterio que factura_ya_cargada (antes solo
  -- el número: la pantalla no la veía repetida y no ofrecía «Actualizar»).
  if comercial.factura_vigente_igual(null, v_tipo, v_emisor, v_numero) is not null then
    raise exception 'La factura % % ya está cargada. Si la modificaste, usá «Actualizar la factura cargada».', v_tipo, v_numero
      using errcode = 'unique_violation';
  end if;
  if jsonb_array_length(coalesce(p_factura -> 'renglones', '[]'::jsonb)) = 0 then
    raise exception 'La factura no tiene renglones.' using errcode = 'check_violation';
  end if;

  select * into v_pedido from comercial.pedidos where id = p_pedido_id for update;
  if not found or not v_pedido.es_venta or v_pedido.eliminado_en is not null then
    raise exception 'No es un pedido de venta vigente.' using errcode = 'check_violation';
  end if;
  -- NUEVO (2026-12-07): la factura ya se hizo en Holistor, así que se carga
  -- aunque el pedido no esté aprobado (igual que «Despachado» a mano,
  -- 20261203120000). Solo un pedido cancelado la rechaza.
  if v_pedido.estado = 'CANCELADO' then
    raise exception 'El pedido % está cancelado: elegí otro pedido o cargala sin pedido (Minorista o Educadores).',
      v_pedido.numero using errcode = 'check_violation';
  end if;
  v_dep := comercial.deposito_de_venta(p_pedido_id);
  v_motivo := format('Factura X %s — pedido %s, %s', v_numero, v_pedido.numero, v_pedido.cliente)
    || case when v_pedido.estado in ('CONFIRMADO', 'EN_PRODUCCION', 'CUMPLIDO') then ''
            else format(' (sin aprobar: estaba %s)', v_pedido.estado) end;

  -- NUEVO (2026-11-25): la huella del PDF.
  insert into comercial.facturas_x (pdf_sha256, numero, fecha, pedido_id, deposito_id, cliente, total, tipo, emisor_cuit)
  values (nullif(p_factura ->> 'pdf_sha256', ''), v_numero, coalesce((p_factura ->> 'fecha')::date, comercial.hoy()), p_pedido_id, v_dep,
          nullif(btrim(p_factura ->> 'cliente'), ''), (p_factura ->> 'total')::numeric, v_tipo, v_emisor)
  returning id into v_factura;

  insert into comercial.facturas_x_renglones
    (factura_id, orden, codigo, producto_id, descripcion, cantidad, precio_unitario, bonificacion_pct, subtotal)
  select v_factura, x.ord::integer, btrim(x.e ->> 'codigo'),
         (select p.id from gmp.productos p
           where upper(btrim(p.codigo_interno)) = upper(btrim(x.e ->> 'codigo')) and p.tercero_id is null),
         x.e ->> 'descripcion', (x.e ->> 'cantidad')::numeric, (x.e ->> 'precio_unitario')::numeric,
         (x.e ->> 'bonificacion_pct')::numeric, (x.e ->> 'subtotal')::numeric
    from jsonb_array_elements(p_factura -> 'renglones') with ordinality as x(e, ord);

  select string_agg(distinct codigo, ', ') into v_sin_catalogo
    from comercial.facturas_x_renglones where factura_id = v_factura and producto_id is null;

  insert into comercial.despachos_pt (pedido_id, deposito_id, con_faltantes, observacion, factura_x_id)
  values (p_pedido_id, v_dep,
          exists (select 1 from comercial.pedido_renglones pr
                   where pr.pedido_id = p_pedido_id and not pr.anulado
                     and pr.cantidad > coalesce((select sum(fr.cantidad)
                                                   from comercial.facturas_x_renglones fr
                                                   join comercial.facturas_x f on f.id = fr.factura_id
                                                  where f.pedido_id = p_pedido_id and f.anulada_en is null
                                                    and fr.producto_id = pr.producto_id), 0)),
          v_motivo, v_factura)
  returning id into v_despacho;

  -- Por producto: todo lo facturado al pedido contra todo lo que ya salió por él.
  for r in
    with fact as (
      select fr.producto_id, sum(fr.cantidad) as facturado
        from comercial.facturas_x_renglones fr
        join comercial.facturas_x f on f.id = fr.factura_id
       where f.pedido_id = p_pedido_id and f.anulada_en is null and fr.producto_id is not null
       group by fr.producto_id
    ), sal as (
      select producto_id,
             sum(-cantidad) filter (where tipo in ('SALIDA_VENTA', 'ENTRADA_DEVOLUCION')) as salido
        from comercial.movimientos_pt
       where (documento_tipo = 'PEDIDO' and documento_id = p_pedido_id)
          or (documento_tipo = 'FACTURA_X'
              and documento_id in (select id from comercial.facturas_x where pedido_id = p_pedido_id and anulada_en is null))
       group by producto_id
    )
    select coalesce(fact.producto_id, sal.producto_id) as producto_id,
           coalesce(fact.facturado, 0) - coalesce(sal.salido, 0) as dif
      from fact full join sal on sal.producto_id = fact.producto_id
     where coalesce(fact.facturado, 0) <> coalesce(sal.salido, 0)
     order by 1
  loop
    v_dif := r.dif;

    if v_dif < 0 then
      -- La factura dice menos de lo que ya había salido: vuelve al depósito y
      -- al lote de donde salió más (un pedido pudo salir de dos). Si ese lote
      -- ya no es despachable (bloqueo, vencimiento), vuelve sin lote.
      v_dev := null;
      v_dev_lote := null;
      select m.deposito_id, m.orden_id into v_dev, v_dev_lote
        from comercial.movimientos_pt m
       where m.producto_id = r.producto_id
         and ((m.documento_tipo = 'PEDIDO' and m.documento_id = p_pedido_id)
              or (m.documento_tipo = 'FACTURA_X'
                  and m.documento_id in (select id from comercial.facturas_x where pedido_id = p_pedido_id and anulada_en is null)))
       group by m.deposito_id, m.orden_id
      having sum(-m.cantidad) > 0
       order by sum(-m.cantidad) desc
       limit 1;
      if v_dev_lote is not null and not gmp.lote_despachable(v_dev_lote) then
        v_dev_lote := null;
      end if;
      insert into comercial.movimientos_pt
        (producto_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id, despacho_id, orden_id)
      values (r.producto_id, coalesce(v_dev, v_dep), 'ENTRADA_DEVOLUCION', -v_dif,
              v_motivo || case when v_dev_lote is null then ': no salió (vuelve sin lote)' else ': no salió' end,
              'FACTURA_X', v_factura, v_despacho, v_dev_lote);
      continue;
    end if;

    -- Lo reservado para este pedido se consume primero.
    v_rest := v_dif;
    for res in
      select id, cantidad - consumido as pendiente
        from comercial.reservas_pt
       where pedido_id = p_pedido_id and deposito_id = v_dep and producto_id = r.producto_id
         and not liberada and cantidad > consumido
       order by creado_en
       for update
    loop
      exit when v_rest <= 0;
      v_toma := least(v_rest, res.pendiente);
      update comercial.reservas_pt set consumido = consumido + v_toma where id = res.id;
      v_rest := v_rest - v_toma;
    end loop;

    -- Sale de los lotes despachables (RN-51, el mismo criterio que
    -- asignar_lotes_pt); lo que no alcanza, sin lote. Con el lock del reparto
    -- (fn_movimiento_pt_lote) para que lo calculado no cambie antes del insert.
    perform pg_advisory_xact_lock(hashtextextended('pt|' || v_dep::text || '|' || r.producto_id::text, 0));
    select coalesce(sum(s), 0) into v_ok
      from (select sum(m.cantidad) s, m.orden_id
              from comercial.movimientos_pt m
             where m.deposito_id = v_dep and m.producto_id = r.producto_id
             group by m.orden_id
            having sum(m.cantidad) > 0) g
     where g.orden_id is null or gmp.lote_despachable(g.orden_id);
    v_hay := least(v_dif, v_ok);
    if v_hay > 0 then
      insert into comercial.movimientos_pt
        (producto_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id, despacho_id)
      values (r.producto_id, v_dep, 'SALIDA_VENTA', -v_hay, v_motivo, 'FACTURA_X', v_factura, v_despacho);
    end if;
    if v_dif > v_hay then
      perform set_config('comercial.lote_pt_asignado', '1', true);
      insert into comercial.movimientos_pt
        (producto_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id, despacho_id)
      values (r.producto_id, v_dep, 'SALIDA_VENTA', -(v_dif - v_hay),
              v_motivo || ': sin stock en el sistema, queda para contar', 'FACTURA_X', v_factura, v_despacho);
      perform set_config('comercial.lote_pt_asignado', '', true);
    end if;
  end loop;

  -- Lo reservado que no se mandó vuelve a quedar libre, y el pedido se cierra.
  update comercial.reservas_pt
     set liberada = true, liberada_en = now(), liberada_por = core.usuario_actual(),
         motivo_liberacion = format('Factura X %s cargada: no salió.', v_numero)
   where pedido_id = p_pedido_id and not liberada;
  if v_pedido.entregado_en is null then
    update comercial.pedidos
       set estado = 'CUMPLIDO', entregado_en = now(), entregado_por = core.usuario_actual()
     where id = p_pedido_id;
  end if;

  -- Los SKU de la factura que quedaron en negativo: hay que contarlos.
  select jsonb_agg(jsonb_build_object('producto_id', s.producto_id, 'codigo', p.codigo_interno,
                                      'producto', p.nombre, 'saldo', s.saldo) order by p.codigo_interno)
    into v_negativos
    from (select m.producto_id, sum(m.cantidad) as saldo
            from comercial.movimientos_pt m
           where m.deposito_id = v_dep
             and m.producto_id in (select producto_id from comercial.facturas_x_renglones
                                    where factura_id = v_factura and producto_id is not null)
           group by m.producto_id
          having sum(m.cantidad) < 0) s
    join gmp.productos p on p.id = s.producto_id;

  return jsonb_build_object('factura_id', v_factura, 'deposito_id', v_dep,
                            'negativos', coalesce(v_negativos, '[]'::jsonb),
                            'sin_catalogo', v_sin_catalogo);
end;
$function$;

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

CREATE OR REPLACE FUNCTION core.dar_de_baja_ejemplo(p_usuario uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_filas integer;
begin
  if not core.es_rol('GERENCIA_PRODUCCION', 'DIRECCION_TECNICA') then
    raise exception 'Los operarios de ejemplo los da de baja Gerencia de Producción o DT.'
      using errcode = 'insufficient_privilege';
  end if;
  update core.usuarios
     set activo = false, fecha_baja = (now() at time zone 'America/Argentina/Buenos_Aires')::date
   where id = p_usuario and es_ejemplo and activo;
  get diagnostics v_filas = row_count;
  if v_filas <> 1 then
    raise exception 'Solo se da de baja así un operario de ejemplo activo.'
      using errcode = 'check_violation';
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION core.fn_alta_usuario_auth()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_es_primero boolean;
begin
  select not exists (select 1 from core.usuarios) into v_es_primero;

  insert into core.usuarios (
    auth_user_id, nombre_completo, email, rol, sector, activo, fecha_baja
  )
  values (
    new.id,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'nombre_completo'), ''),
      split_part(new.email, '@', 1)
    ),
    new.email,
    case when v_es_primero then 'ADMINISTRADOR_SISTEMA' else 'OPERARIO' end::core.rol_enum,
    case when v_es_primero then 'ADMINISTRACION' else 'DEPOSITO' end::core.sector_enum,
    v_es_primero,
    case when v_es_primero then null else (now() at time zone 'America/Argentina/Buenos_Aires')::date end
  );

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION gmp.impedimento_consumo(p_lote_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_lote    gmp.lotes_insumo%rowtype;
  v_motivos text;
begin
  select * into v_lote from gmp.lotes_insumo where id = p_lote_id;
  if not found then
    return 'El lote no existe.';
  end if;

  -- El lote aprobado se rige exactamente por la regla de despacho: una sola
  -- implementación de RN-51/RN-52 para el material con circuito de calidad.
  if v_lote.estado = 'APROBADO' then
    return gmp.impedimento_despacho(p_lote_id);
  end if;

  if v_lote.estado <> 'SALDO_APERTURA' then
    return format(
      'RN-51: el lote %s está en estado %s. En producción solo se usa material aprobado o saldo de apertura.',
      v_lote.numero_registro_interno, v_lote.estado
    );
  end if;

  -- Saldo de apertura (R-05). Las dos condiciones que impedimento_despacho
  -- evalúa después del estado se aplican igual.
  if v_lote.plazo_validez is not null and v_lote.plazo_validez < (now() at time zone 'America/Argentina/Buenos_Aires')::date then
    return format(
      'El lote %s venció el %s.',
      v_lote.numero_registro_interno, to_char(v_lote.plazo_validez, 'DD/MM/YYYY')
    );
  end if;

  select string_agg(motivo::text || ' (' || detalle || ')', '; ' order by bloqueado_en)
    into v_motivos
    from gmp.bloqueos_lote
   where lote_insumo_id = p_lote_id
     and not levantado;

  if v_motivos is not null then
    return format('RN-52: el lote %s está bloqueado — %s',
                  v_lote.numero_registro_interno, v_motivos);
  end if;

  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION gmp.impedimento_despacho(p_lote_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_lote    gmp.lotes_insumo%rowtype;
  v_motivos text;
begin
  select * into v_lote from gmp.lotes_insumo where id = p_lote_id;

  if not found then
    return 'El lote no existe.';
  end if;

  -- RN-51: liberado quiere decir APROBADO. Ningún otro estado despacha, y el
  -- rechazado menos que ninguno.
  if v_lote.estado <> 'APROBADO' then
    return format(
      'RN-51: el lote %s está en estado %s. Solo se despacha material aprobado.',
      v_lote.numero_registro_interno, v_lote.estado
    );
  end if;

  -- Un lote vencido está liberado y sin embargo no se puede despachar. No es
  -- un bloqueo registrado: es una condición del propio lote que se cumple sola
  -- con el paso del tiempo, así que se evalúa acá y no en `bloqueos_lote`.
  if v_lote.plazo_validez is not null and v_lote.plazo_validez < (now() at time zone 'America/Argentina/Buenos_Aires')::date then
    return format(
      'El lote %s venció el %s.',
      v_lote.numero_registro_interno, to_char(v_lote.plazo_validez, 'DD/MM/YYYY')
    );
  end if;

  -- RN-52: el bloqueo por retiro de mercado pesa sobre un lote aprobado y
  -- vigente. Es el caso que la regla existe para cubrir.
  select string_agg(motivo::text || ' (' || detalle || ')', '; ' order by bloqueado_en)
    into v_motivos
    from gmp.bloqueos_lote
   where lote_insumo_id = p_lote_id
     and not levantado;

  if v_motivos is not null then
    return format('RN-52: el lote %s está bloqueado — %s',
                  v_lote.numero_registro_interno, v_motivos);
  end if;

  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION gmp.impedimento_despacho_orden(p_orden_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_orden   gmp.ordenes_produccion%rowtype;
  v_motivos text;
begin
  select * into v_orden from gmp.ordenes_produccion where id = p_orden_id;
  if not found then
    return 'El lote no existe.';
  end if;

  -- RN-51: liberado por Dirección Técnica.
  if v_orden.estado <> 'LIBERADA' then
    return format('El lote %s (%s) no está liberado por Dirección Técnica: está %s.',
                  v_orden.numero_lote, v_orden.numero, lower(v_orden.estado::text));
  end if;

  -- Liberado pero vencido: no sale (mismo criterio que el insumo).
  if v_orden.vencimiento is not null and v_orden.vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then
    return format('El lote %s venció el %s.', v_orden.numero_lote, to_char(v_orden.vencimiento, 'DD/MM/YYYY'));
  end if;

  -- RN-52: bloqueo vigente (retiro de mercado, no conformidad, decisión manual).
  select string_agg(motivo::text || ' (' || detalle || ')', '; ' order by bloqueado_en)
    into v_motivos
    from gmp.bloqueos_lote
   where orden_id = p_orden_id and not levantado;
  if v_motivos is not null then
    return format('RN-52: el lote %s está bloqueado — %s', v_orden.numero_lote, v_motivos);
  end if;

  return null;
end;
$function$;

alter table comercial.pedidos alter column fecha set default comercial.hoy();
alter table comercial.escalas_descuento alter column vigente_desde set default comercial.hoy();
alter table core.usuarios alter column fecha_alta set default (now() at time zone 'America/Argentina/Buenos_Aires')::date;
