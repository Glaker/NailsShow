import { useState } from 'react';
import { TableroTareasProduccion } from '@/features/tareas/TableroTareasProduccion';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ActionIcon,
  Anchor,
  Badge,
  Box,
  Button,
  Group,
  Menu,
  Modal,
  NumberInput,
  Paper,
  SegmentedControl,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Tabs,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { DateInput } from '@mantine/dates';
import {
  IconChevronLeft,
  IconChevronRight,
  IconMinus,
  IconPlus,
  IconCalendarPlus,
  IconCalculator,
  IconDots,
} from '@tabler/icons-react';
import { ListaOrdenes, ModalAbrirOrden } from './PaginaOrdenes';
import { CalcularProduccion } from './CalcularProduccion';
import type { CSSProperties } from 'react';
import { EncabezadoPagina } from '@/components/EncabezadoPagina';
import { useSesion, useTieneRol } from '@/features/auth/sesion';
import { fecha, fechaISO, desdeCalendario, numero } from '@/lib/formato';
import { useProductos } from '@/lib/consultas';
import {
  useAsignarProduccion,
  useCrearProduccion,
  useEliminarPedido,
  usePedidos,
  usePlanificarPedido,
  type PedidoConConteoRow,
  type PedidoRow,
} from '@/lib/consultasComercial';
import {
  horasMinutos,
  recomendacion,
  tiempoDe,
  type ProductoConTiempo,
  type TiempoEnvasado,
} from '@/lib/envasado';

/* ---------------------------- fechas ISO (día) ---------------------------- */

const aFecha = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`);
const iso = (d: Date) => fechaISO(d)!;
const sumarDias = (dia: string, n: number) => {
  const d = aFecha(dia);
  d.setDate(d.getDate() + n);
  return iso(d);
};
const diasEntre = (a: string, b: string) =>
  Math.round((aFecha(b).getTime() - aFecha(a).getTime()) / 86_400_000);
const lunesDe = (dia: string) => {
  const d = aFecha(dia);
  const dow = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dow);
  return iso(d);
};
const DIAS_SEMANA = ['lu', 'ma', 'mi', 'ju', 'vi', 'sá', 'do'];

/** Pedidos que Producción tiene por delante: enviados o en producción. */
const abiertos = <T extends PedidoRow>(pedidos: T[]) =>
  pedidos.filter(
    (p) =>
      p.eliminado_en === null &&
      !p.es_venta &&
      (p.estado === 'CONFIRMADO' || p.estado === 'EN_PRODUCCION'),
  );

/** Ventas aprobadas y sin entregar: a las que se les puede asignar producción. */
const ventasAprobadas = (pedidos: PedidoConConteoRow[]) =>
  pedidos.filter(
    (p) =>
      p.es_venta &&
      p.eliminado_en === null &&
      (p.estado === 'CONFIRMADO' || p.estado === 'EN_PRODUCCION'),
  );

/** Nombre por id de producto, para rotular las barras. */
function useNombresProducto() {
  const productos = useProductos();
  return new Map((productos.data ?? []).map((p) => [p.id, p.nombre]));
}

/** Tiempo de envasado por id de producto (D-tiempo-envasado-1). */
function useTiempos() {
  const productos = useProductos();
  return new Map(
    (productos.data ?? []).map((p) => [p.id, tiempoDe(p as ProductoConTiempo)]),
  );
}

/** Días recomendados para una producción, según el tiempo de envasado. */
const recomendar = (
  renglones: { producto_id: string; cantidad: number }[],
  tiempos: Map<string, TiempoEnvasado | null>,
) =>
  recomendacion(
    renglones.map((r) => ({
      cantidad: Number(r.cantidad),
      tiempo: tiempos.get(r.producto_id) ?? null,
    })),
  );

/** «Recomendado: N días», con el botón para usarlo. */
function Recomendado({
  rec,
  onUsar,
}: {
  rec: ReturnType<typeof recomendacion>;
  onUsar: (dias: number) => void;
}) {
  if (!rec) {
    return (
      <Text size="xs" c="dimmed">
        Sin tiempo de envasado cargado: no hay días recomendados (se carga en Tareas
        pendientes de carga).
      </Text>
    );
  }
  return (
    <Group gap="xs" wrap="nowrap">
      <Text size="sm">
        Recomendado:{' '}
        <b>
          {rec.dias} {rec.dias === 1 ? 'día' : 'días'}
        </b>{' '}
        <Text span size="xs" c="dimmed">
          ({horasMinutos(rec.minutos)} de envasado, margen incluido
          {rec.faltan > 0 ? `; ${rec.faltan} sin tiempo cargado` : ''})
        </Text>
      </Text>
      <Button size="compact-sm" variant="light" onClick={() => onUsar(rec.dias)}>
        Usar
      </Button>
    </Group>
  );
}

/**
 * Rótulo de una producción: «Producto × cantidad» si lleva un solo producto
 * (los S-xxxx desde 20261019140000), si no el número del pedido.
 */
const rotulo = (p: PedidoConConteoRow, nombres: Map<string, string>) => {
  const [unico, ...resto] = p.productos;
  return unico && resto.length === 0
    ? `${nombres.get(unico.producto_id) ?? 'Producto'} × ${numero(unico.cantidad)}`
    : p.numero;
};

/**
 * Opciones de «Para»: stock, o una venta aprobada que lleve el producto, con
 * cuánto pide y cuánto le falta producir.
 */
const opcionesPara = (ventas: PedidoConConteoRow[], productoId: string | null) => [
  { value: 'stock', label: 'Para stock (sin pedido)' },
  ...ventas.flatMap((v) => {
    const r = v.productos.find((x) => x.producto_id === productoId);
    return r
      ? [
          {
            value: v.id,
            label: `${v.numero} · ${v.cliente} · pide ${numero(r.cantidad)}${
              r.a_producir ? `, faltan producir ${numero(r.a_producir)}` : ''
            }`,
          },
        ]
      : [];
  }),
];

/** Último día planificado de producción (inclusive). */
const finPlan = (p: PedidoRow) =>
  p.plan_inicio && p.plan_dias ? sumarDias(p.plan_inicio, p.plan_dias - 1) : null;

const colorPedido = (p: PedidoRow) =>
  p.tercero_id
    ? 'grape'
    : p.para_stock
      ? 'indigo'
      : p.estado === 'EN_PRODUCCION'
        ? 'azul'
        : 'indigo';

/* --------------------------------- Gantt --------------------------------- */

/**
 * Diagrama de Gantt: una fila por pedido planificado, una columna por día. Se
 * mueve el bloque con las flechas y se estira o recorta con − y +. La línea
 * roja es la fecha de entrega comprometida: un bloque que la pasa, avisa.
 */
export function Gantt({
  pedidos,
  desde,
  dias,
  editable,
  onAbrir,
}: {
  pedidos: PedidoConConteoRow[];
  desde: string;
  dias: number;
  editable: boolean;
  /** Tocar el rótulo abre la producción (plan y destino). */
  onAbrir?: (p: PedidoConConteoRow) => void;
}) {
  const planificar = usePlanificarPedido();
  const nombres = useNombresProducto();
  const tiempos = useTiempos();
  const [hoy] = useState(() => iso(new Date()));
  const filas = pedidos
    .filter((p) => p.plan_inicio && p.plan_dias)
    .filter(
      (p) =>
        diasEntre(desde, finPlan(p)!) >= 0 && diasEntre(desde, p.plan_inicio!) < dias,
    )
    .sort((a, b) => a.plan_inicio!.localeCompare(b.plan_inicio!));
  const columnas = Array.from({ length: dias }, (_, i) => sumarDias(desde, i));
  const plantilla = `minmax(170px, 1.4fr) repeat(${dias}, minmax(26px, 1fr))`;

  /* Con un cambio en camino no se acepta otro: se calcularía sobre el plan viejo. */
  const mover = (p: PedidoConConteoRow, inicio: number, largo: number) =>
    !planificar.isPending &&
    planificar.mutate({
      id: p.id,
      inicio: sumarDias(p.plan_inicio!, inicio),
      dias: Math.max(1, Math.min(60, p.plan_dias! + largo)),
    });

  if (filas.length === 0) {
    return (
      <Text size="sm" c="dimmed">
        No hay producción planificada en estas fechas.
      </Text>
    );
  }

  return (
    <Box style={{ overflowX: 'auto' }}>
      <Box style={{ minWidth: 170 + dias * 28 }}>
        <Box style={{ display: 'grid', gridTemplateColumns: plantilla }}>
          <Box />
          {columnas.map((d) => (
            <Box
              key={d}
              ta="center"
              py={4}
              style={{
                fontSize: 11,
                borderLeft: '1px solid var(--superficie-borde)',
                background: d === hoy ? 'var(--mantine-color-azul-light)' : undefined,
                fontWeight: d === hoy ? 700 : 400,
              }}
            >
              {DIAS_SEMANA[(aFecha(d).getDay() + 6) % 7]}
              <br />
              {aFecha(d).getDate()}
            </Box>
          ))}
        </Box>
        {filas.map((p, n) => {
          const ini = Math.max(diasEntre(desde, p.plan_inicio!), 0);
          const fin = Math.min(diasEntre(desde, finPlan(p)!), dias - 1);
          const entrega = p.fecha_entrega ? diasEntre(desde, p.fecha_entrega) : null;
          const tarde = p.fecha_entrega !== null && finPlan(p)! > p.fecha_entrega;
          const rec = recomendar(p.productos, tiempos);
          return (
            <Box
              key={p.id}
              style={{ display: 'grid', gridTemplateColumns: plantilla, minHeight: 44 }}
            >
              <Box
                py={6}
                pr="xs"
                style={{
                  gridRow: 1,
                  gridColumn: 1,
                  borderTop: '1px solid var(--superficie-borde)',
                }}
              >
                {onAbrir ? (
                  <Anchor
                    component="button"
                    size="sm"
                    fw={600}
                    onClick={() => onAbrir(p)}
                  >
                    {rotulo(p, nombres)}
                  </Anchor>
                ) : (
                  <Text size="sm" fw={600} truncate>
                    {rotulo(p, nombres)}
                  </Text>
                )}
                <Text size="xs" c="dimmed" truncate>
                  <Anchor component={Link} to={`/pedidos/${p.id}`} size="xs" c="dimmed">
                    {p.numero}
                  </Anchor>{' '}
                  · {p.cliente}
                  {tarde ? ' · termina después de la entrega' : ''}
                  {rec && rec.dias !== p.plan_dias ? ` · recomendado: ${rec.dias} d` : ''}
                </Text>
              </Box>
              {columnas.map((d, i) => (
                <Box
                  key={d}
                  style={{
                    gridRow: 1,
                    gridColumn: i + 2,
                    borderTop: '1px solid var(--superficie-borde)',
                    borderLeft:
                      entrega === i
                        ? '3px solid var(--mantine-color-red-6)'
                        : '1px solid var(--superficie-borde)',
                    position: 'relative',
                  }}
                />
              ))}
              <Box
                className="gantt-barra"
                style={{
                  '--i': n,
                  gridColumn: `${ini + 2} / ${fin + 3}`,
                  gridRow: 1,
                  alignSelf: 'center',
                  height: 30,
                  zIndex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderRadius: 6,
                  padding: '0 2px',
                  background: `var(--mantine-color-${colorPedido(p)}-${tarde ? 7 : 5})`,
                  color: '#fff',
                }}
              >
                {editable && fin - ini < 3 ? (
                  /* Bloque corto: los cuatro botones (≈88 px) no entran en uno a
                     tres días de 26–40 px y quedaban blancos sobre la grilla. */
                  <AccionesCortas p={p} mover={mover} />
                ) : editable ? (
                  <>
                    <Group gap={0} wrap="nowrap">
                      <Tooltip label="Un día antes">
                        <ActionIcon
                          size="sm"
                          variant="transparent"
                          c="#fff"
                          onClick={() => mover(p, -1, 0)}
                        >
                          <IconChevronLeft size={14} />
                        </ActionIcon>
                      </Tooltip>
                      <Tooltip label="Un día menos">
                        <ActionIcon
                          size="sm"
                          variant="transparent"
                          c="#fff"
                          onClick={() => mover(p, 0, -1)}
                        >
                          <IconMinus size={14} />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                    <Text size="xs" fw={700} truncate>
                      {p.plan_dias} d
                    </Text>
                    <Group gap={0} wrap="nowrap">
                      <Tooltip label="Un día más">
                        <ActionIcon
                          size="sm"
                          variant="transparent"
                          c="#fff"
                          onClick={() => mover(p, 0, 1)}
                        >
                          <IconPlus size={14} />
                        </ActionIcon>
                      </Tooltip>
                      <Tooltip label="Un día después">
                        <ActionIcon
                          size="sm"
                          variant="transparent"
                          c="#fff"
                          onClick={() => mover(p, 1, 0)}
                        >
                          <IconChevronRight size={14} />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                  </>
                ) : (
                  <Text size="xs" fw={700} px={4} truncate>
                    {p.plan_dias} d
                  </Text>
                )}
              </Box>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

/** Las mismas cuatro acciones del bloque, en un menú, para bloques cortos. */
function AccionesCortas({
  p,
  mover,
}: {
  p: PedidoConConteoRow;
  mover: (p: PedidoConConteoRow, inicio: number, largo: number) => void;
}) {
  return (
    <Menu position="bottom" withArrow shadow="md">
      <Menu.Target>
        <ActionIcon
          size="sm"
          variant="transparent"
          c="#fff"
          mx="auto"
          aria-label={`Mover o estirar ${p.numero}`}
        >
          <IconDots size={16} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>
          {p.numero} · {p.plan_dias} {p.plan_dias === 1 ? 'día' : 'días'}
        </Menu.Label>
        <Menu.Item
          leftSection={<IconChevronLeft size={16} />}
          onClick={() => mover(p, -1, 0)}
        >
          Un día antes
        </Menu.Item>
        <Menu.Item
          leftSection={<IconChevronRight size={16} />}
          onClick={() => mover(p, 1, 0)}
        >
          Un día después
        </Menu.Item>
        <Menu.Item leftSection={<IconPlus size={16} />} onClick={() => mover(p, 0, 1)}>
          Un día más
        </Menu.Item>
        <Menu.Item
          leftSection={<IconMinus size={16} />}
          disabled={p.plan_dias === 1}
          onClick={() => mover(p, 0, -1)}
        >
          Un día menos
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

/* ------------------------------- Calendario ------------------------------ */

/**
 * Mes con las entregas comprometidas y los días de producción de cada pedido.
 * Grilla de calendario de verdad: una sola hoja con líneas, el número en la
 * esquina, hoy en un círculo y el fin de semana apenas teñido.
 */
export function CalendarioMes({ pedidos, mes }: { pedidos: PedidoRow[]; mes: string }) {
  const primero = `${mes.slice(0, 7)}-01`;
  const desde = lunesDe(primero);
  const dias = Array.from({ length: 42 }, (_, i) => sumarDias(desde, i));
  const [hoy] = useState(() => iso(new Date()));
  return (
    <div className="calendario" key={mes}>
      {DIAS_SEMANA.map((d) => (
        <div key={d} className="calendario-dia-semana">
          {d}
        </div>
      ))}
      {dias.map((d, i) => {
        const entregas = pedidos.filter((p) => p.fecha_entrega === d);
        const produce = pedidos.filter(
          (p) => p.plan_inicio && d >= p.plan_inicio && d <= finPlan(p)!,
        );
        const dow = (aFecha(d).getDay() + 6) % 7;
        return (
          <div
            key={d}
            className="calendario-celda"
            data-fuera={d.slice(0, 7) !== mes.slice(0, 7)}
            data-finde={dow >= 5}
            data-hoy={d === hoy}
            style={{ '--i': i } as CSSProperties}
          >
            <span className="calendario-numero">{aFecha(d).getDate()}</span>
            {produce.map((p) => (
              <Tooltip key={`p${p.id}`} label={`Produce ${p.numero} · ${p.cliente}`}>
                <Link
                  to={`/pedidos/${p.id}`}
                  className="calendario-evento"
                  style={{
                    background: `var(--mantine-color-${colorPedido(p)}-1)`,
                    color: `var(--mantine-color-${colorPedido(p)}-9)`,
                    borderLeftColor: `var(--mantine-color-${colorPedido(p)}-6)`,
                  }}
                >
                  {p.numero}
                </Link>
              </Tooltip>
            ))}
            {entregas.map((p) => (
              <Tooltip key={`e${p.id}`} label={`Entrega ${p.numero} · ${p.cliente}`}>
                <Link
                  to={`/pedidos/${p.id}`}
                  className="calendario-evento calendario-entrega"
                >
                  ● {p.numero}
                </Link>
              </Tooltip>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/** Título del mes con flechas, para recorrer el calendario sin editar nada. */
function MesNavegable({ pedidos }: { pedidos: PedidoRow[] }) {
  const [hoy] = useState(() => iso(new Date()));
  const [mes, setMes] = useState(() => hoy.slice(0, 7));
  const correr = (n: number) => {
    const d = aFecha(`${mes}-01`);
    d.setMonth(d.getMonth() + n);
    setMes(iso(d).slice(0, 7));
  };
  return (
    <>
      <Group justify="space-between" mb="sm" wrap="nowrap">
        <Title order={3} tt="capitalize">
          {aFecha(`${mes}-01`).toLocaleDateString('es-AR', {
            month: 'long',
            year: 'numeric',
          })}
        </Title>
        <Group gap={6} wrap="nowrap">
          <ActionIcon
            variant="default"
            size="lg"
            onClick={() => correr(-1)}
            aria-label="Mes anterior"
          >
            <IconChevronLeft size={18} />
          </ActionIcon>
          <Button variant="default" onClick={() => setMes(hoy.slice(0, 7))}>
            Hoy
          </Button>
          <ActionIcon
            variant="default"
            size="lg"
            onClick={() => correr(1)}
            aria-label="Mes siguiente"
          >
            <IconChevronRight size={18} />
          </ActionIcon>
        </Group>
      </Group>
      <CalendarioMes pedidos={pedidos} mes={`${mes}-01`} />
    </>
  );
}

/* --------------------------- Planificar un pedido ------------------------- */

function ModalPlanificar({
  pedido,
  ventas,
  onCerrar,
}: {
  pedido: PedidoConConteoRow | null;
  ventas: PedidoConConteoRow[];
  onCerrar: () => void;
}) {
  const planificar = usePlanificarPedido();
  const asignar = useAsignarProduccion();
  const descartar = useEliminarPedido();
  const nombres = useNombresProducto();
  const tiempos = useTiempos();
  const [inicio, setInicio] = useState<Date | null>(null);
  const [dias, setDias] = useState<number | string>(1);
  const [para, setPara] = useState<string | null>(null);
  const [motivoDescarte, setMotivoDescarte] = useState<string | null>(null);
  const inicial = pedido?.plan_inicio ? aFecha(pedido.plan_inicio) : new Date();
  const valorInicio = inicio ?? inicial;
  const n = typeof dias === 'number' ? dias : Number(dias || 0);
  // El destino se elige en las producciones de un solo producto (D-ventas-pedidos-17).
  const unico =
    pedido && pedido.para_stock && !pedido.tercero_id && pedido.productos.length === 1
      ? pedido.productos[0]!
      : null;
  const paraActual = pedido?.para_pedido_id ?? 'stock';
  const paraElegido = para ?? paraActual;
  const cerrar = () => {
    setInicio(null);
    setDias(1);
    setPara(null);
    setMotivoDescarte(null);
    onCerrar();
  };
  return (
    <Modal
      opened={pedido !== null}
      onClose={cerrar}
      title={pedido ? `${rotulo(pedido, nombres)} · ${pedido.numero}` : ''}
      centered
    >
      {pedido ? (
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            {pedido.cliente}
          </Text>
          {unico ? (
            <Select
              label="Para"
              description="Elegí para qué pedido de venta es esta producción, o dejala para stock. Al terminar en Calle 5 queda reservada para ese pedido."
              data={opcionesPara(ventas, unico.producto_id)}
              value={paraElegido}
              onChange={(v) => setPara(v)}
              allowDeselect={false}
              size="md"
            />
          ) : null}
          {pedido.fecha_entrega ? (
            <Text size="sm">
              Entrega comprometida: <b>{fecha(pedido.fecha_entrega)}</b>
            </Text>
          ) : null}
          <DateInput
            label="Empieza a producirse"
            valueFormat="DD/MM/YYYY"
            value={valorInicio}
            onChange={(v) => setInicio(desdeCalendario(v))}
          />
          <NumberInput
            label="Días de producción"
            min={1}
            max={60}
            allowDecimal={false}
            value={
              pedido.plan_dias && inicio === null && dias === 1 ? pedido.plan_dias : dias
            }
            onChange={setDias}
          />
          <Recomendado
            rec={recomendar(pedido.productos, tiempos)}
            onUsar={(d) => {
              // Con inicio elegido, el campo muestra `dias` y no el plan guardado.
              setInicio(valorInicio);
              setDias(d);
            }}
          />
          {motivoDescarte !== null ? (
            <Stack gap="sm">
              <TextInput
                label="Motivo del descarte"
                description="Queda registrado: la producción se cancela, no se borra."
                data-autofocus
                value={motivoDescarte}
                onChange={(e) => setMotivoDescarte(e.currentTarget.value)}
              />
              <Group justify="flex-end">
                <Button
                  variant="subtle"
                  color="gray"
                  onClick={() => setMotivoDescarte(null)}
                >
                  Volver
                </Button>
                <Button
                  color="estadoRechazado"
                  loading={descartar.isPending}
                  disabled={motivoDescarte.trim().length < 3}
                  onClick={() =>
                    descartar.mutate(
                      { id: pedido.id, motivo: motivoDescarte.trim() },
                      { onSuccess: cerrar },
                    )
                  }
                >
                  Descartar producción
                </Button>
              </Group>
            </Stack>
          ) : (
            <Group justify="space-between">
              {pedido.plan_inicio ? (
                <Button
                  variant="subtle"
                  color="gray"
                  onClick={() =>
                    planificar.mutate(
                      { id: pedido.id, inicio: null, dias: null },
                      { onSuccess: cerrar },
                    )
                  }
                >
                  Sacar del plan
                </Button>
              ) : (
                <span />
              )}
              {/* Descartar la producción: queda cancelada con motivo (pedido del 2026-10-27). */}
              <Button
                variant="subtle"
                color="estadoRechazado"
                onClick={() => setMotivoDescarte('')}
              >
                Descartar producción
              </Button>
              <Button
                loading={planificar.isPending || asignar.isPending}
                disabled={n < 1 || n > 60}
                onClick={() =>
                  void (async () => {
                    if (unico && paraElegido !== paraActual)
                      await asignar.mutateAsync({
                        id: pedido.id,
                        paraPedidoId: paraElegido === 'stock' ? null : paraElegido,
                      });
                    await planificar.mutateAsync({
                      id: pedido.id,
                      inicio: iso(valorInicio),
                      dias:
                        pedido.plan_dias && inicio === null && dias === 1
                          ? pedido.plan_dias
                          : n,
                    });
                    cerrar();
                  })().catch(() => {
                    /* El error ya lo muestra el onError de cada mutación. */
                  })
                }
              >
                Guardar
              </Button>
            </Group>
          )}
        </Stack>
      ) : null}
    </Modal>
  );
}

/**
 * «Nueva producción» (D-ventas-pedidos-17): producir N de un producto, para un
 * pedido de venta o para stock, ya en el plan.
 */
function ModalNuevaProduccion({
  abierto,
  ventas,
  onCerrar,
}: {
  abierto: boolean;
  ventas: PedidoConConteoRow[];
  onCerrar: () => void;
}) {
  const productos = useProductos();
  const crear = useCrearProduccion();
  const tiempos = useTiempos();
  const [producto, setProducto] = useState<string | null>(null);
  const [cantidad, setCantidad] = useState<number | string>('');
  const [inicio, setInicio] = useState<Date | null>(() => new Date());
  /* null = no la tocó: va la recomendada (pedido del 2026-10-22). */
  const [dias, setDias] = useState<number | string | null>(null);
  const [para, setPara] = useState<string>('stock');
  const cant = Number(cantidad) || 0;
  const rec =
    producto && cant > 0
      ? recomendar([{ producto_id: producto, cantidad: cant }], tiempos)
      : null;
  const diasValor = dias ?? rec?.dias ?? 1;
  const n = Number(diasValor) || 0;
  const opciones = opcionesPara(ventas, producto);
  const cerrar = () => {
    setProducto(null);
    setCantidad('');
    setDias(null);
    setPara('stock');
    onCerrar();
  };
  return (
    <Modal opened={abierto} onClose={cerrar} title="Planificación" centered size="lg">
      <Stack gap="md">
        <Select
          label="Producto"
          withAsterisk
          searchable
          nothingFoundMessage="Sin coincidencias"
          data={(productos.data ?? [])
            .filter((p) => p.activo)
            .map((p) => ({ value: p.id, label: `${p.codigo_interno} — ${p.nombre}` }))}
          value={producto}
          onChange={(v) => {
            setProducto(v);
            setPara('stock');
          }}
          size="md"
        />
        <NumberInput
          label="Cantidad a producir"
          withAsterisk
          min={1}
          allowDecimal={false}
          value={cantidad}
          onChange={setCantidad}
          size="md"
        />
        <Select
          label="Para"
          description={
            producto && opciones.length === 1
              ? 'Ningún pedido de venta aprobado lleva este producto: va para stock.'
              : 'Un pedido de venta aprobado que lleve este producto, o stock.'
          }
          data={opciones}
          value={para}
          onChange={(v) => setPara(v ?? 'stock')}
          allowDeselect={false}
          disabled={!producto}
          size="md"
        />
        <Group grow>
          <DateInput
            label="Empieza a producirse"
            valueFormat="DD/MM/YYYY"
            clearable
            value={inicio}
            onChange={(v) => setInicio(desdeCalendario(v))}
            size="md"
          />
          <NumberInput
            label="Días de producción"
            description={
              rec
                ? `Recomendado: ${rec.dias} (${horasMinutos(rec.minutos)} de envasado)`
                : 'Sin tiempo de envasado cargado'
            }
            min={1}
            max={60}
            allowDecimal={false}
            value={diasValor}
            onChange={setDias}
            disabled={!inicio}
            size="md"
          />
        </Group>
        {dias !== null && rec && Number(dias) !== rec.dias ? (
          <Button variant="subtle" size="compact-sm" onClick={() => setDias(null)}>
            Volver a los {rec.dias} días recomendados
          </Button>
        ) : null}
        <Group justify="flex-end">
          <Button variant="default" onClick={cerrar}>
            Volver
          </Button>
          <Button
            size="md"
            loading={crear.isPending}
            disabled={!producto || cant <= 0 || (inicio !== null && (n < 1 || n > 60))}
            onClick={() =>
              producto &&
              crear.mutate(
                {
                  productoId: producto,
                  cantidad: cant,
                  paraPedidoId: para === 'stock' ? null : para,
                  inicio: inicio ? iso(inicio) : null,
                  dias: n,
                },
                { onSuccess: cerrar },
              )
            }
          >
            Cargar a la planificación
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function SinPlanificar({
  pedidos,
  editable,
  onPlanificar,
}: {
  pedidos: PedidoConConteoRow[];
  editable: boolean;
  onPlanificar: (p: PedidoConConteoRow) => void;
}) {
  const nombres = useNombresProducto();
  const sin = pedidos
    .filter((p) => !p.plan_inicio)
    .sort((a, b) => (a.fecha_entrega ?? '9999').localeCompare(b.fecha_entrega ?? '9999'));
  if (sin.length === 0) return null;
  return (
    <Stack gap="xs">
      <Text fw={600}>Sin planificar ({sin.length})</Text>
      {sin.map((p) => (
        <Group key={p.id} justify="space-between" wrap="nowrap">
          <Text size="sm">
            <Text span fw={600}>
              {rotulo(p, nombres)}
            </Text>{' '}
            ·{' '}
            <Anchor component={Link} to={`/pedidos/${p.id}`}>
              {p.numero}
            </Anchor>{' '}
            · {p.cliente} · entrega {fecha(p.fecha_entrega)}
          </Text>
          {editable ? (
            <Button
              size="compact-md"
              variant="light"
              leftSection={<IconCalendarPlus size={16} />}
              onClick={() => onPlanificar(p)}
            >
              Planificar
            </Button>
          ) : null}
        </Group>
      ))}
    </Stack>
  );
}

/* ------------------------------ Planificación ----------------------------- */

/**
 * Planificación (ítem 11 de la cola del 24/09): calendario de pedidos donde
 * Nazarena elige el día de producción y cuántos días se extiende, y un Gantt
 * con lo que se produce en paralelo para estirar o recortar.
 */
export function PaginaPlanificacion() {
  const pedidos = usePedidos();
  const editable = useTieneRol('GERENCIA_PRODUCCION', 'DIRECCION_TECNICA');
  const [hoy] = useState(() => iso(new Date()));
  const [desde, setDesde] = useState(() => lunesDe(iso(new Date())));
  const [vista, setVista] = useState<'gantt' | 'mes'>('gantt');
  const [planificando, setPlanificando] = useState<PedidoConConteoRow | null>(null);
  const [nueva, setNueva] = useState(false);
  const [orden, setOrden] = useState(false);
  const [calcular, setCalcular] = useState(false);
  const [params, setParams] = useSearchParams();
  const pedida = params.get('vista');
  // «Tareas» (D-tareas-1): el tablero de tareas de las operarias.
  const pestania =
    pedida === 'ordenes' || (pedida === 'tareas' && editable) ? pedida : 'plan';
  const lista = abiertos(pedidos.data ?? []);
  const ventas = ventasAprobadas(pedidos.data ?? []);

  return (
    <>
      <EncabezadoPagina
        titulo="Planificación y producción"
        descripcion="Qué se produce cada día y cuánto dura, y las órdenes de producción de cada lote. La línea roja es la entrega comprometida."
        acciones={
          <Group gap="sm">
            {editable ? (
              <>
                <Button
                  leftSection={<IconPlus size={18} />}
                  onClick={() => setNueva(true)}
                >
                  Planificación
                </Button>
                <Button
                  leftSection={<IconPlus size={18} />}
                  onClick={() => setOrden(true)}
                >
                  Producción
                </Button>
              </>
            ) : null}
            <Button
              variant="light"
              leftSection={<IconCalculator size={18} />}
              onClick={() => setCalcular(true)}
            >
              Calcular producción
            </Button>
          </Group>
        }
      />
      <Tabs
        value={pestania}
        onChange={(v) =>
          setParams(v === 'ordenes' || v === 'tareas' ? { vista: v } : {}, {
            replace: true,
          })
        }
        color="azul"
        keepMounted={false}
      >
        <Tabs.List mb="lg">
          <Tabs.Tab value="plan">Planificación</Tabs.Tab>
          <Tabs.Tab value="ordenes">Órdenes de producción</Tabs.Tab>
          {editable ? <Tabs.Tab value="tareas">Tareas</Tabs.Tab> : null}
        </Tabs.List>
        {editable ? (
          <Tabs.Panel value="tareas">
            <TableroTareasProduccion />
          </Tabs.Panel>
        ) : null}
        <Tabs.Panel value="ordenes">
          <ListaOrdenes />
        </Tabs.Panel>
        <Tabs.Panel value="plan">
          <Group gap="sm" justify="flex-end" mb="md">
            <SegmentedControl
              value={vista}
              onChange={(v) => setVista(v as 'gantt' | 'mes')}
              data={[
                { value: 'gantt', label: 'Gantt' },
                { value: 'mes', label: 'Calendario' },
              ]}
            />
            <ActionIcon
              size="lg"
              variant="default"
              aria-label={vista === 'mes' ? 'Mes anterior' : 'Semana anterior'}
              onClick={() => setDesde(sumarDias(desde, vista === 'mes' ? -28 : -7))}
            >
              <IconChevronLeft size={18} />
            </ActionIcon>
            <Button variant="default" onClick={() => setDesde(lunesDe(hoy))}>
              Hoy
            </Button>
            <ActionIcon
              size="lg"
              variant="default"
              aria-label={vista === 'mes' ? 'Mes siguiente' : 'Semana siguiente'}
              onClick={() => setDesde(sumarDias(desde, vista === 'mes' ? 28 : 7))}
            >
              <IconChevronRight size={18} />
            </ActionIcon>
          </Group>
          {pedidos.isLoading ? (
            <Skeleton h={300} />
          ) : (
            <Stack gap="lg">
              <Paper withBorder p="md" style={{ borderColor: 'var(--superficie-borde)' }}>
                {vista === 'gantt' ? (
                  <Gantt
                    pedidos={lista}
                    desde={desde}
                    dias={21}
                    editable={editable}
                    {...(editable ? { onAbrir: setPlanificando } : {})}
                  />
                ) : (
                  <>
                    <Title order={4} mb="sm" tt="capitalize">
                      {aFecha(sumarDias(desde, 7)).toLocaleDateString('es-AR', {
                        month: 'long',
                        year: 'numeric',
                      })}
                    </Title>
                    <CalendarioMes pedidos={lista} mes={sumarDias(desde, 7)} />
                  </>
                )}
              </Paper>
              <Paper withBorder p="md" style={{ borderColor: 'var(--superficie-borde)' }}>
                <SinPlanificar
                  pedidos={lista}
                  editable={editable}
                  onPlanificar={setPlanificando}
                />
                {editable ? (
                  <Text size="xs" c="dimmed" mt="sm">
                    Para cambiar un pedido ya planificado, usá las flechas y los botones
                    del bloque, o{' '}
                    {lista
                      .filter((p) => p.plan_inicio)
                      .slice(0, 8)
                      .map((p) => (
                        <Anchor
                          key={p.id}
                          size="xs"
                          onClick={() => setPlanificando(p)}
                          mr={6}
                        >
                          {p.numero}
                        </Anchor>
                      ))}
                  </Text>
                ) : null}
              </Paper>
            </Stack>
          )}
        </Tabs.Panel>
      </Tabs>
      <ModalAbrirOrden abierto={orden} onCerrar={() => setOrden(false)} pedidoId={null} />
      <CalcularProduccion abierto={calcular} onCerrar={() => setCalcular(false)} />
      <ModalPlanificar
        pedido={planificando}
        ventas={ventas}
        onCerrar={() => setPlanificando(null)}
      />
      <ModalNuevaProduccion
        abierto={nueva}
        ventas={ventas}
        onCerrar={() => setNueva(false)}
      />
    </>
  );
}

/* ------------------------------ Inicio de pedidos ------------------------ */

function Contador({
  valor,
  etiqueta,
  color,
  i,
}: {
  valor: number;
  etiqueta: string;
  color: string;
  i: number;
}) {
  return (
    <Paper
      withBorder
      p="md"
      className="contador"
      style={{ borderColor: 'var(--superficie-borde)', '--i': i }}
    >
      <Text fz={34} lh={1} c={color === 'gray' ? 'inherit' : color} className="cifra">
        {valor}
      </Text>
      <Text size="sm" c="dimmed" mt={6}>
        {etiqueta}
      </Text>
    </Paper>
  );
}

/**
 * Inicio de Nazarena y de Ventas (pedido del 2026-10-01): saludo, resumen de
 * pedidos, el Gantt de las próximas dos semanas y un calendario de verdad.
 * Solo se mira: para mover algo se va a Planificación.
 */
export function InicioPedidos({
  descripcion,
  soloEntregas = false,
  debajoDelSaludo,
}: {
  descripcion?: string;
  /** Ventas (bloque 2.3): sin Gantt, y el calendario solo con las entregas. */
  soloEntregas?: boolean;
  /** Lo primero después del saludo, que siempre va arriba de todo. */
  debajoDelSaludo?: React.ReactNode;
}) {
  const { claims } = useSesion();
  const pedidos = usePedidos();
  const [ahora] = useState(() => new Date());
  const lista = abiertos(pedidos.data ?? []).sort((a, b) =>
    (a.fecha_entrega ?? '9999').localeCompare(b.fecha_entrega ?? '9999'),
  );
  const hora = ahora.getHours();
  const saludo = hora < 13 ? 'Buen día' : hora < 20 ? 'Buenas tardes' : 'Buenas noches';
  const nombre = claims?.nombre?.split(' ')[0] ?? '';
  const hoy = iso(ahora);
  const vencidos = lista.filter((p) => p.fecha_entrega && p.fecha_entrega < hoy);
  const enProduccion = lista.filter((p) => p.estado === 'EN_PRODUCCION');
  const sinPlan = lista.filter((p) => !p.plan_inicio);

  if (pedidos.isLoading) return <Skeleton h={420} radius="lg" />;
  return (
    <Stack gap="lg">
      <div className="saludo">
        <Title order={1}>
          {saludo}
          {nombre ? `, ${nombre}` : ''}
        </Title>
        <Text c="dimmed" size="lg">
          {descripcion ??
            (lista.length === 0
              ? 'No hay pedidos pendientes.'
              : `Tenés ${lista.length} ${lista.length === 1 ? 'pedido' : 'pedidos'} por delante.`)}
        </Text>
      </div>

      {debajoDelSaludo}

      <SimpleGrid cols={{ base: 2, md: 4 }} spacing="md">
        <Contador i={0} valor={lista.length} etiqueta="Pedidos pendientes" color="azul" />
        <Contador
          i={1}
          valor={enProduccion.length}
          etiqueta="En producción"
          color="grape"
        />
        <Contador i={2} valor={sinPlan.length} etiqueta="Sin planificar" color="gray" />
        <Contador
          i={3}
          valor={vencidos.length}
          etiqueta="Con la entrega vencida"
          color={vencidos.length ? 'red' : 'gray'}
        />
      </SimpleGrid>

      <Paper
        withBorder
        p="lg"
        radius="lg"
        className="entrada"
        style={{ borderColor: 'var(--superficie-borde)' }}
      >
        <Title order={3} mb="sm">
          Resumen de pedidos
        </Title>
        {lista.length === 0 ? (
          <Text c="dimmed">No hay pedidos pendientes.</Text>
        ) : (
          <Stack gap={0}>
            {lista.slice(0, 10).map((p, i) => {
              const tarde = p.fecha_entrega !== null && p.fecha_entrega < hoy;
              return (
                <Group
                  key={p.id}
                  justify="space-between"
                  wrap="nowrap"
                  className="fila-resumen"
                  style={{ '--i': i }}
                >
                  <Text size="sm" truncate>
                    <Anchor component={Link} to={`/pedidos/${p.id}`} fw={700}>
                      {p.numero}
                    </Anchor>{' '}
                    · {p.cliente}
                  </Text>
                  <Group gap={6} wrap="nowrap">
                    {p.plan_inicio ? (
                      <Badge variant="light" color="azul">
                        produce {fecha(p.plan_inicio).slice(0, 5)}
                      </Badge>
                    ) : (
                      <Badge variant="light" color="gray">
                        sin planificar
                      </Badge>
                    )}
                    <Badge
                      variant={tarde ? 'filled' : 'light'}
                      color={tarde ? 'red' : 'indigo'}
                    >
                      entrega {p.fecha_entrega ? fecha(p.fecha_entrega).slice(0, 5) : '—'}
                    </Badge>
                  </Group>
                </Group>
              );
            })}
            {lista.length > 10 ? (
              <Text size="sm" c="dimmed" mt="xs">
                y {lista.length - 10} más
              </Text>
            ) : null}
          </Stack>
        )}
      </Paper>

      {!soloEntregas && (
        <Paper
          withBorder
          p="lg"
          radius="lg"
          className="entrada"
          style={{ borderColor: 'var(--superficie-borde)' }}
        >
          <Group justify="space-between" mb="sm" wrap="wrap">
            <Title order={3}>Próximas dos semanas</Title>
            <Text size="xs" c="dimmed">
              Para mover o estirar algo, andá a{' '}
              <Anchor component={Link} to="/planificacion" size="xs">
                Planificación
              </Anchor>
              .
            </Text>
          </Group>
          <Gantt pedidos={lista} desde={lunesDe(hoy)} dias={14} editable={false} />
        </Paper>
      )}

      <Paper
        withBorder
        p="lg"
        radius="lg"
        className="entrada"
        style={{ borderColor: 'var(--superficie-borde)' }}
      >
        <MesNavegable
          pedidos={soloEntregas ? lista.map((p) => ({ ...p, plan_inicio: null })) : lista}
        />
      </Paper>
    </Stack>
  );
}
