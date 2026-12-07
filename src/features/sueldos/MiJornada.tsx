import { useEffect, useState, type CSSProperties } from 'react';
import {
  Button,
  Group,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { IconPlayerPause, IconPlayerPlay } from '@tabler/icons-react';
import { useSesion } from '@/features/auth/sesion';
import {
  useEmpleadosSueldo,
  useJornadaEnCurso,
  usePausa,
  usePlay,
} from '@/lib/consultasSueldos';
import { diaAR, duracion, pesos, type Modalidad } from '@/lib/sueldos';
import { EditorMes } from './EditorMes';
import { useAhora, useLiquidacionMes } from './useLiquidacion';
import './sueldos.css';

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
const nombreMes = (mes: string) =>
  `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;
const reducido = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const entrada = (i: number) => ({ '--mj-i': i }) as CSSProperties;

/** Número que sube hasta `valor` al cargar (count-up), formateado con `formato`. */
function Contador({ valor, formato }: { valor: number; formato: (n: number) => string }) {
  const [mostrado, setMostrado] = useState(0);
  useEffect(() => {
    if (reducido()) {
      const id = requestAnimationFrame(() => setMostrado(valor));
      return () => cancelAnimationFrame(id);
    }
    let id = 0;
    const t0 = performance.now();
    const paso = (t: number) => {
      const p = Math.min(1, (t - t0) / 900);
      setMostrado(valor * (1 - (1 - p) ** 3));
      if (p < 1) id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
  }, [valor]);
  return <>{formato(mostrado)}</>;
}

const dos = (n: number) => String(n).padStart(2, '0');
function Cronometro({ segundos }: { segundos: number }) {
  const txt = `${dos(Math.floor(segundos / 3600))}:${dos(Math.floor(segundos / 60) % 60)}:${dos(segundos % 60)}`;
  return (
    <span className="mj-crono" aria-label={txt} role="timer">
      {[...txt].map((c, i) => (
        // La key cambia con el carácter: el dígito nuevo reinicia la animación.
        <span key={`${i}${c}`} className="mj-digito" aria-hidden>
          {c}
        </span>
      ))}
    </span>
  );
}

function Panel({ empleadoId, horasDia }: { empleadoId: string; horasDia: number }) {
  const ahora = useAhora(1000);
  const mesActual = diaAR(ahora).slice(0, 7);
  const [mesElegido, setMesElegido] = useState<string | null>(null);
  const mes = mesElegido ?? mesActual;
  const [modalidad, setModalidad] = useState<Modalidad>('PRESENCIAL');
  const enCurso = useJornadaEnCurso(empleadoId).data ?? null;
  const play = usePlay();
  const pausa = usePausa();
  const hoy = useLiquidacionMes(empleadoId, mesActual, ahora);
  const sel = useLiquidacionMes(empleadoId, mes, ahora);

  const segundos = enCurso
    ? Math.max(
        0,
        Math.floor((ahora.getTime() - new Date(enCurso.inicio).getTime()) / 1000),
      )
    : 0;
  const minHoy =
    hoy.liquidacion?.dias.find((d) => d.fecha === diaAR(ahora))?.minutos ?? 0;
  const fraccion = Math.min(1, minHoy / (horasDia * 60));
  const enExtra = minHoy > horasDia * 60;
  const liq = sel.liquidacion;
  const ocupado = play.isPending || pausa.isPending;

  return (
    <Stack gap="md">
      <Paper withBorder p="lg" radius="md" className="mj-entrada" style={entrada(0)}>
        <Stack align="center" gap="md">
          {enCurso ? (
            <>
              <Cronometro segundos={segundos} />
              <Text c="dimmed">
                Desde las{' '}
                {new Date(enCurso.inicio).toLocaleTimeString('es-AR', {
                  timeZone: 'America/Argentina/Buenos_Aires',
                  hour: '2-digit',
                  minute: '2-digit',
                })}{' '}
                · {enCurso.modalidad === 'HOME_OFFICE' ? 'Home office' : 'Presencial'}
              </Text>
            </>
          ) : (
            <SegmentedControl
              size="md"
              value={modalidad}
              onChange={(v) => setModalidad(v as Modalidad)}
              data={[
                { value: 'PRESENCIAL', label: 'Presencial' },
                { value: 'HOME_OFFICE', label: 'Home office' },
              ]}
            />
          )}
          <div className={`mj-boton ${enCurso ? 'mj-corriendo' : ''}`}>
            <span className="mj-halo" />
            <span className="mj-halo" />
            <Button
              size="xl"
              radius="xl"
              h={96}
              w={96}
              p={0}
              loading={ocupado}
              aria-label={enCurso ? 'Pausa' : 'Play'}
              {...(enCurso ? { color: 'orange' } : {})}
              onClick={() =>
                enCurso
                  ? pausa.mutate(enCurso.id)
                  : play.mutate({ empleadoId, modalidad })
              }
            >
              {enCurso ? <IconPlayerPause size={44} /> : <IconPlayerPlay size={44} />}
            </Button>
          </div>
          <Stack gap={4} w="100%" maw={420}>
            <Group justify="space-between">
              <Text size="sm" c="dimmed">
                Hoy: {duracion(minHoy)} de {horasDia} h
              </Text>
              {enExtra && (
                <Text size="sm" c="orange.8" fw={600}>
                  Horas extra: {duracion(minHoy - horasDia * 60)}
                </Text>
              )}
            </Group>
            <div className="mj-barra">
              <div
                className={`mj-barra-relleno ${enExtra ? 'mj-barra-extra' : ''}`}
                style={{ '--mj-fraccion': fraccion } as CSSProperties}
              />
            </div>
          </Stack>
        </Stack>
      </Paper>

      <Paper withBorder p="lg" radius="md" className="mj-entrada" style={entrada(1)}>
        <Group justify="space-between" align="flex-end" wrap="wrap">
          <Text fw={600} size="lg">
            Mi sueldo de {nombreMes(mes)}
            {mes === mesActual ? ' hasta hoy' : ''}
          </Text>
          <TextInput
            size="md"
            type="month"
            aria-label="Mes"
            value={mes}
            max={mesActual}
            onChange={(e) => {
              const v = e.currentTarget.value;
              if (/^\d{4}-\d{2}$/.test(v) && v <= mesActual) setMesElegido(v);
            }}
          />
        </Group>
        {liq && (
          <>
            <Title order={1} my="sm">
              <Contador key={mes} valor={liq.total} formato={pesos} />
            </Title>
            <Stack gap={4}>
              <Text>
                Días pagos: {liq.diasPagos} · {pesos(liq.importeDias)}
              </Text>
              {liq.minutosExtra > 0 && (
                <Text>
                  Horas extra: {duracion(liq.minutosExtra)} · {pesos(liq.importeExtras)}
                </Text>
              )}
              {liq.minutosFeriado > 0 && (
                <Text>
                  Feriados trabajados: {duracion(liq.minutosFeriado)} ·{' '}
                  {pesos(liq.importeFeriados)}
                </Text>
              )}
              {liq.minutosFaltan > 0 && (
                <Text c="orange.8">
                  Horas por recuperar: {duracion(liq.minutosFaltan)}{' '}
                  <Text span size="sm" c="dimmed">
                    (tocá Recuperar horas en el día corto)
                  </Text>
                </Text>
              )}
              {liq.minutosHome > 0 && (
                <Text>Home office: {duracion(liq.minutosHome)}</Text>
              )}
              {liq.bono > 0 && <Text>Bono: {pesos(liq.bono)}</Text>}
              {sel.aumentoPct > 0 && (
                <Text c="dimmed">Aumento aplicado: {sel.aumentoPct} %</Text>
              )}
            </Stack>
          </>
        )}
      </Paper>

      <Paper withBorder p="lg" radius="md" className="mj-entrada" style={entrada(2)}>
        <Text c="dimmed" mb="sm">
          Podés cargar a mano los días que no usaste play (por ejemplo desde el miércoles
          2).
        </Text>
        <EditorMes empleadoId={empleadoId} mes={mes} editable />
      </Paper>
    </Stack>
  );
}

/** Sección personal del Tablero: contar horas y ver el sueldo acumulado. */
export function MiJornada() {
  const { claims } = useSesion();
  const emp = useEmpleadosSueldo().data?.find(
    (e) => e.empleado_id === claims?.usuario_id,
  );
  if (!emp) return null;
  return <Panel empleadoId={emp.empleado_id} horasDia={emp.horas_dia} />;
}
