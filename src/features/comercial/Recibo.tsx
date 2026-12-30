import { useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  NumberInput,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { fechaISO, fecha as textoFecha } from '@/lib/formato';
import { mensajeError } from '@/lib/consultas';
import type { PedidoRow } from '@/lib/consultasComercial';
import {
  pesos,
  saldoTexto,
  useArranqueCuenta,
  useRegistrarRecibo,
  useSaldosClientes,
} from '@/lib/consultasAdministracion';

/** Un pago con comprobante, ya verificado por una persona (D-comprobante-pago-1). */
export interface PagoVerificado {
  comprobanteId: string;
  /** Empresa que lo cobró. Nulo: Pago Fácil, va con recibo. */
  cuit: string | null;
  importe: number;
  fecha: string;
  detalle: string;
}

/**
 * El cliente pagó y no se le hace factura (D-deuda-por-x-1): baja su deuda y
 * nada más. No sale PDF, no va a ARCA, no mueve stock ni Tesorería.
 */
export function Recibo({
  pedido,
  pago,
  alTerminar,
}: {
  pedido: Pick<PedidoRow, 'id' | 'cliente' | 'cliente_id'>;
  /** Lo verificado del comprobante con que pagó. */
  pago?: PagoVerificado | undefined;
  alTerminar: () => void;
}) {
  const saldos = useSaldosClientes();
  const arranque = useArranqueCuenta(pedido.cliente_id);
  const registrar = useRegistrarRecibo();
  const hoy = fechaISO(new Date())!;
  const [importe, setImporte] = useState<number | string>(pago?.importe ?? '');
  const [fecha, setFecha] = useState(pago?.fecha ?? hoy);
  const [detalle, setDetalle] = useState(pago?.detalle ?? '');
  const [noEstaba, setNoEstaba] = useState(false);

  if (registrar.data)
    return (
      <Stack gap="md">
        <Alert color="estadoAprobado" variant="light" title="Recibo cargado">
          {Number(registrar.data.saldo) < 0
            ? `${pedido.cliente} quedó con ${saldoTexto(registrar.data.saldo)}.`
            : `${pedido.cliente} ahora debe ${pesos(Number(registrar.data.saldo))}.`}
        </Alert>
        <Group justify="flex-end">
          <Button size="md" onClick={alTerminar}>
            Listo
          </Button>
        </Group>
      </Stack>
    );

  const saldo = pedido.cliente_id
    ? saldos.data?.find((s) => s.cliente_id === pedido.cliente_id)
    : undefined;
  const debe = Number(saldo?.saldo_x ?? 0);
  const van = Number(importe) || 0;
  // Quien no puede leer el saldo inicial se entera por el rechazo de la base.
  const antes =
    Boolean(arranque.data && fecha && fecha < arranque.data) ||
    (registrar.isError && mensajeError(registrar.error).includes('saldo inicial'));
  const falta =
    van <= 0
      ? 'Poné cuánto pagó el cliente.'
      : !fecha || fecha > hoy
        ? 'La fecha no puede ser futura.'
        : antes && !noEstaba
          ? 'Confirmá que el saldo inicial no lo tenía descontado.'
          : null;
  return (
    <Stack gap="md">
      <NumberInput
        size="lg"
        label="¿Cuánto pagó el cliente?"
        withAsterisk
        min={0}
        decimalScale={2}
        thousandSeparator="."
        decimalSeparator=","
        prefix="$ "
        hideControls
        allowNegative={false}
        disabled={registrar.isPending || Boolean(pago)}
        value={importe}
        onChange={setImporte}
      />
      {saldos.isSuccess && pedido.cliente_id ? (
        <Text size="sm">
          Deuda de {pedido.cliente}: <b>{saldoTexto(debe)}</b>
          {van > 0 ? (
            <>
              {' '}
              → queda <b>{saldoTexto(Math.round((debe - van) * 100) / 100)}</b>
            </>
          ) : null}
        </Text>
      ) : null}
      <Group grow align="flex-start">
        <TextInput
          type="date"
          label="Fecha del pago"
          size="md"
          max={hoy}
          disabled={Boolean(pago)}
          value={fecha}
          onChange={(e) => setFecha(e.currentTarget.value)}
        />
        <TextInput
          label="Detalle (opcional)"
          size="md"
          value={detalle}
          onChange={(e) => setDetalle(e.currentTarget.value)}
        />
      </Group>
      {antes ? (
        <Alert color="yellow" variant="light" radius="md">
          <Stack gap="sm">
            <Text size="sm">
              Este pago es anterior al saldo inicial del cliente
              {arranque.data ? ` (${textoFecha(`${arranque.data}T12:00:00`)})` : ''}. Si
              ese saldo ya lo tenía descontado, no lo cargues: bajaría dos veces.
            </Text>
            <Checkbox
              size="md"
              label="El saldo inicial no tenía descontado este pago"
              checked={noEstaba}
              onChange={(e) => setNoEstaba(e.currentTarget.checked)}
            />
          </Stack>
        </Alert>
      ) : null}
      <Text size="sm" c="dimmed">
        Solo baja la deuda: no sale PDF, no va a ARCA y no mueve stock ni Tesorería. Si
        ese pago ya está como cobro o como factura A o B, no lo cargues de nuevo.
      </Text>
      <Group justify="space-between" wrap="wrap">
        <Text size="sm" c="dimmed">
          {falta}
        </Text>
        <Button
          size="md"
          loading={registrar.isPending}
          disabled={falta !== null}
          onClick={() =>
            registrar.mutate({
              pedidoId: pedido.id,
              importe: van,
              fecha,
              detalle,
              fueraDelSaldo: antes && noEstaba,
              ...(pago && { comprobanteId: pago.comprobanteId }),
            })
          }
        >
          Cargar recibo
        </Button>
      </Group>
    </Stack>
  );
}
