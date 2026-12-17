-- ---------------------------------------------------------------------------
-- Propósito : Lo que falta guardar para imprimir una factura: los datos del
--             emisor y del receptor tal como estaban al emitirla, y localidad
--             y provincia del cliente.
-- Reglas    : RN-56 (la factura autorizada no cambia), RN-58 (sólo la
--             autorizada se entrega), D-37.
-- Fecha     : 2026-12-17
-- ---------------------------------------------------------------------------
--
-- LA FOTO. Si el cliente se muda o el emisor cambia de domicilio, la factura
-- vieja se tiene que imprimir igual. El trigger copia los datos al preparar;
-- la nota de crédito copia los de su factura. fn_factura_inmutable ya impide
-- cambiarlos.
--
-- EN PRODUCCIÓN, EMISOR COMPLETO. Una factura autorizada sin domicilio, Ingresos
-- Brutos o inicio de actividades quedaría incompleta para siempre: se frena
-- antes de pedir el CAE. En homologación no, porque es de prueba.
--
-- No hay facturas cargadas (consultado el 2026-12-17): las columnas nacen
-- obligatorias sin completar nada hacia atrás.

alter table comercial.clientes
  add column localidad text,
  add column provincia text;

comment on column comercial.clientes.localidad is 'Localidad del domicilio: va en la factura impresa.';
comment on column comercial.clientes.provincia is 'Provincia del domicilio: va en la factura impresa.';

alter table comercial.facturas
  add column emisor_datos   jsonb not null,
  add column receptor_datos jsonb not null;

comment on column comercial.facturas.emisor_datos is
  'Datos del emisor al emitir (razón social, domicilio, Ingresos Brutos, inicio de actividades, logo). De acá sale la factura impresa.';
comment on column comercial.facturas.receptor_datos is
  'Datos del cliente y condición de venta al emitir. De acá sale la factura impresa.';

create function comercial.fn_factura_foto_partes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_e comercial.configuracion_fiscal%rowtype;
begin
  if new.factura_asociada_id is not null then
    select f.emisor_datos, f.receptor_datos into new.emisor_datos, new.receptor_datos
      from comercial.facturas f where f.id = new.factura_asociada_id;
    return new;
  end if;

  select * into v_e from comercial.configuracion_fiscal
   where cuit_emisor = new.cuit_emisor and ambiente = new.ambiente
   order by vigente desc, creado_en desc limit 1;
  if new.ambiente = 'PRODUCCION'
     and (nullif(btrim(v_e.razon_social), '') is null or nullif(btrim(v_e.domicilio), '') is null
          or nullif(btrim(v_e.iibb), '') is null or v_e.inicio_actividades is null) then
    raise exception 'Al emisor % le faltan datos que van en la factura: razón social, domicilio, Ingresos Brutos e inicio de actividades. Completalos en Facturas, «Emisores».',
      coalesce(v_e.razon_social, new.cuit_emisor) using errcode = 'check_violation';
  end if;

  new.emisor_datos := jsonb_build_object(
    'razon_social', v_e.razon_social, 'nombre_fantasia', v_e.nombre_fantasia,
    'condicion_iva', v_e.condicion_iva, 'domicilio', v_e.domicilio, 'localidad', v_e.localidad,
    'codigo_postal', v_e.codigo_postal, 'provincia', v_e.provincia, 'email', v_e.email,
    'iibb', v_e.iibb, 'inicio_actividades', v_e.inicio_actividades, 'logo', v_e.logo);

  select jsonb_build_object(
           'razon_social', c.razon_social, 'condicion_iva', c.condicion_iva,
           'tipo_documento', c.tipo_documento, 'numero_documento', c.numero_documento,
           'domicilio', c.domicilio, 'localidad', c.localidad, 'provincia', c.provincia,
           'condicion_venta', (select p.forma_pago from comercial.pedidos p where p.id = new.pedido_id))
    into new.receptor_datos
    from comercial.clientes c where c.id = new.cliente_id;
  return new;
end;
$$;

comment on function comercial.fn_factura_foto_partes() is
  'Copia a la factura los datos del emisor y del receptor. La nota de crédito toma los de su factura.';
revoke execute on function comercial.fn_factura_foto_partes() from public, anon, authenticated;

create trigger trg_factura_foto_partes
  before insert on comercial.facturas
  for each row execute function comercial.fn_factura_foto_partes();
