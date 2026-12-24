import { useState } from 'react';
import {
  Button,
  Group,
  Modal,
  NumberInput,
  SegmentedControl,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { desdeCalendario, fecha, fechaISO } from '@/lib/formato';
import { useEmisores } from '@/lib/consultasFacturacion';
import {
  desglosar,
  pesos,
  saldoTexto,
  useCargarSaldoInicial,
  useSaldosIniciales,
  type DeQuien,
  type MovimientoCuentaCorriente,
} from '@/lib/consultasAdministracion';
import { ErrorDeCarga, MONEDA, aNumero, r2, useEmpresas } from './compartidos';
import { LADOS_CLIENTE, LADOS_PROVEEDOR } from './SaldosEmpresa';

/** De dónde sale el saldo: cuánto pone cada origen. Debajo va cada movimiento. */
export function DesgloseSaldo({
  movimientos,
}: {
  movimientos: MovimientoCuentaCorriente[];
}) {
  const { nombre } = useEmpresas();
  const filas = desglosar(movimientos, nombre);
  if (filas.length === 0) return null;
  return (
    <Table verticalSpacing="xs" aria-label="De dónde sale el saldo">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>De dónde sale</Table.Th>
          <Table.Th ta="right">Aumenta la deuda</Table.Th>
          <Table.Th ta="right">Baja la deuda</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {filas.map((f) => (
          <Table.Tr key={f.origen}>
            <Table.Td>
              {f.origen}
              {f.cantidad > 1 ? ` (${f.cantidad})` : ''}
            </Table.Td>
            <Table.Td ta="right" ff="monospace">
              {f.importe > 0 ? pesos(f.importe) : ''}
            </Table.Td>
            <Table.Td ta="right" ff="monospace">
              {f.importe < 0 ? pesos(-f.importe) : ''}
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
      <Table.Tfoot>
        <Table.Tr>
          <Table.Th ta="right" colSpan={3}>
            Saldo: {saldoTexto(r2(filas.reduce((a, f) => a + f.importe, 0)))}
          </Table.Th>
        </Table.Tr>
      </Table.Tfoot>
    </Table>
  );
}

/** El saldo entero al empezar un día, por empresa. Reemplaza a todo lo anterior. */
export function ModalSaldoInicial({
  quien,
  nombre,
  onCerrar,
}: {
  quien: DeQuien;
  nombre: string;
  onCerrar: () => void;
}) {
  const vigentes = useSaldosIniciales(quien);
  const emisores = useEmisores();
  const cargar = useCargarSaldoInicial();
  const [dia, setDia] = useState<Date | null>(new Date());
  const { nombre: empresa } = useEmpresas();
  const [aFavor, setAFavor] = useState<Record<string, boolean>>({});
  const [tocados, setTocados] = useState<Record<string, number | string>>({});
  const actual = vigentes.data ?? [];
  // «» es A/B sin empresa: solo se muestra si ya había uno cargado así.
  const campos = [
    ...new Set([
      ...(emisores.data ?? [])
        .filter((e) => e.ambiente === 'PRODUCCION')
        .map((e) => e.cuit_emisor),
      ...actual.filter((v) => v.deuda === 'AB').map((v) => v.emisor_cuit ?? ''),
      'X',
    ]),
  ];
  const vigente = (c: string) =>
    actual.find((v) =>
      c === 'X' ? v.deuda === 'X' : (v.emisor_cuit ?? '') === c && v.deuda === 'AB',
    )?.importe;
  // Importe y lado por separado: nadie escribe negativos.
  const valor = (c: string) => tocados[c] ?? Math.abs(Number(vigente(c) ?? 0));
  const favor = (c: string) => aFavor[c] ?? Number(vigente(c) ?? 0) < 0;
  const iso = dia ? fechaISO(dia) : null;
  const esCliente = 'clienteId' in quien;
  const lados = esCliente ? LADOS_CLIENTE : LADOS_PROVEEDOR;
  return (
    <Modal opened onClose={onCerrar} title={`Saldo inicial de ${nombre}`} centered>
      <Stack gap="md">
        <Text size="sm">
          El saldo con cada empresa al empezar ese día. Lo de esa fecha en adelante se
          suma solo; lo anterior deja de contarse.
        </Text>
        {actual[0] ? (
          <Text size="sm" c="dimmed">
            Ya tiene uno al {fecha(actual[0].fecha)}. Si guardás otro, lo reemplaza
            entero.
          </Text>
        ) : null}
        {vigentes.isError ? <ErrorDeCarga error={vigentes.error} /> : null}
        <DateInput
          size="md"
          label="Al empezar el día"
          valueFormat="DD/MM/YYYY"
          maxDate={new Date()}
          value={dia}
          onChange={(v) => setDia(desdeCalendario(v))}
        />
        {campos.map((c) => (
          <Stack key={c} gap={6}>
            <NumberInput
              size="md"
              label={empresa(c)}
              {...MONEDA}
              value={valor(c)}
              onChange={(v) => setTocados((t) => ({ ...t, [c]: v }))}
            />
            <SegmentedControl
              aria-label={`Saldo de ${empresa(c)}`}
              value={favor(c) ? 'favor' : 'debe'}
              onChange={(v) => setAFavor((t) => ({ ...t, [c]: v === 'favor' }))}
              data={[
                { value: 'debe', label: lados.debe },
                { value: 'favor', label: lados.favor },
              ]}
            />
          </Stack>
        ))}
        <Group justify="flex-end">
          <Button variant="default" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button
            loading={cargar.isPending}
            disabled={!iso || !vigentes.isSuccess || !emisores.isSuccess}
            onClick={() =>
              iso &&
              cargar.mutate(
                {
                  quien,
                  fecha: iso,
                  saldos: campos.map((c) => ({
                    deuda: c === 'X' ? 'X' : 'AB',
                    emisor_cuit: c === 'X' ? '' : c,
                    importe: r2(aNumero(valor(c)) * (favor(c) ? -1 : 1)),
                  })),
                },
                { onSuccess: onCerrar },
              )
            }
          >
            Guardar saldo
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
