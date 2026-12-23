import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ActionIcon,
  Alert,
  Autocomplete,
  Button,
  Group,
  Modal,
  NumberInput,
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import { IconPlus, IconPrinter, IconTrash } from '@tabler/icons-react';
import { mensajeError, useProductos } from '@/lib/consultas';
import { useClientes } from '@/lib/consultasFacturacion';
import {
  useEmitirFacturaX,
  useRenglonesPorFacturar,
  type Canal,
  type EmisionFacturaX,
  type RenglonPorFacturar,
} from '@/lib/consultasDespacho';
import { FORMAS_PAGO, useListaMayorista } from '@/lib/consultasVentas';
import { numero } from '@/lib/formato';
import { CantidadesPedido, elegidas, type Cantidades } from './CantidadesPedido';
import { ConteoNegativos } from './ConteoNegativos';

/**
 * Emitir una factura X desde la app (D-factura-x-app-1), con el pedido o sin
 * él. Es interna: no va a ARCA y no es válida como factura. Baja el stock.
 */
export function EmitirFacturaX({
  destino,
  cerrar,
}: {
  /** null: cerrado. pedidoId null: sin pedido. */
  destino: { pedidoId: string | null; titulo: string } | null;
  cerrar: () => void;
}) {
  const emitir = useEmitirFacturaX();
  const r = emitir.data;
  const salir = () => {
    emitir.reset();
    cerrar();
  };
  const enviar = (e: EmisionFacturaX) => emitir.mutate(e);
  return (
    <Modal
      opened={destino !== null}
      onClose={() => {
        if (!emitir.isPending) salir();
      }}
      title={destino?.titulo ?? 'Emitir factura X'}
      size="xl"
      centered
    >
      {r ? (
        <Stack gap="md">
          <Alert color="estadoAprobado" variant="light" title={`Factura X ${r.numero}`}>
            Total $ {numero(r.total, 2)}. El stock bajó por lo facturado.
          </Alert>
          <Group>
            <Button
              component={Link}
              to={`/facturas-x/${r.factura_id}/imprimir`}
              target="_blank"
              size="md"
              variant="light"
              leftSection={<IconPrinter size={18} />}
            >
              Ver / imprimir
            </Button>
          </Group>
          <ConteoNegativos resultado={r} alTerminar={salir} />
        </Stack>
      ) : destino?.pedidoId ? (
        <DesdePedido
          key={destino.pedidoId}
          pedidoId={destino.pedidoId}
          enviando={emitir.isPending}
          enviar={enviar}
        />
      ) : destino ? (
        <SinPedido enviando={emitir.isPending} enviar={enviar} />
      ) : null}
    </Modal>
  );
}

interface Envio {
  enviando: boolean;
  enviar: (e: EmisionFacturaX) => void;
}

function BotonEmitir({
  enviando,
  falta,
  alTocar,
}: {
  enviando: boolean;
  falta: string | null;
  alTocar: () => void;
}) {
  return (
    <Group justify="space-between" wrap="wrap">
      <Text size="sm" c="dimmed">
        {falta ?? 'No va a ARCA ni es válida como factura. Baja el stock al emitirla.'}
      </Text>
      <Button size="md" loading={enviando} disabled={falta !== null} onClick={alTocar}>
        Emitir y descontar stock
      </Button>
    </Group>
  );
}

const pendiente = (r: RenglonPorFacturar) => Math.max(r.pedido - r.facturado, 0);

function DesdePedido({ pedidoId, enviando, enviar }: Envio & { pedidoId: string }) {
  const renglones = useRenglonesPorFacturar(pedidoId);
  const [cambios, setCambios] = useState<Cantidades | null>(null);
  if (renglones.isLoading) return <Skeleton h={200} />;
  if (renglones.isError)
    return (
      <Alert color="red" variant="light">
        No se pudo leer el pedido: {mensajeError(renglones.error)}
      </Alert>
    );
  const lista = renglones.data ?? [];
  const cantidades =
    cambios ?? Object.fromEntries(lista.map((r) => [r.producto_id, pendiente(r)]));
  const van = elegidas(cantidades);
  return (
    <Stack gap="md">
      <CantidadesPedido
        renglones={lista}
        cantidades={cantidades}
        tope={pendiente}
        alCambiar={setCambios}
      />
      <BotonEmitir
        enviando={enviando}
        falta={
          lista.length === 0
            ? 'El pedido no tiene productos con precio.'
            : lista.every((r) => pendiente(r) === 0)
              ? 'Ya está todo facturado.'
              : Object.keys(van).length === 0
                ? 'Poné la cantidad de al menos un producto.'
                : null
        }
        alTocar={() => enviar({ pedidoId, cantidades: van })}
      />
    </Stack>
  );
}

interface Linea {
  producto_id: string;
  cantidad: number | string;
  precio: number | string;
  bonificacion: number | string;
}

function SinPedido({ enviando, enviar }: Envio) {
  const productos = useProductos();
  const clientes = useClientes();
  const precios = useListaMayorista();
  const [canal, setCanal] = useState<Canal>('MAYORISTA');
  const [cliente, setCliente] = useState('');
  const [condicion, setCondicion] = useState<string | null>(null);
  const [lineas, setLineas] = useState<Linea[]>([]);

  // Los productos de un tercero no los vende Nail Show.
  const propios = (productos.data ?? []).filter((p) => !p.tercero_id);
  const porId = new Map(propios.map((p) => [p.id, p]));
  const usados = new Set(lineas.map((l) => l.producto_id));
  const cambiar = (id: string, c: Partial<Linea>) =>
    setLineas((ls) => ls.map((l) => (l.producto_id === id ? { ...l, ...c } : l)));
  const subtotal = (l: Linea) =>
    Math.round(
      Number(l.cantidad) * Number(l.precio) * (1 - Number(l.bonificacion) / 100) * 100,
    ) / 100;
  const incompleta = lineas.some((l) => !(Number(l.cantidad) > 0) || l.precio === '');

  function agregar(id: string | null) {
    if (!id) return;
    // El precio de la lista mayorista es final y por unidad; se puede cambiar.
    const p = precios.data?.find((x) => x.producto_id === id);
    setLineas((ls) => [
      ...ls,
      {
        producto_id: id,
        cantidad: 1,
        precio: p ? p.precio_promo * p.unidades_pack : '',
        bonificacion: 0,
      },
    ]);
  }

  return (
    <Stack gap="md">
      <SegmentedControl
        size="md"
        value={canal}
        onChange={(v) => setCanal(v as Canal)}
        data={[
          { value: 'MAYORISTA', label: 'Mayorista' },
          { value: 'EDUCADORES', label: 'Educadores' },
          { value: 'MINORISTA', label: 'Minorista' },
        ]}
      />
      <Group grow align="flex-start">
        <Autocomplete
          size="md"
          label="Cliente"
          placeholder="Del padrón, o escribí el nombre"
          data={[...new Set((clientes.data ?? []).map((c) => c.razon_social))]}
          limit={30}
          maxLength={200}
          value={cliente}
          onChange={setCliente}
        />
        <Select
          size="md"
          label="Condición de venta (opcional)"
          data={FORMAS_PAGO}
          clearable
          value={condicion}
          onChange={setCondicion}
        />
      </Group>
      <Select
        size="md"
        label="Agregar producto"
        placeholder="Código o nombre"
        searchable
        limit={50}
        leftSection={<IconPlus size={18} />}
        value={null}
        data={propios
          .filter((p) => !usados.has(p.id))
          .map((p) => ({ value: p.id, label: `${p.codigo_interno} · ${p.nombre}` }))}
        onChange={agregar}
        disabled={productos.isLoading || precios.isLoading}
      />
      {lineas.length ? (
        <Table.ScrollContainer minWidth={640}>
          <Table verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Producto</Table.Th>
                <Table.Th>Cantidad</Table.Th>
                <Table.Th>Precio con IVA</Table.Th>
                <Table.Th>% Bonif.</Table.Th>
                <Table.Th ta="right">Subtotal</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {lineas.map((l) => {
                const p = porId.get(l.producto_id);
                const cod = p?.codigo_interno ?? '';
                return (
                  <Table.Tr key={l.producto_id}>
                    <Table.Td>
                      <Text size="sm" fw={600}>
                        {cod}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {p?.nombre}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <NumberInput
                        size="md"
                        w={100}
                        min={1}
                        allowDecimal={false}
                        allowNegative={false}
                        aria-label={`Cantidad de ${cod}`}
                        value={l.cantidad}
                        onChange={(v) => cambiar(l.producto_id, { cantidad: v })}
                      />
                    </Table.Td>
                    <Table.Td>
                      <NumberInput
                        size="md"
                        w={140}
                        min={0}
                        decimalScale={2}
                        allowNegative={false}
                        hideControls
                        prefix="$ "
                        aria-label={`Precio de ${cod}`}
                        value={l.precio}
                        onChange={(v) => cambiar(l.producto_id, { precio: v })}
                      />
                    </Table.Td>
                    <Table.Td>
                      <NumberInput
                        size="md"
                        w={90}
                        min={0}
                        max={100}
                        clampBehavior="strict"
                        decimalScale={2}
                        allowNegative={false}
                        hideControls
                        aria-label={`Bonificación de ${cod}`}
                        value={l.bonificacion}
                        onChange={(v) => cambiar(l.producto_id, { bonificacion: v })}
                      />
                    </Table.Td>
                    <Table.Td ta="right">$ {numero(subtotal(l), 2)}</Table.Td>
                    <Table.Td>
                      <ActionIcon
                        size="lg"
                        variant="subtle"
                        color="red"
                        aria-label={`Quitar ${cod}`}
                        onClick={() =>
                          setLineas((ls) =>
                            ls.filter((x) => x.producto_id !== l.producto_id),
                          )
                        }
                      >
                        <IconTrash size={18} />
                      </ActionIcon>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      ) : null}
      {lineas.length ? (
        <Text ta="right" fw={600}>
          Total: ${' '}
          {numero(
            lineas.reduce((a, l) => a + subtotal(l), 0),
            2,
          )}
        </Text>
      ) : null}
      <BotonEmitir
        enviando={enviando}
        falta={
          !cliente.trim()
            ? 'Falta el cliente.'
            : lineas.length === 0
              ? 'Agregá al menos un producto.'
              : incompleta
                ? 'Completá cantidad y precio de cada producto.'
                : null
        }
        alTocar={() => {
          const homonimos = (clientes.data ?? []).filter(
            (c) => c.razon_social === cliente.trim(),
          );
          enviar({
            canal,
            // Con dos clientes del mismo nombre no se adivina: va solo el nombre.
            clienteId: homonimos.length === 1 ? homonimos[0]!.id : null,
            cliente: cliente.trim(),
            condicionVenta: condicion ?? '',
            renglones: lineas.map((l) => ({
              producto_id: l.producto_id,
              cantidad: Number(l.cantidad),
              precio: Number(l.precio),
              bonificacion: Number(l.bonificacion) || 0,
            })),
          });
        }}
      />
    </Stack>
  );
}
