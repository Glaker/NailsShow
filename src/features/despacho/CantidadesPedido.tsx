import { Group, NumberInput, Table, Text } from '@mantine/core';
import { numero } from '@/lib/formato';
import type { RenglonPorFacturar } from '@/lib/consultasDespacho';

export type Cantidades = Record<string, number | string>;

/** Los descuentos de una X, que se pueden cambiar al emitirla. */
export interface DescuentosX {
  general: number | string;
  /** Por producto: precio de lista y su bonificación propia. */
  porProducto: Record<string, { lista: number; bonificacion: number | string }>;
}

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
  descuentos,
  cambiados = false,
  alCambiarDescuentos,
}: {
  renglones: RenglonPorFacturar[];
  cantidades: Cantidades;
  /** Lo máximo de cada producto: la base lo vuelve a controlar. */
  tope: (r: RenglonPorFacturar) => number;
  /** Solo se muestran. */
  fijas?: boolean;
  alCambiar: (c: Cantidades) => void;
  /** Solo en la X: precio de lista, % de cada producto y el general al pie. */
  descuentos?: DescuentosX;
  /** Sin cambios vale el precio del pedido, que está redondeado a pesos. */
  cambiados?: boolean;
  alCambiarDescuentos?: (d: DescuentosX) => void;
}) {
  const cantidad = (r: RenglonPorFacturar) => Number(cantidades[r.producto_id]) || 0;
  const propio = (r: RenglonPorFacturar) => {
    const d = descuentos?.porProducto[r.producto_id];
    return d ? cantidad(r) * d.lista * (1 - (Number(d.bonificacion) || 0) / 100) : 0;
  };
  const centavos = (n: number) => Math.round(n * 100) / 100;
  const queda = 1 - (Number(descuentos?.general) || 0) / 100;
  const subtotal = renglones.reduce((a, r) => a + centavos(propio(r)), 0);
  const total = renglones.reduce(
    (a, r) => a + centavos(cambiados ? propio(r) * queda : cantidad(r) * r.precio_iva),
    0,
  );
  return (
    <>
      {fijas ? null : (
        <Text size="sm" c="dimmed">
          Si algo no sale o sale menos, cambiá la cantidad en «Facturar».
        </Text>
      )}
      <Table.ScrollContainer minWidth={descuentos ? 700 : 560}>
        <Table verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Producto</Table.Th>
              <Table.Th ta="right">Pedido</Table.Th>
              <Table.Th ta="right">Ya facturado</Table.Th>
              <Table.Th>Facturar</Table.Th>
              {descuentos ? (
                <>
                  <Table.Th ta="right">Precio de lista</Table.Th>
                  <Table.Th>% Bonif.</Table.Th>
                  <Table.Th ta="right">Subtotal</Table.Th>
                </>
              ) : (
                <Table.Th ta="right">Precio con IVA</Table.Th>
              )}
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
                {descuentos ? (
                  <>
                    <Table.Td ta="right">
                      $ {numero(descuentos.porProducto[r.producto_id]?.lista ?? 0, 2)}
                    </Table.Td>
                    <Table.Td>
                      <NumberInput
                        size="md"
                        w={90}
                        min={0}
                        max={100}
                        clampBehavior="strict"
                        decimalScale={2}
                        allowNegative={false}
                        hideControls
                        aria-label={`Bonificación de ${r.codigo}`}
                        value={descuentos.porProducto[r.producto_id]?.bonificacion ?? 0}
                        onChange={(v) => {
                          const d = descuentos.porProducto[r.producto_id];
                          // Mantine también avisa al montarse: solo cuenta un cambio.
                          if (d && Number(d.bonificacion) !== Number(v))
                            alCambiarDescuentos?.({
                              ...descuentos,
                              porProducto: {
                                ...descuentos.porProducto,
                                [r.producto_id]: { ...d, bonificacion: v },
                              },
                            });
                        }}
                      />
                    </Table.Td>
                    <Table.Td ta="right">$ {numero(propio(r), 2)}</Table.Td>
                  </>
                ) : (
                  <Table.Td ta="right">$ {numero(r.precio_iva, 2)}</Table.Td>
                )}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {descuentos ? (
        <Group justify="space-between" align="flex-end">
          <NumberInput
            size="md"
            w={220}
            label="Bonificación general %"
            description="De toda la factura, va al pie"
            min={0}
            max={100}
            clampBehavior="strict"
            decimalScale={2}
            allowNegative={false}
            hideControls
            value={descuentos.general}
            onChange={(v) => {
              if (Number(v) !== Number(descuentos.general))
                alCambiarDescuentos?.({ ...descuentos, general: v });
            }}
          />
          <Text size="sm" c="dimmed">
            Subtotal $ {numero(subtotal, 2)} · Bonificación ${' '}
            {numero(subtotal - total, 2)}
          </Text>
        </Group>
      ) : null}
      <Text ta="right" size="xl" fw={700}>
        Total con IVA: $ {numero(total, 2)}
      </Text>
    </>
  );
}
