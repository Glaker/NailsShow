import { useState } from 'react';
import {
  Alert,
  Button,
  Group,
  Modal,
  NumberInput,
  SegmentedControl,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { fecha, fechaISO, desdeCalendario } from '@/lib/formato';
import { numeroComprobante } from '@/lib/consultasCompras';
import { mensajeError, useAuditoriaDe } from '@/lib/consultas';
import { useEmisores } from '@/lib/consultasFacturacion';
import {
  MEDIOS_PAGO,
  pesos,
  saldoTexto,
  useComprobantesPendientes,
  useRegistrarPagoProveedor,
  useSaldosFondos,
  type MedioPago,
} from '@/lib/consultasAdministracion';

/** Montos: coma decimal, punto de miles, como se escribe acá. */
export const MONEDA = {
  min: 0,
  decimalScale: 2,
  thousandSeparator: '.',
  decimalSeparator: ',',
  prefix: '$ ',
} as const;

export const aNumero = (v: number | string) =>
  typeof v === 'number' ? v : Number(v || 0);

/** A centavos: 0,1 + 0,2 no es 0,3 en coma flotante y no puede dar «excedido». */
export const r2 = (n: number) => Math.round(n * 100) / 100;

/** Cartel cuando una consulta falla: sin esto la pantalla mostraría «sin datos». */
export function ErrorDeCarga({ error }: { error: unknown }) {
  return (
    <Alert color="red" variant="light" title="No se pudieron cargar los datos">
      {mensajeError(error)}
    </Alert>
  );
}

const NOMBRE_EMPRESA: Record<string, string> = {
  '30715187821': 'Nail Show',
  '30717978575': 'Athene',
  X: 'Virginia (X)',
};

/** Las empresas de las cuentas: los emisores de ARCA y X. «id» es el CUIT, o X. */
export function useEmpresas() {
  const emisores = (useEmisores().data ?? []).filter((e) => e.ambiente === 'PRODUCCION');
  const cuits = ['30715187821', '30717978575', ...emisores.map((e) => e.cuit_emisor)];
  return {
    ids: [...new Set(cuits), 'X'],
    nombre: (id: string | null | undefined) =>
      id
        ? (NOMBRE_EMPRESA[id] ??
          emisores.find((e) => e.cuit_emisor === id)?.razon_social ??
          `CUIT ${id}`)
        : 'Sin empresa',
  };
}

/** De qué empresa es. Arranca sin elegir: que nada caiga en otra cuenta por costumbre. */
export function SelectorEmpresa({
  titulo,
  value,
  onChange,
  disabled = false,
  error,
}: {
  titulo: string;
  value: string | null;
  onChange: (empresa: string) => void;
  disabled?: boolean;
  error?: React.ReactNode;
}) {
  const { ids, nombre } = useEmpresas();
  return (
    <Stack gap={6}>
      <Text size="sm" fw={600}>
        {titulo}
      </Text>
      <SegmentedControl
        size="md"
        fullWidth
        aria-label={titulo}
        disabled={disabled}
        value={value ?? ''}
        onChange={onChange}
        data={ids.map((id) => ({ value: id, label: nombre(id) }))}
      />
      {error ? (
        <Text size="sm" c="red" role="alert">
          {error}
        </Text>
      ) : null}
    </Stack>
  );
}

/** Cuentas activas para pagar o cobrar; las de terceros llevan la marca. */
export function SelectCuenta({
  value,
  onChange,
  label = 'Cuenta',
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  label?: string;
}) {
  const cuentas = useSaldosFondos();
  return (
    <Select
      label={label}
      withAsterisk
      data={(cuentas.data ?? [])
        .filter((c) => c.activo)
        .map((c) => ({
          value: c.cuenta_id ?? '',
          label: `${c.nombre}${c.de_tercero ? ` (de ${c.titular ?? 'tercero'})` : ''} · ${pesos(c.saldo)}`,
        }))}
      value={value}
      onChange={onChange}
      nothingFoundMessage="Creá una caja o cuenta en Tesorería"
    />
  );
}

/**
 * Pago a proveedor con imputación a sus comprobantes pendientes. Lo que no se
 * imputa queda a cuenta. El egreso de la caja o el banco lo registra la base.
 */
export function ModalPagoProveedor({
  proveedorId,
  proveedor,
  abierto,
  onCerrar,
  solicitud,
}: {
  proveedorId: string | null;
  proveedor: string;
  abierto: boolean;
  onCerrar: () => void;
  /** Si el pago cancela una solicitud aprobada. */
  solicitud?: { id: string; importe: number; comprobanteId: string | null } | null;
}) {
  const pendientes = useComprobantesPendientes(abierto ? proveedorId : null);
  const pagar = useRegistrarPagoProveedor();
  const [cuenta, setCuenta] = useState<string | null>(null);
  const [medio, setMedio] = useState<MedioPago>('TRANSFERENCIA');
  const [importe, setImporte] = useState<number | string>(solicitud?.importe ?? '');
  const [referencia, setReferencia] = useState('');
  const [imputar, setImputar] = useState<Record<string, number | string> | null>(null);

  const [elegida, setElegida] = useState<string | null>(null);
  // La solicitud paga un comprobante: la empresa es la de él.
  const fija =
    (pendientes.data ?? []).find((f) => f.comprobante_id === solicitud?.comprobanteId)
      ?.empresa ?? null;
  const empresa = fija ?? elegida;
  const filas = (pendientes.data ?? []).filter(
    (f) => empresa !== null && f.empresa === empresa,
  );
  const valores: Record<string, number | string> =
    imputar ??
    (solicitud?.comprobanteId
      ? {
          [solicitud.comprobanteId]: Math.min(
            solicitud.importe,
            Number(
              filas.find((f) => f.comprobante_id === solicitud.comprobanteId)
                ?.pendiente ?? 0,
            ),
          ),
        }
      : {});
  const total = r2(aNumero(importe));
  // Solo lo que se ve: al cambiar de empresa, lo de la otra no suma.
  const imputado = r2(
    filas.reduce((a, f) => a + aNumero(valores[f.comprobante_id ?? ''] ?? 0), 0),
  );
  const excedido = filas.some(
    (f) => r2(aNumero(valores[f.comprobante_id ?? ''] ?? 0)) > r2(Number(f.pendiente)),
  );

  function cerrar() {
    setImputar(null);
    setElegida(null);
    setReferencia('');
    // Sin esto, el próximo pago a este proveedor arranca con el importe del anterior.
    setImporte(solicitud?.importe ?? '');
    onCerrar();
  }

  return (
    <Modal
      opened={abierto}
      onClose={cerrar}
      title={`Pago a ${proveedor}`}
      size="lg"
      centered
    >
      <Stack gap="md">
        <SelectorEmpresa
          titulo="¿De quién es la deuda?"
          value={empresa}
          onChange={setElegida}
          disabled={fija !== null}
        />
        <Group grow>
          <SelectCuenta value={cuenta} onChange={setCuenta} label="Sale de" />
          <Select
            label="Medio"
            data={MEDIOS_PAGO}
            value={medio}
            onChange={(v) => v && setMedio(v as MedioPago)}
          />
        </Group>
        <Group grow>
          <NumberInput
            label="Importe"
            withAsterisk
            {...MONEDA}
            value={importe}
            onChange={setImporte}
          />
          <TextInput
            label="Referencia"
            placeholder="N° de transferencia o de cheque"
            value={referencia}
            onChange={(e) => setReferencia(e.currentTarget.value)}
          />
        </Group>

        {filas.length > 0 ? (
          <Stack gap={4}>
            <Text fw={600} size="sm">
              ¿Qué cancela?
            </Text>
            <Table verticalSpacing={4}>
              <Table.Tbody>
                {filas.map((f) => (
                  <Table.Tr key={f.comprobante_id}>
                    <Table.Td>
                      <Text size="sm">
                        {(f.tipo ?? '').replace(/_/g, ' ').toLowerCase()}{' '}
                        {numeroComprobante(f)}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {fecha(f.fecha)}
                        {f.vencimiento_pago
                          ? ` · vence ${fecha(f.vencimiento_pago)}`
                          : ''}{' '}
                        · debe {pesos(f.pendiente)}
                      </Text>
                    </Table.Td>
                    <Table.Td w={160}>
                      <NumberInput
                        aria-label="Importe imputado"
                        {...MONEDA}
                        max={Number(f.pendiente)}
                        value={valores[f.comprobante_id ?? ''] ?? ''}
                        onChange={(v) =>
                          setImputar({ ...valores, [f.comprobante_id ?? '']: v })
                        }
                      />
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Stack>
        ) : (
          <Text size="sm" c="dimmed">
            {empresa === null
              ? 'Elegí de quién es la deuda.'
              : 'No hay comprobantes pendientes: el pago queda a cuenta.'}
          </Text>
        )}

        {imputado > total ? (
          <Alert color="red" variant="light">
            Imputás {pesos(imputado)} y el pago es de {pesos(total)}.
          </Alert>
        ) : total > imputado && total > 0 ? (
          <Text size="xs" c="dimmed">
            {pesos(total - imputado)} quedan a cuenta.
          </Text>
        ) : null}

        <Group justify="flex-end">
          <Button variant="subtle" color="gray" onClick={cerrar}>
            Volver
          </Button>
          <Button
            loading={pagar.isPending}
            disabled={
              !proveedorId ||
              !empresa ||
              !cuenta ||
              total <= 0 ||
              imputado > total ||
              excedido
            }
            onClick={() =>
              proveedorId &&
              empresa &&
              cuenta &&
              pagar.mutate(
                {
                  proveedorId,
                  empresa,
                  cuentaId: cuenta,
                  importe: total,
                  medio,
                  imputaciones: filas
                    .map((f) => ({
                      comprobanteId: f.comprobante_id ?? '',
                      importe: aNumero(valores[f.comprobante_id ?? ''] ?? 0),
                    }))
                    .filter((i) => i.comprobanteId && i.importe > 0),
                  referencia: referencia.trim() || null,
                  solicitudId: solicitud?.id ?? null,
                },
                { onSuccess: cerrar },
              )
            }
          >
            Registrar pago
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * Anular con motivo (B4, docs/AUDITORIA_ADMIN.md): pagos, cobros, comprobantes
 * y transferencias. No se borra nada: la base registra la anulación o el
 * contramovimiento, con su motivo, y queda en la auditoría.
 */
export function ModalAnular({
  titulo,
  explicacion,
  abierto,
  cargando,
  onCerrar,
  onAnular,
}: {
  titulo: string;
  explicacion: string;
  abierto: boolean;
  cargando: boolean;
  onCerrar: () => void;
  onAnular: (motivo: string) => void;
}) {
  const [motivo, setMotivo] = useState('');
  const cerrar = () => {
    setMotivo('');
    onCerrar();
  };
  return (
    <Modal opened={abierto} onClose={cerrar} title={titulo} centered>
      <Stack gap="md">
        <Text size="sm">{explicacion}</Text>
        <TextInput
          label="Motivo"
          placeholder="Ej.: importe mal cargado"
          value={motivo}
          onChange={(e) => setMotivo(e.currentTarget.value)}
          data-autofocus
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={cerrar}>
            Volver
          </Button>
          <Button
            color="red"
            loading={cargando}
            disabled={motivo.trim().length < 3}
            onClick={() => onAnular(motivo.trim())}
          >
            Anular
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * Período de la cuenta corriente (#40): desde y hasta, el saldo de arrastre y
 * el saldo a la fecha. Sin fechas, la cuenta entera.
 */
export function FiltroPeriodo({
  desde,
  hasta,
  onDesde,
  onHasta,
  anterior,
  aFecha,
}: {
  desde: string | null;
  hasta: string | null;
  onDesde: (v: string | null) => void;
  onHasta: (v: string | null) => void;
  anterior: number;
  aFecha: number;
}) {
  const aFechaDe = (v: string | null) => (v ? new Date(`${v}T12:00:00`) : null);
  return (
    <Group gap="sm" align="flex-end" wrap="wrap">
      <DateInput
        label="Desde"
        valueFormat="DD/MM/YYYY"
        clearable
        w={150}
        value={aFechaDe(desde)}
        onChange={(v) => onDesde(fechaISO(desdeCalendario(v)))}
      />
      <DateInput
        label="Hasta"
        valueFormat="DD/MM/YYYY"
        clearable
        w={150}
        value={aFechaDe(hasta)}
        onChange={(v) => onHasta(fechaISO(desdeCalendario(v)))}
      />
      <Text size="sm" c="dimmed">
        {desde ? (
          <>
            Saldo anterior <b>{saldoTexto(anterior)}</b> ·{' '}
          </>
        ) : null}
        Saldo {hasta ? `al ${fecha(hasta)}` : 'a hoy'} <b>{saldoTexto(aFecha)}</b>
      </Text>
    </Group>
  );
}

/** Campos que cambiaron entre dos versiones de una fila auditada. */
function cambios(antes: unknown, despues: unknown) {
  const a = (antes ?? {}) as Record<string, unknown>;
  const d = (despues ?? {}) as Record<string, unknown>;
  return Object.keys({ ...a, ...d }).filter(
    (k) => JSON.stringify(a[k]) !== JSON.stringify(d[k]),
  );
}

/**
 * Historial de un comprobante, pago o cobro (#44): quién lo cargó, quién lo
 * cambió o anuló, cuándo y qué valores tenía antes y después.
 */
export function ModalHistorial({
  registroId,
  titulo,
  onCerrar,
}: {
  registroId: string | null;
  titulo: string;
  onCerrar: () => void;
}) {
  const historial = useAuditoriaDe(registroId);
  return (
    <Modal
      opened={registroId !== null}
      onClose={onCerrar}
      title={titulo}
      size="lg"
      centered
    >
      {historial.isLoading ? (
        <Text size="sm" c="dimmed">
          Cargando…
        </Text>
      ) : (historial.data ?? []).length === 0 ? (
        <Text size="sm" c="dimmed">
          Sin historial registrado.
        </Text>
      ) : (
        <Stack gap="sm">
          {(historial.data ?? []).map((h) => {
            const campos =
              h.operacion === 'UPDATE' ? cambios(h.datos_antes, h.datos_despues) : [];
            const antes = (h.datos_antes ?? {}) as Record<string, unknown>;
            const despues = (h.datos_despues ?? {}) as Record<string, unknown>;
            const quien = (h.usuario as { nombre_completo?: string } | null)
              ?.nombre_completo;
            return (
              <Stack key={h.id} gap={2}>
                <Text size="sm" fw={600}>
                  {h.operacion === 'INSERT'
                    ? 'Alta'
                    : h.operacion === 'UPDATE'
                      ? 'Cambio'
                      : h.operacion}
                  {' · '}
                  {fecha(h.ocurrido_en)} · {quien ?? h.db_role}
                </Text>
                {campos.map((k) => (
                  <Text key={k} size="xs" ff="monospace" c="dimmed">
                    {k}: {JSON.stringify(antes[k]) ?? '—'} →{' '}
                    {JSON.stringify(despues[k]) ?? '—'}
                  </Text>
                ))}
              </Stack>
            );
          })}
        </Stack>
      )}
    </Modal>
  );
}
