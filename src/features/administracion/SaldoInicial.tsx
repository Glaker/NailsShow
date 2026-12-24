import { useState } from 'react';
import { Button, Group, Modal, NumberInput, Stack, Table, Text } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { desdeCalendario, fecha, fechaISO } from '@/lib/formato';
import { useEmisores } from '@/lib/consultasFacturacion';
import {
  desglosar,
  pesos,
  useCargarSaldoInicial,
  useSaldosIniciales,
  type DeQuien,
  type MovimientoCuentaCorriente,
} from '@/lib/consultasAdministracion';
import { ErrorDeCarga, MONEDA, aNumero, r2 } from './compartidos';

/** De dónde sale el saldo: cuánto pone cada origen. Debajo va cada movimiento. */
export function DesgloseSaldo({
  movimientos,
}: {
  movimientos: MovimientoCuentaCorriente[];
}) {
  const emisores = useEmisores().data ?? [];
  const filas = desglosar(movimientos, (cuit) =>
    cuit
      ? (emisores.find((e) => e.cuit_emisor === cuit)?.razon_social ?? `CUIT ${cuit}`)
      : 'A/B',
  );
  if (filas.length === 0) return null;
  return (
    <Table verticalSpacing="xs" aria-label="De dónde sale el saldo">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>De dónde sale</Table.Th>
          <Table.Th ta="right">Importe</Table.Th>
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
              {pesos(f.importe)}
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
      <Table.Tfoot>
        <Table.Tr>
          <Table.Th>Saldo</Table.Th>
          <Table.Th ta="right" ff="monospace">
            {pesos(r2(filas.reduce((a, f) => a + f.importe, 0)))}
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
  const valor = (c: string) => tocados[c] ?? vigente(c) ?? 0;
  const empresa = (c: string) =>
    c === 'X'
      ? 'X'
      : (emisores.data?.find((e) => e.cuit_emisor === c)?.razon_social ?? (c || 'A/B'));
  const iso = dia ? fechaISO(dia) : null;
  const esCliente = 'clienteId' in quien;
  return (
    <Modal opened onClose={onCerrar} title={`Saldo inicial de ${nombre}`} centered>
      <Stack gap="md">
        <Text size="sm">
          {esCliente ? 'Lo que nos debía' : 'Lo que le debíamos'} al empezar ese día. Lo
          de esa fecha en adelante se suma solo; lo anterior deja de contarse.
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
          <NumberInput
            key={c}
            size="md"
            label={empresa(c)}
            {...MONEDA}
            min={-1e12}
            allowNegative
            value={valor(c)}
            onChange={(v) => setTocados((t) => ({ ...t, [c]: v }))}
          />
        ))}
        <Text size="xs" c="dimmed">
          {esCliente
            ? 'Si tenía saldo a favor, va en negativo.'
            : 'Si el saldo era a nuestro favor, va en negativo.'}
        </Text>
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
                    importe: r2(aNumero(valor(c))),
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
