import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Group,
  Modal,
  Paper,
  SegmentedControl,
  Skeleton,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import {
  IconCashBanknote,
  IconFileInvoice,
  IconPrinter,
  IconReceipt,
  IconSearch,
  IconTruckDelivery,
} from '@tabler/icons-react';
import { EncabezadoPagina } from '@/components/EncabezadoPagina';
import { Vacio } from '@/components/Vacio';
import { fecha, fechaHora, numero } from '@/lib/formato';
import {
  useDespacharPedidoReservado,
  useVentas,
  type FilaVenta,
} from '@/lib/consultasVentas';
import {
  useAnularFactura,
  useFacturaXParaImprimir,
  useFacturasX,
  type FacturaXCargada,
} from '@/lib/consultasDespacho';
import { CargarFacturaX } from './CargarFacturaX';
import { CargarComprobante } from './CargarComprobante';
import { ComprobantesDePago } from './ComprobantesDePago';
import { EmitirFactura, type DestinoFactura } from './EmitirFactura';
import type { ComprobantePago } from '@/lib/consultasComprobantesPago';
import { ROLES_FACTURAN } from '@/lib/consultasFacturacion';
import { useTieneRol } from '@/features/auth/sesion';
import { ModalNota, type DestinoNota } from '@/features/comercial/ModalNota';
import { RemitoDePedido } from '@/features/comercial/RemitoDePedido';
import { textoConcepto } from '@/lib/consultasNotas';
import { hojaFacturaX } from '@/lib/facturaXImpresa';

type Vista = 'despachar' | 'historial' | 'facturas' | 'pagos';
const CANAL = {
  MAYORISTA: 'Mayorista',
  EDUCADORES: 'Educadores',
  MINORISTA: 'Minorista',
} as const;
const APROBADO = ['CONFIRMADO', 'EN_PRODUCCION', 'CUMPLIDO'];

/**
 * Despacho (D-factura-x-1, D-factura-x-2): los pedidos aprobados que esperan
 * salir, con «Factura» y «Despachado», lo que fue saliendo y las facturas
 * cargadas. Las facturas (X mayorista, J educadores, C/B/X minorista) son lo
 * único que baja el stock real; «Despachado» solo cierra el pedido.
 */
export function PaginaDespacho() {
  const ventas = useVentas();
  const facturas = useFacturasX();
  const despachar = useDespacharPedidoReservado();
  // «Despachado» cierra el pedido: Ventas, Administración o Despacho. Naza solo carga facturas.
  const cierraPedidos = useTieneRol('VENTAS', 'ADMINISTRACION', 'DESPACHO');
  // El pago con su comprobante: los que hacen la A, la B y el recibo.
  const factura = useTieneRol(...ROLES_FACTURAN);
  const [pagando, setPagando] = useState<{ previo: ComprobantePago | null } | null>(null);
  const [vista, setVista] = useState<Vista>('despachar');
  const [buscar, setBuscar] = useState('');
  const [cargando, setCargando] = useState<{ pedido: string | null } | null>(null);
  const [emitiendo, setEmitiendo] = useState<DestinoFactura | null>(null);
  const [despachando, setDespachando] = useState<FilaVenta | null>(null);
  const [obs, setObs] = useState('');
  const [bajarStock, setBajarStock] = useState(false);

  const aprobados = useMemo(
    () => (ventas.data ?? []).filter((v) => APROBADO.includes(v.estado)),
    [ventas.data],
  );
  const facturasDe = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const f of facturas.data ?? [])
      if (f.pedido_id && !f.anulada_en)
        m.set(f.pedido_id, [...(m.get(f.pedido_id) ?? []), f.numero]);
    return m;
  }, [facturas.data]);

  const pedidoDe = useMemo(
    () => new Map((ventas.data ?? []).map((v) => [v.id, v.numero])),
    [ventas.data],
  );
  const q = buscar.trim().toLowerCase();
  const filas = aprobados
    .filter((v) => (vista === 'despachar' ? !v.entregado_en : !!v.entregado_en))
    .filter(
      (v) =>
        !q ||
        v.cliente.toLowerCase().includes(q) ||
        v.numero.toLowerCase().includes(q) ||
        (facturasDe.get(v.id) ?? []).some((n) => n.includes(q)),
    )
    .sort((a, b) =>
      vista === 'despachar'
        ? (a.fecha_entrega ?? '').localeCompare(b.fecha_entrega ?? '')
        : (b.entregado_en ?? '').localeCompare(a.entregado_en ?? ''),
    );

  return (
    <>
      <EncabezadoPagina
        titulo="Despacho"
        descripcion="El stock baja recién al emitir o cargar la factura."
        acciones={
          <Group gap="sm">
            <Button
              size="md"
              leftSection={<IconReceipt size={20} />}
              onClick={() =>
                setEmitiendo({ pedidoId: null, titulo: 'Emitir factura sin pedido' })
              }
            >
              Emitir factura
            </Button>
            <Button
              size="md"
              variant="light"
              leftSection={<IconFileInvoice size={20} />}
              onClick={() => setCargando({ pedido: null })}
            >
              Cargar factura
            </Button>
            {factura ? (
              <Button
                size="md"
                variant="light"
                leftSection={<IconCashBanknote size={20} />}
                onClick={() => setPagando({ previo: null })}
              >
                Cargar comprobante
              </Button>
            ) : null}
          </Group>
        }
      />
      <Group mb="md" gap="sm" wrap="wrap">
        <SegmentedControl
          size="md"
          value={vista}
          onChange={(v) => setVista(v as Vista)}
          data={[
            { value: 'despachar', label: 'Para despachar' },
            { value: 'historial', label: 'Pedidos despachados' },
            { value: 'facturas', label: 'Facturas cargadas' },
            ...(factura ? [{ value: 'pagos', label: 'Comprobantes de pago' }] : []),
          ]}
        />
        <TextInput
          size="md"
          placeholder="Cliente, pedido o factura"
          leftSection={<IconSearch size={18} />}
          value={buscar}
          onChange={(e) => setBuscar(e.currentTarget.value)}
          aria-label="Buscar"
        />
      </Group>

      {vista === 'pagos' ? (
        <ComprobantesDePago buscar={q} alSeguir={(previo) => setPagando({ previo })} />
      ) : vista === 'facturas' ? (
        <TablaFacturas
          error={facturas.isError}
          facturas={(facturas.data ?? []).filter(
            (f) =>
              !q ||
              f.numero.includes(q) ||
              (f.cliente ?? '').toLowerCase().includes(q) ||
              (pedidoDe.get(f.pedido_id ?? '') ?? '').toLowerCase().includes(q),
          )}
          pedidoDe={pedidoDe}
          alCorregir={setEmitiendo}
          cargando={facturas.isLoading}
        />
      ) : ventas.isLoading ? (
        <Skeleton h={240} />
      ) : ventas.isError ? (
        <Alert color="red" variant="light" title="No se pudieron cargar los pedidos">
          Recargá la página. Si sigue igual, avisale a Administración.
        </Alert>
      ) : filas.length === 0 ? (
        <Paper withBorder>
          {' '}
          <Vacio
            icono={IconTruckDelivery}
            titulo={
              vista === 'despachar'
                ? 'No hay pedidos para despachar'
                : 'Todavía no salió nada'
            }
            descripcion={
              vista === 'despachar'
                ? 'Aparecen acá cuando Ventas los aprueba.'
                : 'Acá quedan los pedidos despachados.'
            }
          />
        </Paper>
      ) : (
        <Paper withBorder>
          <Table.ScrollContainer minWidth={640}>
            <Table verticalSpacing="sm" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Pedido</Table.Th>
                  <Table.Th>Cliente</Table.Th>
                  <Table.Th>{vista === 'despachar' ? 'Entrega' : 'Salió'}</Table.Th>
                  <Table.Th ta="right">Productos</Table.Th>
                  <Table.Th>Factura X</Table.Th>
                  <Table.Th />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {filas.map((v) => {
                  const fx = facturasDe.get(v.id) ?? [];
                  return (
                    <Table.Tr key={v.id}>
                      <Table.Td fw={600}>{v.numero}</Table.Td>
                      <Table.Td>{v.cliente}</Table.Td>
                      <Table.Td>
                        {vista === 'despachar'
                          ? v.fecha_entrega
                            ? fecha(v.fecha_entrega)
                            : '—'
                          : v.entregado_en
                            ? fechaHora(v.entregado_en)
                            : '—'}
                      </Table.Td>
                      <Table.Td ta="right">{numero(v.productos)}</Table.Td>
                      <Table.Td>
                        {fx.length ? (
                          fx.join(', ')
                        ) : (
                          <Text size="sm" c="dimmed">
                            {vista === 'despachar' ? '—' : 'sin factura'}
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td>
                        <Group gap="xs" justify="flex-end" wrap="nowrap">
                          <Button
                            size="sm"
                            variant={fx.length ? 'default' : 'light'}
                            leftSection={<IconReceipt size={18} />}
                            onClick={() =>
                              setEmitiendo({
                                pedidoId: v.id,
                                titulo: `Emitir factura · ${v.numero} · ${v.cliente}`,
                              })
                            }
                          >
                            Emitir factura
                          </Button>
                          <Button
                            size="sm"
                            variant="default"
                            leftSection={<IconFileInvoice size={18} />}
                            onClick={() => setCargando({ pedido: v.id })}
                          >
                            Cargar PDF
                          </Button>
                          <RemitoDePedido pedidoId={v.id} size="sm" variant="default" />
                          {vista === 'despachar' && cierraPedidos ? (
                            <Button
                              size="sm"
                              color="teal"
                              leftSection={<IconTruckDelivery size={18} />}
                              onClick={() => {
                                setObs('');
                                setBajarStock(false);
                                setDespachando(v);
                              }}
                            >
                              Despachado
                            </Button>
                          ) : null}
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Paper>
      )}

      <CargarFacturaX
        abierto={cargando !== null}
        cerrar={() => setCargando(null)}
        pedidos={aprobados}
        pedidoInicial={cargando?.pedido ?? null}
      />

      <EmitirFactura destino={emitiendo} cerrar={() => setEmitiendo(null)} />

      {pagando ? (
        <CargarComprobante previo={pagando.previo} cerrar={() => setPagando(null)} />
      ) : null}

      <Modal
        opened={despachando !== null}
        onClose={() => setDespachando(null)}
        title={
          despachando ? `Marcar ${despachando.numero} despachado` : 'Marcar despachado'
        }
        centered
      >
        <Stack gap="md">
          <Text size="sm">
            Cierra el pedido y libera lo reservado. No mueve stock: baja al cargar la
            factura X.
          </Text>
          <Textarea
            label="Observación (opcional)"
            placeholder="Lo retiró el cliente, se mandó por expreso…"
            autosize
            minRows={2}
            value={obs}
            onChange={(e) => setObs(e.currentTarget.value)}
          />
          <Checkbox
            size="md"
            label="Bajar también el stock (ajuste de stock)"
            description="Baja lo reservado ahora. Si después se carga la factura X, no descuenta dos veces."
            checked={bajarStock}
            onChange={(e) => setBajarStock(e.currentTarget.checked)}
          />
          <Group justify="flex-end">
            <Button variant="default" size="md" onClick={() => setDespachando(null)}>
              Volver
            </Button>
            <Button
              size="md"
              color="teal"
              loading={despachar.isPending}
              onClick={() =>
                despachar.mutate(
                  { id: despachando!.id, observacion: obs.trim(), bajarStock },
                  { onSuccess: () => setDespachando(null) },
                )
              }
            >
              Despachado
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}

function TablaFacturas({
  facturas,
  pedidoDe,
  alCorregir,
  cargando,
  error,
}: {
  facturas: FacturaXCargada[];
  pedidoDe: Map<string, string>;
  alCorregir: (d: DestinoFactura) => void;
  cargando: boolean;
  error: boolean;
}) {
  // Anula quien puede cargar facturas (20261127150000).
  const anula = useTieneRol(
    'DESPACHO',
    'VENTAS',
    'ADMINISTRACION',
    'GERENCIA_PRODUCCION',
    'GERENCIA',
  );
  const anular = useAnularFactura();
  const [anulando, setAnulando] = useState<FacturaXCargada | null>(null);
  const [motivo, setMotivo] = useState('');
  // «Corregir» una X: anularla y abrir la nueva con lo mismo.
  const [corregir, setCorregir] = useState(false);
  const [nota, setNota] = useState<DestinoNota | null>(null);
  const previa = useFacturaXParaImprimir(
    corregir && anulando && !anulando.pedido_id ? anulando.id : undefined,
  );
  const abrirAnulacion = (f: FacturaXCargada, conCorreccion: boolean) => {
    setMotivo('');
    setCorregir(conCorreccion);
    setAnulando(f);
  };
  function trasAnular() {
    if (corregir && anulando) {
      const titulo = `Corregir factura X ${anulando.numero}`;
      const p = previa.data;
      if (anulando.pedido_id)
        alCorregir({ pedidoId: anulando.pedido_id, titulo, tipos: ['X'] });
      else if (p) {
        const hoja = hojaFacturaX(p);
        alCorregir({
          pedidoId: null,
          titulo,
          tipos: ['X'],
          inicial: {
            canal: anulando.canal,
            cliente: anulando.cliente ?? '',
            condicion: p.emitida.condicion_venta,
            depositoId: p.deposito_id,
            consumidorFinal: p.consumidor_final,
            general: hoja.generalPct,
            lineas: hoja.renglones.flatMap((r) =>
              r.producto_id
                ? [
                    {
                      producto_id: r.producto_id,
                      cantidad: Number(r.cantidad),
                      precio: Number(r.precio_unitario ?? 0),
                      bonificacion: Number(r.bonificacion_pct ?? 0),
                    },
                  ]
                : [],
            ),
          },
        });
      }
    }
    setAnulando(null);
  }
  if (cargando) return <Skeleton h={240} />;
  if (error)
    return (
      <Alert color="red" variant="light" title="No se pudieron cargar las facturas">
        Recargá la página. Si sigue igual, avisale a Administración.
      </Alert>
    );
  if (facturas.length === 0)
    return (
      <Paper withBorder>
        <Vacio
          icono={IconFileInvoice}
          titulo="Todavía no hay facturas cargadas"
          descripcion="Hacé la primera con «Emitir factura» o «Cargar factura»."
        />
      </Paper>
    );
  return (
    <Paper withBorder>
      <Table.ScrollContainer minWidth={640}>
        <Table verticalSpacing="sm" highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Fecha</Table.Th>
              <Table.Th>Factura</Table.Th>
              <Table.Th>Canal</Table.Th>
              <Table.Th>Cliente</Table.Th>
              <Table.Th>Pedido</Table.Th>
              <Table.Th ta="right">Total</Table.Th>
              <Table.Th>Cargada</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {facturas.map((f) => (
              <Table.Tr key={f.id} opacity={f.anulada_en ? 0.6 : 1}>
                <Table.Td>{fecha(f.fecha)}</Table.Td>
                <Table.Td fw={600}>
                  {f.comprobante === 'NOTA_CREDITO'
                    ? 'NC '
                    : f.comprobante === 'NOTA_DEBITO'
                      ? 'ND '
                      : ''}
                  {f.tipo} {f.numero}
                  {f.concepto ? (
                    <Text size="xs" c="dimmed" fw={500}>
                      {textoConcepto(f.concepto)}
                    </Text>
                  ) : null}
                  {f.anulada_en ? (
                    <Text size="xs" c="red" fw={500}>
                      Anulada: {f.motivo_anulacion}
                    </Text>
                  ) : null}
                </Table.Td>
                <Table.Td>{CANAL[f.canal]}</Table.Td>
                <Table.Td>{f.cliente ?? '—'}</Table.Td>
                <Table.Td>
                  {f.pedido_id ? (pedidoDe.get(f.pedido_id) ?? '—') : '—'}
                </Table.Td>
                <Table.Td ta="right">
                  {f.total === null ? '—' : `$${numero(f.total, 2)}`}
                </Table.Td>
                <Table.Td>{fechaHora(f.cargada_en)}</Table.Td>
                <Table.Td>
                  <Group gap="xs" justify="flex-end" wrap="nowrap">
                    {f.emitida && !f.emitida.factura_id ? (
                      <Button
                        component={Link}
                        to={`/facturas-x/${f.id}/imprimir`}
                        size="sm"
                        variant="light"
                        leftSection={<IconPrinter size={16} />}
                      >
                        Ver / imprimir
                      </Button>
                    ) : null}
                    {f.anulada_en ? (
                      <Badge color="red" variant="light">
                        Anulada
                      </Badge>
                    ) : f.emitida?.factura_id ? (
                      <Text size="xs" c="dimmed">
                        De ARCA: se anula con nota de crédito, en el pedido
                      </Text>
                    ) : anula ? (
                      <>
                        {f.comprobante !== 'NOTA_CREDITO' &&
                        !['A', 'B', 'C'].includes(f.tipo) ? (
                          <Button
                            variant="light"
                            size="sm"
                            onClick={() =>
                              setNota({
                                origen: 'X',
                                id: f.id,
                                titulo: `${f.comprobante === 'NOTA_DEBITO' ? 'Nota de débito' : 'Factura'} ${f.tipo} ${f.numero}`,
                                deDebito: f.comprobante === 'NOTA_DEBITO',
                              })
                            }
                          >
                            Nota
                          </Button>
                        ) : null}
                        {f.emitida && f.comprobante === 'FACTURA' ? (
                          <Button
                            variant="light"
                            size="sm"
                            onClick={() => abrirAnulacion(f, true)}
                          >
                            Corregir
                          </Button>
                        ) : null}
                        <Button
                          variant="subtle"
                          color="red"
                          size="sm"
                          onClick={() => abrirAnulacion(f, false)}
                        >
                          Anular
                        </Button>
                      </>
                    ) : null}
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <ModalNota destino={nota} cerrar={() => setNota(null)} />
      <Modal
        opened={!!anulando}
        onClose={() => setAnulando(null)}
        title={
          anulando
            ? `${corregir ? 'Corregir' : 'Anular'} ${anulando.tipo} ${anulando.numero}`
            : ''
        }
        centered
      >
        <Stack>
          <Text size="sm">
            Queda anulada, con tu nombre y el motivo, y se deshace lo que movió del stock.{' '}
            {corregir
              ? 'Enseguida se abre la nueva para corregirla y emitirla.'
              : 'Después la podés cargar de nuevo, corregida.'}
          </Text>
          <Textarea
            label="Por qué se anula"
            placeholder="Ej.: era mayorista y se cargó como minorista"
            value={motivo}
            onChange={(e) => setMotivo(e.currentTarget.value)}
            autosize
            minRows={2}
            data-autofocus
          />
          <Group justify="flex-end">
            <Button variant="default" size="md" onClick={() => setAnulando(null)}>
              Cancelar
            </Button>
            <Button
              size="md"
              color="red"
              disabled={
                !motivo.trim() || (corregir && !anulando?.pedido_id && !previa.data)
              }
              loading={anular.isPending}
              onClick={() =>
                anulando &&
                anular.mutate(
                  { id: anulando.id, motivo: motivo.trim() },
                  { onSuccess: trasAnular },
                )
              }
            >
              {corregir ? 'Anular y hacer la nueva' : 'Anular'}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Paper>
  );
}
