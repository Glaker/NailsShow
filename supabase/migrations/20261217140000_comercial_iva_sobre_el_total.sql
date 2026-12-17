-- ---------------------------------------------------------------------------
-- Propósito : El neto y el IVA de una factura se calculan sobre el total de
--             cada alícuota, no sumando renglones. Los renglones guardan lo que
--             ve el cliente (precio con IVA, bonificación y subtotal) y su neto
--             cierra exacto con el de la factura.
-- Reglas    : RN-57, RN-59, D-49 (renglones de factura). Decisión de
--             Administración del 2026-12-16: como lo hace Holistor.
-- Fecha     : 2026-12-17
-- ---------------------------------------------------------------------------
--
-- LA CUENTA. Subtotal del renglón = cantidad × precio con IVA, a centavos. Por
-- alícuota: total = suma de subtotales; neto = total / (1 + alícuota), a
-- centavos; IVA = total − neto. Así el total es siempre la suma exacta de los
-- subtotales impresos. La diferencia contra base × alícuota no llega al
-- centavo, que es lo que tolera ARCA.
--
-- EL NETO DE CADA RENGLÓN. Los reportes (resultado, Pareto, ventas por
-- producto) suman factura_renglones.importe_neto. El centavo que sobra de
-- redondear renglón por renglón va al renglón más grande de su alícuota: la
-- suma da el neto de la factura y ningún reporte se toca.
--
-- No hay facturas emitidas (consultado el 2026-12-17): no se recalcula nada.

-- ===========================================================================
-- 1. Lo que ve el cliente en cada renglón
-- ===========================================================================

alter table comercial.factura_renglones
  add column precio_lista_iva  numeric(16,4),
  add column bonificacion_pct  numeric(5,2) check (bonificacion_pct between 0 and 100),
  add column precio_iva        numeric(16,4),
  add column subtotal_iva      numeric(16,2),
  add column codigo            text,
  add column descripcion       text;

comment on table comercial.factura_renglones is
  'Foto de lo facturado por producto, tomada al emitir (D-49). La NC copia los renglones de su factura. Los importes '
  'son positivos; el signo lo pone comprobante = NOTA_CREDITO. La suma de los renglones da exacto el neto y el total '
  'de la factura. Quien lea esta tabla filtra por el estado de su factura: una RECHAZADA que se reintentó deja sus '
  'renglones.';
comment on column comercial.factura_renglones.subtotal_iva is
  'Cantidad × precio con IVA y bonificación, a centavos. La suma de los renglones es el total de la factura.';
comment on column comercial.factura_renglones.importe_neto is
  'Neto del renglón (en factura C, el total). Incluye el ajuste de redondeo: la suma da el neto de la factura.';
comment on column comercial.factura_renglones.codigo is
  'Código y descripción al momento de emitir: la factura impresa no cambia si después se renombra el producto.';

-- ===========================================================================
-- 2. Qué se factura de un pedido: una sola cuenta
-- ===========================================================================
--
-- La usan preparar_factura (importes) y fn_factura_renglones (la foto). En una
-- venta, lo despachado (salidas de PT del pedido); si no, lo pedido.
--
-- El precio con IVA es precio_final, el que se le pasó al cliente, mientras
-- coincida con el neto guardado (si alguien cambió el neto a mano, manda el
-- neto).

create function comercial.fn_renglones_a_facturar(p_pedido_id uuid)
returns table (
  producto_id uuid, codigo text, descripcion text, cantidad numeric, precio_unitario numeric,
  alicuota_iva numeric, precio_lista_iva numeric, bonificacion_pct numeric, precio_iva numeric, subtotal_iva numeric
)
language sql
stable
set search_path = ''
as $$
  select r.producto_id, pr.codigo_interno, pr.nombre, x.cantidad, r.precio_unitario, r.alicuota_iva,
         l.lista, round(case when l.lista > 0 then (1 - v.precio / l.lista) * 100 else 0 end, 2),
         v.precio, round(x.cantidad * v.precio, 2)
    from comercial.pedido_renglones r
    join comercial.pedidos p on p.id = r.pedido_id
    join gmp.productos pr on pr.id = r.producto_id
    left join (
      select m.producto_id, sum(-m.cantidad) as cantidad
        from comercial.movimientos_pt m
       where m.documento_tipo = 'PEDIDO' and m.documento_id = p_pedido_id and m.tipo = 'SALIDA_VENTA'
       group by m.producto_id
    ) d on d.producto_id = r.producto_id
    cross join lateral (
      select case when p.es_venta then least(r.cantidad, coalesce(d.cantidad, 0)) else r.cantidad end as cantidad
    ) x
    cross join lateral (
      select round(r.precio_unitario * (1 + r.alicuota_iva / 100), 4) as calculado
    ) c
    cross join lateral (
      select case when abs(r.precio_final - c.calculado) < 0.02 then r.precio_final else c.calculado end as precio
    ) v
    cross join lateral (
      select case when v.precio = r.precio_final and r.precio_base > v.precio then r.precio_base else v.precio end as lista
    ) l
   where r.pedido_id = p_pedido_id and not r.anulado and r.precio_unitario is not null and x.cantidad > 0;
$$;

comment on function comercial.fn_renglones_a_facturar(uuid) is
  'Renglones que entran en la factura de un pedido, con precio de lista, bonificación y subtotal con IVA incluido.';
revoke execute on function comercial.fn_renglones_a_facturar(uuid) from public, anon;

-- Copia de la vigente (20261009140000) con la cuenta nueva.
create or replace function comercial.fn_factura_renglones()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total numeric;
  v_neto  numeric;
begin
  if new.comprobante = 'NOTA_CREDITO' then
    insert into comercial.factura_renglones (factura_id, producto_id, codigo, descripcion, cantidad, precio_unitario,
                                             alicuota_iva, precio_lista_iva, bonificacion_pct, precio_iva, subtotal_iva, importe_neto)
    select new.id, r.producto_id, r.codigo, r.descripcion, r.cantidad, r.precio_unitario,
           r.alicuota_iva, r.precio_lista_iva, r.bonificacion_pct, r.precio_iva, r.subtotal_iva, r.importe_neto
      from comercial.factura_renglones r
     where r.factura_id = new.factura_asociada_id;
    return new;
  end if;

  insert into comercial.factura_renglones (factura_id, producto_id, codigo, descripcion, cantidad, precio_unitario,
                                           alicuota_iva, precio_lista_iva, bonificacion_pct, precio_iva, subtotal_iva, importe_neto)
  select new.id, x.producto_id, x.codigo, x.descripcion, x.cantidad, x.precio_unitario,
         x.alicuota_iva, x.precio_lista_iva, x.bonificacion_pct, x.precio_iva, x.subtotal_iva,
         -- El centavo del redondeo, al renglón más grande de la alícuota.
         x.neto + case when x.orden = 1 then round(x.total_alicuota / x.divisor, 2) - x.suma_netos else 0 end
    from (
      select n.*,
             sum(n.subtotal_iva) over (partition by n.alicuota_iva) as total_alicuota,
             sum(n.neto)         over (partition by n.alicuota_iva) as suma_netos,
             row_number()        over (partition by n.alicuota_iva order by n.subtotal_iva desc, n.producto_id) as orden
        from (
          select r.*, k.divisor, round(r.subtotal_iva / k.divisor, 2) as neto
            from comercial.fn_renglones_a_facturar(new.pedido_id) r
            cross join lateral (select case when new.tipo = 'C' then 1 else 1 + r.alicuota_iva / 100 end as divisor) k
        ) n
    ) x;

  -- La foto cierra exacta con lo facturado. preparar_factura calcula en otra
  -- sentencia: si un despacho se metió en el medio, no se emite.
  select coalesce(sum(subtotal_iva), 0), coalesce(sum(importe_neto), 0) into v_total, v_neto
    from comercial.factura_renglones where factura_id = new.id;
  if v_total <> new.importe_total or v_neto <> new.importe_neto then
    raise exception 'Los renglones (neto %, total %) no cuadran con la factura (neto %, total %). Volvé a preparar la factura.',
      v_neto, v_total, new.importe_neto, new.importe_total using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- ===========================================================================
-- 3. Preparar la factura
-- ===========================================================================
--
-- Copia de la vigente (20261217130000) con un cambio: los importes salen de
-- fn_renglones_a_facturar, sobre el total de cada alícuota.

create or replace function comercial.preparar_factura(p_pedido_id uuid, p_emisor_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pedido   comercial.pedidos%rowtype;
  v_cliente  comercial.clientes%rowtype;
  v_config   comercial.configuracion_fiscal%rowtype;
  v_canal    text := 'MAYORISTA';
  v_punto    integer;
  v_factura  comercial.facturas%rowtype;
  v_clase    text;
  v_sin_precio integer;
  v_vigentes integer;
  v_neto     numeric(16,2);
  v_iva      numeric(16,2);
  v_alic     jsonb;
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS') then
    raise exception 'Emitir facturas es de Administración, Gerencia o Gerencia de Producción.'
      using errcode = 'insufficient_privilege';
  end if;

  select * into v_pedido from comercial.pedidos where id = p_pedido_id;
  if not found then
    raise exception 'El pedido no existe.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('factura|' || p_pedido_id::text, 0));

  select * into v_factura from comercial.facturas
   where pedido_id = p_pedido_id and estado = 'PENDIENTE' and comprobante = 'FACTURA';
  if found then
    return comercial.fn_factura_para_arca(v_factura.id);
  end if;

  if exists (
       select 1 from comercial.facturas f
        where f.pedido_id = p_pedido_id and f.comprobante = 'FACTURA' and f.estado = 'AUTORIZADA'
          and not exists (select 1 from comercial.facturas nc
                           where nc.factura_asociada_id = f.id and nc.estado = 'AUTORIZADA')) then
    raise exception 'El pedido % ya tiene una factura autorizada. Para refacturarlo, anulala con una nota de crédito.', v_pedido.numero
      using errcode = 'unique_violation';
  end if;
  if v_pedido.estado in ('BORRADOR', 'CANCELADO') then
    raise exception 'No se factura un pedido en %.', v_pedido.estado using errcode = 'check_violation';
  end if;
  if v_pedido.cliente_id is null then
    raise exception 'El pedido % no tiene cliente del padrón: asignale uno con su condición frente al IVA.', v_pedido.numero
      using errcode = 'check_violation';
  end if;

  select * into v_cliente from comercial.clientes where id = v_pedido.cliente_id;
  if not v_cliente.activo then
    raise exception 'El cliente % está desactivado.', v_cliente.razon_social using errcode = 'check_violation';
  end if;

  select count(*) into v_sin_precio
    from comercial.pedido_renglones where pedido_id = p_pedido_id and not anulado and precio_unitario is null;
  if v_sin_precio > 0 then
    raise exception 'El pedido tiene % renglón(es) sin precio.', v_sin_precio using errcode = 'check_violation';
  end if;
  if not exists (select 1 from comercial.pedido_renglones where pedido_id = p_pedido_id and not anulado) then
    raise exception 'El pedido no tiene productos.' using errcode = 'check_violation';
  end if;

  if p_emisor_id is null then
    select count(*) into v_vigentes from comercial.configuracion_fiscal where vigente;
    if v_vigentes = 0 then
      raise exception 'No hay configuración fiscal vigente (ambiente y CUIT).';
    elsif v_vigentes > 1 then
      raise exception 'Hay % emisores vigentes: elegí a nombre de quién se factura.', v_vigentes
        using errcode = 'check_violation';
    end if;
    select * into v_config from comercial.configuracion_fiscal where vigente;
  else
    select * into v_config from comercial.configuracion_fiscal where id = p_emisor_id and vigente;
    if not found then
      raise exception 'Ese emisor no está vigente.' using errcode = 'check_violation';
    end if;
  end if;

  v_punto := comercial.punto_venta_de(v_config.id, v_canal);
  v_clase := comercial.clase_factura(v_config.condicion_iva, v_cliente.condicion_iva);

  -- NUEVO: sobre el total con IVA de cada alícuota.
  with por_alicuota as (
    select alicuota_iva, sum(subtotal_iva) as total
      from comercial.fn_renglones_a_facturar(p_pedido_id)
     group by alicuota_iva
    having sum(subtotal_iva) > 0
  ),
  calculado as (
    select alicuota_iva, total, round(total / (1 + alicuota_iva / 100), 2) as base from por_alicuota
  )
  select sum(base), sum(total - base),
         jsonb_agg(jsonb_build_object(
           'Id', comercial.alicuota_iva_arca(alicuota_iva),
           'BaseImp', base, 'Importe', total - base, 'alicuota', alicuota_iva)
           order by alicuota_iva)
    into v_neto, v_iva, v_alic
    from calculado;

  if coalesce(v_neto, 0) <= 0 then
    if v_pedido.es_venta then
      raise exception 'Del pedido % todavía no salió nada: la factura toma lo despachado.', v_pedido.numero
        using errcode = 'check_violation';
    end if;
    raise exception 'El pedido suma $0: no se factura.' using errcode = 'check_violation';
  end if;

  if v_clase = 'C' then
    v_neto := v_neto + v_iva;
    v_iva  := 0;
    v_alic := '[]'::jsonb;
  end if;

  insert into comercial.facturas (
    pedido_id, cliente_id, ambiente, cuit_emisor, tipo, codigo_arca, punto_venta, canal,
    receptor_doc_tipo, receptor_doc_numero, receptor_condicion_iva,
    importe_neto, importe_iva, importe_total, alicuotas
  ) values (
    p_pedido_id, v_cliente.id, v_config.ambiente, v_config.cuit_emisor, v_clase,
    comercial.codigo_comprobante_arca(v_clase, 'FACTURA'), v_punto, v_canal,
    comercial.tipo_documento_arca(v_cliente.tipo_documento), v_cliente.numero_documento,
    comercial.condicion_iva_arca(v_cliente.condicion_iva),
    v_neto, v_iva, v_neto + v_iva, v_alic
  ) returning * into v_factura;

  return comercial.fn_factura_para_arca(v_factura.id);
end;
$$;
