-- Propósito: pasa la facturación electrónica a producción. Da de baja el emisor
--            de demostración, carga Nail Show SRL (punto 4) y Athene del Plata
--            SRL (punto 3), y asocia cada cuenta de fondos con quien factura lo
--            que entra en ella.
-- Reglas:    RN-57 (clase según emisor y receptor), RN-58 (solo se entrega la
--            autorizada), D-32 (registro con ARCA_REGISTRO_CLAVE), D-37 (quién
--            emite y con qué punto de venta).
-- Fecha:     2026-12-24
--
-- Datos reales: está en SOLO_PRODUCCION de supabase/tests/pglite/reconstruir.mjs.
-- Sin credenciales (RN-66): certificado y clave son secretos de la función.
-- Nazarena Bakas no se carga: falta su punto de venta y su certificado (D-37).

do $$
declare
  v_otros text;
  v_n     integer;
begin
  select string_agg(format('%s (%s, %s)', coalesce(razon_social, '?'), cuit_emisor, ambiente), '; ')
    into v_otros
    from comercial.configuracion_fiscal
   where vigente and not (cuit_emisor = '20409378472' and ambiente = 'HOMOLOGACION');
  if v_otros is not null then
    raise exception 'Hay emisores vigentes que esta migración no esperaba: %.', v_otros;
  end if;
  -- Una de prueba sin anular trabaría la factura real del mismo pedido.
  if exists (select 1 from comercial.facturas where ambiente = 'HOMOLOGACION' and estado <> 'RECHAZADA') then
    raise exception 'Hay facturas de prueba vigentes: revisalas antes de activar producción.';
  end if;

  -- Primero la baja: todos los vigentes van en el mismo ambiente.
  update comercial.configuracion_fiscal set vigente = false
   where vigente and cuit_emisor = '20409378472' and ambiente = 'HOMOLOGACION';

  with e as (
    insert into comercial.configuracion_fiscal
      (ambiente, cuit_emisor, razon_social, condicion_iva, domicilio, localidad, codigo_postal,
       provincia, email, iibb, inicio_actividades, logo)
    values
      ('PRODUCCION', '30715187821', 'NAIL SHOW S.R.L.', 'RESPONSABLE_INSCRIPTO', 'Calle 37 N° 1648 e/ 27 y 28',
       'La Plata', 'B1900', 'Buenos Aires', 'administracion@nailshow.com.ar', '30715187821', '2016-02-05',
       '/marca-nailshow.png'),
      ('PRODUCCION', '30717978575', 'ATHENE DEL PLATA S.R.L.', 'RESPONSABLE_INSCRIPTO', 'Calle 37 N° 1648 e/ 27 y 28',
       'La Plata', 'B1900', 'Buenos Aires', null, '30717978575', '2023-07-01', null)
    returning id, cuit_emisor
  )
  insert into comercial.puntos_venta (emisor_id, canal, punto_venta)
  select e.id, k.canal, case e.cuit_emisor when '30715187821' then 4 else 3 end
    from e cross join (values ('MAYORISTA'), ('MINORISTA_EDUCADORES')) k(canal);

  if (select count(*) from comercial.configuracion_fiscal where vigente and ambiente = 'PRODUCCION') <> 2 then
    raise exception 'No quedaron los dos emisores vigentes.';
  end if;

  -- D-37: Santander y Provincia, Nail Show; ICBC y Mercado Pago, Athene.
  update comercial.cuentas_fondos
     set emisor_cuit = case when nombre in ('BANCO SANTANDER RIO', 'BANCO PROVINCIA') then '30715187821'
                            else '30717978575' end
   where emisor_cuit is null
     and nombre in ('BANCO SANTANDER RIO', 'BANCO PROVINCIA', 'BANCO ICBC', 'MERCADO PAGO ATHENE');
  get diagnostics v_n = row_count;
  if v_n <> 4 then
    raise exception 'Se esperaban 4 cuentas de fondos sin emisor y hay %.', v_n;
  end if;
end;
$$;
