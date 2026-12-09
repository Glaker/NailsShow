import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Checkbox,
  Collapse,
  Group,
  NativeSelect,
  NumberInput,
  Paper,
  Select,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { IconFileTypePdf } from '@tabler/icons-react';
import { EncabezadoPagina } from '@/components/EncabezadoPagina';
import {
  useActualizarSueldo,
  useEmpleadosSueldo,
  useFeriados,
  useGuardarFeriado,
  useGuardarLiquidacion,
  type LiquidacionMes,
  type SueldoEmpleado,
} from '@/lib/consultasSueldos';
import { duracion, liquidar, pesos, type TipoFeriado } from '@/lib/sueldos';
import { EditorMes } from './EditorMes';
import {
  ahoraDelMes,
  nombreMes,
  mesActual,
  ultimosMeses,
  useLiquidacionMes,
} from './calculoMes';

const num = (v: number | string) => (typeof v === 'number' ? v : 0);

/** Liquidación de sueldos (Administración): aumento, bono, cierre del mes, valores base y feriados. */
export function PaginaRecibosSueldo() {
  const emp = useEmpleadosSueldo();
  const [elegido, setElegido] = useState<string | null>(null);
  const [mes, setMes] = useState(mesActual());
  if (emp.isLoading) return <Skeleton h={300} />;
  const lista = emp.data ?? [];
  const id = elegido ?? (lista.length === 1 ? (lista[0]?.empleado_id ?? null) : null);

  return (
    <Stack gap="md">
      <EncabezadoPagina
        titulo="Recibos de sueldo"
        descripcion="Horas, extras, bono y recibo de cada mes."
      />
      <Group align="flex-end">
        <NativeSelect
          label="Empleado"
          data={[
            { value: '', label: 'Elegí un empleado' },
            ...lista.map((e) => ({ value: e.empleado_id, label: e.nombre })),
          ]}
          value={id ?? ''}
          onChange={(e) => setElegido(e.currentTarget.value || null)}
        />
        <NativeSelect
          label="Mes"
          data={ultimosMeses(24).map((m) => ({ value: m, label: nombreMes(m) }))}
          value={mes}
          onChange={(e) => setMes(e.currentTarget.value)}
        />
      </Group>
      {id ? <Mes key={`${id}-${mes}`} empleadoId={id} mes={mes} /> : null}
      <Feriados />
    </Stack>
  );
}

function Mes({ empleadoId, mes }: { empleadoId: string; mes: string }) {
  const { empleado, registro, cerrada, liq, cargando } = useLiquidacionMes(
    empleadoId,
    mes,
  );
  if (cargando) return <Skeleton h={300} />;
  if (!empleado || !liq) return <Text>Ese empleado no tiene datos de sueldo.</Text>;
  return (
    <Stack gap="md">
      <Resumen empleado={empleado} registro={registro} cerrada={cerrada} mes={mes} />
      <ValoresBase
        key={empleado.valor_dia + empleado.valor_hora}
        empleado={empleado}
        disabled={cerrada}
      />
      <EditorMes empleadoId={empleadoId} mes={mes} editable={!cerrada} />
    </Stack>
  );
}

function Resumen({
  empleado,
  registro,
  cerrada,
  mes,
}: {
  empleado: SueldoEmpleado;
  registro: LiquidacionMes | null;
  cerrada: boolean;
  mes: string;
}) {
  const navigate = useNavigate();
  const guardar = useGuardarLiquidacion();
  const [aumento, setAumento] = useState<number | string>(registro?.aumento_pct ?? 0);
  const [estandar, setEstandar] = useState(registro?.aumento_estandar ?? false);
  const [bono, setBono] = useState<number | string>(registro?.bono ?? 0);
  const [bonoDetalle, setBonoDetalle] = useState(registro?.bono_detalle ?? '');
  const [confirmar, setConfirmar] = useState(false);
  // Abierto: se calcula con lo que se ve en los campos, y eso mismo se guarda al cerrar.
  const { liq: base, datos } = useLiquidacionMes(empleado.empleado_id, mes);
  const liq =
    !cerrada && datos
      ? liquidar({
          mes,
          jornadas: datos.jornadas,
          especiales: datos.especiales,
          feriados: datos.feriados,
          recuperos: datos.recuperos,
          valores: {
            valorDia: empleado.valor_dia,
            valorHora: empleado.valor_hora,
            horasDia: empleado.horas_dia,
            aumentoPct: num(aumento),
            bono: num(bono),
          },
          ahora: ahoraDelMes(mes),
        })
      : base!;
  const total = cerrada ? (registro?.total ?? liq.total) : liq.total;

  const args = {
    id: registro?.id ?? null,
    empleadoId: empleado.empleado_id,
    mes,
    aumentoPct: num(aumento),
    aumentoEstandar: estandar,
    bono: num(bono),
    bonoDetalle: bonoDetalle.trim() || null,
  };

  return (
    <Paper withBorder p="md">
      <Group justify="space-between" mb="sm">
        <Title order={3} tt="capitalize">
          {empleado.nombre} · {nombreMes(mes)}
        </Title>
        <Badge color={cerrada ? 'green' : 'yellow'} size="lg">
          {cerrada ? 'Cerrado' : 'Abierto'}
        </Badge>
      </Group>
      <Group gap="xl" mb="md">
        <Dato k="Días pagos" v={String(liq.diasPagos)} />
        <Dato k="Trabajado" v={duracion(liq.minutosTrabajados)} />
        <Dato k="Home office" v={duracion(liq.minutosHome)} />
        <Dato k="Valor día" v={pesos(liq.valorDia)} />
        <Dato k="Valor hora" v={pesos(liq.valorHora)} />
        <Dato
          k="Extras"
          v={`${duracion(liq.minutosExtra)} · ${pesos(liq.importeExtras)}`}
        />
        <Dato
          k="Feriados"
          v={`${duracion(liq.minutosFeriado)} · ${pesos(liq.importeFeriados)}`}
        />
        <Dato k="Total" v={pesos(total)} grande />
      </Group>
      {cerrada ? (
        <Button
          leftSection={<IconFileTypePdf size={18} />}
          onClick={() => void navigate(`/recibos-sueldo/${empleado.empleado_id}/${mes}`)}
        >
          Descargar PDF
        </Button>
      ) : (
        <Stack gap="sm">
          <Group align="flex-end">
            <NumberInput
              label="Aumento %"
              value={aumento}
              onChange={setAumento}
              min={0}
              decimalScale={2}
              w={140}
            />
            <Checkbox
              label="Dejarlo como estándar desde este mes"
              checked={estandar}
              onChange={(e) => setEstandar(e.currentTarget.checked)}
              pb={8}
            />
          </Group>
          <Group align="flex-end">
            <NumberInput
              label="Bono ($)"
              value={bono}
              onChange={setBono}
              min={0}
              decimalScale={2}
              thousandSeparator="."
              decimalSeparator=","
              w={180}
            />
            <TextInput
              label="Detalle del bono (opcional)"
              value={bonoDetalle}
              onChange={(e) => setBonoDetalle(e.currentTarget.value)}
              style={{ flex: 1 }}
            />
          </Group>
          <Group>
            <Button
              variant="default"
              loading={guardar.isPending}
              onClick={() => guardar.mutate(args)}
            >
              Guardar
            </Button>
            {confirmar ? (
              <>
                <Button
                  color="red"
                  loading={guardar.isPending}
                  onClick={() =>
                    guardar.mutate(
                      { ...args, cerrar: { total: liq.total, detalle: liq } },
                      { onSuccess: () => setConfirmar(false) },
                    )
                  }
                >
                  Sí, cerrar: no se puede deshacer
                </Button>
                <Button variant="subtle" onClick={() => setConfirmar(false)}>
                  No
                </Button>
              </>
            ) : (
              <Button onClick={() => setConfirmar(true)}>Cerrar el mes</Button>
            )}
          </Group>
        </Stack>
      )}
    </Paper>
  );
}

function Dato({ k, v, grande }: { k: string; v: string; grande?: boolean }) {
  return (
    <div>
      <Text size="xs" c="dimmed">
        {k}
      </Text>
      <Text fw={700} size={grande ? 'xl' : 'md'}>
        {v}
      </Text>
    </div>
  );
}

function ValoresBase({
  empleado,
  disabled,
}: {
  empleado: SueldoEmpleado;
  disabled: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const act = useActualizarSueldo();
  const [sueldo, setSueldo] = useState<number | string>(
    empleado.sueldo_mensual ?? empleado.valor_dia * empleado.dias_base,
  );
  const [dias, setDias] = useState<number | string>(empleado.dias_base);
  const [horas, setHoras] = useState<number | string>(empleado.horas_dia);
  const valorDia = num(dias) > 0 ? num(sueldo) / num(dias) : 0;
  const valorHora = num(horas) > 0 ? valorDia / num(horas) : 0;
  return (
    <Paper withBorder p="md">
      <Button variant="subtle" onClick={() => setAbierto((a) => !a)}>
        Valores base {abierto ? '(ocultar)' : '(mostrar)'}
      </Button>
      <Collapse in={abierto}>
        <Group align="flex-end" mt="sm">
          <NumberInput
            label="Sueldo mensual ($)"
            value={sueldo}
            onChange={setSueldo}
            min={0}
            decimalScale={2}
          />
          <NumberInput
            label="Días base"
            value={dias}
            onChange={setDias}
            min={1}
            max={31}
            allowDecimal={false}
          />
          <NumberInput
            label="Horas por día"
            value={horas}
            onChange={setHoras}
            min={1}
            max={24}
            decimalScale={2}
          />
          <Button
            loading={act.isPending}
            disabled={disabled}
            onClick={() =>
              act.mutate({
                empleadoId: empleado.empleado_id,
                sueldoMensual: num(sueldo),
                diasBase: num(dias),
                horasDia: num(horas),
              })
            }
          >
            Guardar valores
          </Button>
        </Group>
        <Text size="sm" mt="xs">
          Valor día {pesos(valorDia)} · valor hora {pesos(valorHora)} · hora extra (×1,5){' '}
          {pesos(valorHora * 1.5)} · hora de feriado (×2) {pesos(valorHora * 2)}
        </Text>
        {disabled ? (
          <Text size="xs" c="dimmed" mt="xs">
            El mes está cerrado: sus valores quedaron congelados. Los cambios valen para
            los meses abiertos.
          </Text>
        ) : null}
      </Collapse>
    </Paper>
  );
}

const TIPOS = [
  { value: 'FERIADO', label: 'Feriado' },
  { value: 'NO_LABORABLE', label: 'No laborable' },
];

function Feriados() {
  const [abierto, setAbierto] = useState(false);
  const fer = useFeriados();
  const guardar = useGuardarFeriado();
  const [fecha, setFecha] = useState('');
  const [nombre, setNombre] = useState('');
  const [tipo, setTipo] = useState<TipoFeriado>('FERIADO');
  return (
    <Paper withBorder p="md">
      <Button variant="subtle" onClick={() => setAbierto((a) => !a)}>
        Feriados {abierto ? '(ocultar)' : '(mostrar)'}
      </Button>
      <Collapse in={abierto}>
        <Text size="sm" my="xs">
          Feriado trabajado se paga ×2. No laborable se trabaja como día común.
        </Text>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Fecha</Table.Th>
              <Table.Th>Nombre</Table.Th>
              <Table.Th>Tipo</Table.Th>
              <Table.Th>Estado</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(fer.data ?? []).map((f) => (
              <FilaFeriado key={`${f.fecha}-${f.nombre}-${f.tipo}-${f.anulado}`} f={f} />
            ))}
            <Table.Tr>
              <Table.Td>
                <TextInput
                  type="date"
                  value={fecha}
                  onChange={(e) => setFecha(e.currentTarget.value)}
                />
              </Table.Td>
              <Table.Td>
                <TextInput
                  placeholder="Nombre"
                  value={nombre}
                  onChange={(e) => setNombre(e.currentTarget.value)}
                />
              </Table.Td>
              <Table.Td>
                <Select
                  data={TIPOS}
                  value={tipo}
                  allowDeselect={false}
                  onChange={(v) => setTipo((v as TipoFeriado) ?? 'FERIADO')}
                />
              </Table.Td>
              <Table.Td>
                <Button
                  disabled={!fecha || !nombre.trim()}
                  loading={guardar.isPending}
                  onClick={() =>
                    guardar.mutate(
                      { fecha, nombre: nombre.trim(), tipo, anulado: false, nuevo: true },
                      {
                        onSuccess: () => {
                          setFecha('');
                          setNombre('');
                        },
                      },
                    )
                  }
                >
                  Agregar
                </Button>
              </Table.Td>
            </Table.Tr>
          </Table.Tbody>
        </Table>
      </Collapse>
    </Paper>
  );
}

function FilaFeriado({
  f,
}: {
  f: { fecha: string; nombre: string; tipo: TipoFeriado; anulado: boolean };
}) {
  const guardar = useGuardarFeriado();
  const [nombre, setNombre] = useState(f.nombre);
  const [tipo, setTipo] = useState<TipoFeriado>(f.tipo);
  const cambio = nombre.trim() !== f.nombre || tipo !== f.tipo;
  const enviar = (anulado: boolean) =>
    guardar.mutate({
      fecha: f.fecha,
      nombre: nombre.trim(),
      tipo,
      anulado,
      nuevo: false,
    });
  return (
    <Table.Tr {...(f.anulado ? { opacity: 0.5 } : {})}>
      <Table.Td>{f.fecha.split('-').reverse().join('/')}</Table.Td>
      <Table.Td>
        <TextInput value={nombre} onChange={(e) => setNombre(e.currentTarget.value)} />
      </Table.Td>
      <Table.Td>
        <Select
          data={TIPOS}
          value={tipo}
          allowDeselect={false}
          onChange={(v) => setTipo((v as TipoFeriado) ?? 'FERIADO')}
        />
      </Table.Td>
      <Table.Td>
        <Group gap="xs" wrap="nowrap">
          {cambio ? (
            <Button
              size="xs"
              loading={guardar.isPending}
              disabled={!nombre.trim()}
              onClick={() => enviar(f.anulado)}
            >
              Guardar
            </Button>
          ) : null}
          <Button
            size="xs"
            variant="default"
            loading={guardar.isPending}
            onClick={() => enviar(!f.anulado)}
          >
            {f.anulado ? 'Reactivar' : 'Anular'}
          </Button>
        </Group>
      </Table.Td>
    </Table.Tr>
  );
}
