import { useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  FileInput,
  Group,
  Loader,
  Modal,
  NumberInput,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { IconPaperclip } from '@tabler/icons-react';
import { useIsMutating } from '@tanstack/react-query';
import { Documento } from '@/features/administracion/DocumentoComprobante';
import { FacturaArca } from '@/features/comercial/FacturaArca';
import type { PagoVerificado } from '@/features/comercial/Recibo';
import { mensajeError } from '@/lib/consultas';
import {
  ALMACEN_PAGOS,
  DESTINOS,
  esPagoIgual,
  sugerirCliente,
  useGuardarComprobante,
  useLeerComprobante,
  type ArchivoLeido,
  type ComprobantePago,
  type DestinoPago,
} from '@/lib/consultasComprobantesPago';
import { useClientes, useEmisores } from '@/lib/consultasFacturacion';
import { useVentas } from '@/lib/consultasVentas';
import { fecha as textoFecha, fechaISO, numero } from '@/lib/formato';

const APROBADO = ['CONFIRMADO', 'EN_PRODUCCION', 'CUMPLIDO'];

/**
 * Cargar el comprobante con que pagó un cliente (D-comprobante-pago-1): se lee
 * la foto o el PDF, una persona verifica los datos y recién ahí se hace lo que
 * corresponde a la cuenta donde entró. Nada se emite solo.
 */
export function CargarComprobante({
  previo,
  cerrar,
}: {
  /** Uno ya verificado que quedó sin factura ni recibo. */
  previo: ComprobantePago | null;
  cerrar: () => void;
}) {
  const leer = useLeerComprobante();
  const enCurso = useIsMutating() > 0;
  const [listo, setListo] = useState<{ pedidoId: string; pago: PagoVerificado } | null>(
    null,
  );
  const archivo: ArchivoLeido | undefined = previo
    ? {
        ruta: previo.adjunto_ruta,
        previo,
        leido: null,
        aviso: null,
        clienteAnterior: null,
      }
    : leer.data;
  const yaHecho = archivo?.previo?.tiene_documento ? archivo.previo : null;

  return (
    <Modal
      opened
      onClose={() => {
        if (!enCurso) cerrar();
      }}
      title={listo ? 'Comprobante verificado' : 'Cargar comprobante de pago'}
      size={archivo && !listo && !yaHecho ? 1100 : 'xl'}
      centered
    >
      {listo ? (
        <Stack gap="md">
          <Button
            variant="subtle"
            size="md"
            style={{ alignSelf: 'flex-start' }}
            disabled={enCurso}
            onClick={() => setListo(null)}
          >
            Volver a los datos
          </Button>
          <FacturaArca pedidoId={listo.pedidoId} pago={listo.pago} alTerminar={cerrar} />
        </Stack>
      ) : yaHecho ? (
        <Stack gap="md">
          <Alert color="blue" variant="light" title="Este comprobante ya está cargado">
            Es el pago de {yaHecho.cliente} por $ {numero(Number(yaHecho.importe), 2)} del{' '}
            {textoFecha(yaHecho.fecha)}, con su{' '}
            {yaHecho.cobro_id
              ? 'recibo'
              : `factura ${yaHecho.factura_tipo} ${yaHecho.factura_punto_venta}-${yaHecho.factura_numero}`}
            .
          </Alert>
          <Group justify="flex-end">
            <Button size="md" variant="default" onClick={() => leer.reset()}>
              Cargar otro
            </Button>
          </Group>
        </Stack>
      ) : archivo ? (
        <Verificar
          key={archivo.ruta}
          archivo={archivo}
          alSeguir={(pedidoId, pago) => setListo({ pedidoId, pago })}
        />
      ) : (
        <Stack gap="md">
          <Text size="sm">
            La captura de la transferencia, el PDF o una foto del ticket de depósito. El
            sistema lee los datos y vos los revisás antes de emitir.
          </Text>
          <FileInput
            size="lg"
            label="Comprobante"
            placeholder="Elegí la foto o el PDF"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            leftSection={<IconPaperclip size={20} />}
            disabled={leer.isPending}
            onChange={(f) => {
              if (f) leer.mutate(f);
            }}
          />
          {leer.isPending ? (
            <Group gap="sm" role="status">
              <Loader size="sm" />
              <Text size="sm">Leyendo el comprobante…</Text>
            </Group>
          ) : leer.isError ? (
            <Alert color="red" variant="light">
              {mensajeError(leer.error)}
            </Alert>
          ) : null}
        </Stack>
      )}
    </Modal>
  );
}

function Verificar({
  archivo,
  alSeguir,
}: {
  archivo: ArchivoLeido;
  alSeguir: (pedidoId: string, pago: PagoVerificado) => void;
}) {
  const { leido, previo } = archivo;
  const clientes = useClientes();
  const ventas = useVentas();
  const emisores = useEmisores();
  const guardar = useGuardarComprobante();
  const [destino, setDestino] = useState<DestinoPago | null>(
    previo?.destino ?? leido?.destino ?? null,
  );
  const [clienteElegido, setCliente] = useState<string | null | undefined>(
    previo?.cliente_id,
  );
  const [pedidoElegido, setPedido] = useState<string | null>(previo?.pedido_id ?? null);
  const [importe, setImporte] = useState<number | string>(
    previo?.importe ?? leido?.monto ?? '',
  );
  const [dia, setDia] = useState(previo?.fecha ?? leido?.fecha ?? '');
  const [pagador, setPagador] = useState(previo?.pagador ?? leido?.pagador ?? '');
  const [cuit, setCuit] = useState(previo?.pagador_cuit ?? leido?.pagador_cuit ?? '');
  const [banco, setBanco] = useState(previo?.banco ?? leido?.banco ?? '');
  const [operacion, setOperacion] = useState(previo?.operacion ?? leido?.operacion ?? '');
  const [otroPago, setOtroPago] = useState(false);

  const error = clientes.error ?? ventas.error ?? emisores.error;
  if (error)
    return (
      <Alert color="red" variant="light">
        No se pudieron leer los clientes y pedidos: {mensajeError(error)}
      </Alert>
    );
  if (!clientes.data || !ventas.data || !emisores.data) return <Skeleton h={360} />;

  const sugerido = leido
    ? sugerirCliente(clientes.data, leido, archivo.clienteAnterior)
    : null;
  const clienteId =
    clienteElegido === undefined ? (sugerido?.id ?? null) : clienteElegido;
  const pedidos = ventas.data.filter(
    (v) => clienteId && v.cliente_id === clienteId && APROBADO.includes(v.estado),
  );
  const pedidoId =
    pedidos.find((v) => v.id === pedidoElegido)?.id ??
    (pedidos.find((v) => v.estado_pago !== 'PAGO') ?? pedidos[0])?.id ??
    null;
  const hoy = fechaISO(new Date())!;
  const monto = Number(importe) || 0;
  const digitos = cuit.replace(/\D/g, '');
  const empresa = destino ? DESTINOS[destino] : null;
  const repetido = esPagoIgual(guardar.error);

  const falta = !empresa
    ? 'Elegí en qué cuenta entró.'
    : empresa.cuit && !emisores.data.some((e) => e.cuit_emisor === empresa.cuit)
      ? `${empresa.nombre} no está habilitada para facturar.`
      : !clienteId
        ? 'Elegí de qué cliente es el pago.'
        : !pedidoId
          ? 'El cliente no tiene pedidos aprobados: el pago va contra un pedido.'
          : monto <= 0
            ? 'Poné el importe.'
            : !dia || dia > hoy
              ? 'Revisá la fecha del pago.'
              : digitos && digitos.length !== 11
                ? 'El CUIT de quien pagó lleva 11 números, o dejalo vacío.'
                : repetido && !otroPago
                  ? 'Confirmá que este pago no está cargado.'
                  : null;

  const seguir = () => {
    if (!destino || !pedidoId) return;
    guardar.mutate(
      {
        ruta: archivo.ruta,
        destino,
        pedidoId,
        importe: monto,
        fecha: dia,
        pagador,
        pagadorCuit: digitos,
        banco,
        operacion,
        leido,
        otroPago: repetido && otroPago,
      },
      {
        onSuccess: (comprobanteId) =>
          alSeguir(pedidoId, {
            comprobanteId,
            cuit: DESTINOS[destino].cuit,
            importe: monto,
            fecha: dia,
            detalle: [banco.trim(), operacion.trim() && `op. ${operacion.trim()}`]
              .filter(Boolean)
              .join(' · '),
          }),
      },
    );
  };

  return (
    <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
      <Documento
        ruta={archivo.ruta}
        titulo="Comprobante de pago"
        almacen={ALMACEN_PAGOS}
      />
      <Stack gap="md">
        {archivo.aviso ? (
          <Alert color="yellow" variant="light">
            {archivo.aviso}
          </Alert>
        ) : (
          <Text size="sm" fw={600}>
            Compará cada dato con el comprobante. Lo que esté mal, corregilo acá.
          </Text>
        )}
        <Stack gap={6} role="group" aria-label="En qué cuenta entró">
          <Text size="sm" fw={600}>
            ¿En qué cuenta entró?
          </Text>
          <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
            {(Object.keys(DESTINOS) as DestinoPago[]).map((d) => (
              <Button
                key={d}
                h="auto"
                py="xs"
                px="xs"
                variant={destino === d ? 'filled' : 'default'}
                aria-pressed={destino === d}
                onClick={() => setDestino(d)}
              >
                <Stack gap={0} align="center">
                  <Text fw={700}>{DESTINOS[d].nombre}</Text>
                  <Text size="xs" style={{ whiteSpace: 'normal' }}>
                    {DESTINOS[d].documento}
                  </Text>
                </Stack>
              </Button>
            ))}
          </SimpleGrid>
          {leido?.destinatario ? (
            <Text size="xs" c="dimmed">
              El comprobante dice: {leido.destinatario}
            </Text>
          ) : null}
        </Stack>
        <Select
          size="md"
          label="¿De qué cliente es el pago?"
          description={
            clienteElegido === undefined && sugerido
              ? `Sugerido porque ${sugerido.porque}. Revisalo.`
              : 'Puede haber pagado desde la cuenta de otra persona.'
          }
          placeholder="Buscá el cliente"
          searchable
          limit={50}
          nothingFoundMessage="No está en el padrón"
          data={clientes.data
            .filter((c) => c.activo || c.id === clienteId)
            .map((c) => ({
              value: c.id,
              label: `${c.razon_social} · ${c.numero_documento}`,
            }))}
          value={clienteId}
          onChange={(v) => {
            setCliente(v);
            setPedido(null);
          }}
        />
        {clienteId && pedidos.length > 0 ? (
          <Select
            size="md"
            label="Pedido"
            description="El pago baja la deuda del cliente; el pedido dice por cuál se hace."
            allowDeselect={false}
            searchable
            data={pedidos.map((v) => ({
              value: v.id,
              label: `${v.numero} · ${textoFecha(v.fecha)} · $ ${numero(v.importe_total, 2)}${v.estado_pago === 'PAGO' ? ' · pagado' : ''}`,
            }))}
            value={pedidoId}
            onChange={setPedido}
          />
        ) : null}
        <Group grow align="flex-start">
          <NumberInput
            size="md"
            label="Importe"
            min={0}
            decimalScale={2}
            thousandSeparator="."
            decimalSeparator=","
            prefix="$ "
            hideControls
            allowNegative={false}
            value={importe}
            onChange={setImporte}
          />
          <TextInput
            type="date"
            size="md"
            label="Fecha del pago"
            max={hoy}
            value={dia}
            onChange={(e) => setDia(e.currentTarget.value)}
          />
        </Group>
        <Group grow align="flex-start">
          <TextInput
            size="md"
            label="Quién pagó"
            maxLength={200}
            value={pagador}
            onChange={(e) => setPagador(e.currentTarget.value)}
          />
          <TextInput
            size="md"
            label="CUIT o CUIL de quien pagó"
            maxLength={13}
            value={cuit}
            onChange={(e) => setCuit(e.currentTarget.value)}
          />
        </Group>
        <Group grow align="flex-start">
          <TextInput
            size="md"
            label="Banco o billetera"
            maxLength={200}
            value={banco}
            onChange={(e) => setBanco(e.currentTarget.value)}
          />
          <TextInput
            size="md"
            label="N.º de operación"
            maxLength={100}
            value={operacion}
            onChange={(e) => setOperacion(e.currentTarget.value)}
          />
        </Group>
        {repetido ? (
          <Alert color="yellow" variant="light" title="Puede estar cargado">
            <Stack gap="sm">
              <Text size="sm">
                {guardar.error?.message} Fijate en la cuenta corriente del cliente antes
                de seguir: si es el mismo pago, la deuda bajaría dos veces.
              </Text>
              <Checkbox
                size="md"
                label="Lo revisé: este pago no está cargado"
                checked={otroPago}
                onChange={(e) => setOtroPago(e.currentTarget.checked)}
              />
            </Stack>
          </Alert>
        ) : null}
        <Group justify="space-between" wrap="wrap">
          <Text size="sm" c="dimmed" style={{ flex: 1 }}>
            {falta ?? 'Todavía no se emite nada: en el paso siguiente lo confirmás.'}
          </Text>
          <Button
            size="md"
            loading={guardar.isPending}
            disabled={falta !== null}
            onClick={seguir}
          >
            Los datos están bien, seguir
          </Button>
        </Group>
      </Stack>
    </SimpleGrid>
  );
}
