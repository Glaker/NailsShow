import { useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  Modal,
  NumberInput,
  Stack,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { useDebouncedValue } from '@mantine/hooks';
import { useProductos } from '@/lib/consultas';
import { hermanosDe, repartoDe, type ConFamilia } from '@/lib/consultasHermanos';
import {
  totalesTandas,
  useFaltantesTanda,
  useRegistrarTanda,
  useTeoricaRectificada,
  useTandasOrden,
  type OrdenProduccion,
  type TandaFila,
} from '@/lib/consultasOrdenes';
import { desdeCalendario, fecha, fechaISO, numero } from '@/lib/formato';
import { CamposReparto, ProductosHermanos } from './Hermanos';

/** Tabla de tandas: día, producto y unidades (pantalla y batch record). */
export function TablaTandas({
  tandas,
  nombre,
}: {
  tandas: TandaFila[];
  nombre: (productoId: string) => string;
}) {
  return (
    <Table withTableBorder>
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Tanda</Table.Th>
          <Table.Th>Fecha</Table.Th>
          <Table.Th>Producto</Table.Th>
          <Table.Th ta="right">Unidades</Table.Th>
          <Table.Th>Observaciones</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {tandas.map((t) => (
          <Table.Tr key={`${t.numero}-${t.producto_id}`}>
            <Table.Td>{t.numero}</Table.Td>
            <Table.Td>{fecha(t.fecha)}</Table.Td>
            <Table.Td>{nombre(t.producto_id)}</Table.Td>
            <Table.Td ta="right">{numero(Number(t.unidades))}</Table.Td>
            <Table.Td>{t.observaciones ?? ''}</Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

/**
 * Lo que falta de cada insumo para cargar las unidades escritas: la misma
 * cuenta que la carga, que si no alcanza no carga nada (pedido del 2026-11-02).
 */
function TablaFaltantes({
  filas,
}: {
  filas: NonNullable<ReturnType<typeof useFaltantesTanda>['data']>;
}) {
  // ml y g se muestran en L y kg (pedido del 2026-11-12): 98.891 ml se lee mejor como 98,89 L.
  const cant = (n: number | string | null, x: string | null) => {
    const v = Number(n);
    if (x === 'ml') return `${numero(v / 1000, 2)} L`;
    if (x === 'g') return `${numero(v / 1000, 2)} kg`;
    return `${numero(v)} ${x === 'UNIDAD' ? 'u' : (x ?? '')}`;
  };
  return (
    <Alert
      color="estadoRechazado"
      variant="light"
      title="No alcanzan los insumos para cargar esto"
    >
      <Table fz="sm" verticalSpacing={4} mt="xs">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Insumo</Table.Th>
            <Table.Th ta="right">Necesita</Table.Th>
            <Table.Th ta="right">Hay</Table.Th>
            <Table.Th ta="right">Falta</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {filas.map((f) => (
            <Table.Tr key={f.insumo_id}>
              <Table.Td>
                <Text size="sm" fw={600}>
                  {f.insumo}
                </Text>
                <Text size="xs" c="dimmed" ff="monospace">
                  {f.codigo}
                  {f.sin_aprobar > 0
                    ? ` · ${cant(f.sin_aprobar, f.unidad)} más sin aprobar por Calidad`
                    : ''}
                </Text>
                {f.nota ? (
                  <Text size="xs" c="estadoRechazado">
                    {f.nota}
                  </Text>
                ) : null}
              </Table.Td>
              <Table.Td ta="right" ff="monospace">
                {f.necesita === null ? '—' : cant(f.necesita, f.unidad)}
              </Table.Td>
              <Table.Td ta="right" ff="monospace">
                {cant(f.disponible, f.unidad)}
              </Table.Td>
              <Table.Td ta="right" ff="monospace" fw={700} c="estadoRechazado">
                {cant(f.falta, f.unidad)}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Text size="xs" mt="xs">
        Si está en planta, falta registrarlo: recepción o conteo en Stock. Lo que dice
        «sin aprobar» lo libera Calidad. Si un insumo no corresponde, se saca de la lista
        de materiales del producto.
      </Text>
    </Alert>
  );
}

/**
 * Lo que va del envasado, dentro de la etapa de fraccionamiento (pedido del
 * 2026-11-02): las unidades no se cargan acá sino en «Cargar lo que salió»,
 * que es de Gerencia de Producción y descuenta envases y etiquetas solo.
 */
export function ResumenTandas({ orden }: { orden: OrdenProduccion }) {
  const tandas = useTandasOrden(orden.id);
  const previstas =
    (orden as { unidades_previstas?: number | null }).unidades_previstas ?? null;
  const { hechas, pendientes } = totalesTandas(tandas.data ?? [], previstas);
  return (
    <Alert color="gray" variant="light">
      <Text size="sm">
        Envasadas: <b>{numero(hechas)}</b>
        {previstas !== null ? ` de ${numero(previstas)}` : ''}
        {pendientes ? ` · pendientes ${numero(pendientes)}` : ''}.
      </Text>
      <Text size="sm" c="dimmed">
        Las unidades las carga Gerencia de Producción por día en «Cargar lo que salió»;
        los envases y etiquetas se descuentan solos según lo asignado a cada producto.
      </Text>
    </Alert>
  );
}

/**
 * Cargar lo que salió en el día (D-tandas-1): con el granel aprobado, Naza
 * carga las unidades de cada hermano; entran a la fábrica con el lote de la
 * orden y se descuentan los insumos del día. «Con esto termina» la cierra.
 */
export function ModalEnvasado({
  orden,
  granelAprobado,
  abierto,
  onCerrar,
}: {
  orden: OrdenProduccion;
  granelAprobado: boolean;
  abierto: boolean;
  onCerrar: () => void;
}) {
  const productos = (useProductos().data ?? []) as ConFamilia[];
  const tandas = useTandasOrden(orden.id);
  const registrar = useRegistrarTanda();
  const familia = [
    ...productos.filter((p) => p.id === orden.producto_id),
    ...hermanosDe(productos, orden.producto_id),
  ];
  const [dia, setDia] = useState<Date | null>(new Date());
  const [valores, setValores] = useState<Record<string, number | string>>({});
  const [obs, setObs] = useState('');
  const [finaliza, setFinaliza] = useState(false);
  const [obtenida, setObtenida] = useState<number | string>('');
  /* Pedido del 2026-11-30 (Naza): el obtenido arranca con la teórica (rectificada si la hay). */
  const rect = useTeoricaRectificada(orden.id).data ?? null;
  const teorica = Number(rect?.cantidad ?? orden.cantidad_teorica);

  const previstas =
    (orden as { unidades_previstas?: number | null }).unidades_previstas ?? null;
  const lista = tandas.data ?? [];
  const { hechas, pendientes } = totalesTandas(lista, previstas);
  const reparto = repartoDe(valores);
  /* Qué falta para cargar esto, con todos los insumos (pedido del 2026-11-02). */
  const [repartoQuieto] = useDebouncedValue(reparto, 400);
  const faltantes = useFaltantesTanda(orden.id, granelAprobado ? repartoQuieto : []);
  const lista_falta = (faltantes.data ?? []).filter(
    (f) => f.falta > 0 || f.necesita === null,
  );
  const hoy = reparto.reduce((a, r) => a + r.unidades, 0);
  /* Hasta que la cuenta de insumos no responda por lo escrito, no se carga. */
  const calculando =
    JSON.stringify(reparto) !== JSON.stringify(repartoQuieto) || faltantes.isFetching;
  const nombre = (id: string) => familia.find((p) => p.id === id)?.nombre ?? 'Producto';
  const listo =
    granelAprobado &&
    dia !== null &&
    (hoy > 0 || finaliza) &&
    !calculando &&
    lista_falta.length === 0 &&
    (!finaliza || (obtenida !== '' && Number(obtenida) >= 0));

  return (
    <Modal opened={abierto} onClose={onCerrar} title="Lo que salió" size="lg" centered>
      <Stack gap="md">
        {!granelAprobado ? (
          <Alert color="estadoCuarentena" variant="light">
            Todavía no se puede cargar: primero Calidad aprueba el granel (R.50.10.1).
          </Alert>
        ) : null}
        <Group gap="xl">
          <Text size="sm">
            Envasadas: <b>{numero(hechas)}</b>
            {previstas !== null ? ` de ${numero(previstas)}` : ''}
          </Text>
          {pendientes !== null ? (
            <Text size="sm">
              Pendientes: <b>{numero(pendientes)}</b>
            </Text>
          ) : null}
        </Group>
        {lista.length > 0 ? <TablaTandas tandas={lista} nombre={nombre} /> : null}

        <DateInput
          label="Día del envasado"
          valueFormat="DD/MM/YYYY"
          maxDate={new Date()}
          value={dia}
          onChange={(v) => setDia(desdeCalendario(v))}
        />
        <Stack gap={6}>
          <Text size="sm" fw={600}>
            Unidades que salieron ese día
          </Text>
          <CamposReparto productos={familia} valores={valores} onCambio={setValores} />
          {/* Pedido del 2026-11-18: Naza suma un hermano (mismo granel) desde la orden. */}
          <ProductosHermanos productoId={orden.producto_id} />
          {hoy > 0 && lista_falta.length > 0 ? (
            <TablaFaltantes filas={lista_falta} />
          ) : null}
        </Stack>
        <TextInput
          label="Observaciones (opcional)"
          value={obs}
          onChange={(e) => setObs(e.currentTarget.value)}
        />
        <Checkbox
          size="md"
          /* D-liberar-antes-1: liberada, cerrar no cambia el estado: deja lo obtenido. */
          label={
            orden.estado === 'LIBERADA'
              ? 'Con esto se cierra el envasado'
              : 'Con esto termina la orden'
          }
          description="Si no, queda pendiente para cargar los días siguientes."
          checked={finaliza}
          onChange={(e) => {
            const si = e.currentTarget.checked;
            setFinaliza(si);
            if (si && obtenida === '' && teorica > 0) setObtenida(teorica);
          }}
        />
        {finaliza ? (
          <NumberInput
            /* Sin granel (2026-12-11) la orden va en unidades. */
            label={
              orden.unidad === 'unidades'
                ? 'Unidades obtenidas'
                : `Granel obtenido (${orden.unidad})`
            }
            decimalScale={3}
            min={0}
            description={`Teórica: ${numero(teorica, 3)} ${orden.unidad}. Corregila si salió otra cantidad.`}
            value={obtenida}
            onChange={setObtenida}
          />
        ) : null}
        <Group justify="flex-end">
          <Button
            disabled={!listo}
            loading={registrar.isPending}
            onClick={() =>
              registrar.mutate(
                {
                  ordenId: orden.id,
                  fecha: dia ? (fechaISO(dia) ?? '') : '',
                  reparto,
                  observaciones: obs.trim() || null,
                  finaliza,
                  cantidadObtenida: finaliza ? Number(obtenida) : null,
                },
                {
                  onSuccess: () => {
                    setValores({});
                    setObs('');
                    if (finaliza) onCerrar();
                  },
                },
              )
            }
          >
            {finaliza
              ? orden.estado === 'LIBERADA'
                ? 'Cargar y cerrar el envasado'
                : 'Cargar y terminar la orden'
              : 'Cargar'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
