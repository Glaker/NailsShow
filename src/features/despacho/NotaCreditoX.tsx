import { useState } from 'react';
import {
  Alert,
  Button,
  Group,
  SegmentedControl,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { fecha, fechaHora, numero } from '@/lib/formato';
import type { FacturaX } from '@/lib/facturaX';
import { useDepositos } from '@/lib/consultas';
import { useCargarNotaCredito, useFacturaYaCargada } from '@/lib/consultasDespacho';

/** Depósitos de producto terminado a los que puede volver la mercadería. */
const DEPOSITOS = [
  { numero: 'BER', nombre: 'Berna' },
  { numero: 'C5', nombre: 'Calle 5' },
  { numero: 'PTF', nombre: 'Fábrica' },
];

/**
 * Nota de crédito X (pedido del 2026-12-11): nunca descuenta. Quien la carga
 * dice si la mercadería volvió (entra al depósito elegido) o si es solo un
 * ajuste de precio (no mueve stock).
 */
export function NotaCreditoX({ nota, onListo }: { nota: FacturaX; onListo: () => void }) {
  const depositos = useDepositos();
  const cargar = useCargarNotaCredito();
  const yaCargada = useFacturaYaCargada(cargar.isSuccess ? null : nota);
  const repetida = yaCargada.data ?? null;
  const [volvio, setVolvio] = useState<'si' | 'no' | null>(null);
  const [dep, setDep] = useState('BER');
  const depositoId =
    (depositos.data ?? []).find((d) => d.numero === dep && d.activo)?.id ?? null;

  if (cargar.isSuccess)
    return (
      <Stack gap="md">
        <Alert color="estadoAprobado" variant="light" title="Nota de crédito cargada">
          {volvio === 'si'
            ? `La mercadería volvió al stock de ${DEPOSITOS.find((d) => d.numero === dep)?.nombre ?? dep}.`
            : 'No se movió stock: quedó registrada como ajuste de precio.'}
        </Alert>
        {cargar.data?.sin_catalogo ? (
          <Alert color="orange" variant="light" icon={<IconAlertTriangle size={20} />}>
            Estos códigos no están en el catálogo y no movieron stock:{' '}
            {cargar.data.sin_catalogo}. Avisale a Administración.
          </Alert>
        ) : null}
        <Group justify="flex-end">
          <Button size="md" onClick={onListo}>
            Listo
          </Button>
        </Group>
      </Stack>
    );

  return (
    <Stack gap="md">
      <Text size="sm">
        Nota de crédito {nota.tipo} <b>{nota.numero}</b>
        {nota.fecha ? ` del ${fecha(nota.fecha)}` : ''} · {nota.cliente ?? ''}
        {nota.total !== null ? ` · total $${numero(nota.total, 2)}` : ''}
      </Text>
      {repetida ? (
        <Alert
          color="red"
          variant="light"
          icon={<IconAlertTriangle size={20} />}
          title="Ya está cargada"
        >
          La cargó {repetida.cargada_por ?? 'otra persona'} el{' '}
          {fechaHora(repetida.cargada_en)} ({repetida.tipo} {repetida.numero}).
        </Alert>
      ) : null}
      <Table verticalSpacing="xs" striped>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Código</Table.Th>
            <Table.Th>Descripción</Table.Th>
            <Table.Th ta="right">Cantidad</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {nota.renglones.map((r, i) => (
            <Table.Tr key={`${r.codigo}-${i}`}>
              <Table.Td>{r.codigo}</Table.Td>
              <Table.Td>{r.descripcion}</Table.Td>
              <Table.Td ta="right">{numero(r.cantidad)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Stack gap={6}>
        <Text size="sm" fw={600}>
          ¿Volvió la mercadería?
        </Text>
        <SegmentedControl
          size="md"
          fullWidth
          value={volvio ?? ''}
          onChange={(v) => setVolvio(v as 'si' | 'no')}
          data={[
            { value: 'si', label: 'Sí, volvió: entra al stock' },
            { value: 'no', label: 'No, es un ajuste de precio' },
          ]}
        />
      </Stack>
      {volvio === 'si' ? (
        <Stack gap={6}>
          <Text size="sm" fw={600}>
            ¿A qué depósito volvió?
          </Text>
          <SegmentedControl
            size="md"
            fullWidth
            value={dep}
            onChange={setDep}
            data={DEPOSITOS.map((d) => ({ value: d.numero, label: d.nombre }))}
          />
        </Stack>
      ) : null}
      <Group justify="flex-end">
        <Button variant="default" size="md" disabled={cargar.isPending} onClick={onListo}>
          Cancelar
        </Button>
        <Button
          size="md"
          loading={cargar.isPending}
          disabled={
            !!repetida ||
            yaCargada.isLoading ||
            volvio === null ||
            (volvio === 'si' && !depositoId)
          }
          onClick={() =>
            cargar.mutate({ nota, depositoId: volvio === 'si' ? depositoId : null })
          }
        >
          Cargar nota de crédito
        </Button>
      </Group>
    </Stack>
  );
}
