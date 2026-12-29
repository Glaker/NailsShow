import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert,
  Button,
  Group,
  Modal,
  NumberInput,
  Radio,
  SegmentedControl,
  SimpleGrid,
  Skeleton,
  Stack,
  Table,
  Text,
  Textarea,
} from '@mantine/core';
import { IconPrinter } from '@tabler/icons-react';
import { mensajeError, useDepositos } from '@/lib/consultas';
import { numero } from '@/lib/formato';
import {
  CONCEPTOS,
  useEmitirNota,
  useEmitirNotaX,
  usePorDevolver,
  type ComprobanteNota,
  type DatosNota,
} from '@/lib/consultasNotas';

export interface DestinoNota {
  origen: 'ARCA' | 'X';
  id: string;
  /** «Factura B 0004-00000012». */
  titulo: string;
  /** Sobre una nota de débito: solo crédito por importe. */
  deDebito?: boolean;
  /** A o B de una venta: bajó la deuda y no movió stock (D-deuda-por-x-1). */
  esPago?: boolean;
  /** Lo que se facturó y no se entregó, ya cargado (D-cambio-cliente-1). */
  noEntregado?: Record<string, number>;
}

const pesos = (n: number) => `$ ${numero(n, 2)}`;
/** Depósitos de producto terminado a los que puede volver la mercadería. */
const DEPOSITOS = [
  { value: 'BER', label: 'Berna' },
  { value: 'C5', label: 'Calle 5' },
  { value: 'PTF', label: 'Fábrica' },
];

/**
 * Nota de crédito por una parte, o de débito, sobre una factura de ARCA o una X
 * (D-notas-y-saldos-1). No viene nada elegido y se confirma antes de emitir: la
 * de ARCA no se deshace.
 */
export function ModalNota({
  destino,
  cerrar,
}: {
  destino: DestinoNota | null;
  cerrar: () => void;
}) {
  const [ocupado, setOcupado] = useState(false);
  return (
    <Modal
      opened={destino !== null}
      onClose={() => {
        if (!ocupado) cerrar();
      }}
      title={destino ? `Nota sobre ${destino.titulo}` : ''}
      size="lg"
      centered
    >
      {destino ? (
        <Formulario
          key={destino.id}
          destino={destino}
          cerrar={cerrar}
          alOcupar={setOcupado}
        />
      ) : null}
    </Modal>
  );
}

function Formulario({
  destino,
  cerrar,
  alOcupar,
}: {
  destino: DestinoNota;
  cerrar: () => void;
  alOcupar: (v: boolean) => void;
}) {
  const arca = useEmitirNota();
  const interna = useEmitirNotaX();
  const depositos = useDepositos();
  const [comprobante, setComprobante] = useState<ComprobanteNota | null>(
    destino.deDebito || destino.noEntregado ? 'NOTA_CREDITO' : null,
  );
  const [concepto, setConcepto] = useState<string | null>(
    destino.noEntregado ? 'NO_ENTREGADO' : destino.deDebito ? 'AJUSTE_PRECIO' : null,
  );
  const [cantidades, setCantidades] = useState<Record<string, number | string>>(
    destino.noEntregado ?? {},
  );
  const [dep, setDep] = useState<string | null>(null);
  const [importe, setImporte] = useState<number | string>('');
  const [motivo, setMotivo] = useState(
    destino.noEntregado ? 'Productos facturados que no se entregaron.' : '',
  );
  const [confirmando, setConfirmando] = useState(false);

  const devuelve =
    concepto === 'NO_ENTREGADO' || (concepto?.startsWith('DEVOLUCION') ?? false);
  const renglones = usePorDevolver(destino.origen, devuelve ? destino.id : null);
  const lista = renglones.data ?? [];
  const van = Object.fromEntries(
    Object.entries(cantidades)
      .map(([id, v]) => [id, Number(v) || 0] as const)
      .filter(([, v]) => v > 0),
  );
  const total = devuelve
    ? lista.reduce(
        (a, r) => a + Math.round((van[r.producto_id] ?? 0) * r.precio_iva * 100) / 100,
        0,
      )
    : Number(importe) || 0;
  const depositoId =
    (depositos.data ?? []).find((d) => d.numero === dep && d.activo)?.id ?? null;
  const falta = !comprobante
    ? 'Elegí si es de crédito o de débito.'
    : !concepto
      ? 'Elegí por qué.'
      : devuelve && Object.keys(van).length === 0
        ? 'Poné la cantidad.'
        : concepto === 'DEVOLUCION_UTIL' && !depositoId
          ? 'Elegí a qué depósito vuelve.'
          : total <= 0
            ? 'Poné el importe.'
            : !motivo.trim()
              ? 'Escribí el detalle.'
              : null;
  const enviando = arca.isPending || interna.isPending;
  const nombre = comprobante === 'NOTA_DEBITO' ? 'nota de débito' : 'nota de crédito';

  function emitir() {
    if (falta || !comprobante || !concepto) return;
    const datos: DatosNota = {
      comprobante,
      concepto,
      motivo: motivo.trim(),
      ...(devuelve ? { cantidades: van } : { importe: total }),
      ...(concepto === 'DEVOLUCION_UTIL' && depositoId
        ? { deposito_id: depositoId }
        : {}),
    };
    alOcupar(true);
    const fin = {
      onSettled: () => alOcupar(false),
      onError: () => setConfirmando(false),
    };
    if (destino.origen === 'ARCA') arca.mutate({ facturaId: destino.id, datos }, fin);
    else interna.mutate({ facturaId: destino.id, datos }, fin);
  }

  const r = arca.data;
  if (r)
    return (
      <Stack gap="md">
        {r.estado === 'AUTORIZADA' ? (
          <Alert color="estadoAprobado" variant="light" title="ARCA autorizó la nota">
            CAE {r.cae}. Total {pesos(Number(r.importe_total ?? 0))}.
          </Alert>
        ) : (
          <Alert
            color={r.estado === 'RECHAZADA' ? 'estadoRechazado' : 'estadoEnAnalisis'}
            variant="light"
            title={
              r.estado === 'RECHAZADA'
                ? 'ARCA rechazó la nota'
                : 'No se supo qué contestó ARCA'
            }
          >
            {r.motivo}
          </Alert>
        )}
        <Cierre
          cerrar={cerrar}
          ver={r.estado === 'AUTORIZADA' ? `/facturas/${r.factura_id}/imprimir` : null}
        />
      </Stack>
    );
  if (interna.data)
    return (
      <Stack gap="md">
        <Alert
          color="estadoAprobado"
          variant="light"
          title={`Nota X ${interna.data.numero}`}
        >
          Total {pesos(Number(interna.data.total))}.
        </Alert>
        <Cierre cerrar={cerrar} ver={`/facturas-x/${interna.data.factura_id}/imprimir`} />
      </Stack>
    );

  return (
    <Stack gap="md">
      <fieldset
        disabled={confirmando}
        style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
      >
        <Stack gap="md">
          {destino.deDebito ? null : (
            <SimpleGrid cols={2}>
              {(['NOTA_CREDITO', 'NOTA_DEBITO'] as const).map((c) => (
                <Button
                  key={c}
                  h="auto"
                  py="sm"
                  variant={comprobante === c ? 'filled' : 'default'}
                  aria-pressed={comprobante === c}
                  onClick={() => {
                    setComprobante(c);
                    setConcepto(null);
                  }}
                >
                  <Stack gap={0} align="center">
                    <Text fw={700}>
                      {c === 'NOTA_CREDITO' ? 'Nota de crédito' : 'Nota de débito'}
                    </Text>
                    <Text size="xs">
                      {c === 'NOTA_DEBITO'
                        ? 'El cliente debe más'
                        : destino.esPago
                          ? 'Deshace el pago: vuelve a deberlo'
                          : 'El cliente debe menos'}
                    </Text>
                  </Stack>
                </Button>
              ))}
            </SimpleGrid>
          )}
          {comprobante && !destino.deDebito ? (
            <Radio.Group label="¿Por qué?" value={concepto} onChange={setConcepto}>
              <Stack gap="xs" mt="xs">
                {CONCEPTOS[comprobante]
                  // La A o B de una venta no movió stock: eso vuelve con la nota de la X.
                  .filter((c) => !(destino.esPago && c.value === 'DEVOLUCION_UTIL'))
                  .filter((c) => destino.esPago || c.value !== 'NO_ENTREGADO')
                  .map((c) => (
                    <Radio
                      key={c.value}
                      size="md"
                      value={c.value}
                      label={c.label}
                      description={c.detalle}
                      disabled={confirmando}
                    />
                  ))}
              </Stack>
            </Radio.Group>
          ) : null}
          {concepto && devuelve ? (
            renglones.isLoading ? (
              <Skeleton h={120} />
            ) : renglones.isError ? (
              <Alert color="red" variant="light">
                No se pudo leer la factura: {mensajeError(renglones.error)}
              </Alert>
            ) : (
              <Table verticalSpacing="xs">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Producto</Table.Th>
                    <Table.Th ta="right">Facturado sin devolver</Table.Th>
                    <Table.Th>
                      {concepto === 'NO_ENTREGADO' ? 'No se entregó' : 'Se devuelve'}
                    </Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {lista.map((x) => (
                    <Table.Tr key={x.producto_id}>
                      <Table.Td>
                        <Text size="sm" fw={600}>
                          {x.codigo}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {x.descripcion}
                        </Text>
                      </Table.Td>
                      <Table.Td ta="right">{numero(x.cantidad)}</Table.Td>
                      <Table.Td>
                        <NumberInput
                          size="md"
                          w={110}
                          min={0}
                          max={x.cantidad}
                          clampBehavior="strict"
                          allowDecimal={false}
                          allowNegative={false}
                          disabled={confirmando || x.cantidad <= 0}
                          aria-label={`Se devuelve de ${x.codigo}`}
                          value={cantidades[x.producto_id] ?? ''}
                          onChange={(v) =>
                            setCantidades((c) => ({ ...c, [x.producto_id]: v }))
                          }
                        />
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            )
          ) : concepto ? (
            <NumberInput
              size="md"
              label="Importe con IVA"
              withAsterisk
              min={0}
              decimalScale={2}
              thousandSeparator="."
              decimalSeparator=","
              prefix="$ "
              hideControls
              allowNegative={false}
              disabled={confirmando}
              value={importe}
              onChange={setImporte}
            />
          ) : null}
          {concepto === 'DEVOLUCION_UTIL' ? (
            <Stack gap={6}>
              <Text size="sm" fw={600}>
                ¿A qué depósito vuelve?
              </Text>
              <SegmentedControl
                size="md"
                fullWidth
                disabled={confirmando}
                value={dep ?? ''}
                onChange={setDep}
                data={DEPOSITOS}
              />
            </Stack>
          ) : null}
          {concepto ? (
            <Textarea
              label="Detalle"
              description="Sale impreso en la nota."
              withAsterisk
              autosize
              minRows={2}
              maxLength={300}
              disabled={confirmando}
              value={motivo}
              onChange={(e) => setMotivo(e.currentTarget.value)}
            />
          ) : null}
        </Stack>
      </fieldset>
      {confirmando ? (
        <Alert
          color="yellow"
          variant="light"
          title={`¿Emitir la ${nombre} por ${pesos(total)}?`}
        >
          <Stack gap="sm">
            <Text size="sm">
              {destino.origen === 'ARCA'
                ? 'Va a ARCA y no se puede deshacer.'
                : 'Es interna: no va a ARCA.'}
            </Text>
            <Group>
              <Button size="md" loading={enviando} onClick={emitir}>
                Sí, emitir
              </Button>
              <Button
                size="md"
                variant="default"
                disabled={enviando}
                onClick={() => setConfirmando(false)}
              >
                Volver
              </Button>
            </Group>
          </Stack>
        </Alert>
      ) : (
        <Group justify="space-between" wrap="wrap">
          <Text size="sm" c="dimmed">
            {falta ?? `Total ${pesos(total)}`}
          </Text>
          <Button
            size="md"
            disabled={falta !== null}
            onClick={() => setConfirmando(true)}
          >
            Emitir {comprobante ? nombre : 'nota'}
          </Button>
        </Group>
      )}
    </Stack>
  );
}

function Cierre({ cerrar, ver }: { cerrar: () => void; ver: string | null }) {
  return (
    <Group justify="flex-end">
      {ver ? (
        <Button
          component={Link}
          to={ver}
          target="_blank"
          size="md"
          variant="light"
          leftSection={<IconPrinter size={18} />}
        >
          Ver / imprimir
        </Button>
      ) : null}
      <Button size="md" onClick={cerrar}>
        Listo
      </Button>
    </Group>
  );
}
