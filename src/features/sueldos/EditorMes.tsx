import { useState } from 'react';
import {
  Badge,
  Button,
  Group,
  NumberInput,
  Paper,
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import {
  useAnularDia,
  useAnularJornada,
  useAnularRecupero,
  useGuardarJornada,
  useMarcarDia,
  useRecuperarHoras,
} from '@/lib/consultasSueldos';
import {
  diaAR,
  duracion,
  pesos,
  type DiaLiquidado,
  type Jornada,
  type Modalidad,
} from '@/lib/sueldos';
import { useAhora, useLiquidacionMes } from './useLiquidacion';

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
const aIso = (fecha: string, hhmm: string) => `${fecha}T${hhmm}:00-03:00`;
const corta = (f: string) => `${f.slice(8)}/${f.slice(5, 7)}`;
const etiquetaModalidad = (m: Modalidad) =>
  m === 'HOME_OFFICE' ? 'Home office' : 'Presencial';

function BotonAnular({
  onConfirmar,
  cargando,
  texto = 'Anular',
}: {
  onConfirmar: () => void;
  cargando: boolean;
  texto?: string;
}) {
  const [seguro, setSeguro] = useState(false);
  return (
    <Button
      size="md"
      variant={seguro ? 'filled' : 'default'}
      {...(seguro ? { color: 'estadoRechazado' } : {})}
      loading={cargando}
      onBlur={() => setSeguro(false)}
      onClick={() => (seguro ? onConfirmar() : setSeguro(true))}
    >
      {seguro ? `¿${texto}? Tocá de nuevo` : texto}
    </Button>
  );
}

/** Formulario de un tramo: alta (sin `tramo`) o corrección. */
function FormTramo({
  empleadoId,
  fecha: fechaInicial,
  tramo,
  onListo,
}: {
  empleadoId: string;
  fecha: string;
  tramo?: Jornada;
  onListo: () => void;
}) {
  const guardar = useGuardarJornada();
  const [fecha, setFecha] = useState(fechaInicial);
  const [desde, setDesde] = useState(tramo ? hora(tramo.inicio) : '');
  const [hasta, setHasta] = useState(tramo?.fin ? hora(tramo.fin) : '');
  const [modalidad, setModalidad] = useState<Modalidad>(tramo?.modalidad ?? 'PRESENCIAL');
  const valido = !!fecha && !!desde && !!hasta && hasta > desde;
  return (
    <Group align="flex-end" gap="sm" wrap="wrap" mt="sm">
      <TextInput
        size="md"
        type="date"
        label="Fecha"
        value={fecha}
        onChange={(e) => setFecha(e.currentTarget.value)}
      />
      <TextInput
        size="md"
        type="time"
        label="Desde"
        value={desde}
        onChange={(e) => setDesde(e.currentTarget.value)}
      />
      <TextInput
        size="md"
        type="time"
        label="Hasta"
        value={hasta}
        {...(desde && hasta && hasta <= desde
          ? { error: 'Tiene que ser después del inicio' }
          : {})}
        onChange={(e) => setHasta(e.currentTarget.value)}
      />
      <SegmentedControl
        size="md"
        value={modalidad}
        onChange={(v) => setModalidad(v as Modalidad)}
        data={[
          { value: 'PRESENCIAL', label: 'Presencial' },
          { value: 'HOME_OFFICE', label: 'Home office' },
        ]}
      />
      <Button
        size="md"
        disabled={!valido}
        loading={guardar.isPending}
        onClick={() =>
          guardar.mutate(
            {
              ...(tramo ? { id: tramo.id } : {}),
              empleadoId,
              inicio: aIso(fecha, desde),
              fin: aIso(fecha, hasta),
              modalidad,
            },
            { onSuccess: onListo },
          )
        }
      >
        Guardar
      </Button>
      <Button size="md" variant="default" onClick={onListo}>
        Cancelar
      </Button>
    </Group>
  );
}

/** Formulario de «Recuperar horas»: toma minutos de la extra de otro día del mes. */
function FormRecupero({
  empleadoId,
  corto,
  fuentes,
  onListo,
}: {
  empleadoId: string;
  corto: DiaLiquidado;
  fuentes: DiaLiquidado[];
  onListo: () => void;
}) {
  const recuperar = useRecuperarHoras();
  const [origen, setOrigen] = useState<string | null>(fuentes[0]?.fecha ?? null);
  const disponible = fuentes.find((d) => d.fecha === origen)?.extra ?? 0;
  const tope = Math.min(corto.faltan, disponible);
  const [min, setMin] = useState<number | string>('');
  const minutos = typeof min === 'number' ? min : tope;
  const valido = !!origen && minutos > 0 && minutos <= tope;
  return (
    <Group align="flex-end" gap="sm" wrap="wrap" mt="sm">
      <Select
        size="md"
        label="Tomar la extra del día"
        value={origen}
        allowDeselect={false}
        onChange={(v) => {
          setOrigen(v);
          setMin('');
        }}
        data={fuentes.map((d) => ({
          value: d.fecha,
          label: `${corta(d.fecha)} (quedan ${duracion(d.extra)} de extra)`,
        }))}
      />
      <NumberInput
        size="md"
        label="Minutos"
        value={minutos}
        onChange={setMin}
        min={5}
        max={tope}
        step={5}
        allowDecimal={false}
        w={120}
      />
      <Button
        size="md"
        disabled={!valido}
        loading={recuperar.isPending}
        onClick={() =>
          recuperar.mutate(
            { empleadoId, fechaCorta: corto.fecha, fechaExtra: origen!, minutos },
            { onSuccess: onListo },
          )
        }
      >
        Recuperar
      </Button>
      <Button size="md" variant="default" onClick={onListo}>
        Cancelar
      </Button>
    </Group>
  );
}

/**
 * Días del mes de un empleado con sus tramos y totales. Si `editable` y el mes no
 * está cerrado, permite cargar, corregir y anular tramos y marcar vacaciones o día
 * pedido. La base valida permisos, superposición y mes cerrado.
 */
export function EditorMes({
  empleadoId,
  mes,
  editable,
}: {
  empleadoId: string;
  mes: string;
  editable: boolean;
}) {
  const ahora = useAhora();
  const { datos, cargando, liquidacion, cerrada } = useLiquidacionMes(
    empleadoId,
    mes,
    ahora,
  );
  const anular = useAnularJornada();
  const marcar = useMarcarDia();
  const anularDia = useAnularDia();
  const anularRecupero = useAnularRecupero();
  // 'nuevo:<fecha>' o 'editar:<id>'
  const [abierto, setAbierto] = useState<string | null>(null);

  if (cargando || !datos || !liquidacion) return <Skeleton height={160} />;
  const puede = editable && !cerrada;
  const hoy = diaAR(ahora);
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const fechas = Array.from(
    { length: ultimo },
    (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`,
  )
    .filter((f) => f <= hoy)
    .reverse();

  const fuentes = liquidacion.dias.filter((d) => d.extra > 0 && !d.especial);
  const recuperosDe = (f: string) =>
    datos.recuperos.filter((r) => r.fecha_corta === f || r.fecha_extra === f);

  return (
    <Stack gap="sm">
      {cerrada && (
        <Badge size="lg" color="gray">
          Mes cerrado: no se puede modificar
        </Badge>
      )}
      {puede && (
        <Group>
          <Button
            size="md"
            variant="light"
            onClick={() => setAbierto(`nuevo:${fechas[0] ?? `${mes}-01`}`)}
          >
            Agregar un tramo a mano
          </Button>
        </Group>
      )}
      {abierto?.startsWith('nuevo:') && (
        <Paper withBorder p="md" radius="md">
          <FormTramo
            key={abierto}
            empleadoId={empleadoId}
            fecha={abierto.slice(6)}
            onListo={() => setAbierto(null)}
          />
        </Paper>
      )}
      {fechas.map((fecha) => {
        const liq = liquidacion.dias.find((d) => d.fecha === fecha);
        const tramos = datos.jornadas.filter((j) => diaAR(j.inicio) === fecha);
        const feriado = datos.feriados.find((f) => f.fecha === fecha);
        const especial = datos.especiales.find((e) => e.fecha === fecha);
        const dow = new Date(`${fecha}T12:00:00Z`).getUTCDay();
        return (
          <Paper key={fecha} withBorder p="md" radius="md">
            <Group justify="space-between" align="flex-start" wrap="wrap">
              <Stack gap={4}>
                <Group gap="xs">
                  <Text fw={600} size="lg">
                    {DIAS[dow]} {Number(fecha.slice(8))}
                  </Text>
                  {feriado && (
                    <Badge color={feriado.tipo === 'FERIADO' ? 'red' : 'yellow'}>
                      {feriado.tipo === 'FERIADO' ? 'Feriado' : 'No laborable'}:{' '}
                      {feriado.nombre}
                    </Badge>
                  )}
                  {especial && (
                    <Badge color="grape">
                      {especial.tipo === 'VACACIONES' ? 'Vacaciones' : 'Día pedido'}
                    </Badge>
                  )}
                </Group>
                {tramos.length === 0 && !especial && (
                  <Text c="dimmed" size="sm">
                    Sin horas cargadas
                  </Text>
                )}
                {tramos.map((t) => (
                  <Group key={t.id} gap="xs" wrap="wrap">
                    <Text>
                      {hora(t.inicio)} – {t.fin ? hora(t.fin) : 'en curso'}
                    </Text>
                    <Badge
                      variant="light"
                      color={t.modalidad === 'HOME_OFFICE' ? 'teal' : 'blue'}
                    >
                      {etiquetaModalidad(t.modalidad)}
                    </Badge>
                    {puede && t.fin && (
                      <>
                        <Button
                          size="md"
                          variant="default"
                          onClick={() => setAbierto(`editar:${t.id}`)}
                        >
                          Corregir
                        </Button>
                        <BotonAnular
                          cargando={anular.isPending}
                          onConfirmar={() => anular.mutate(t.id)}
                        />
                      </>
                    )}
                  </Group>
                ))}
              </Stack>
              {liq && (
                <Stack gap={2} align="flex-end">
                  <Text fw={700} size="lg">
                    {duracion(liq.minutos)}
                  </Text>
                  {(dow === 0 || dow === 6) && (
                    <Text size="xs" c="dimmed">
                      todo extra
                    </Text>
                  )}
                  {liq.extra > 0 && (
                    <Text size="sm" c="orange.8">
                      {duracion(liq.extra)} extra
                    </Text>
                  )}
                  {liq.faltan > 0 && (
                    <Badge color="orange">Faltan {duracion(liq.faltan)}</Badge>
                  )}
                  <Text size="sm" c="dimmed">
                    {pesos(liq.importe)}
                  </Text>
                </Stack>
              )}
            </Group>
            {recuperosDe(fecha).map((r) => (
              <Group key={r.id} gap="xs" mt="xs">
                <Text size="sm" c="teal.8">
                  {r.fecha_corta === fecha
                    ? `Recuperado ${duracion(r.minutos)} del ${corta(r.fecha_extra)}`
                    : `Cedido ${duracion(r.minutos)} al ${corta(r.fecha_corta)}`}
                </Text>
                {puede && (
                  <BotonAnular
                    texto="Anular recupero"
                    cargando={anularRecupero.isPending}
                    onConfirmar={() => anularRecupero.mutate(r.id)}
                  />
                )}
              </Group>
            ))}
            {puede && liq && liq.faltan > 0 && fuentes.length > 0 && (
              <Button
                size="md"
                variant="light"
                color="orange"
                mt="sm"
                onClick={() => setAbierto(`recuperar:${fecha}`)}
              >
                Recuperar horas
              </Button>
            )}
            {abierto === `recuperar:${fecha}` && liq && (
              <FormRecupero
                key={abierto}
                empleadoId={empleadoId}
                corto={liq}
                fuentes={fuentes}
                onListo={() => setAbierto(null)}
              />
            )}
            {puede && (
              <Group mt="sm" gap="xs">
                {especial ? (
                  <Button
                    size="md"
                    variant="default"
                    loading={anularDia.isPending}
                    onClick={() => anularDia.mutate(especial.id)}
                  >
                    Quitar marca
                  </Button>
                ) : (
                  <>
                    <Button
                      size="md"
                      variant="default"
                      loading={marcar.isPending}
                      onClick={() =>
                        marcar.mutate({ empleadoId, fecha, tipo: 'VACACIONES' })
                      }
                    >
                      Vacaciones
                    </Button>
                    <Button
                      size="md"
                      variant="default"
                      loading={marcar.isPending}
                      onClick={() =>
                        marcar.mutate({ empleadoId, fecha, tipo: 'DIA_PEDIDO' })
                      }
                    >
                      Día pedido
                    </Button>
                  </>
                )}
                <Button
                  size="md"
                  variant="subtle"
                  onClick={() => setAbierto(`nuevo:${fecha}`)}
                >
                  Agregar tramo
                </Button>
              </Group>
            )}
            {tramos.map(
              (t) =>
                abierto === `editar:${t.id}` && (
                  <FormTramo
                    key={t.id}
                    empleadoId={empleadoId}
                    fecha={fecha}
                    tramo={t}
                    onListo={() => setAbierto(null)}
                  />
                ),
            )}
          </Paper>
        );
      })}
    </Stack>
  );
}
