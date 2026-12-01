-- ---------------------------------------------------------------------------
-- Propósito : Sacar de la lista de qué lleva cada unidad del CLARIFICADOR
--             (CLEANSER) 250 ml los tres ingredientes que ya trae su fórmula:
--             138CL1 alcohol de cereal (161,48 por unidad), 138CL2 alcohol
--             isopropílico (39,31) y 384ESE esencia (0,5). Venían de la carga
--             del 2026-09-23 con la planilla de costos, en ml por unidad,
--             contra fichas en L: «Lo que salió» de OP-2026-0045 pedía
--             19.401 L de alcohol de cereal para 120 unidades (unos 19 L de
--             la lista leídos como litros, más los 23,8 L de la fórmula) y no
--             dejaba cargar.
--             Es el mismo caso que 20261113150000, que solo miró fórmulas
--             VIGENTES; la de este producto está en BORRADOR y se le pasó.
-- Reglas    : RN-54, RN-50 (queda en core.auditoria), 20260930130000
--             (quitar = activo false). Pedido del codirector técnico,
--             2026-12-01.
-- Fecha     : 2026-12-01
-- ---------------------------------------------------------------------------
--
-- Ninguna tanda descontó todavía con estas filas (OP-2026-0045 tiene 0
-- envasadas): no hay movimientos que anular. Guarda: si no son exactamente
-- 3 filas, no se toca nada.

do $$
declare
  v_dt uuid;
  v_n  integer;
begin
  select id into v_dt
    from core.usuarios
   where email = 'salta.agustin@gmail.com' and rol = 'DIRECCION_TECNICA' and activo;
  if v_dt is null then
    raise exception 'No está activa la cuenta de Dirección Técnica suplente (salta.agustin@gmail.com).';
  end if;
  perform set_config(
    'request.jwt.claims',
    json_build_object('usuario_id', v_dt::text, 'rol', 'DIRECCION_TECNICA',
                      'roles', json_build_array('DIRECCION_TECNICA'))::text,
    true
  );

  update gmp.materiales_acondicionamiento ma
     set activo = false
   where ma.activo
     and ma.id in ('a3e5c915-6f39-4d91-8ba6-ee1b20562959',   -- 384ESE
                   '371f678c-a96a-4c03-85e3-c6390e76f1a7',   -- 138CL1
                   '99c91783-1b09-4ae9-a9dc-2811179f5cb6')   -- 138CL2
     and exists (select 1
                   from gmp.formulas_fabricacion f
                   join gmp.formula_componentes c on c.formula_id = f.id and not c.anulado
                  where f.estado in ('VIGENTE', 'BORRADOR')
                    and gmp.son_hermanos(f.producto_id, ma.producto_id)
                    and c.insumo_id = ma.insumo_id);
  get diagnostics v_n = row_count;
  if v_n <> 3 then
    raise exception 'Se esperaban 3 materiales repetidos con la fórmula y hay %: revisar antes de aplicar.', v_n;
  end if;
end;
$$;
