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
  SimpleGrid,
  Skeleton,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import { IconPlus, IconPrinter, IconTrash } from '@tabler/icons-react';
import { useIsMutating } from '@tanstack/react-query';
import { FacturaArca } from '@/features/comercial/FacturaArca';
import { useTieneRol } from '@/features/auth/sesion';
import { mensajeError, useProductos } from '@/lib/consultas';
import { ROLES_FACTURAN, useClientes } from '@/lib/consultasFacturacion';
import {
  useDescuentosDePedido,
  useEmitirFacturaX,
  useRenglonesPorFacturar,
  type Canal,
  type EmisionFacturaX,
  type RenglonPorFacturar,
} from '@/lib/consultasDespacho';
import { FORMAS_PAGO, useListaMayorista } from '@/lib/consultasVentas';
import { numero } from '@/lib/formato';
import {
  CantidadesPedido,
  elegidas,
  type Cantidades,
  type DescuentosX,
} from './CantidadesPedido';
import { ConteoNegativos } from './ConteoNegativos';
import { SalidasAMano } from './SalidasAMano';

type Tipo = 'ARCA' | 'X';
export interface DestinoFactura {
  /** null: sin pedido, solo X. */
  pedidoId: string | null;
  titulo: string;
  /** Con uno solo no se pregunta. */
  tipos?: Tipo[];
  /** Sin pedido, al corregir una X: lo que tenía la anterior. */
  inicial?: {
    canal: Canal;
    cliente: string;
    condicion: string | null;
    general?: number;
    lineas: Linea[];
  };
}

/**
 * Emitir una factura (D-factura-x-app-1): la X interna, que suma la deuda y baja
 * el stock; o la A o B por ARCA y el recibo, que bajan la deuda (D-deuda-por-x-1). No viene ninguna elegida: que una real no salga por costumbre.
 */
export function EmitirFactura({
  destino,
  cerrar,
}: {
  destino: DestinoFactura | null;
  cerrar: () => void;
}) {
  // Despacho emite la X; las de ARCA, los de ROLES_FACTURAN (D-31).
  const factura = useTieneRol(...ROLES_FACTURAN);
  const enCurso = useIsMutating() > 0;
  const [elegido, setElegido] = useState<Tipo | null>(null);
  const tipos = (destino?.tipos ?? ['ARCA', 'X']).filter((t) => t === 'X' || factura);
  const tipo = tipos.length === 1 ? tipos[0] : elegido;
  const salir = () => {
    setElegido(null);
    cerrar();
  };
  return (
    <Modal
      opened={destino !== null}
      onClose={() => {
        if (!enCurso) salir();
      }}
      title={destino?.titulo ?? 'Emitir factura'}
      size="xl"
      centered
    >
      {destino ? (
        <Stack gap="md" key={destino.pedidoId}>
          {tipos.length > 1 ? (
            <SimpleGrid cols={2}>
              {OPCIONES.filter((o) => tipos.includes(o.tipo)).map((o) => (
                <Button
                  key={o.tipo}
                  h="auto"
                  py="sm"
                  variant={tipo === o.tipo ? 'filled' : 'default'}
                  aria-pressed={tipo === o.tipo}
                  disabled={enCurso}
                  onClick={() => setElegido(o.tipo)}
                >
                  <Stack gap={0} align="center">
                    <Text fw={700} style={{ whiteSpace: 'normal' }}>
                      {o.nombre}
                    </Text>
                    <Text size="xs" style={{ whiteSpace: 'normal' }}>
                      {o.detalle}
                    </Text>
                  </Stack>
                </Button>
              ))}
            </SimpleGrid>
          ) : null}
          {tipo === 'X' ? (
            <FacturaX
              pedidoId={destino.pedidoId}
              inicial={destino.inicial}
              alTerminar={salir}
            />
          ) : tipo === 'ARCA' && destino.pedidoId ? (
            <FacturaArca pedidoId={destino.pedidoId} alTerminar={salir} />
          ) : tipo === 'ARCA' ? (
            <Alert color="blue" variant="light">
              La A, la B y el recibo se hacen desde un pedido: buscalo en la lista y tocá
              «Emitir factura» en su fila.
            </Alert>
          ) : null}
        </Stack>
      ) : null}
    </Modal>
  );
}

const OPCIONES: { tipo: Tipo; nombre: string; detalle: string }[] = [
  {
    tipo: 'ARCA',
    nombre: 'Factura A, B o recibo',
    detalle: 'El cliente pagó: baja su deuda. No mueve stock',
  },
  {
    tipo: 'X',
    nombre: 'Factura X',
    detalle: 'Sale mercadería: suma la deuda y baja el stock',
  },
];

function FacturaX({
  pedidoId,
  inicial,
  alTerminar,
}: {
  pedidoId: string | null;
  inicial: DestinoFactura['inicial'];
  alTerminar: () => void;
}) {
  const emitir = useEmitirFacturaX();
  const r = emitir.data;
  const enviar = (e: EmisionFacturaX) => emitir.mutate(e);
  if (r)
    return (
      <>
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
        <ConteoNegativos resultado={r} alTerminar={alTerminar} />
      </>
    );
  return pedidoId ? (
    <DesdePedido pedidoId={pedidoId} enviando={emitir.isPending} enviar={enviar} />
  ) : (
    <SinPedido enviando={emitir.isPending} enviar={enviar} inicial={inicial} />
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
  const propuestos = useDescuentosDePedido(pedidoId);
  const [cambios, setCambios] = useState<Cantidades | null>(null);
  const [otros, setOtros] = useState<DescuentosX | null>(null);
  if (renglones.isLoading || propuestos.isLoading) return <Skeleton h={200} />;
  if (renglones.isError || propuestos.isError)
    return (
      <Alert color="red" variant="light">
        No se pudo leer el pedido: {mensajeError(renglones.error ?? propuestos.error)}
      </Alert>
    );
  const lista = renglones.data ?? [];
  const cantidades =
    cambios ?? Object.fromEntries(lista.map((r) => [r.producto_id, pendiente(r)]));
  const van = elegidas(cantidades);
  const descuentos = otros ?? propuestos.data!;
  return (
    <Stack gap="md">
      <CantidadesPedido
        renglones={lista}
        cantidades={cantidades}
        tope={pendiente}
        alCambiar={setCambios}
        descuentos={descuentos}
        cambiados={otros !== null}
        alCambiarDescuentos={setOtros}
      />
      <SalidasAMano
        productos={Object.keys(van)}
        codigoDe={(id) => lista.find((r) => r.producto_id === id)?.codigo ?? ''}
      />
      <Text size="sm" c="dimmed">
        {otros
          ? 'Va con los descuentos que pusiste. El pedido queda como está.'
          : 'Los descuentos vienen del pedido. Si cambiaron, corregilos acá.'}
      </Text>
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
        alTocar={() =>
          enviar({
            pedidoId,
            cantidades: van,
            ...(otros
              ? {
                  descuentos: {
                    general: Number(otros.general) || 0,
                    porProducto: Object.fromEntries(
                      Object.keys(van).map((id) => [
                        id,
                        Number(otros.porProducto[id]?.bonificacion) || 0,
                      ]),
                    ),
                  },
                }
              : {}),
          })
        }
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

function SinPedido({
  enviando,
  enviar,
  inicial,
}: Envio & { inicial: DestinoFactura['inicial'] }) {
  const productos = useProductos();
  const clientes = useClientes();
  const precios = useListaMayorista();
  const [canal, setCanal] = useState<Canal>(inicial?.canal ?? 'MAYORISTA');
  const [cliente, setCliente] = useState(inicial?.cliente ?? '');
  const [condicion, setCondicion] = useState<string | null>(inicial?.condicion ?? null);
  const [general, setGeneral] = useState<number | string>(inicial?.general ?? 0);
  const [lineas, setLineas] = useState<Linea[]>(inicial?.lineas ?? []);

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
  // Como la base: cada producto se redondea con las dos bonificaciones.
  const queda = 1 - (Number(general) || 0) / 100;
  const suma = lineas.reduce((a, l) => a + subtotal(l), 0);
  const total = lineas.reduce(
    (a, l) =>
      a +
      Math.round(
        Number(l.cantidad) *
          Number(l.precio) *
          (1 - Number(l.bonificacion) / 100) *
          queda *
          100,
      ) /
        100,
    0,
  );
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
        <Group justify="space-between" align="flex-end">
          <NumberInput
            size="md"
            w={220}
            label="Bonificación general %"
            description="De toda la factura, va al pie"
            min={0}
            max={100}
            clampBehavior="strict"
            decimalScale={2}
            allowNegative={false}
            hideControls
            value={general}
            onChange={setGeneral}
          />
          <Stack gap={0} align="flex-end">
            {Number(general) ? (
              <Text size="sm" c="dimmed">
                Subtotal $ {numero(suma, 2)} · Bonificación $ {numero(suma - total, 2)}
              </Text>
            ) : null}
            <Text fw={600}>Total: $ {numero(total, 2)}</Text>
          </Stack>
        </Group>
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
            bonificacionGeneral: Number(general) || 0,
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
