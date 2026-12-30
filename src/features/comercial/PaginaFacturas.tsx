import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Paper,
  SegmentedControl,
  SimpleGrid,
  Skeleton,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import {
  IconAlertTriangle,
  IconCircleCheck,
  IconFileInvoice,
  IconInfoCircle,
} from '@tabler/icons-react';
import { useTieneRol } from '@/features/auth/sesion';
import { EncabezadoPagina } from '@/components/EncabezadoPagina';
import { TarjetaIndicador } from '@/components/TarjetaIndicador';
import { Vacio } from '@/components/Vacio';
import { mensajeError } from '@/lib/consultas';
import { fecha, numero } from '@/lib/formato';
import {
  ROLES_FACTURAN,
  nombreComprobante,
  numeroComprobante,
  useEmitirNotaCredito,
  useEmitirNotaExterna,
  useFacturas,
  type EstadoFactura,
} from '@/lib/consultasFacturacion';
import { Emisores } from './Emisores';
import { ModalNota, type DestinoNota } from './ModalNota';
import { NotaCreditoExterna } from './NotaCreditoExterna';
import { textoConcepto } from '@/lib/consultasNotas';
import {
  BadgeAmbiente,
  BadgeEstadoFactura,
  BotonImprimirFactura,
} from './FacturacionPedido';

const pesos = (n: number) => `$ ${numero(n, 2)}`;

/**
 * Facturas emitidas desde los pedidos. Las de homologación se marcan: son
 * pruebas contra ARCA, no comprobantes fiscales.
 */
export function PaginaFacturas() {
  const [params, setParams] = useSearchParams();
  const emisores = params.get('vista') === 'emisores';
  return (
    <>
      <EncabezadoPagina
        titulo="Facturas"
        descripcion="Emitidas desde la app. Las autorizadas no se modifican: se corrigen con una nota de crédito o de débito."
      />
      <SegmentedControl
        size="md"
        mb="md"
        value={emisores ? 'emisores' : 'facturas'}
        onChange={(v) => setParams(v === 'emisores' ? { vista: 'emisores' } : {})}
        data={[
          { value: 'facturas', label: 'Facturas' },
          { value: 'emisores', label: 'Emisores' },
        ]}
      />
      {emisores ? <Emisores /> : <ListaFacturas />}
    </>
  );
}

function ListaFacturas() {
  const facturas = useFacturas();
  const puedeFacturar = useTieneRol(...ROLES_FACTURAN);
  const reintentar = useEmitirNotaExterna();
  const reintentarNota = useEmitirNotaCredito();
  const [nota, setNota] = useState<DestinoNota | null>(null);
  const [vista, setVista] = useState<'todas' | EstadoFactura>('todas');

  const todas = facturas.data ?? [];
  // Anuladas, o con una nota en curso: no llevan otra.
  const sinMasNotas = new Set(
    todas
      .filter(
        (n) =>
          n.estado === 'PENDIENTE' ||
          (n.estado === 'AUTORIZADA' && n.concepto === 'ANULACION'),
      )
      .map((n) => n.factura_asociada_id),
  );
  const filas = vista === 'todas' ? todas : todas.filter((f) => f.estado === vista);
  const autorizadas = todas.filter((f) => f.estado === 'AUTORIZADA');
  const hayHomologacion = todas.some((f) => f.ambiente === 'HOMOLOGACION');

  return (
    <>
      <Stack gap="md">
        {hayHomologacion ? (
          <Alert
            color="gray"
            variant="light"
            radius="md"
            icon={<IconInfoCircle size={18} />}
          >
            Los comprobantes de <b>homologación</b> son pruebas: no tienen validez fiscal.
          </Alert>
        ) : null}

        <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
          <TarjetaIndicador
            etiqueta="Autorizadas"
            valor={String(autorizadas.length)}
            icono={IconCircleCheck}
            // Las notas de crédito restan.
            detalle={`Total ${pesos(autorizadas.reduce((a, f) => a + (f.comprobante === 'NOTA_CREDITO' ? -1 : 1) * Number(f.importe_total), 0))}`}
          />
          <TarjetaIndicador
            etiqueta="Rechazadas"
            valor={String(todas.filter((f) => f.estado === 'RECHAZADA').length)}
            icono={IconAlertTriangle}
            color="estadoRechazado"
            detalle="El motivo está en la lista."
          />
          <TarjetaIndicador
            etiqueta="Pendientes"
            valor={String(todas.filter((f) => f.estado === 'PENDIENTE').length)}
            icono={IconFileInvoice}
            color="estadoEnAnalisis"
            detalle="Sin respuesta de ARCA. Las facturas se reintentan desde el pedido, o en Despacho si no son de uno; las notas, desde acá."
          />
        </SimpleGrid>

        {puedeFacturar ? (
          <div>
            <NotaCreditoExterna />
          </div>
        ) : null}

        <SegmentedControl
          size="md"
          value={vista}
          onChange={(v) => setVista(v as typeof vista)}
          data={[
            { value: 'todas', label: 'Todas' },
            { value: 'AUTORIZADA', label: 'Autorizadas' },
            { value: 'RECHAZADA', label: 'Rechazadas' },
            { value: 'PENDIENTE', label: 'Pendientes' },
          ]}
          style={{ alignSelf: 'flex-start' }}
        />

        {facturas.isLoading ? (
          <Skeleton h={240} />
        ) : facturas.isError ? (
          <Alert color="red" variant="light" radius="md">
            No se pudieron leer las facturas: {mensajeError(facturas.error)}
          </Alert>
        ) : filas.length === 0 ? (
          <Paper withBorder style={{ borderColor: 'var(--superficie-borde)' }}>
            <Vacio
              icono={IconFileInvoice}
              titulo="No hay facturas"
              descripcion="Se emiten desde la ficha de cada pedido."
            />
          </Paper>
        ) : (
          <Paper
            withBorder
            style={{ borderColor: 'var(--superficie-borde)', overflow: 'hidden' }}
          >
            <Table.ScrollContainer minWidth={900}>
              <Table verticalSpacing="sm" highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Comprobante</Table.Th>
                    <Table.Th>Cliente</Table.Th>
                    <Table.Th>Pedido</Table.Th>
                    <Table.Th ta="right">Neto</Table.Th>
                    <Table.Th ta="right">IVA</Table.Th>
                    <Table.Th ta="right">Total</Table.Th>
                    <Table.Th>Estado</Table.Th>
                    <Table.Th>CAE / motivo</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {filas.map((f) => (
                    <Table.Tr key={f.id}>
                      <Table.Td>
                        <Text size="sm" fw={600}>
                          {nombreComprobante(f)} {numeroComprobante(f)}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {fecha(`${f.fecha}T12:00:00`)}
                        </Text>
                        {f.concepto ? (
                          <Text size="xs" c="dimmed">
                            {textoConcepto(f.concepto)}
                          </Text>
                        ) : null}
                        <BadgeAmbiente ambiente={f.ambiente} />
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">{f.cliente_ref?.razon_social ?? '—'}</Text>
                      </Table.Td>
                      <Table.Td>
                        {f.pedido ? (
                          <Text
                            component={Link}
                            to={`/pedidos/${f.pedido_id}`}
                            size="sm"
                            c="azul"
                            fw={600}
                            style={{ whiteSpace: 'nowrap' }}
                          >
                            {f.pedido.numero}
                          </Text>
                        ) : f.externa ? (
                          <Text size="sm" c="dimmed">
                            Factura de Holistor {f.externa.tipo}{' '}
                            {numeroComprobante(f.externa)}
                          </Text>
                        ) : (
                          <Text size="sm" c="dimmed">
                            Pago sin pedido
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td ta="right">
                        <Text size="sm" ff="monospace" c="dimmed">
                          {pesos(Number(f.importe_neto))}
                        </Text>
                      </Table.Td>
                      <Table.Td ta="right">
                        <Text size="sm" ff="monospace" c="dimmed">
                          {pesos(Number(f.importe_iva))}
                        </Text>
                      </Table.Td>
                      <Table.Td ta="right">
                        <Text size="sm" ff="monospace" fw={600}>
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
                              {f.cae}
                            </Text>
                            <BotonImprimirFactura factura={f} />
                            {puedeFacturar &&
                            f.comprobante !== 'NOTA_CREDITO' &&
                            !sinMasNotas.has(f.id) ? (
                              <Button
                                size="sm"
                                mt={4}
                                ml={4}
                                variant="default"
                                onClick={() =>
                                  setNota({
                                    origen: 'ARCA',
                                    id: f.id,
                                    titulo: `${nombreComprobante(f)} ${numeroComprobante(f)}`,
                                    deDebito: f.comprobante === 'NOTA_DEBITO',
                                  })
                                }
                              >
                                Nota
                              </Button>
                            ) : null}
                          </>
                        ) : (
                          <>
                            <Text
                              size="sm"
                              c={f.estado === 'RECHAZADA' ? 'estadoRechazado' : 'dimmed'}
                              maw={320}
                            >
                              {f.motivo_rechazo ?? 'En curso'}
                            </Text>
                            {puedeFacturar &&
                            f.estado === 'PENDIENTE' &&
                            f.comprobante !== 'FACTURA' ? (
                              <Button
                                size="sm"
                                mt={4}
                                variant="light"
                                loading={reintentar.isPending || reintentarNota.isPending}
                                onClick={() =>
                                  f.factura_asociada_id
                                    ? reintentarNota.mutate({
                                        facturaId: f.factura_asociada_id,
                                        motivo: f.motivo ?? '',
                                      })
                                    : reintentar.mutate({ reintentar: f.id })
                                }
                              >
                                Reintentar
                              </Button>
                            ) : null}
                          </>
                        )}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Paper>
        )}
      </Stack>
      <ModalNota destino={nota} cerrar={() => setNota(null)} />
    </>
  );
}
