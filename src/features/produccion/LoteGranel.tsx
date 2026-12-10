import { Select } from '@mantine/core';
import { numero } from '@/lib/formato';
import { useLotesGranel } from '@/lib/consultasOrdenes';

/**
 * Lote del granel de una orden (opcional, pedido del 2026-12-10): qué bidón
 * se usa. Al descontar la materia prima sale primero de ese lote.
 */
export function SelectLoteGranel({
  formulaId,
  granelId,
  value,
  onChange,
  disabled,
}: {
  formulaId: string | null | undefined;
  granelId?: string | null;
  value: string | null;
  onChange: (v: string | null) => void;
  disabled?: boolean;
}) {
  const lotes = useLotesGranel(formulaId, granelId);
  const data = (lotes.data ?? [])
    // Con saldo, sin cargar todavía, o el ya elegido aunque se haya terminado.
    .filter((l) => l.saldo === null || l.saldo > 0 || l.id === value)
    .map((l) => ({
      value: l.id,
      label: `${l.insumos_catalogo?.codigo_interno ?? ''} · ${l.numero_registro_interno} · prov. ${l.lote_proveedor} · ${l.saldo === null ? 'sin cargar a stock' : `${numero(l.saldo, 3)} ${l.unidad}`}${l.estado === 'APROBADO' ? '' : ` (${l.estado.toLowerCase().replace(/_/g, ' ')})`}`,
    }));
  return (
    <Select
      label="Lote del granel (opcional)"
      description="El bidón o lote con que se hace esta orden. Al descontar, sale primero de ése."
      placeholder={
        lotes.isLoading
          ? 'Cargando…'
          : data.length
            ? 'Sin asociar'
            : 'No hay lotes con stock'
      }
      clearable
      searchable
      data={data}
      value={value}
      onChange={onChange}
      disabled={disabled ?? false}
    />
  );
}
