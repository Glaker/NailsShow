import { NumberInput, Table, Text } from '@mantine/core';
import { numero } from '@/lib/formato';
import type { RenglonPorFacturar } from '@/lib/consultasDespacho';

export type Cantidades = Record<string, number | string>;

/** Lo que va en la factura: sin los que quedaron en cero. */
// eslint-disable-next-line react-refresh/only-export-components
export const elegidas = (c: Cantidades) =>
  Object.fromEntries(
    Object.entries(c)
      .map(([id, v]) => [id, Number(v) || 0] as const)
      .filter(([, v]) => v > 0),
  );

/** Las cantidades del pedido que se facturan, para corregir lo que no salió. */
export function CantidadesPedido({
  renglones,
  cantidades,
  tope,
  fijas = false,
  alCambiar,
}: {
  renglones: RenglonPorFacturar[];
  cantidades: Cantidades;
  /** Lo máximo de cada producto: la base lo vuelve a controlar. */
  tope: (r: RenglonPorFacturar) => number;
  /** Solo se muestran. */
  fijas?: boolean;
  alCambiar: (c: Cantidades) => void;
}) {
  const total = renglones.reduce(
    (a, r) => a + (Number(cantidades[r.producto_id]) || 0) * r.precio_iva,
    0,
  );
  return (
    <>
      {fijas ? null : (
        <Text size="sm" c="dimmed">
          Si algo no sale o sale menos, cambiá la cantidad en «Facturar».
        </Text>
      )}
      <Table.ScrollContainer minWidth={560}>
        <Table verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Producto</Table.Th>
              <Table.Th ta="right">Pedido</Table.Th>
              <Table.Th ta="right">Ya facturado</Table.Th>
              <Table.Th>Facturar</Table.Th>
              <Table.Th ta="right">Precio con IVA</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {renglones.map((r) => (
              <Table.Tr key={r.producto_id}>
                <Table.Td>
                  <Text size="sm" fw={600}>
                    {r.codigo}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {r.descripcion}
                  </Text>
                </Table.Td>
                <Table.Td ta="right">{numero(r.pedido)}</Table.Td>
                <Table.Td ta="right">{r.facturado ? numero(r.facturado) : '—'}</Table.Td>
                <Table.Td>
                  <NumberInput
                    size="md"
                    w={110}
                    min={0}
                    max={tope(r)}
                    clampBehavior="strict"
                    disabled={fijas}
                    allowDecimal={false}
                    allowNegative={false}
                    aria-label={`Facturar de ${r.codigo}`}
                    value={cantidades[r.producto_id] ?? 0}
                    onChange={(v) => alCambiar({ ...cantidades, [r.producto_id]: v })}
                  />
                </Table.Td>
                <Table.Td ta="right">$ {numero(r.precio_iva, 2)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text ta="right" size="xl" fw={700}>
        Total con IVA: $ {numero(total, 2)}
      </Text>
    </>
  );
}
