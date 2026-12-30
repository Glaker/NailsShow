import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert,
  Anchor,
  Button,
  Checkbox,
  Group,
  NumberInput,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconAlertTriangle } from '@tabler/icons-react';
import { mensajeError } from '@/lib/consultas';
import { fecha as textoFecha, fechaHora, fechaISO, numero } from '@/lib/formato';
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
import {
  useEmitirFacturaX,
  usePedidoConsumidorFinal,
  useRenglonesPorFacturar,
} from '@/lib/consultasDespacho';
import { ConteoNegativos } from '@/features/despacho/ConteoNegativos';
import {
  CantidadesPedido,
  elegidas,
  type Cantidades,
} from '@/features/despacho/CantidadesPedido';
import { ElegirDeposito, useDepositoSalida } from '@/features/despacho/OpcionesSalida';
import { AvisoTope } from './Emisores';
import { CambioProductos, confirmadoParaFacturar, faltaCliente } from './CambioProductos';
import { Recibo, type PagoVerificado } from './Recibo';
import { VerFactura } from './VerFactura';
import { useAsociarComprobante } from '@/lib/consultasComprobantesPago';
import { useDatosCambio, useResolverCambio } from '@/lib/consultasCambio';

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
  pago: verificado,
  alTerminar,
}: {
  pedidoId: string;
  /** Viene de un comprobante: la empresa ya está decidida y los datos, puestos. */
  pago?: PagoVerificado | undefined;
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
  const emitirX = useEmitirFacturaX();
  const [mostrador, setMostrador] = useState(false);
  const fijo = usePedidoConsumidorFinal(pedidoId).data;
  const [deposito, setDeposito] = useState<string | null>(null);
  const salida = useDepositoSalida(deposito, pedido?.deposito_origen_id ?? 'C5');
  const resolver = useResolverCambio();
  const asociar = useAsociarComprobante();
  const [tocado, setEmisorElegido] = useState<string | null>(null);
  const [cambios, setCambios] = useState<Cantidades | null>(null);
  const [importe, setImporte] = useState<number | string>(verificado?.importe ?? '');
  const [fechaElegida, setFechaElegida] = useState<string | null>(null);

  // Con uno solo no se pregunta. Sugerencia, no decisión: se puede cambiar (D-37).
  const vigentes = emisores.data ?? [];
  const emisorElegido = verificado
    ? verificado.cuit === null
      ? RECIBO
      : (vigentes.find((e) => e.cuit_emisor === verificado.cuit)?.id ?? null)
    : tocado;
  const sugerido = emisorSugerido(cobros.data ?? [], vigentes);
  const emisor =
    vigentes.length === 1
      ? vigentes[0]
      : vigentes.find((e) => e.id === (emisorElegido ?? sugerido?.emisor.id));
  const cambio = useDatosCambio(deVenta ? pedidoId : null, emisor?.id);

  const error = [
    consultaPedido,
    renglones,
    porFacturar,
    facturas,
    clientes,
    emisores,
    cambio,
  ]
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
  const x = emitirX.data;
  if (r?.estado === 'AUTORIZADA')
    return (
      <Stack gap="md">
        {x ? (
          <Alert color="estadoAprobado" variant="light">
            Factura X {x.numero}: el stock ya bajó.
          </Alert>
        ) : null}
        <VerFactura emitida={r} alTerminar={alTerminar} />
        {x?.negativos.length || x?.sin_catalogo ? (
          <ConteoNegativos resultado={x} alTerminar={alTerminar} />
        ) : null}
      </Stack>
    );

  const lista = facturas.data;
  const vale = (f: (typeof lista)[number]) =>
    f.comprobante === 'FACTURA' &&
    f.estado === 'AUTORIZADA' &&
    !lista.some(
      (n) =>
        n.factura_asociada_id === f.id &&
        n.estado === 'AUTORIZADA' &&
        // Una nota por una parte no la anula.
        n.concepto === 'ANULACION',
    );
  // Las que van por importe son una por pago: no frenan a otra.
  const yaPagadas = lista.filter((f) => vale(f) && f.por_importe);
  const autorizada = lista.find((f) => vale(f) && !f.por_importe);
  const enCurso = lista.some(
    (f) => f.comprobante === 'FACTURA' && f.estado === 'PENDIENTE',
  );
  const athene = vigentes.find((e) => e.cuit_emisor === CUIT_ATHENE);
  if (!verificado && autorizada && !enCurso && !(deVenta && athene))
    return (
      <Stack gap="md">
        <Alert color="blue" variant="light">
          El pedido ya tiene la {nombreComprobante(autorizada)}{' '}
          {numeroComprobante(autorizada)}. Para hacer otra, primero anulala con nota de
          crédito desde el pedido.
        </Alert>
        {deVenta ? <Recibo pedido={pedido} alTerminar={alTerminar} /> : null}
      </Stack>
    );

  const pendiente = lista.find(
    (f) => f.comprobante === 'FACTURA' && f.estado === 'PENDIENTE',
  );
  const cliente = clientes.data.find((c) => c.id === pedido.cliente_id);
  // Con la de productos ya hecha, otro pago va por importe o con recibo.
  const elegibles = autorizada ? vigentes.filter((e) => e === athene) : vigentes;
  // Athene no lleva productos: solo el concepto y lo que pagó el cliente.
  const esAthene = deVenta && !pendiente && emisor?.cuit_emisor === CUIT_ATHENE;
  const pago = Number(importe) || 0;
  const datos = pendiente || esAthene ? undefined : cambio.data;
  const esperaCliente = datos ? faltaCliente(datos) : false;
  const confirmado = datos ? confirmadoParaFacturar(datos) : undefined;

  // Con la X ya hecha, la A o B lleva lo que salió y no lo que falta del pedido.
  const lineas = confirmado?.desde_x
    ? confirmado.renglones.map((r) => ({
        ...r,
        pedido: r.cantidad,
        facturado: r.cantidad,
        precio_iva: r.subtotal / r.cantidad,
      }))
    : (porFacturar.data ?? []);
  const delPedido = lineas.reduce((t, x) => t + x.pedido * x.precio_iva, 0);
  // Las demás empresas facturan los productos, salvo que el pago no sea justo por
  // el pedido entero: ahí va por lo que pagó (D-nailshow-importe-1).
  const porImporte =
    esAthene ||
    (deVenta &&
      !pendiente &&
      !!emisor &&
      (yaPagadas.some((f) => f.cuit_emisor === emisor.cuit_emisor) ||
        (!!verificado &&
          (!!autorizada || Math.abs(verificado.importe - delPedido) >= 0.01))));
  const cantidades =
    cambios ?? Object.fromEntries(lineas.map((x) => [x.producto_id, x.pedido]));
  // Al cambiar los productos con el cliente, lo escrito para los de antes no cuenta.
  const van = Object.fromEntries(
    Object.entries(elegidas(cantidades)).filter(([id]) =>
      lineas.some((x) => x.producto_id === id),
    ),
  );
  const dia = new Date();
  const hoy = fechaISO(dia)!;
  dia.setDate(dia.getDate() - DIAS_ATRAS);
  const desde = fechaISO(dia)!;
  // La del pago, si ARCA todavía la acepta.
  const delPago = verificado && verificado.fecha >= desde ? verificado.fecha : null;
  const fecha = fechaElegida ?? delPago ?? hoy;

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
    if (porImporte && pago <= 0) faltas.push('poné cuánto pagó el cliente');
    if (deVenta && emisor && !esAthene && !datos) faltas.push('leyendo los productos');
    if (esperaCliente) faltas.push('falta que el cliente confirme los productos');
    else if (deVenta && !porImporte && Object.keys(van).length === 0)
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

  // Lo que falta salir del pedido: «Consumidor final» lo baja con la X.
  const sinSalir = Object.fromEntries(
    (porFacturar.data ?? [])
      .filter((q) => q.pedido > q.facturado)
      .map((q) => [q.producto_id, q.pedido - q.facturado]),
  );
  const final = fijo === true || (esAthene && mostrador);
  const conStock = esAthene && mostrador && !x;
  const enviar = async () => {
    // La X primero: si el stock no se puede mover, no sale una factura real.
    if (conStock)
      try {
        await emitirX.mutateAsync({
          pedidoId,
          cantidades: sinSalir,
          depositoId: salida.id,
          consumidorFinal: true,
        });
      } catch {
        return;
      }
    emitir.mutate({
      pedidoId,
      // La pendiente ya tiene su emisor y sus cantidades.
      emisorId: pendiente ? null : (emisor?.id ?? null),
      ...(porImporte
        ? {
            importe: pago,
            ...(repetido && { otroPago: true }),
            ...(final && { consumidorFinal: true }),
          }
        : deVenta && !pendiente && { cantidades: van }),
      ...(!pendiente && { fecha }),
      ...(deVenta && !pendiente && { depositoId: salida.id }),
      // La que quedó en curso puede ser de otro pago: por otro importe no se anota.
      ...(verificado &&
        (!pendiente || Number(pendiente.importe_total) === verificado.importe) && {
          comprobanteId: verificado.comprobanteId,
        }),
    });
  };
  const pagado =
    yaPagadas.reduce((t, f) => t + Number(f.importe_total), 0) +
    Number(autorizada?.importe_total ?? 0);
  const repetido = porImporte && yaPagadas.some((f) => Number(f.importe_total) === pago);
  const total = porImporte
    ? pago
    : deVenta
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
          {repetido ? (
            <b> Ya hay una factura por ese mismo importe: seguí solo si es otro pago.</b>
          ) : null}
          {conStock ? ' También baja el stock de lo que falta entregar.' : ''}
          {real ? ' Es real: después solo se corrige con nota de crédito.' : ''}
        </Text>
      ),
      labels: { confirm: 'Sí, emitir', cancel: 'Volver' },
      confirmProps: { color: 'azul' },
      onConfirm: () => void enviar(),
    });

  const pestanias = [
    ...(pendiente
      ? [{ id: '', nombre: 'Factura en curso' }]
      : elegibles.map((e) => ({
          id: e.id,
          nombre: e.razon_social ?? formatearCuit(e.cuit_emisor),
        }))),
    ...(deVenta ? [{ id: RECIBO, nombre: 'Recibo' }] : []),
  ];
  const conRecibo = emisorElegido === RECIBO;
  const elegida = conRecibo ? RECIBO : pendiente ? '' : emisor?.id;
  const elegir =
    pestanias.length > 1 && !verificado ? (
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
        <Recibo pedido={pedido} pago={verificado} alTerminar={alTerminar} />
      </Stack>
    );
  // Con comprobante: ¿la factura de ese pago ya estaba hecha?
  const hechas = verificado
    ? lista.filter(
        (f) =>
          vale(f) &&
          f.cuit_emisor === verificado.cuit &&
          (!f.por_importe || Number(f.importe_total) === verificado.importe),
      )
    : [];
  const yaHecha =
    verificado && hechas.length > 0 ? (
      <Alert
        color="yellow"
        variant="light"
        title="¿La factura de este pago ya está hecha?"
      >
        <Stack gap="sm">
          {hechas.map((f) => (
            <Group key={f.id} justify="space-between" wrap="wrap">
              <Text size="sm">
                {nombreComprobante(f)} {numeroComprobante(f)} · {textoFecha(f.fecha)} · ${' '}
                {numero(Number(f.importe_total), 2)}
              </Text>
              <Button
                size="md"
                variant="light"
                loading={asociar.isPending}
                onClick={() =>
                  asociar.mutate(
                    { id: verificado.comprobanteId, facturaId: f.id },
                    { onSuccess: alTerminar },
                  )
                }
              >
                Sí, es de este pago
              </Button>
            </Group>
          ))}
        </Stack>
      </Alert>
    ) : null;
  if (autorizada && !pendiente && !porImporte)
    return (
      <Stack gap="md">
        <Alert color="blue" variant="light">
          El pedido ya tiene la {nombreComprobante(autorizada)}{' '}
          {numeroComprobante(autorizada)}. Si el cliente hizo otro pago, elegí cómo
          cargarlo.
        </Alert>
        {elegir}
      </Stack>
    );

  return (
    <Stack gap="md">
      {elegir}
      {yaHecha}
      {verificado && !pendiente && !delPago ? (
        <Text size="sm" c="estadoEnAnalisis">
          Pagó el {textoFecha(verificado.fecha)}. ARCA acepta hasta {DIAS_ATRAS} días
          atrás: la factura va con la fecha de abajo.
        </Text>
      ) : null}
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
          {deVenta ? (
            <ElegirDeposito
              salida={salida}
              alElegir={setDeposito}
              // Con la X ya hecha, es el de la X.
              deshabilitado={emitir.isPending || emitirX.isPending || Boolean(x)}
              detalle={
                conStock
                  ? 'De acá baja el stock, y sale en la factura.'
                  : 'Sale en la factura. El stock lo baja la X.'
              }
            />
          ) : null}
          {porImporte && !esperaCliente ? (
            <>
              <NumberInput
                size="lg"
                label="¿Cuánto pagó el cliente?"
                description="Con IVA. Es el total de la factura."
                withAsterisk
                min={0}
                decimalScale={2}
                thousandSeparator="."
                decimalSeparator=","
                prefix="$ "
                hideControls
                allowNegative={false}
                disabled={emitir.isPending || Boolean(verificado)}
                value={importe}
                onChange={setImporte}
              />
              {x ? (
                <Alert color="estadoEnAnalisis" variant="light">
                  El stock ya bajó con la X {x.numero}. Falta solo la factura.
                </Alert>
              ) : esAthene && fijo !== false && Object.keys(sinSalir).length > 0 ? (
                <Checkbox
                  size="md"
                  label="Consumidor final (descuenta stock)"
                  description="Además de la factura, sale todo lo que falta entregar del pedido. Si va una parte, hacé la X aparte."
                  checked={mostrador}
                  disabled={emitir.isPending || emitirX.isPending}
                  onChange={(e) => setMostrador(e.currentTarget.checked)}
                />
              ) : null}
              <Text size="sm">
                Pedido: <b>$ {numero(delPedido, 2)}</b>
                {pagado > 0 ? (
                  <>
                    {' '}
                    · ya facturado: <b>$ {numero(pagado, 2)}</b>
                  </>
                ) : null}
              </Text>
              {pago + pagado > delPedido + 0.01 ? (
                <Text size="sm" c="estadoEnAnalisis">
                  Es más que el total del pedido. Si el pago cubre otra deuda, seguí; si
                  no, revisá el importe.
                </Text>
              ) : null}
              <Text size="sm" c="dimmed">
                La factura lleva un solo concepto,{' '}
                {esAthene
                  ? 'PRODUCTOS DE BELLEZA PARA UÑAS'
                  : `PAGO A CUENTA DE MERCADERÍA, PEDIDO ${pedido.numero}`}
                , sin productos.{' '}
                {final
                  ? `Es a consumidor final: no toca la cuenta del cliente${conStock ? ', y baja el stock con la X' : ''}.`
                  : 'Al autorizarla ARCA, baja la deuda del cliente por ese importe y no mueve stock.'}{' '}
                Por el mismo pago no cargues además un recibo.
              </Text>
            </>
          ) : deVenta && emisor && datos && esperaCliente ? (
            <CambioProductos
              datos={datos}
              pedidoId={pedidoId}
              emisorId={emisor.id}
              empresa={emisor.razon_social ?? formatearCuit(emisor.cuit_emisor)}
            />
          ) : deVenta ? (
            <>
              {confirmado ? (
                <Alert
                  color="estadoAprobado"
                  variant="light"
                  title="Confirmado por el cliente"
                >
                  <Group justify="space-between" wrap="wrap">
                    <Text size="sm">
                      Lo registró {confirmado.resuelto_por} el{' '}
                      {fechaHora(confirmado.resuelto_en)}. Es lo que se factura y se
                      entrega; el pedido queda como lo pidió.
                    </Text>
                    {datos?.entregado.length === 0 ? (
                      <Button
                        size="sm"
                        variant="subtle"
                        loading={resolver.isPending}
                        onClick={() =>
                          resolver.mutate({ id: confirmado.id, confirma: false })
                        }
                      >
                        Volver a lo pedido
                      </Button>
                    ) : null}
                  </Group>
                </Alert>
              ) : null}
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

      {verificado &&
      !pendiente &&
      total > 0 &&
      Math.abs(total - verificado.importe) >= 0.01 ? (
        <Alert color="yellow" variant="light" icon={<IconAlertTriangle size={18} />}>
          El comprobante es por <b>$ {numero(verificado.importe, 2)}</b> y la factura va
          por <b>$ {numero(total, 2)}</b>. La deuda baja por lo que dice la factura.
        </Alert>
      ) : null}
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
          loading={emitir.isPending || emitirX.isPending}
          disabled={faltas.length > 0}
          onClick={() => (pendiente ? void enviar() : confirmar())}
        >
          {pendiente ? 'Reintentar' : `Emitir factura${clase ? ` ${clase}` : ''}`}
        </Button>
      </Group>
    </Stack>
  );
}
