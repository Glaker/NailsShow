-- Propósito: correcciones de la revisión de 20261229140000 (ajustes de
--            proveedores y resumen bancario), antes de ponerla en servicio:
--            1. una nota de crédito no descuenta otra vez lo que ya descontó un
--               ajuste deudor sobre la misma factura;
--            2. el resumen bancario y su PDF los leen solo Administración,
--               Gerencia y Administrador del sistema;
--            3. el IVA de un renglón del resumen coincide con su alícuota;
--            4. mensaje propio si el pago o el comprobante no dice su empresa;
--            5. un ajuste no es anterior a lo que corrige;
--            6. las vistas parchadas tienen los reemplazos justos.
-- Reglas:    RN-63 (cuentas corrientes), RN-65, RN-66 (nada público),
--            invariantes 3 y 8. D-ajustes-proveedores-1.
-- Fecha:     2026-12-29

create or replace function pg_temp.parchar(p_fn text, p_de text, p_a text, p_veces integer)
returns void
language plpgsql
as $$
declare
  v_def text := pg_get_functiondef(p_fn::regprocedure);
  v_n   integer := (length(v_def) - length(replace(v_def, p_de, ''))) / length(p_de);
begin
  if v_n <> p_veces then
    raise exception '% no es la esperada: «%» aparece % veces y no %.', p_fn, p_de, v_n, p_veces;
  end if;
  execute replace(v_def, p_de, p_a);
end;
$$;

-- 1. La nota de crédito, si la factura tiene ajustes. SECURITY DEFINER: la cargan
--    roles que no leen ajustes. Bloquea la factura, igual que el ajuste.
create function comercial.fn_nota_credito_con_ajuste()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total   numeric;
  v_ajustes numeric;
begin
  select importe_total into v_total
    from comercial.comprobantes_proveedor where id = new.comprobante_asociado_id for update;
  select sum(importe) into v_ajustes
    from comercial.ajustes_proveedor where comprobante_id = new.comprobante_asociado_id and anulado_en is null;
  if v_ajustes is not null
     and new.importe_total > v_total - v_ajustes
         - coalesce((select sum(n.importe_total) from comercial.comprobantes_proveedor n
                      where n.comprobante_asociado_id = new.comprobante_asociado_id and n.anulado_en is null), 0) then
    raise exception 'La factura tiene un ajuste en la cuenta corriente y la nota de crédito no entra en lo que queda: anulá primero el ajuste.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function comercial.fn_nota_credito_con_ajuste() from public, anon, authenticated;
create trigger trg_nota_credito_con_ajuste before insert on comercial.comprobantes_proveedor
  for each row when (new.comprobante_asociado_id is not null)
  execute function comercial.fn_nota_credito_con_ajuste();

-- 2. Quién lee el resumen. La de UPDATE lo repite: un UPDATE sin condición no
--    pasa por la de SELECT, y Gerencia de Producción anula comprobantes.
alter policy comprobantes_proveedor_select_authenticated on comercial.comprobantes_proveedor
  using (core.rol() is not null
         and (tipo::text <> 'RESUMEN_BANCARIO' or core.es_rol('ADMINISTRACION', 'GERENCIA', 'ADMINISTRADOR_SISTEMA')));
comment on policy comprobantes_proveedor_select_authenticated on comercial.comprobantes_proveedor is
  '§3.3: consulta para todos los roles. Un comprobante sin factura se ve igual que los demás. El resumen bancario, solo '
  'Administración, Gerencia y Administrador del sistema (D-ajustes-proveedores-1).';
alter policy comprobantes_proveedor_update_administracion on comercial.comprobantes_proveedor
  using (core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION')
         and (tipo::text <> 'RESUMEN_BANCARIO' or core.es_rol('ADMINISTRACION', 'GERENCIA')))
  with check (core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION')
              and (tipo::text <> 'RESUMEN_BANCARIO' or core.es_rol('ADMINISTRACION', 'GERENCIA')));
comment on policy comprobantes_proveedor_update_administracion on comercial.comprobantes_proveedor is
  'Solo la anulación (trigger de inmutabilidad): Administración, Gerencia y Gerencia de Producción. El resumen bancario, '
  'sin Gerencia de Producción, que no lo lee.';

-- El documento se ve si se ve su comprobante: la subconsulta pasa por la política
-- de arriba. Lo recién subido lo ve quien lo subió, y Administración todo.
alter policy comprobantes_proveedor_select_personal on storage.objects
  using (bucket_id = 'comprobantes-proveedor' and core.rol() is not null and not core.es_rol('CLIENTE')
         and (core.es_rol('ADMINISTRACION', 'GERENCIA', 'ADMINISTRADOR_SISTEMA')
              or owner_id = (select auth.uid())::text
              or exists (select 1 from comercial.comprobantes_proveedor c where c.adjunto_ruta = objects.name)));
create index comprobantes_proveedor_adjunto_idx
  on comercial.comprobantes_proveedor (adjunto_ruta) where adjunto_ruta is not null;

-- 3. IVA del renglón: hasta $1 de diferencia, por los redondeos del banco.
select pg_temp.parchar('comercial.fn_resumen_bancario()',
  $q$      v_neto := v_neto + r.importe;$q$,
  $q$      if abs(r.iva - r.importe * r.alicuota / 100) > 1 then
        raise exception 'El IVA de un renglón no coincide con su alícuota: sobre $% da $%.',
          r.importe, round(r.importe * r.alicuota / 100, 2) using errcode = 'check_violation';
      end if;
      v_neto := v_neto + r.importe;$q$, 1);

-- 4 y 5. Lo que corrige el ajuste: con empresa, y no posterior al ajuste.
select pg_temp.parchar('comercial.fn_ajuste_proveedor()',
  $q$    if v_pago.proveedor_id <> new.proveedor_id$q$,
  $q$    if v_pago.empresa is null then
      raise exception 'El pago no dice de qué empresa es. Hacé el ajuste sin elegir el pago, o anulalo y cargalo con la empresa.'
        using errcode = 'check_violation';
    end if;
    if new.fecha < v_pago.fecha then
      raise exception 'El ajuste no puede ser anterior al pago que corrige (%).', to_char(v_pago.fecha, 'DD/MM/YYYY')
        using errcode = 'check_violation';
    end if;
    if v_pago.proveedor_id <> new.proveedor_id$q$, 1);
select pg_temp.parchar('comercial.fn_ajuste_proveedor()',
  $q$    if v_comp.proveedor_id <> new.proveedor_id$q$,
  $q$    if v_comp.empresa is null then
      raise exception 'El comprobante no dice de qué empresa es. Hacé el ajuste sin elegir el comprobante, o anulalo y cargalo con la empresa.'
        using errcode = 'check_violation';
    end if;
    if new.fecha < v_comp.fecha then
      raise exception 'El ajuste no puede ser anterior al comprobante que corrige (%).', to_char(v_comp.fecha, 'DD/MM/YYYY')
        using errcode = 'check_violation';
    end if;
    if v_comp.proveedor_id <> new.proveedor_id$q$, 1);

-- 6. El resumen cuenta donde cuenta la factura A: dos veces en IVA, una en resultado.
do $$
declare
  r   record;
  v_n integer;
begin
  for r in select * from (values ('v_iva_mensual', 2), ('v_resultado_mensual', 1)) v(vista, veces) loop
    select count(*) into v_n
      from regexp_matches(pg_get_viewdef(('comercial.' || r.vista)::regclass), 'RESUMEN_BANCARIO', 'g');
    if v_n <> r.veces then
      raise exception 'comercial.%: el resumen bancario aparece % veces y no %.', r.vista, v_n, r.veces;
    end if;
  end loop;
end;
$$;
