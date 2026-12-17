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
  emisorSugerido,
  formatearCuit,
  nombreComprobante,
  numeroComprobante,
  totalesConIva,
  useClientes,
  useCobrosDePedido,
  useEmisores,
  useEmitirFactura,
  useEmitirNotaCredito,
  useFacturadoEmisores,
  useFacturasDePedido,
  type EstadoFactura,
  type Factura,
  type ResultadoEmision,
} from '@/lib/consultasFacturacion';
import { AvisoTope } from './Emisores';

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
                Vas a facturar este pedido a <b>{elegido.razon_social}</b> (Factura{' '}
                {claseFactura(elegido.condicion_iva)}). Una vez asignado no se puede
                cambiar.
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
 * las notas de crédito que las anulan) y los botones para emitir y anular. La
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
  const clientes = useClientes();
  const emisores = useEmisores();
  const cobros = useCobrosDePedido(pedido.id);
  const facturado = useFacturadoEmisores();
  const emitir = useEmitirFactura();
  const emitirNc = useEmitirNotaCredito();
  const puedeFacturar = useTieneRol(...ROLES_FACTURAN);
  const [ultimo, setUltimo] = useState<ResultadoEmision | null>(null);
  const [emisorElegido, setEmisorElegido] = useState<string | null>(null);
  const [anulando, setAnulando] = useState<Factura | null>(null);
  const [motivo, setMotivo] = useState('');

  const lista = facturas.data ?? [];
  const ncDe = (f: Factura, estado: EstadoFactura) =>
    lista.find((n) => n.factura_asociada_id === f.id && n.estado === estado);
  // La que vale: autorizada y sin nota de crédito autorizada que la anule.
  const autorizada = lista.find(
    (f) =>
      f.comprobante === 'FACTURA' && f.estado === 'AUTORIZADA' && !ncDe(f, 'AUTORIZADA'),
  );
  const pendiente = lista.find(
    (f) => f.comprobante === 'FACTURA' && f.estado === 'PENDIENTE',
  );
  const cliente = (clientes.data ?? []).find((c) => c.id === pedido.cliente_id);
  const vigentes = emisores.data ?? [];
  // Con uno solo no se pregunta; la pendiente ya tiene el suyo.
  // Sugerencia, no decisión: se puede cambiar y se dice por qué (D-37).
  const sugerido = emisorSugerido(cobros.data ?? [], vigentes);
  const emisor =
    vigentes.length === 1
      ? vigentes[0]
      : vigentes.find((e) => e.id === (emisorElegido ?? sugerido?.emisor.id));

  const faltas: string[] = [];
  if (pedido.estado === 'BORRADOR') faltas.push('el pedido está en borrador');
  if (pedido.estado === 'CANCELADO') faltas.push('el pedido está cancelado');
  if (!pedido.cliente_id) faltas.push('falta el cliente del padrón');
  if (renglones.length === 0) faltas.push('no tiene productos');
  if (renglones.some((r) => r.precio_unitario === null))
    faltas.push('hay productos sin precio');
  if (!pendiente && vigentes.length > 1 && !emisor)
    faltas.push('elegí a nombre de quién');

  // Lo que la factura impresa muestra y acá falta: se avisa, no se frena.
  const sinImprimir = [
    !cliente?.domicilio && 'el domicilio del cliente',
    !pedido.forma_pago && 'la condición de venta (forma de pago del pedido)',
  ].filter(Boolean);

  function confirmarEmision() {
    const clase = cliente
      ? claseFactura(cliente.condicion_iva, emisor?.condicion_iva)
      : '?';
    modals.openConfirmModal({
      title: `Emitir Factura ${clase}`,
      children: (
        <Stack gap="xs">
          <Text size="sm">
            A <b>{cliente?.razon_social}</b> por el pedido {pedido.numero}
            {emisor?.razon_social ? (
              <>
                , a nombre de <b>{emisor.razon_social}</b>
              </>
            ) : null}
            . Se pide el CAE a ARCA: una factura autorizada no se modifica ni se borra; se
            corrige con nota de crédito.
          </Text>
          {sinImprimir.length > 0 ? (
            <Text size="sm" c="estadoEnAnalisis">
              La factura impresa va a salir sin {sinImprimir.join(' ni ')}: después no se
              puede completar.
            </Text>
          ) : null}
        </Stack>
      ),
      labels: { confirm: 'Emitir', cancel: 'Volver' },
      confirmProps: { color: 'azul' },
      onConfirm: () =>
        emitir.mutate(
          { pedidoId: pedido.id, emisorId: pendiente ? null : (emisor?.id ?? null) },
          { onSuccess: setUltimo },
        ),
    });
  }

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
          {puedeFacturar && !autorizada ? (
            <Group gap="sm" wrap="wrap">
              {!pendiente && vigentes.length > 1 ? (
                <Select
                  aria-label="A nombre de"
                  placeholder="A nombre de…"
                  size="md"
                  w={260}
                  data={vigentes.map((e) => ({
                    value: e.id,
                    label: `${e.razon_social ?? formatearCuit(e.cuit_emisor)} · ${TEXTO_CONDICION[e.condicion_iva]}`,
                  }))}
                  value={emisor?.id ?? null}
                  onChange={setEmisorElegido}
                />
              ) : null}
              <Button
                size="md"
                leftSection={<IconReceipt size={18} />}
                disabled={faltas.length > 0}
                loading={emitir.isPending}
                onClick={confirmarEmision}
              >
                {pendiente ? 'Reintentar emisión' : 'Emitir factura'}
              </Button>
            </Group>
          ) : null}
        </Group>

        {!autorizada && faltas.length > 0 && puedeFacturar ? (
          <Text size="sm" c="dimmed">
            Para facturar: {faltas.join(', ')}.
          </Text>
        ) : null}

        {puedeFacturar && !autorizada && !pendiente && vigentes.length > 1 ? (
          <Stack gap="xs">
            {sugerido && emisor && sugerido.emisor.id !== emisor.id ? (
              <Alert
                color="yellow"
                variant="light"
                radius="md"
                icon={<IconAlertTriangle size={18} />}
              >
                El cliente pagó a {sugerido.cuenta}, que corresponde a{' '}
                {sugerido.emisor.razon_social}. Estás por facturar a nombre de{' '}
                {emisor.razon_social}.
              </Alert>
            ) : sugerido ? (
              <Text size="sm" c="dimmed">
                Pagó a {sugerido.cuenta} → {sugerido.emisor.razon_social}.
              </Text>
            ) : pedido.forma_pago ? (
              <Text size="sm" c="dimmed">
                Forma de pago del pedido: {pedido.forma_pago}.
              </Text>
            ) : null}
            <AvisoTope
              facturado={(facturado.data ?? []).find((f) => f.emisor_id === emisor?.id)}
            />
          </Stack>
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
            Todavía no se emitió factura para este pedido.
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
                  const anulable =
                    f.comprobante === 'FACTURA' &&
                    f.estado === 'AUTORIZADA' &&
                    !ncDe(f, 'AUTORIZADA');
                  const ncPendiente = anulable ? ncDe(f, 'PENDIENTE') : undefined;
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
                          {f.comprobante === 'FACTURA' && ncDe(f, 'AUTORIZADA') ? (
                            <Badge color="gray" variant="light" radius="sm">
                              Anulada
                            </Badge>
                          ) : null}
                        </Group>
                        {f.motivo ? (
                          <Text size="xs" c="dimmed">
                            {f.motivo}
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
                          {anulable ? (
                            <Button
                              size="sm"
                              variant="light"
                              color="estadoRechazado"
                              loading={emitirNc.isPending}
                              onClick={() =>
                                ncPendiente
                                  ? emitirNc.mutate(
                                      {
                                        facturaId: f.id,
                                        motivo: ncPendiente.motivo ?? '',
                                      },
                                      { onSuccess: setUltimo },
                                    )
                                  : setAnulando(f)
                              }
                            >
                              {ncPendiente
                                ? 'Reintentar nota de crédito'
                                : 'Anular con nota de crédito'}
                            </Button>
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

      <Modal
        opened={anulando !== null}
        onClose={cerrarAnulacion}
        title={
          anulando
            ? `Anular ${nombreComprobante(anulando)} ${numeroComprobante(anulando)}`
            : ''
        }
      >
        <Stack gap="md">
          <Text size="sm">
            Se emite una nota de crédito por el total (
            {pesos(Number(anulando?.importe_total ?? 0))}) que anula la factura entera.
            Después, el pedido se puede volver a facturar. La nota de crédito autorizada
            tampoco se modifica ni se borra.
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
