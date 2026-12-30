import { Checkbox, Select } from '@mantine/core';
import { useDepositos } from '@/lib/consultas';

/** De dónde puede salir una factura. La base lo vuelve a controlar. */
const SALEN_DE = ['PTF', 'BER', 'C5'];

/** El depósito elegido o, si no se tocó, el que corresponde: el del pedido, o por número. */
export function useDepositoSalida(elegido: string | null, defecto: string) {
  const depositos = (useDepositos().data ?? []).filter((d) =>
    SALEN_DE.includes(d.numero),
  );
  const deposito =
    depositos.find((d) => d.id === elegido) ??
    depositos.find((d) => d.id === defecto || d.numero === defecto);
  return { depositos, id: deposito?.id ?? null };
}

export function ElegirDeposito({
  salida,
  alElegir,
  deshabilitado = false,
  detalle,
}: {
  salida: ReturnType<typeof useDepositoSalida>;
  alElegir: (id: string | null) => void;
  deshabilitado?: boolean;
  detalle?: string | undefined;
}) {
  return (
    <Select
      size="md"
      label="Sale del depósito"
      description={detalle}
      data={salida.depositos.map((d) => ({ value: d.id, label: d.nombre }))}
      allowDeselect={false}
      disabled={deshabilitado}
      value={salida.id}
      onChange={alElegir}
    />
  );
}

/** Se paga en el momento: la factura no toca la cuenta del cliente (D-consumidor-final-1). */
export function EsConsumidorFinal({
  valor,
  alCambiar,
  fijo,
}: {
  /** Lo que ya definió el pedido: va entero a la cuenta o entero a consumidor final. */
  fijo?: boolean | null | undefined;
  valor: boolean;
  alCambiar: (v: boolean) => void;
}) {
  return (
    <Checkbox
      size="md"
      label="Consumidor final: paga en el momento"
      description={
        fijo === false
          ? 'Este pedido ya tiene ventas o pagos en la cuenta del cliente.'
          : 'Baja el stock y no suma deuda.'
      }
      disabled={fijo === true || fijo === false}
      checked={fijo ?? valor}
      onChange={(e) => alCambiar(e.currentTarget.checked)}
    />
  );
}
