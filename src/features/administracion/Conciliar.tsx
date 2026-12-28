import { useState } from 'react';
import {
  Badge,
  Button,
  Group,
  Modal,
  NumberInput,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { desdeCalendario, fecha, fechaISO } from '@/lib/formato';
import {
  pesos,
  saldosPorEmpresa,
  useConciliar,
  type DeQuien,
  type MovimientoCuentaCorriente,
} from '@/lib/consultasAdministracion';
import { MONEDA, aNumero, r2, useEmpresas } from './compartidos';
import { LADOS_CLIENTE, LADOS_PROVEEDOR, type Lados } from './SaldosEmpresa';

/** Cómo quedó la última conciliación de cada empresa, y cuáles faltan. */
export function EstadoConciliacion({
  porEmpresa,
  conciliaciones,
}: {
  porEmpresa: unknown;
  conciliaciones: unknown;
}) {
  const { nombre } = useEmpresas();
  const hechas = Object.entries(
    (conciliaciones ?? {}) as Record<string, { fecha: string; diferencia: number }>,
  );
  const faltan = Object.entries((porEmpresa ?? {}) as Record<string, number>)
    .filter(([k, saldo]) => Number(saldo) !== 0 && !hechas.some(([h]) => h === k))
    .map(([k]) => nombre(k));
  if (hechas.length === 0)
    return (
      <Text size="sm" c="dimmed">
        sin conciliar
      </Text>
    );
  return (
    <Stack gap={2} align="flex-start">
      {hechas.map(([k, c]) =>
        Number(c.diferencia) === 0 ? (
          <Text key={k} size="sm">
            {nombre(k)}: coincide al {fecha(c.fecha)}
          </Text>
        ) : (
          <Badge key={k} color="estadoCuarentena" variant="light" tt="none">
            {nombre(k)}: diferencia {pesos(Math.abs(Number(c.diferencia)))} al{' '}
            {fecha(c.fecha)}
          </Badge>
        ),
      )}
      {faltan.length > 0 ? (
        <Text size="sm" c="dimmed">
          Falta {faltan.join(' y ')}
        </Text>
      ) : null}
    </Stack>
  );
}

const conLado = (saldo: number, lados: Lados) =>
  saldo === 0
    ? pesos(0)
    : `${saldo < 0 ? lados.favor : lados.debe} ${pesos(Math.abs(saldo))}`;

/** El saldo que informa el otro contra el de la app a una fecha, empresa por empresa. */
export function ModalConciliar({
  quien,
  nombre: deQuien,
  movimientos,
  onCerrar,
}: {
  quien: DeQuien;
  nombre: string;
  movimientos: MovimientoCuentaCorriente[];
  onCerrar: () => void;
}) {
  const { ids, nombre } = useEmpresas();
  const conciliar = useConciliar();
  const lados = 'clienteId' in quien ? LADOS_CLIENTE : LADOS_PROVEEDOR;
  const [dia, setDia] = useState<Date | null>(new Date());
  const [informados, setInformados] = useState<Record<string, number | string>>({});
  const [aFavor, setAFavor] = useState<Record<string, boolean>>({});
  const [obs, setObs] = useState('');
  const iso = dia ? fechaISO(dia) : null;
  // La cuenta arranca del saldo inicial: antes no hay con qué comparar.
  const arranque = movimientos.find((m) => m.movimiento === 'SALDO_INICIAL')?.fecha;
  const saldos = saldosPorEmpresa(
    movimientos.filter((m) => iso !== null && (m.fecha ?? '').slice(0, 10) <= iso),
  );
  const filas = ids.map((id) => {
    const app = saldos.get(id) ?? 0;
    const escrito = informados[id] ?? '';
    const favor = aFavor[id] ?? app < 0;
    return {
      id,
      app,
      escrito,
      favor,
      informado: escrito === '' ? null : r2(aNumero(escrito) * (favor ? -1 : 1)),
    };
  });
  const hechas = filas.flatMap((f) =>
    f.informado === null ? [] : [{ ...f, informado: f.informado }],
  );
  const total = {
    app: r2(hechas.reduce((a, f) => a + f.app, 0)),
    informado: r2(hechas.reduce((a, f) => a + f.informado, 0)),
  };
  const hayDiferencia = hechas.some((f) => f.informado !== f.app);

  return (
    <Modal
      opened
      onClose={onCerrar}
      title={`Conciliar con ${deQuien}`}
      centered
      size="lg"
    >
      <Stack gap="md">
        <Text size="sm">
          Escribí el saldo que te informa, empresa por empresa. La que dejes vacía no se
          concilia.
        </Text>
        <DateInput
          size="md"
          label="Al día"
          valueFormat="DD/MM/YYYY"
          maxDate={new Date()}
          {...(arranque ? { minDate: arranque.slice(0, 10) } : {})}
          value={dia}
          onChange={(v) => setDia(desdeCalendario(v))}
        />
        {filas.map((f) => (
          <Paper
            key={f.id}
            withBorder
            p="sm"
            radius="md"
            role="group"
            aria-label={nombre(f.id)}
            style={{ borderColor: 'var(--superficie-borde)' }}
          >
            <Stack gap="xs">
              <Group justify="space-between">
                <Text fw={700}>{nombre(f.id)}</Text>
                <Text size="sm">
                  En la app: <b>{conLado(f.app, lados)}</b>
                </Text>
              </Group>
              <Group gap="sm" align="flex-end">
                <NumberInput
                  size="md"
                  label="Saldo informado"
                  flex="1 1 180px"
                  {...MONEDA}
                  value={f.escrito}
                  onChange={(v) => setInformados((t) => ({ ...t, [f.id]: v }))}
                />
                <Button
                  size="md"
                  variant="default"
                  onClick={() => {
                    setInformados((t) => ({ ...t, [f.id]: Math.abs(f.app) }));
                    setAFavor((t) => ({ ...t, [f.id]: f.app < 0 }));
                  }}
                >
                  Coincide
                </Button>
              </Group>
              <SegmentedControl
                aria-label={`Saldo informado de ${nombre(f.id)}`}
                value={f.favor ? 'favor' : 'debe'}
                onChange={(v) => setAFavor((t) => ({ ...t, [f.id]: v === 'favor' }))}
                data={[
                  { value: 'debe', label: lados.debe },
                  { value: 'favor', label: lados.favor },
                ]}
              />
              {f.informado === null ? null : f.informado === f.app ? (
                <Text size="sm">Coincide.</Text>
              ) : (
                <Text size="sm" c="red" role="status">
                  Diferencia {pesos(Math.abs(r2(f.informado - f.app)))}
                </Text>
              )}
            </Stack>
          </Paper>
        ))}
        {hechas.length > 0 ? (
          <Stack gap={2} role="group" aria-label="Total conciliado">
            <Text fw={700}>Total de {hechas.map((f) => nombre(f.id)).join(', ')}</Text>
            <Text size="sm">En la app: {conLado(total.app, lados)}</Text>
            <Text size="sm">Informado: {conLado(total.informado, lados)}</Text>
            <Text size="sm">
              Diferencia: {pesos(Math.abs(r2(total.informado - total.app)))}
            </Text>
          </Stack>
        ) : null}
        <TextInput
          size="md"
          label="Explicación"
          withAsterisk={hayDiferencia}
          description={hayDiferencia ? 'Hay diferencia: explicala.' : undefined}
          value={obs}
          onChange={(e) => setObs(e.currentTarget.value)}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button
            loading={conciliar.isPending}
            disabled={!iso || hechas.length === 0 || (hayDiferencia && !obs.trim())}
            onClick={() =>
              iso &&
              conciliar.mutate(
                {
                  quien,
                  fecha: iso,
                  observacion: obs.trim() || null,
                  saldos: hechas.map((f) => ({ empresa: f.id, informado: f.informado })),
                },
                { onSuccess: onCerrar },
              )
            }
          >
            Registrar
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
