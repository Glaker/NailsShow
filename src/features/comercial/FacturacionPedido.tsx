import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Modal,
  NumberInput,
  Paper,
  Select,
  Skeleton,
  Stack,
  Table,
  Text,
  Textarea,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import {
  IconAlertTriangle,
  IconFileInvoice,
  IconPrinter,
  IconReceipt,
} from '@tabler/icons-react';
import { useTieneRol } from '@/features/auth/sesion';
import { mensajeError } from '@/lib/consultas';
import { fecha, fechaHora, numero } from '@/lib/formato';
import {
  useAsignarClientePedido,
  useCambiarPrecioRenglon,
  type PedidoRenglonRow,
  type PedidoRow,
} from '@/lib/consultasComercial';
import {
  ALICUOTAS,
  ROLES_CLIENTES,
  ROLES_FACTURAN,
  TEXTO_CONDICION,
  claseFactura,
  nombreComprobante,
  numeroComprobante,
  totalesConIva,
  useClientes,
  useEmitirNotaCredito,
  useFacturasDePedido,
  type EstadoFactura,
  type Factura,
  type ResultadoEmision,
} from '@/lib/consultasFacturacion';
import {
  useDescontarStockFactura,
  useFacturasVentaDePedido,
  useRenglonesPorFacturar,
} from '@/lib/consultasDespacho';
import { textoConcepto } from '@/lib/consultasNotas';
import { EmitirFactura } from '@/features/despacho/EmitirFactura';
import { useDiferenciasFactura } from '@/lib/consultasCambio';
import { ModalNota, type DestinoNota } from './ModalNota';
import { RemitoDePedido } from './RemitoDePedido';

const pesos = (n: number) => `$ ${numero(n, 2)}`;

/* ------------------------------------------------------------------------- *
 * Cliente del padrón
 * ------------------------------------------------------------------------- */

/**
 * El cliente con el que se factura. Si el pedido no lo tiene, se asigna acá;
 * la base lo deja una sola vez, aunque el pedido esté cerrado.
 */
export function ClienteDelPedido({ pedido }: { pedido: PedidoRow }) {
  const clientes = useClientes();
  const asignar = useAsignarClientePedido();
  const puede = useTieneRol(...ROLES_CLIENTES);
  const cliente = (clientes.data ?? []).find((c) => c.id === pedido.cliente_id);

  if (clientes.isLoading) return <Skeleton h={24} />;
  if (cliente) {
    return (
      <Stack gap={2}>
        <Text size="sm">{cliente.razon_social}</Text>
        <Text size="xs" c="dimmed">
          {TEXTO_CONDICION[cliente.condicion_iva]} · Factura{' '}
          {claseFactura(cliente.condicion_iva)}
        </Text>
      </Stack>
    );
  }
  if (!puede) {
    return (
      <Text size="sm" c="dimmed">
        Sin cliente del padrón
      </Text>
    );
  }
  return (
    <Stack gap={4}>
      <Select
        aria-label="Cliente del padrón"
        placeholder="Asignar cliente para facturar"
        searchable
        nothingFoundMessage="No está: dalo de alta en Clientes"
        data={(clientes.data ?? [])
          .filter((c) => c.activo)
          .map((c) => ({
            value: c.id,
            label: `${c.razon_social} · Factura ${claseFactura(c.condicion_iva)}`,
          }))}
        onChange={(id) => {
          const elegido = (clientes.data ?? []).find((c) => c.id === id);
          if (!elegido) return;
          // Se asigna una sola vez y después no se cambia: se confirma antes.
          modals.openConfirmModal({
            title: 'Asignar cliente al pedido',
            children: (
              <Text size="sm">
                Este pedido se factura a <b>{elegido.razon_social}</b> (Factura{' '}
                {claseFactura(elegido.condicion_iva)}). Después no se puede cambiar.
              </Text>
            ),
            labels: { confirm: 'Asignar', cancel: 'Volver' },
            onConfirm: () =>
              asignar.mutate({ pedidoId: pedido.id, clienteId: elegido.id }),
          });
        }}
        disabled={asignar.isPending}
      />
      <Anchor component={Link} to="/clientes" size="xs">
        Dar de alta un cliente
      </Anchor>
    </Stack>
  );
}

/* ------------------------------------------------------------------------- *
 * Precio del renglón
 * ------------------------------------------------------------------------- */

/** Celdas de precio neto, IVA y subtotal de un renglón. Editables en borrador. */
export function CeldasPrecio({
  renglon,
  editable,
}: {
  renglon: PedidoRenglonRow;
  editable: boolean;
}) {
  const cambiar = useCambiarPrecioRenglon();
  const [precio, setPrecio] = useState<number | string>(
    renglon.precio_unitario === null ? '' : Number(renglon.precio_unitario),
  );
  const subtotal =
    renglon.precio_unitario === null
      ? null
      : Number(renglon.cantidad) * Number(renglon.precio_unitario);

  function guardar(alicuota = Number(renglon.alicuota_iva)) {
    const n = precio === '' ? null : Number(precio);
    if (n !== null && (!Number.isFinite(n) || n < 0)) return;
    if (
      n === (renglon.precio_unitario === null ? null : Number(renglon.precio_unitario)) &&
      alicuota === Number(renglon.alicuota_iva)
    )
      return;
    cambiar.mutate({
      id: renglon.id,
      pedidoId: renglon.pedido_id,
      precioUnitario: n,
      alicuotaIva: alicuota,
    });
  }

  return (
    <>
      <Table.Td ta="right">
        {editable ? (
          <NumberInput
            aria-label="Precio unitario neto"
            prefix="$ "
            min={0}
            decimalScale={2}
            hideControls
            w={130}
            ml="auto"
            placeholder="Sin precio"
            value={precio}
            onChange={setPrecio}
            onBlur={() => guardar()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
        ) : (
          <Text
            size="sm"
            ff="monospace"
            c={renglon.precio_unitario === null ? 'dimmed' : 'inherit'}
          >
            {renglon.precio_unitario === null
              ? 'Sin precio'
              : pesos(Number(renglon.precio_unitario))}
          </Text>
        )}
      </Table.Td>
      <Table.Td ta="right">
        {editable ? (
          <Select
            aria-label="IVA"
            w={92}
            ml="auto"
            allowDeselect={false}
            data={ALICUOTAS}
            value={String(Number(renglon.alicuota_iva))}
            onChange={(v) => guardar(Number(v ?? 21))}
          />
        ) : (
          <Text size="sm" c="dimmed">
            {numero(
              Number(renglon.alicuota_iva),
              Number(renglon.alicuota_iva) % 1 ? 1 : 0,
            )}{' '}
            %
          </Text>
        )}
      </Table.Td>
      <Table.Td ta="right">
        <Text size="sm" ff="monospace" fw={600}>
          {subtotal === null ? '—' : pesos(subtotal)}
        </Text>
      </Table.Td>
    </>
  );
}

/** Totales del pedido, con la cuenta de la factura. La base recalcula al emitir. */
export function TotalesPedido({ renglones }: { renglones: PedidoRenglonRow[] }) {
  const sinPrecio = renglones.filter((r) => r.precio_unitario === null).length;
  const { neto, iva } = totalesConIva(renglones);
  return (
    <Group justify="flex-end" gap="xl">
      {sinPrecio > 0 ? (
        <Text size="sm" c="estadoEnAnalisis">
          {sinPrecio === 1
            ? 'Un producto sin precio'
            : `${sinPrecio} productos sin precio`}
        </Text>
      ) : null}
      <Text size="sm" c="dimmed">
        Neto <b>{pesos(neto)}</b>
      </Text>
      <Text size="sm" c="dimmed">
        IVA <b>{pesos(iva)}</b>
      </Text>
      <Text size="md">
        Total <b>{pesos(neto + iva)}</b>
      </Text>
    </Group>
  );
}

/* ------------------------------------------------------------------------- *
 * Factura del pedido
 * ------------------------------------------------------------------------- */

const COLOR_ESTADO: Record<EstadoFactura, string> = {
  PENDIENTE: 'estadoEnAnalisis',
  AUTORIZADA: 'estadoAprobado',
  RECHAZADA: 'estadoRechazado',
};

export function BadgeEstadoFactura({ estado }: { estado: EstadoFactura }) {
  const texto = {
    PENDIENTE: 'Pendiente',
    AUTORIZADA: 'Autorizada',
    RECHAZADA: 'Rechazada',
  }[estado];
  return (
    <Badge color={COLOR_ESTADO[estado]} variant="light" radius="sm">
      {texto}
    </Badge>
  );
}

export function BadgeAmbiente({ ambiente }: { ambiente: 'HOMOLOGACION' | 'PRODUCCION' }) {
  return ambiente === 'HOMOLOGACION' ? (
    <Badge color="gray" variant="outline" radius="sm">
      Homologación · no fiscal
    </Badge>
  ) : null;
}

/** Solo para las autorizadas (RN-58); la página lo vuelve a controlar. */
export function BotonImprimirFactura({ factura }: { factura: Pick<Factura, 'id'> }) {
  return (
    <Button
      component={Link}
      to={`/facturas/${factura.id}/imprimir`}
      size="sm"
      mt={4}
      variant="light"
      leftSection={<IconPrinter size={16} />}
    >
      Ver / imprimir
    </Button>
  );
}

/**
 * Factura del pedido: las emitidas (autorizadas, rechazadas con su motivo, y
 * sus notas) y los botones para emitir, corregir, anular y hacer notas. La
 * emisión la hace la Edge Function; esta pantalla solo la pide y muestra lo
 * que ARCA contestó, también cuando rechaza.
 */
export function SeccionFactura({
  pedido,
  renglones,
}: {
  pedido: PedidoRow;
  renglones: PedidoRenglonRow[];
}) {
  const facturas = useFacturasDePedido(pedido.id);
  const emitirNc = useEmitirNotaCredito();
  const puedeFacturar = useTieneRol(...ROLES_FACTURAN);
  const [ultimo, setUltimo] = useState<ResultadoEmision | null>(null);
  const deVenta = pedido.es_venta === true;
  const porFacturar = useRenglonesPorFacturar(deVenta ? pedido.id : null);
  const deStock = useFacturasVentaDePedido(pedido.id);
  const descontar = useDescontarStockFactura();
  const [emitiendo, setEmitiendo] = useState(false);
  const [anulando, setAnulando] = useState<Factura | null>(null);
  // «Corregir» es anular y, si ARCA lo autoriza, abrir la factura nueva.
  const [corregir, setCorregir] = useState(false);
  const [nota, setNota] = useState<DestinoNota | null>(null);
  const [motivo, setMotivo] = useState('');

  const diferencias = useDiferenciasFactura(deVenta ? pedido.id : null).data ?? [];
  const deMas = diferencias.filter((d) => d.facturado > d.entregado);

  const lista = facturas.data ?? [];
  const notasDe = (f: Factura, estado: EstadoFactura) =>
    lista.filter((n) => n.factura_asociada_id === f.id && n.estado === estado);
  // Una nota por una parte no anula: la factura vale por el resto.
  const anulada = (f: Factura) =>
    notasDe(f, 'AUTORIZADA').some((n) => n.concepto === 'ANULACION');
  const autorizada = lista.find(
    (f) =>
      f.comprobante === 'FACTURA' &&
      f.estado === 'AUTORIZADA' &&
      !f.por_importe &&
      !anulada(f),
  );
  const pendiente = lista.find(
    (f) => f.comprobante === 'FACTURA' && f.estado === 'PENDIENTE',
  );
  const lineas = porFacturar.data ?? [];
  // Una A o B que es un pago no bajó stock (D-deuda-por-x-1).
  const yaBajo = (deStock.data ?? []).filter((f) => !f.es_pago);
  // Autorizada de verdad y sin su baja de stock: aquella vez no se pudo.
  const sinDescontar =
    deVenta &&
    autorizada?.ambiente === 'PRODUCCION' &&
    !autorizada.es_pago &&
    deStock.isSuccess &&
    yaBajo.length === 0;

  const abierto = ['CONFIRMADO', 'EN_PRODUCCION', 'CUMPLIDO'].includes(pedido.estado);
  // Con una de ARCA en curso o sin su baja de stock, primero se resuelve esa.
  const puedeX =
    deVenta &&
    (!pendiente || pendiente.es_pago) &&
    !sinDescontar &&
    lineas.some((r) => r.pedido > r.facturado);
  const tipos = [
    // Con la A o B ya hecha, queda el recibo.
    ...(autorizada && !deVenta ? [] : (['ARCA'] as const)),
    ...(puedeX ? (['X'] as const) : []),
  ];

  function cerrarAnulacion() {
    setAnulando(null);
    setMotivo('');
  }

  return (
    <Paper withBorder p="md" style={{ borderColor: 'var(--superficie-borde)' }}>
      <Stack gap="md">
        <Group justify="space-between" wrap="wrap" gap="sm">
          <Group gap="xs">
            <IconFileInvoice size={20} />
            <Text fw={600}>Factura</Text>
          </Group>
          <Group gap="sm">
            {abierto && renglones.length > 0 ? (
              <RemitoDePedido pedidoId={pedido.id} size="md" variant="default" />
            ) : null}
            {puedeFacturar && tipos.length > 0 ? (
              <Button
                size="md"
                leftSection={<IconReceipt size={18} />}
                disabled={!abierto || renglones.length === 0}
                onClick={() => setEmitiendo(true)}
              >
                {pendiente
                  ? 'Reintentar emisión'
                  : autorizada && !puedeX
                    ? 'Cargar otro pago'
                    : 'Emitir factura'}
              </Button>
            ) : null}
          </Group>
        </Group>

        {yaBajo.length > 0 ? (
          <Text size="sm" c="dimmed">
            Ya bajó el stock:{' '}
            {yaBajo.map((f) => (
              <Text key={f.id} span fw={600}>
                {f.tipo} {f.numero}{' '}
                {f.emitida && !f.emitida.factura_id ? (
                  <Anchor component={Link} to={`/facturas-x/${f.id}/imprimir`} size="sm">
                    Ver
                  </Anchor>
                ) : null}{' '}
                {puedeFacturar && !['A', 'B', 'C'].includes(f.tipo) ? (
                  <Anchor
                    component="button"
                    size="sm"
                    onClick={() =>
                      setNota({
                        origen: 'X',
                        id: f.id,
                        titulo: `Factura ${f.tipo} ${f.numero}`,
                      })
                    }
                  >
                    Nota de crédito o débito
                  </Anchor>
                ) : null}{' '}
              </Text>
            ))}
          </Text>
        ) : null}
        {sinDescontar ? (
          <Alert
            color="yellow"
            variant="light"
            radius="md"
            icon={<IconAlertTriangle size={18} />}
            title="La factura está autorizada, pero el stock no bajó"
          >
            {puedeFacturar ? (
              <Button
                size="md"
                loading={descontar.isPending}
                onClick={() => descontar.mutate(autorizada.id)}
              >
                Descontar stock
              </Button>
            ) : null}
          </Alert>
        ) : null}

        {autorizada && diferencias.length > 0 ? (
          <Alert
            color="yellow"
            variant="light"
            radius="md"
            icon={<IconAlertTriangle size={18} />}
            title="La factura no coincide con lo entregado"
          >
            <Stack gap="sm">
              {diferencias.map((d) => (
                <Text key={d.producto_id} size="sm">
                  <b>{d.codigo}</b> {d.descripcion}: facturado {numero(d.facturado)},
                  entregado {numero(d.entregado)}
                </Text>
              ))}
              {puedeFacturar ? (
                <Group gap="sm">
                  {deMas.length > 0 ? (
                    <Button
                      size="md"
                      onClick={() =>
                        setNota({
                          origen: 'ARCA',
                          id: autorizada.id,
                          titulo: `${nombreComprobante(autorizada)} ${numeroComprobante(autorizada)}`,
                          esPago: autorizada.es_pago,
                          noEntregado: Object.fromEntries(
                            deMas.map((d) => [d.producto_id, d.facturado - d.entregado]),
                          ),
                        })
                      }
                    >
                      Nota de crédito por la diferencia
                    </Button>
                  ) : null}
                  {deMas.length < diferencias.length ? (
                    <Text size="sm">
                      Salió algo que no está en la factura: con «Corregir» se anula y se
                      hace otra por lo que salió.
                    </Text>
                  ) : null}
                </Group>
              ) : null}
            </Stack>
          </Alert>
        ) : null}

        {puedeFacturar && (!abierto || renglones.length === 0) ? (
          <Text size="sm" c="dimmed">
            Se factura con el pedido aprobado y con productos.
          </Text>
        ) : null}

        {ultimo && ultimo.estado === 'RECHAZADA' ? (
          <Alert
            color="estadoRechazado"
            variant="light"
            radius="md"
            icon={<IconAlertTriangle size={18} />}
            title="ARCA rechazó el comprobante"
          >
            {ultimo.motivo}
          </Alert>
        ) : null}
        {ultimo && ultimo.estado === 'PENDIENTE' ? (
          <Alert
            color="estadoEnAnalisis"
            variant="light"
            radius="md"
            icon={<IconAlertTriangle size={18} />}
            title="No se supo qué contestó ARCA"
          >
            {ultimo.motivo}
          </Alert>
        ) : null}

        {facturas.isLoading ? (
          <Skeleton h={60} />
        ) : facturas.isError ? (
          <Alert color="red" variant="light" radius="md">
            No se pudieron leer las facturas: {mensajeError(facturas.error)}
          </Alert>
        ) : lista.length === 0 ? (
          <Text size="sm" c="dimmed">
            Sin facturas emitidas.
          </Text>
        ) : (
          <Table.ScrollContainer minWidth={640}>
            <Table verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Comprobante</Table.Th>
                  <Table.Th ta="right">Total</Table.Th>
                  <Table.Th>Estado</Table.Th>
                  <Table.Th>CAE / motivo</Table.Th>
                  {puedeFacturar ? <Table.Th /> : null}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {lista.map((f) => {
                  const conNotas =
                    f.comprobante !== 'NOTA_CREDITO' &&
                    f.estado === 'AUTORIZADA' &&
                    !anulada(f);
                  const enCurso = conNotas ? notasDe(f, 'PENDIENTE')[0] : undefined;
                  // Con una parte ya acreditada no se anula entera.
                  const anulable =
                    conNotas &&
                    f.comprobante === 'FACTURA' &&
                    !notasDe(f, 'AUTORIZADA').some(
                      (n) => n.comprobante === 'NOTA_CREDITO',
                    );
                  return (
                    <Table.Tr key={f.id}>
                      <Table.Td>
                        <Text size="sm" fw={600}>
                          {nombreComprobante(f)} {numeroComprobante(f)}
                        </Text>
                        <Group gap={6}>
                          <Text size="xs" c="dimmed">
                            {fecha(`${f.fecha}T12:00:00`)}
                          </Text>
                          <BadgeAmbiente ambiente={f.ambiente} />
                          {f.comprobante === 'FACTURA' && anulada(f) ? (
                            <Badge color="gray" variant="light" radius="sm">
                              Anulada
                            </Badge>
                          ) : null}
                        </Group>
                        {f.motivo ? (
                          <Text size="xs" c="dimmed">
                            {[textoConcepto(f.concepto), f.motivo]
                              .filter(Boolean)
                              .join(' · ')}
                          </Text>
                        ) : null}
                      </Table.Td>
                      <Table.Td ta="right">
                        <Text size="sm" ff="monospace">
                          {f.comprobante === 'NOTA_CREDITO' ? '− ' : ''}
                          {pesos(Number(f.importe_total))}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <BadgeEstadoFactura estado={f.estado} />
                      </Table.Td>
                      <Table.Td>
                        {f.estado === 'AUTORIZADA' ? (
                          <>
                            <Text size="sm" ff="monospace">
                              CAE {f.cae}
                            </Text>
                            <Text size="xs" c="dimmed">
                              Vence {fecha(f.cae_vencimiento)}
                            </Text>
                            <BotonImprimirFactura factura={f} />
                          </>
                        ) : (
                          <Text
                            size="sm"
                            c={f.estado === 'RECHAZADA' ? 'estadoRechazado' : 'dimmed'}
                          >
                            {f.motivo_rechazo ??
                              `En curso desde ${fechaHora(f.creado_en)}`}
                          </Text>
                        )}
                      </Table.Td>
                      {puedeFacturar ? (
                        <Table.Td>
                          {enCurso ? (
                            <Button
                              size="sm"
                              variant="light"
                              loading={emitirNc.isPending}
                              onClick={() =>
                                emitirNc.mutate(
                                  { facturaId: f.id, motivo: enCurso.motivo ?? '' },
                                  { onSuccess: setUltimo },
                                )
                              }
                            >
                              Reintentar {nombreComprobante(enCurso).toLowerCase()}
                            </Button>
                          ) : conNotas ? (
                            <Stack gap={6}>
                              <Button
                                size="sm"
                                variant="light"
                                onClick={() =>
                                  setNota({
                                    origen: 'ARCA',
                                    id: f.id,
                                    titulo: `${nombreComprobante(f)} ${numeroComprobante(f)}`,
                                    // Sin productos, solo se corrige el importe.
                                    deDebito:
                                      f.comprobante === 'NOTA_DEBITO' || f.por_importe,
                                    esPago: f.es_pago,
                                  })
                                }
                              >
                                {f.comprobante === 'NOTA_DEBITO' || f.por_importe
                                  ? 'Nota de crédito'
                                  : 'Nota de crédito o débito'}
                              </Button>
                              {anulable ? (
                                <>
                                  <Button
                                    size="sm"
                                    variant="light"
                                    disabled={!abierto}
                                    onClick={() => {
                                      setCorregir(true);
                                      setAnulando(f);
                                    }}
                                  >
                                    Corregir
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="subtle"
                                    color="estadoRechazado"
                                    onClick={() => {
                                      setCorregir(false);
                                      setAnulando(f);
                                    }}
                                  >
                                    Anular
                                  </Button>
                                </>
                              ) : null}
                            </Stack>
                          ) : null}
                        </Table.Td>
                      ) : null}
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Stack>

      <EmitirFactura
        destino={
          emitiendo
            ? { pedidoId: pedido.id, titulo: `Emitir factura · ${pedido.numero}`, tipos }
            : null
        }
        cerrar={() => setEmitiendo(false)}
      />

      <ModalNota destino={nota} cerrar={() => setNota(null)} />

      <Modal
        opened={anulando !== null}
        onClose={cerrarAnulacion}
        title={
          anulando
            ? `${corregir ? 'Corregir' : 'Anular'} ${nombreComprobante(anulando)} ${numeroComprobante(anulando)}`
            : ''
        }
      >
        <Stack gap="md">
          <Text size="sm">
            {corregir
              ? 'Una factura autorizada no se modifica: se anula y se hace otra. '
              : ''}
            Se emite una nota de crédito por el total (
            {pesos(Number(anulando?.importe_total ?? 0))}) y{' '}
            {anulando?.es_pago
              ? 'el cliente vuelve a deber ese importe'
              : 'el stock vuelve'}
            . No se puede deshacer.{' '}
            {corregir
              ? 'Cuando ARCA la autorice, se abre la factura nueva.'
              : 'El pedido se puede volver a facturar.'}
          </Text>
          <Textarea
            label="Motivo"
            withAsterisk
            autosize
            minRows={2}
            value={motivo}
            onChange={(e) => setMotivo(e.currentTarget.value)}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={cerrarAnulacion}>
              Volver
            </Button>
            <Button
              color="estadoRechazado"
              disabled={motivo.trim().length === 0}
              loading={emitirNc.isPending}
              onClick={() =>
                anulando &&
                emitirNc.mutate(
                  { facturaId: anulando.id, motivo: motivo.trim() },
                  {
                    onSuccess: (r) => {
                      setUltimo(r);
                      cerrarAnulacion();
                      if (corregir && r.estado === 'AUTORIZADA') setEmitiendo(true);
                    },
                  },
                )
              }
            >
              Emitir nota de crédito
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Paper>
  );
}
