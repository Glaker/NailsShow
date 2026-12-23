import { useState } from 'react';
import { Alert, Button, Group, NumberInput, Table } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { numero } from '@/lib/formato';
import { useCargarConteo, type ResultadoFacturaX } from '@/lib/consultasDespacho';

/** Después de facturar: lo que no movió stock y, si un SKU quedó en negativo, su conteo. */
export function ConteoNegativos({
  resultado,
  alTerminar,
}: {
  resultado: ResultadoFacturaX;
  alTerminar: () => void;
}) {
  const [conteo, setConteo] = useState<Record<string, number | string>>({});
  const contar = useCargarConteo();
  const { negativos } = resultado;
  return (
    <>
      {resultado.sin_catalogo ? (
        <Alert color="orange" variant="light" icon={<IconAlertTriangle size={20} />}>
          Estos códigos no están en el catálogo y no movieron stock:{' '}
          {resultado.sin_catalogo}. Avisale a Administración.
        </Alert>
      ) : null}
      {negativos.length ? (
        <>
          <Alert
            color="red"
            variant="light"
            icon={<IconAlertTriangle size={20} />}
            title="Estos SKU quedaron en negativo: contalos"
          >
            Contá cuántos hay en el depósito y cargalo: el stock queda como lo contaste.
          </Alert>
          <Table verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Código</Table.Th>
                <Table.Th>Producto</Table.Th>
                <Table.Th ta="right">En el sistema</Table.Th>
                <Table.Th>Contados</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {negativos.map((n) => (
                <Table.Tr key={n.producto_id}>
                  <Table.Td>{n.codigo}</Table.Td>
                  <Table.Td>{n.producto}</Table.Td>
                  <Table.Td ta="right" c="red.8" fw={600}>
                    {numero(n.saldo)}
                  </Table.Td>
                  <Table.Td>
                    <NumberInput
                      size="md"
                      min={0}
                      allowDecimal={false}
                      value={conteo[n.producto_id] ?? ''}
                      onChange={(v) => setConteo((c) => ({ ...c, [n.producto_id]: v }))}
                      aria-label={`Contados de ${n.codigo}`}
                    />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          <Group justify="flex-end">
            <Button
              variant="default"
              size="md"
              disabled={contar.isPending}
              onClick={alTerminar}
            >
              Contar después
            </Button>
            <Button
              size="md"
              loading={contar.isPending}
              disabled={negativos.some((n) => (conteo[n.producto_id] ?? '') === '')}
              onClick={() =>
                contar.mutate(
                  {
                    depositoId: resultado.deposito_id,
                    conteos: negativos.map((n) => ({
                      producto_id: n.producto_id,
                      cantidad: Number(conteo[n.producto_id]),
                    })),
                  },
                  { onSuccess: alTerminar },
                )
              }
            >
              Cargar conteo
            </Button>
          </Group>
        </>
      ) : (
        <Group justify="flex-end">
          <Button size="md" onClick={alTerminar}>
            Listo
          </Button>
        </Group>
      )}
    </>
  );
}
