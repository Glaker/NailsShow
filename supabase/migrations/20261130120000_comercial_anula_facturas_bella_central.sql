-- ---------------------------------------------------------------------------
-- Propósito : Anular las dos facturas X de BELLA CENTRAL (00100-00005867 y
--             00100-00005868, del 26/11) que Diego Segundo cargó el 27/11 como
--             minoristas desde Berna. Las pidió eliminar y no tenía cómo; el
--             codirector técnico ordenó anularlas el 2026-11-30. El stock que
--             bajaron vuelve con movimientos inversos y quedan libres para
--             cargarlas bien.
-- Reglas    : Invariantes 1 y 8 (no se borran; el stock se corrige con
--             movimientos inversos vinculados), RN-54, RN-50. Mismo efecto que
--             comercial.anular_factura_venta (20261127150000).
-- Fecha     : 2026-11-30
-- ---------------------------------------------------------------------------
--
-- A NOMBRE DE QUIÉN. Del codirector técnico (DT suplente), que lo ordenó.
-- anular_factura_venta se reserva a quienes cargan facturas, así que acá se
-- hace lo mismo que ella, paso a paso.
--
-- Por id y sin RAISE si no están: en una base reconstruida desde cero las
-- facturas no existen y la migración no hace nada.

do $$
declare
  v_dt     uuid;
  v_motivo constant text :=
    'Cargada por error (Diego Segundo pidió eliminarla el 27/11). Anulada por orden del codirector técnico, 2026-11-30.';
  v_id     uuid;
  v_f      comercial.facturas_x%rowtype;
  m        comercial.movimientos_pt%rowtype;
begin
  foreach v_id in array array[
    'adf70e49-5938-4b40-a6b2-5c9f6b36ede7',  -- X 00100-00005867, BELLA CENTRAL, $2.013.540
    'a880ed3c-787f-41f5-a609-5fb6cd5bd40c'   -- X 00100-00005868, BELLA CENTRAL, $5.859.732
  ]::uuid[]
  loop
    select * into v_f from comercial.facturas_x
     where id = v_id and cliente = 'BELLA CENTRAL' and anulada_en is null
     for update;
    continue when not found;

    if v_dt is null then
      select id into v_dt
        from core.usuarios
       where email = 'salta.agustin@gmail.com' and rol = 'DIRECCION_TECNICA' and activo;
      if v_dt is null then
        raise exception 'No está activa la cuenta de Dirección Técnica suplente (salta.agustin@gmail.com), a cuyo nombre va la anulación.';
      end if;
      perform set_config(
        'request.jwt.claims',
        json_build_object('usuario_id', v_dt::text, 'rol', 'DIRECCION_TECNICA',
                          'roles', json_build_array('DIRECCION_TECNICA'))::text,
        true
      );
    end if;

    update comercial.facturas_x
       set anulada_en = now(), anulada_por = v_dt, motivo_anulacion = v_motivo
     where id = v_id;

    for m in
      select * from comercial.movimientos_pt mv
       where mv.documento_tipo = 'FACTURA_X' and mv.documento_id = v_id and mv.anula_a_movimiento_id is null
         and not exists (select 1 from comercial.movimientos_pt a where a.anula_a_movimiento_id = mv.id)
       order by mv.cantidad, mv.id
    loop
      insert into comercial.movimientos_pt
        (producto_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id, anula_a_movimiento_id)
      values (m.producto_id, m.deposito_id,
              case when m.cantidad < 0 then 'ENTRADA_AJUSTE' else 'SALIDA_AJUSTE' end::comercial.tipo_movimiento_enum,
              -m.cantidad, format('Anulación de la factura %s %s: %s', v_f.tipo, v_f.numero, v_motivo),
              'FACTURA_X', v_id, m.id);
    end loop;
  end loop;
end;
$$;
