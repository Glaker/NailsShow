import { useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  NumberInput,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { Link } from 'react-router-dom';
import { IconPrinter } from '@tabler/icons-react';
import { fechaISO, fecha as textoFecha } from '@/lib/formato';
import { mensajeError } from '@/lib/consultas';
import {
  TIPOS_COBRO,
  pesos,
  saldoTexto,
  useArranqueCuenta,
  useRegistrarRecibo,
  useSaldosClientes,
  type TipoCobro,
} from '@/lib/consultasAdministracion';
import { VerRecibo } from './ReciboImpreso';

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
 * nada más: no va a ARCA, no mueve stock ni Tesorería. Sale en PDF, para el cliente.
 */
export function Recibo({
  pedido,
  pago,
  alTerminar,
}: {
  /** Sin id: un pago a la cuenta del cliente, que no es de un pedido. */
  pedido: { id: string | null; cliente: string; cliente_id: string | null };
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
  const [tipo, setTipo] = useState<TipoCobro | null>(null);

  if (registrar.data)
    return (
      <Stack gap="md">
        <Alert color="estadoAprobado" variant="light" title="Recibo cargado">
          {Number(registrar.data.saldo) < 0
            ? `${pedido.cliente} quedó con ${saldoTexto(registrar.data.saldo)}.`
            : `${pedido.cliente} ahora debe ${pesos(Number(registrar.data.saldo))}.`}
        </Alert>
        <VerRecibo id={registrar.data.recibo_id} />
        <Group justify="flex-end">
          <Button
            component={Link}
            to={`/recibos/${registrar.data.recibo_id}/imprimir`}
            target="_blank"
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
      : !tipo
        ? 'Elegí el tipo de cobro.'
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
      <Stack gap={6} role="group" aria-label="Tipo de cobro">
        <Text size="sm" fw={600}>
          Tipo de cobro
        </Text>
        <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
          {TIPOS_COBRO.map((t) => (
            <Button
              key={t.value}
              h="auto"
              py="xs"
              px="xs"
              variant={tipo === t.value ? 'filled' : 'default'}
              aria-pressed={tipo === t.value}
              disabled={registrar.isPending}
              onClick={() => setTipo(t.value)}
            >
              <Stack gap={0} align="center">
                <Text fw={700}>{t.label}</Text>
                <Text size="xs" style={{ whiteSpace: 'normal' }}>
                  {t.detalle}
                </Text>
              </Stack>
            </Button>
          ))}
        </SimpleGrid>
        {tipo === 'DEPOSITO' && !pago ? (
          <Text size="sm" c="estadoEnAnalisis">
            Si tenés la foto del papel del banco, hacelo desde «Cargar comprobante», en
            Despacho: queda guardada con el recibo.
          </Text>
        ) : null}
      </Stack>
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
        Baja la deuda y sale en PDF para el cliente. No va a ARCA y no mueve stock ni
        Tesorería. Si ese pago ya está como cobro o como factura A o B, no lo cargues de
        nuevo.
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
              ...(pedido.id
                ? { pedidoId: pedido.id }
                : { clienteId: pedido.cliente_id! }),
              importe: van,
              fecha,
              detalle,
              tipo: tipo!,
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
