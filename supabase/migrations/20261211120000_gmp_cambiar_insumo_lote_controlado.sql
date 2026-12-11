-- ---------------------------------------------------------------------------
-- Propósito : Corregir el insumo de un lote ya controlado mientras su
--             recepción no se cargó a stock. Pedido del 2026-12-11: en
--             «Editar recepción» el insumo aparecía trabado. Los envases se dan
--             por controlados al recibirlos (D-recepcion-2 bis), así que su
--             insumo quedaba fijo desde el alta y un error de carga no se
--             podía corregir sin eliminar la recepción.
--             · Con la recepción en edición (D-recepcion-5), un lote APROBADO
--               admite otro insumo **del mismo tipo** (envase por envase,
--               materia prima por materia prima). El control quedó hecho
--               sobre el material físico; lo que se corrige es cuál ficha del
--               catálogo es. El cambio queda en core.auditoria con el valor
--               anterior y el rótulo se reemite (gmp.reemitir_rotulo_lote_insumo).
--             · Las casillas (contenedores, protocolo) y quitar el lote siguen
--               fijos para un lote controlado, como estaban.
-- Reglas    : D-recepcion-5 (amplía «qué queda fijo»), invariante 1 (el
--             registro del control no se toca), RN-04 (rótulo vigente).
-- Fecha     : 2026-12-11
-- ---------------------------------------------------------------------------

create or replace function gmp.fn_lote_campos_editables()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- D-ajustes-1: lo pone comercial.fn_corregir_lote, solo para este lote.
  v_corrige boolean := coalesce(current_setting('gmp.corrigiendo_lote', true), '') = old.id::text;
  -- D-corregir-datos-lote-1: lo pone comercial.fn_corregir_dato_lote.
  v_corrige_dato boolean := coalesce(current_setting('gmp.corrigiendo_dato_lote', true), '') = old.id::text;
  -- D-recepcion-5: lo pone comercial.editar_recepcion.
  v_edita boolean := gmp.editando_recepcion(old.recepcion_id);
begin
  if v_edita then
    if (new.recepcion_id, new.numero_registro_interno, new.registrado_por, new.creado_en)
       is distinct from
       (old.recepcion_id, old.numero_registro_interno, old.registrado_por, old.creado_en) then
      raise exception 'El n° interno del lote y su recepción no se cambian.'
        using errcode = 'restrict_violation';
    end if;
    if old.estado not in ('RECIBIDO', 'CUARENTENA')
       and (new.contenedores_limpiados, new.protocolo_recibido)
           is distinct from (old.contenedores_limpiados, old.protocolo_recibido) then
      raise exception 'El lote % ya pasó por calidad: no cambian sus contenedores ni su protocolo.',
                      old.numero_registro_interno
        using errcode = 'restrict_violation';
    end if;
    -- NUEVO (2026-12-11): un lote controlado cambia de insumo, pero solo por
    -- otro del mismo tipo: el control hecho vale para ese tipo de material.
    if old.estado not in ('RECIBIDO', 'CUARENTENA')
       and new.insumo_id is distinct from old.insumo_id
       and (select tipo from gmp.insumos_catalogo where id = new.insumo_id)
           is distinct from (select tipo from gmp.insumos_catalogo where id = old.insumo_id) then
      raise exception 'El lote % ya pasó por calidad: se puede corregir el insumo, pero por otro del mismo tipo.',
                      old.numero_registro_interno
        using errcode = 'restrict_violation';
    end if;
    return new;
  end if;

  -- Lo único que se mueve en un lote es su lugar en el circuito: el estado y
  -- el depósito donde está. Todo lo demás es lo que se constató al recibirlo.
  if (new.recepcion_id, new.insumo_id, new.numero_registro_interno,
      case when v_corrige_dato then old.lote_proveedor else new.lote_proveedor end,
      case when v_corrige_dato then old.plazo_validez else new.plazo_validez end,
      case when v_corrige then old.cantidad_bultos else new.cantidad_bultos end,
      case when v_corrige then old.cantidad_unidades else new.cantidad_unidades end,
      -- NUEVO (D-estado-orden-envasado-1).
      case when v_corrige then old.unidad else new.unidad end,
      new.bultos_peso_similar,
      new.unidades_contadas, new.planchas_etiquetas, new.etiquetas_por_plancha,
      new.peso_pigmento_kg, new.registrado_por, new.creado_en)
     is distinct from
     (old.recepcion_id, old.insumo_id, old.numero_registro_interno,
      old.lote_proveedor, old.plazo_validez, old.cantidad_bultos,
      old.cantidad_unidades, old.unidad, old.bultos_peso_similar,
      old.unidades_contadas, old.planchas_etiquetas, old.etiquetas_por_plancha,
      old.peso_pigmento_kg, old.registrado_por, old.creado_en) then
    raise exception
      'Un lote registrado solo admite el avance de su circuito (estado y depósito). '
      'Lo constatado en la recepción no se edita así: antes de cargar a stock, con «Editar» en Recepciones; '
      'después, con «Corregir cantidad» o «Corregir datos» en la ficha del lote (D-ajustes-1).'
      using errcode = 'restrict_violation';
  end if;

  -- D-recepcion-4: las dos casillas se completan (de no a sí) con el lote
  -- todavía RECIBIDO. Nunca se destildan.
  if (new.contenedores_limpiados, new.protocolo_recibido)
     is distinct from (old.contenedores_limpiados, old.protocolo_recibido) then
    if old.estado <> 'RECIBIDO'
       or (old.contenedores_limpiados and not new.contenedores_limpiados)
       or (coalesce(old.protocolo_recibido, false) and not coalesce(new.protocolo_recibido, false)) then
      raise exception
        'Contenedores limpiados y protocolo recibido solo se completan, de no a sí, mientras el lote está recibido.'
        using errcode = 'restrict_violation';
    end if;
  end if;

  -- `protocolo_archivo_url` queda fuera de la lista a propósito: el protocolo
  -- del fabricante puede llegar escaneado después de la recepción, y adjuntarlo
  -- agrega evidencia, no la altera.
  return new;
end;
$$;
