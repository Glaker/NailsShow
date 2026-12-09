import { useMemo, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Button,
  Group,
  NumberInput,
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import { IconAlertTriangle, IconChecks, IconPlus, IconTrash } from '@tabler/icons-react';
import { mensajeError, useDepositos, useInsumos, useProductos } from '@/lib/consultas';
import { numero } from '@/lib/formato';
import {
  useFaltantesPedido,
  useNecesidadPedido,
  useRenglonesPedido,
  useTerminarPedido,
  type PedidoRow,
} from '@/lib/consultasComercial';
import { useInsumosPedido, useTerceros } from '@/lib/consultasTercerizados';

type Origen = 'NAILSHOW' | 'TERCERO';
type Destino = 'PTF' | 'C5';

/** Lo producido de un producto: cuánto, adónde va, y adónde el sobrante. */
interface Produccion {
  cantidad: number | string;
  destino: Destino;
  sobrante: Destino;
}

interface Renglon {
  insumoId: string;
  teorica: number;
  usada: number | string;
  motivo: string;
  agregado: boolean;
  /** Pedido tercerizado: de qué stock sale, y lo elegido al pasar a producción. */
  origen: Origen;
  origenInicial: Origen;
  propioTercero: boolean;
}

const aNumero = (v: number | string) => (typeof v === 'number' ? v : Number(v));

/**
 * «Terminado»: lo que se usó de cada insumo, arrancando de lo que dice la
 * receta.
 *
 * Cada cantidad se puede corregir —se rompió un envase, se usó un gramo de
 * más— y la corrección pide el motivo, porque es la diferencia la que hay que
 * poder explicar después. También se puede sumar un insumo que la receta no
 * tiene. Al confirmar, la base registra el consumo, descuenta el stock del
 * lote que vence primero y cierra el pedido, todo junto o nada.
 */
export function TerminarPedido({
  pedido,
  onListo,
}: {
  pedido: PedidoRow;
  onListo: () => void;
}) {
  const necesidad = useNecesidadPedido(pedido.id);
  const faltantes = useFaltantesPedido(pedido.id);
  const insumos = useInsumos();
  const terminar = useTerminarPedido();
  const esTercero = Boolean(pedido.tercero_id);
  const origenes = useInsumosPedido(pedido.id, esTercero);
  const terceros = useTerceros();
  const nombreTercero =
    (terceros.data ?? []).find((t) => t.id === pedido.tercero_id)?.nombre ?? 'Cliente';
  const origenDe = new Map((origenes.data ?? []).map((o) => [o.insumo_id, o]));

  const insumoPorId = useMemo(
    () => new Map((insumos.data ?? []).map((i) => [i.id, i])),
    [insumos.data],
  );

  const renglonesPedido = useRenglonesPedido(pedido.id);
  const productos = useProductos();
  const depositos = useDepositos();
  const c5Id = (depositos.data ?? []).find((d) => d.numero === 'C5')?.id;
  const destinoInicial: Destino =
    pedido.destino_deposito_id && pedido.destino_deposito_id === c5Id ? 'C5' : 'PTF';
  /** Lo pedido por producto (los renglones quitados ya no vienen). */
  const pedidoPorProducto = new Map<string, number>();
  for (const rr of renglonesPedido.data ?? [])
    pedidoPorProducto.set(
      rr.producto_id,
      (pedidoPorProducto.get(rr.producto_id) ?? 0) + Number(rr.cantidad),
    );
  const [produccion, setProduccion] = useState<Record<string, Produccion> | null>(null);
  const prod: Record<string, Produccion> =
    produccion ??
    Object.fromEntries(
      [...pedidoPorProducto].map(([id, cant]) => [
        id,
        { cantidad: cant, destino: destinoInicial, sobrante: 'PTF' },
      ]),
    );
  const nombreProducto = (id: string) =>
    (productos.data ?? []).find((x) => x.id === id)?.nombre ?? '(producto)';
  const produccionInvalida = [...pedidoPorProducto.keys()].some((id) => {
    const n = aNumero(prod[id]?.cantidad ?? 0);
    return !Number.isFinite(n) || n < 0;
  });

  const [renglones, setRenglones] = useState<Renglon[] | null>(null);
  const [nuevoInsumo, setNuevoInsumo] = useState<string | null>(null);

  // Arranca de la receta la primera vez que llega; después es del usuario.
  const lista: Renglon[] =
    renglones ??
    (necesidad.data ?? []).map((n) => {
      const o = origenDe.get(n.insumo_id);
      const origen: Origen = o?.origen === 'TERCERO' ? 'TERCERO' : 'NAILSHOW';
      return {
        insumoId: n.insumo_id,
        teorica: Number(n.necesario),
        usada: Number(n.necesario),
        motivo: '',
        agregado: false,
        origen,
        origenInicial: origen,
        propioTercero: Boolean(o?.propio_tercero),
      };
    });

  function cambiar(i: number, cambios: Partial<Renglon>) {
    setRenglones(lista.map((r, j) => (j === i ? { ...r, ...cambios } : r)));
  }

  const difiere = (r: Renglon) => aNumero(r.usada) !== r.teorica;
  const invalidos = lista.filter((r) => {
    const n = aNumero(r.usada);
    if (!Number.isFinite(n) || n < 0) return true;
    if (r.agregado) return n <= 0 || r.motivo.trim().length < 3;
    return difiere(r) && r.motivo.trim().length < 3;
  });
  const faltan = faltantes.data ?? [];

  function confirmar() {
    terminar.mutate(
      {
        pedidoId: pedido.id,
        correcciones: lista
          .filter((r) => difiere(r) || r.agregado || r.origen !== r.origenInicial)
          .map((r) => ({
            insumoId: r.insumoId,
            cantidad: aNumero(r.usada),
            motivo: r.motivo.trim() || null,
            ...(esTercero ? { origen: r.origen } : {}),
          })),
        // Tercerizado: lo producido es del cliente y no entra al stock de Nail Show.
        ...(esTercero
          ? {}
          : {
              produccion: [...pedidoPorProducto].flatMap(([id, pedida]) => {
                const x = prod[id];
                if (!x) return [];
                const hecho = aNumero(x.cantidad);
                const base = Math.min(hecho, pedida);
                const extra = hecho - base;
                return [
                  ...(base > 0
                    ? [{ productoId: id, cantidad: base, deposito: x.destino }]
                    : []),
                  ...(extra > 0
                    ? [{ productoId: id, cantidad: extra, deposito: x.sobrante }]
                    : []),
                ];
              }),
            }),
      },
      { onSuccess: onListo },
    );
  }

  if (
    necesidad.isLoading ||
    insumos.isLoading ||
    renglonesPedido.isLoading ||
    (esTercero && origenes.isLoading)
  )
    return <Skeleton h={240} />;

  // Un error de lectura no es «sin receta» ni «sin productos»: confirmar así
  // terminaría el pedido sin descontar ni ingresar nada.
  const fallo = necesidad.error ?? renglonesPedido.error ?? insumos.error;
  if (fallo) {
    return (
      <Alert color="red" variant="light" radius="md" title="No se pudo leer el pedido">
        {mensajeError(fallo)} Cerrá esta ventana y probá de nuevo.
      </Alert>
    );
  }

  const opcionesAgregar = (insumos.data ?? [])
    .filter((i) => i.activo && !lista.some((r) => r.insumoId === i.id))
    .map((i) => ({ value: i.id, label: `${i.codigo_interno} · ${i.nombre}` }));

  return (
    <Stack gap="md">
      <Text size="sm">
        Revisá cuánto se usó de cada cosa. Viene cargado lo que dice la receta; si se usó
        distinto, corregilo y escribí por qué. Al confirmar se descuenta del stock, del
        lote que vence primero, y el pedido queda terminado.
      </Text>

      {lista.length === 0 ? (
        <Alert
          color="estadoEnAnalisis"
          variant="light"
          radius="md"
          icon={<IconAlertTriangle size={18} />}
        >
          Ningún producto de este pedido tiene cargado qué lleva, así que no hay nada que
          descontar según receta. Podés agregar a mano lo que se usó.
        </Alert>
      ) : null}

      {faltan.length > 0 ? (
        <Alert
          color="estadoRechazado"
          variant="light"
          radius="md"
          icon={<IconAlertTriangle size={18} />}
          title="El sistema no tiene stock suficiente de todo"
        >
          Faltan {faltan.length === 1 ? 'un insumo' : `${faltan.length} insumos`} según lo
          registrado ({faltan.map((f) => f.codigo_interno ?? f.insumo).join(', ')}). Si se
          fabricó, el material estaba: falta registrar su entrada o un ajuste de
          inventario. Hasta entonces «Terminado» no va a poder descontar.
        </Alert>
      ) : null}

      {lista.length > 0 ? (
        <Table.ScrollContainer minWidth={640}>
          <Table verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Insumo</Table.Th>
                <Table.Th ta="right">Receta</Table.Th>
                <Table.Th ta="right">Se usó</Table.Th>
                {esTercero ? <Table.Th>Sale de</Table.Th> : null}
                <Table.Th>Motivo de la diferencia</Table.Th>
                <Table.Th w={50} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {lista.map((r, i) => {
                const ins = insumoPorId.get(r.insumoId);
                const unidad =
                  ins?.unidad_medida === 'UNIDAD' ? 'u' : (ins?.unidad_medida ?? '');
                return (
                  <Table.Tr key={r.insumoId}>
                    <Table.Td>
                      <Text size="sm" fw={600}>
                        {ins?.nombre ?? '(insumo)'}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {ins?.codigo_interno}
                        {r.agregado ? ' · no está en la receta' : ''}
                      </Text>
                    </Table.Td>
                    <Table.Td ta="right">
                      <Text size="sm" ff="monospace" c="dimmed">
                        {numero(r.teorica, unidad === 'u' ? 0 : 2)} {unidad}
                      </Text>
                    </Table.Td>
                    <Table.Td ta="right">
                      <NumberInput
                        aria-label={`Cantidad usada de ${ins?.nombre ?? 'insumo'}`}
                        min={0}
                        decimalScale={unidad === 'u' ? 0 : 4}
                        hideControls
                        w={130}
                        ml="auto"
                        rightSection={
                          <Text size="xs" c="dimmed">
                            {unidad}
                          </Text>
                        }
                        value={r.usada}
                        onChange={(v) => cambiar(i, { usada: v })}
                      />
                    </Table.Td>
                    {esTercero ? (
                      <Table.Td>
                        {r.propioTercero ? (
                          <Text size="xs" c="dimmed">
                            {nombreTercero} (propio)
                          </Text>
                        ) : (
                          <SegmentedControl
                            size="xs"
                            value={r.origen}
                            onChange={(v) => cambiar(i, { origen: v as Origen })}
                            data={[
                              { value: 'NAILSHOW', label: 'Nail Show' },
                              { value: 'TERCERO', label: nombreTercero },
                            ]}
                          />
                        )}
                      </Table.Td>
                    ) : null}
                    <Table.Td>
                      {difiere(r) || r.agregado ? (
                        <TextInput
                          aria-label="Motivo"
                          placeholder="Por ejemplo: se rompió un envase"
                          value={r.motivo}
                          error={r.motivo.trim().length < 3 ? 'Obligatorio' : null}
                          onChange={(e) => cambiar(i, { motivo: e.currentTarget.value })}
                        />
                      ) : (
                        <Text size="xs" c="dimmed">
                          Igual a la receta
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      {r.agregado ? (
                        <ActionIcon
                          variant="subtle"
                          color="gray"
                          size="lg"
                          aria-label="Quitar"
                          onClick={() => setRenglones(lista.filter((_, j) => j !== i))}
                        >
                          <IconTrash size={16} />
                        </ActionIcon>
                      ) : null}
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      ) : null}

      <Group align="flex-end" gap="sm" wrap="wrap">
        <Select
          label="¿Se usó algo que no está en la receta?"
          placeholder="Buscá el insumo"
          searchable
          limit={50}
          nothingFoundMessage="Sin coincidencias"
          style={{ flex: 1, minWidth: 240 }}
          data={opcionesAgregar}
          value={nuevoInsumo}
          onChange={setNuevoInsumo}
        />
        <Button
          variant="light"
          leftSection={<IconPlus size={16} />}
          disabled={!nuevoInsumo}
          onClick={() => {
            if (!nuevoInsumo) return;
            setRenglones([
              ...lista,
              {
                insumoId: nuevoInsumo,
                teorica: 0,
                usada: '',
                motivo: '',
                agregado: true,
                origen: 'NAILSHOW',
                origenInicial: 'NAILSHOW',
                propioTercero: false,
              },
            ]);
            setNuevoInsumo(null);
          }}
        >
          Agregar
        </Button>
      </Group>

      {esTercero || pedidoPorProducto.size === 0 ? null : (
        <Stack gap="xs">
          <Text fw={600} size="sm">
            Cuánto se produjo y adónde va
          </Text>
          <Text size="xs" c="dimmed">
            Si salió menos, lo que falta queda pendiente para despachar y vuelve a
            aparecer en lo que falta producir. Si salió más, elegí adónde va el sobrante.
          </Text>
          <Table.ScrollContainer minWidth={640}>
            <Table verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Producto</Table.Th>
                  <Table.Th ta="right">Pedido</Table.Th>
                  <Table.Th ta="right">Se produjo</Table.Th>
                  <Table.Th>Va a</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {[...pedidoPorProducto].map(([id, pedida]) => {
                  const x = prod[id] ?? {
                    cantidad: pedida,
                    destino: destinoInicial,
                    sobrante: 'PTF',
                  };
                  const hecho = aNumero(x.cantidad);
                  const cambiarProd = (c: Partial<Produccion>) =>
                    setProduccion({ ...prod, [id]: { ...x, ...c } });
                  const opciones = [
                    {
                      value: 'PTF',
                      label: pedido.para_stock ? 'Fábrica (seguridad)' : 'Fábrica',
                    },
                    { value: 'C5', label: 'Calle 5' },
                  ];
                  return (
                    <Table.Tr key={id}>
                      <Table.Td>
                        <Text size="sm" fw={600}>
                          {nombreProducto(id)}
                        </Text>
                        {hecho < pedida ? (
                          <Text size="xs" c="estadoCuarentena.8">
                            Faltan {numero(pedida - hecho, 0)}: quedan pendientes
                          </Text>
                        ) : null}
                      </Table.Td>
                      <Table.Td ta="right">{numero(pedida, 0)}</Table.Td>
                      <Table.Td ta="right">
                        <NumberInput
                          aria-label={`Cantidad producida de ${nombreProducto(id)}`}
                          w={110}
                          ml="auto"
                          min={0}
                          allowDecimal={false}
                          hideControls
                          value={x.cantidad}
                          onChange={(v) => cambiarProd({ cantidad: v })}
                        />
                      </Table.Td>
                      <Table.Td>
                        <Stack gap={4}>
                          <SegmentedControl
                            size="xs"
                            value={x.destino}
                            onChange={(v) => cambiarProd({ destino: v as Destino })}
                            data={opciones}
                          />
                          {hecho > pedida ? (
                            <Group gap={6} wrap="nowrap">
                              <Text size="xs" c="dimmed">
                                Sobran {numero(hecho - pedida, 0)}:
                              </Text>
                              <SegmentedControl
                                size="xs"
                                value={x.sobrante}
                                onChange={(v) => cambiarProd({ sobrante: v as Destino })}
                                data={opciones}
                              />
                            </Group>
                          ) : null}
                        </Stack>
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Stack>
      )}

      <Group justify="flex-end" gap="sm">
        <Button variant="subtle" color="gray" onClick={onListo}>
          Volver
        </Button>
        <Button
          size="md"
          leftSection={<IconChecks size={18} />}
          loading={terminar.isPending}
          disabled={invalidos.length > 0 || produccionInvalida}
          onClick={confirmar}
        >
          Terminado: descontar stock
        </Button>
      </Group>
      {invalidos.length > 0 ? (
        <Text size="xs" c="dimmed" ta="right">
          Falta el motivo (o la cantidad) en{' '}
          {invalidos.length === 1 ? 'un renglón' : `${invalidos.length} renglones`}.
        </Text>
      ) : null}
    </Stack>
  );
}
