import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert,
  Anchor,
  Button,
  Group,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconAlertTriangle, IconPrinter } from '@tabler/icons-react';
import { mensajeError } from '@/lib/consultas';
import { fecha as textoFecha, fechaISO, numero } from '@/lib/formato';
import { usePedido, useRenglonesPedido } from '@/lib/consultasComercial';
import {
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
  useFacturadoEmisores,
  useFacturasDePedido,
} from '@/lib/consultasFacturacion';
import { useRenglonesPorFacturar } from '@/lib/consultasDespacho';
import {
  CantidadesPedido,
  elegidas,
  type Cantidades,
} from '@/features/despacho/CantidadesPedido';
import { AvisoTope } from './Emisores';
import { Recibo } from './Recibo';

/** Athene factura por concepto. Lo decide la base; acá solo se avisa (D-factura-concepto-1). */
const CUIT_ATHENE = '30717978575';
/** Lo que acepta ARCA para productos; la base valida lo mismo. */
const DIAS_ATRAS = 5;

const RECIBO = 'RECIBO';

/**
 * El cliente pagó (D-deuda-por-x-1): Factura A o B a nombre de una empresa, o un
 * recibo. De la factura (C si el emisor es monotributista) se elige a nombre de
 * quién y qué cantidades, y se muestra lo que contestó ARCA, también cuando
 * rechaza. La emite la Edge Function; la letra la decide la base (RN-57).
 */
export function FacturaArca({
  pedidoId,
  alTerminar,
}: {
  pedidoId: string;
  alTerminar: () => void;
}) {
  const consultaPedido = usePedido(pedidoId);
  const pedido = consultaPedido.data;
  const deVenta = pedido?.es_venta === true;
  const renglones = useRenglonesPedido(pedidoId);
  const porFacturar = useRenglonesPorFacturar(deVenta ? pedidoId : null);
  const facturas = useFacturasDePedido(pedidoId);
  const clientes = useClientes();
  const emisores = useEmisores();
  const cobros = useCobrosDePedido(pedidoId);
  const facturado = useFacturadoEmisores();
  const emitir = useEmitirFactura();
  const [emisorElegido, setEmisorElegido] = useState<string | null>(null);
  const [cambios, setCambios] = useState<Cantidades | null>(null);
  const [fechaElegida, setFechaElegida] = useState<string | null>(null);

  const error = [consultaPedido, renglones, porFacturar, facturas, clientes, emisores]
    .map((c) => c.error)
    .find(Boolean);
  if (error)
    return (
      <Alert color="red" variant="light">
        No se pudo leer el pedido: {mensajeError(error)}
      </Alert>
    );
  if (
    !pedido ||
    !renglones.data ||
    !facturas.data ||
    !clientes.data ||
    !emisores.data ||
    (deVenta && !porFacturar.data)
  )
    return <Skeleton h={240} />;

  const r = emitir.data;
  if (r?.estado === 'AUTORIZADA')
    return (
      <Stack gap="md">
        <Alert
          color="estadoAprobado"
          variant="light"
          title={`Factura ${r.tipo} autorizada`}
        >
          CAE {r.cae}.
        </Alert>
        <Group justify="flex-end">
          <Button
            component={Link}
            to={`/facturas/${r.factura_id}/imprimir`}
            size="md"
            variant="light"
            leftSection={<IconPrinter size={18} />}
          >
            Ver / imprimir
          </Button>
          <Button size="md" onClick={alTerminar}>
            Listo
          </Button>
        </Group>
      </Stack>
    );

  const lista = facturas.data;
  const autorizada = lista.find(
    (f) =>
      f.comprobante === 'FACTURA' &&
      f.estado === 'AUTORIZADA' &&
      !lista.some((n) => n.factura_asociada_id === f.id && n.estado === 'AUTORIZADA'),
  );
  if (autorizada)
    return (
      <Stack gap="md">
        <Alert color="blue" variant="light">
          El pedido ya tiene la {nombreComprobante(autorizada)}{' '}
          {numeroComprobante(autorizada)}. Para hacer otra, primero anulala con nota de
          crédito desde el pedido.
          {deVenta ? ' Si el cliente hizo otro pago, cargá un recibo.' : ''}
        </Alert>
        {deVenta ? <Recibo pedido={pedido} alTerminar={alTerminar} /> : null}
      </Stack>
    );

  const pendiente = lista.find(
    (f) => f.comprobante === 'FACTURA' && f.estado === 'PENDIENTE',
  );
  const cliente = clientes.data.find((c) => c.id === pedido.cliente_id);
  const vigentes = emisores.data;
  // Con uno solo no se pregunta. Sugerencia, no decisión: se puede cambiar (D-37).
  const sugerido = emisorSugerido(cobros.data ?? [], vigentes);
  const emisor =
    vigentes.length === 1
      ? vigentes[0]
      : vigentes.find((e) => e.id === (emisorElegido ?? sugerido?.emisor.id));

  const lineas = porFacturar.data ?? [];
  const cantidades =
    cambios ?? Object.fromEntries(lineas.map((x) => [x.producto_id, x.pedido]));
  const van = elegidas(cantidades);
  const dia = new Date();
  const hoy = fechaISO(dia)!;
  dia.setDate(dia.getDate() - DIAS_ATRAS);
  const desde = fechaISO(dia)!;
  const fecha = fechaElegida ?? hoy;

  const faltas: string[] = [];
  if (!pendiente) {
    if (pedido.estado === 'BORRADOR') faltas.push('el pedido está en borrador');
    if (pedido.estado === 'CANCELADO') faltas.push('el pedido está cancelado');
    if (['ESPERANDO_FECHA', 'FECHA_PROPUESTA'].includes(pedido.estado))
      faltas.push('el pedido no está aprobado');
    if (!pedido.cliente_id) faltas.push('falta el cliente del padrón');
    if (renglones.data.length === 0) faltas.push('no tiene productos');
    if (renglones.data.some((x) => x.precio_unitario === null))
      faltas.push('hay productos sin precio');
    if (!emisor) faltas.push('elegí a nombre de quién');
    if (deVenta && Object.keys(van).length === 0)
      faltas.push('poné la cantidad de al menos un producto');
    if (fecha < desde || fecha > hoy)
      faltas.push(`la fecha va del ${textoFecha(desde)} a hoy`);
  }

  // Lo que la factura impresa muestra y acá falta: se avisa, no se frena.
  const sinImprimir = [
    !cliente?.domicilio && 'el domicilio del cliente',
    !pedido.forma_pago && 'la condición de venta (forma de pago del pedido)',
  ].filter(Boolean);
  const real = (pendiente ?? emisor)?.ambiente === 'PRODUCCION';
  const clase =
    pendiente?.tipo ??
    (cliente ? claseFactura(cliente.condicion_iva, emisor?.condicion_iva) : null);

  const enviar = () =>
    emitir.mutate({
      pedidoId,
      // La pendiente ya tiene su emisor y sus cantidades.
      emisorId: pendiente ? null : (emisor?.id ?? null),
      ...(deVenta && !pendiente && { cantidades: van }),
      ...(!pendiente && { fecha }),
    });
  const total = deVenta
    ? lineas.reduce((t, x) => t + (van[x.producto_id] ?? 0) * x.precio_iva, 0)
    : (({ neto, iva }) => neto + iva)(totalesConIva(renglones.data));
  // Última pregunta: autorizada por ARCA ya no se borra.
  const confirmar = () =>
    modals.openConfirmModal({
      title: real ? '¿Mandar esta factura a ARCA?' : '¿Emitir la factura de prueba?',
      children: (
        <Text size="sm">
          Factura {clase} a <b>{cliente?.razon_social}</b> por <b>$ {numero(total, 2)}</b>
          , a nombre de{' '}
          <b>{emisor?.razon_social ?? formatearCuit(emisor?.cuit_emisor ?? '')}</b>, con
          fecha {textoFecha(fecha)}.
          {real ? ' Es real: después solo se corrige con nota de crédito.' : ''}
        </Text>
      ),
      labels: { confirm: 'Sí, emitir', cancel: 'Volver' },
      confirmProps: { color: 'azul' },
      onConfirm: enviar,
    });

  const pestanias = [
    ...(pendiente
      ? [{ id: '', nombre: 'Factura en curso' }]
      : vigentes.map((e) => ({
          id: e.id,
          nombre: e.razon_social ?? formatearCuit(e.cuit_emisor),
        }))),
    ...(deVenta ? [{ id: RECIBO, nombre: 'Recibo' }] : []),
  ];
  const conRecibo = emisorElegido === RECIBO;
  const elegida = conRecibo ? RECIBO : pendiente ? '' : emisor?.id;
  const elegir =
    pestanias.length > 1 ? (
      <Stack gap={6} role="group" aria-label="A nombre de">
        <Text size="sm" fw={600}>
          A nombre de
        </Text>
        <SimpleGrid cols={{ base: 1, xs: pestanias.length }} spacing="xs">
          {pestanias.map((p) => (
            <Button
              key={p.id}
              size="md"
              variant={elegida === p.id ? 'filled' : 'default'}
              aria-pressed={elegida === p.id}
              disabled={emitir.isPending}
              onClick={() => setEmisorElegido(p.id || null)}
            >
              {p.nombre}
            </Button>
          ))}
        </SimpleGrid>
      </Stack>
    ) : null;
  if (conRecibo)
    return (
      <Stack gap="md">
        {elegir}
        <Recibo pedido={pedido} alTerminar={alTerminar} />
      </Stack>
    );

  return (
    <Stack gap="md">
      {elegir}
      {pendiente ? (
        <Alert color="estadoEnAnalisis" variant="light" title="Hay una factura en curso">
          No se supo qué contestó ARCA. «Reintentar» consulta si salió, y si no, la emite:
          no se duplica.
        </Alert>
      ) : (
        <>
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
          {deVenta && (cobros.data ?? []).length > 0 ? (
            <Text size="sm" c="estadoEnAnalisis">
              Este cliente ya tiene un cobro cargado. Si la factura es por ese mismo pago,
              la deuda va a bajar dos veces: anulá antes el cobro en su cuenta.
            </Text>
          ) : null}
          <AvisoTope
            facturado={(facturado.data ?? []).find((f) => f.emisor_id === emisor?.id)}
          />
          <TextInput
            type="date"
            label="Fecha de la factura"
            size="md"
            min={desde}
            max={hoy}
            value={fecha}
            onChange={(e) => setFechaElegida(e.currentTarget.value)}
          />
          {emisor?.cuit_emisor === CUIT_ATHENE ? (
            <Alert color="blue" variant="light" radius="md">
              En la factura va un solo concepto: PRODUCTOS DE BELLEZA PARA UÑAS. Los
              productos de abajo definen el importe.
            </Alert>
          ) : null}
          {deVenta ? (
            <>
              <CantidadesPedido
                renglones={lineas}
                cantidades={cantidades}
                tope={(x) => x.pedido}
                alCambiar={setCambios}
              />
              <Text size="sm" c="dimmed">
                Al autorizarla ARCA, baja la deuda del cliente por el total. No mueve
                stock: eso lo hace la factura X. Por el mismo pago no cargues además un
                recibo.
              </Text>
            </>
          ) : (
            <Text ta="right" size="xl" fw={700}>
              Total con IVA: $ {numero(total, 2)}
            </Text>
          )}
          {cliente && sinImprimir.length > 0 ? (
            <Text size="sm" c="estadoEnAnalisis">
              La factura impresa va a salir sin {sinImprimir.join(' ni ')}: después no se
              puede completar.
            </Text>
          ) : null}
        </>
      )}

      {r ? (
        <Alert
          color={r.estado === 'RECHAZADA' ? 'estadoRechazado' : 'estadoEnAnalisis'}
          variant="light"
          radius="md"
          icon={<IconAlertTriangle size={18} />}
          title={
            r.estado === 'RECHAZADA'
              ? 'ARCA rechazó el comprobante'
              : 'No se supo qué contestó ARCA'
          }
        >
          {r.motivo}
        </Alert>
      ) : null}

      <Text size="sm" fw={600}>
        {real
          ? 'Es una factura real: se informa a ARCA. Una vez autorizada, se corrige con nota de crédito.'
          : 'Es una prueba: no tiene validez fiscal.'}
      </Text>
      <Group justify="space-between" wrap="wrap">
        <Text size="sm" c="dimmed">
          {faltas.length > 0 ? (
            <>
              Para facturar: {faltas.join(', ')}.{' '}
              {pedido.cliente_id ? null : (
                <Anchor component={Link} to={`/pedidos/${pedidoId}`} size="sm">
                  Asignarlo en el pedido
                </Anchor>
              )}
            </>
          ) : cliente ? (
            <>
              A <b>{cliente.razon_social}</b>
              {emisor && !pendiente ? (
                <>
                  , a nombre de{' '}
                  <b>{emisor.razon_social ?? formatearCuit(emisor.cuit_emisor)}</b>
                </>
              ) : null}
            </>
          ) : null}
        </Text>
        <Button
          size="md"
          loading={emitir.isPending}
          disabled={faltas.length > 0}
          onClick={() => (pendiente ? enviar() : confirmar())}
        >
          {pendiente ? 'Reintentar' : `Emitir factura${clase ? ` ${clase}` : ''}`}
        </Button>
      </Group>
    </Stack>
  );
}
