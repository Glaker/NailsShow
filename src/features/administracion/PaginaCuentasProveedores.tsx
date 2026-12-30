import { useRef, useState } from 'react';
import {
  ActionIcon,
  Anchor,
  Badge,
  Button,
  Group,
  Modal,
  NumberInput,
  Paper,
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import { DateInput } from '@mantine/dates';
import {
  IconArrowDown,
  IconArrowUp,
  IconCash,
  IconCreditCard,
  IconFileInvoice,
  IconFlag,
  IconPencil,
  IconPlus,
  IconScale,
  IconUsersGroup,
} from '@tabler/icons-react';
import { EncabezadoPagina } from '@/components/EncabezadoPagina';
import { EliminarProveedor } from '@/features/maestros/EliminarProveedor';
import { FormularioProveedor } from '@/features/maestros/PaginaProveedores';
import { Vacio } from '@/components/Vacio';
import { ROLES_CATALOGO, useProveedores } from '@/lib/consultas';
import { fecha, fechaISO, desdeCalendario } from '@/lib/formato';
import {
  discriminaIva,
  numeroComprobante,
  sugerirComprobante,
  textoResumen,
  useComprobantesProveedor,
  useRegistrarComprobanteProveedor,
  type RenglonResumen,
  type TipoComprobanteProveedor,
} from '@/lib/consultasCompras';
import {
  conSaldo,
  pesos,
  periodoCuenta,
  saldoCorrido,
  saldoTexto,
  useAnularAjusteProveedor,
  useAnularComprobante,
  useAnularPagoProveedor,
  useCuentaCorrienteProveedor,
  useSaldosProveedores,
  type TipoAjuste,
} from '@/lib/consultasAdministracion';
import { useTieneRol } from '@/features/auth/sesion';
import {
  FiltroPeriodo,
  MONEDA,
  SelectorEmpresa,
  useEmpresas,
  ModalAnular,
  ModalPagoProveedor,
  aNumero,
  ModalHistorial,
  ErrorDeCarga,
  r2,
} from './compartidos';
import { EstadoConciliacion, ModalConciliar } from './Conciliar';
import { DesgloseSaldo, ModalSaldoInicial } from './SaldoInicial';
import {
  ExportarCuentas,
  LADOS_PROVEEDOR,
  SaldoPorEmpresa,
  useColumnasSaldo,
} from './SaldosEmpresa';
import { AdjuntarComprobante, ModalDocumento } from './DocumentoComprobante';
import { ModalAjuste, ModalResumenBancario, SelectorProveedor } from './AjustesProveedor';
import { leerDocumento, type DocumentoLeido } from '@/lib/comprobanteCompra';

/**
 * Cuenta corriente de proveedores (§2.2 del documento de Administración):
 * facturas, notas de crédito, pagos, vencimientos y saldo, y la conciliación
 * contra el saldo que informa cada proveedor.
 */
export function PaginaCuentasProveedores() {
  const saldos = useSaldosProveedores();
  const proveedores = useProveedores();
  const [elegido, setElegido] = useState<string | null>(null);
  // Qué saldo se tocó: la ventana abre en esa empresa.
  const [cual, setCual] = useState<string | null>(null);
  const abrir = (id: string | null, empresa: string | null = null) => {
    setCual(empresa);
    setElegido(id);
  };
  const [nuevo, setNuevo] = useState(false);
  const [cargar, setCargar] = useState(false);
  const [otro, setOtro] = useState<'RESUMEN' | TipoAjuste | null>(null);
  const administra = useTieneRol('ADMINISTRACION', 'GERENCIA');
  // Uno eliminado sale de la lista, salvo que después le quede algún saldo.
  const eliminados = new Set(
    (proveedores.data ?? []).filter((p) => !p.activo).map((p) => p.id),
  );
  const [orden, setOrden] = useState<'SALDO' | 'AZ'>('SALDO');
  const puedeEditar = useTieneRol(...ROLES_CATALOGO);
  const [editando, setEditando] = useState<string | null>(null);
  const enEdicion = (proveedores.data ?? []).find((p) => p.id === editando);
  const visibles = (saldos.data ?? []).filter(
    (f) => !eliminados.has(f.proveedor_id ?? '') || conSaldo(f.por_empresa),
  );
  // La base los trae de mayor a menor saldo.
  const filas =
    orden === 'AZ'
      ? [...visibles].sort((a, b) =>
          (a.razon_social ?? '').localeCompare(b.razon_social ?? '', 'es'),
        )
      : visibles;
  const columnas = useColumnasSaldo(filas, LADOS_PROVEEDOR);
  const nombre = (id: string | null) =>
    (proveedores.data ?? []).find((p) => p.id === id)?.razon_social ?? '';

  return (
    <>
      <EncabezadoPagina
        titulo="Cuentas corrientes de proveedores"
        acciones={
          <Group gap="sm" wrap="wrap">
            <ExportarCuentas
              de="proveedores"
              encabezados={[
                'Proveedor',
                'CUIT',
                ...columnas.excel.encabezados,
                'Vencido',
                'Próximo vencimiento',
              ]}
              filas={
                filas.length === 0
                  ? []
                  : [
                      ...filas.map((f, i) => [
                        f.razon_social,
                        f.cuit,
                        ...columnas.excel.celdas(i),
                        Number(f.vencido ?? 0),
                        f.proximo_vencimiento ? fecha(f.proximo_vencimiento) : null,
                      ]),
                      ['Total', null, ...columnas.excel.total],
                    ]
              }
            />
            <Button
              className="no-imprimir"
              leftSection={<IconFileInvoice size={18} />}
              onClick={() => setCargar(true)}
            >
              Cargar factura
            </Button>
            {administra ? (
              <Group gap="sm" className="no-imprimir">
                <Button
                  variant="default"
                  leftSection={<IconCreditCard size={18} />}
                  onClick={() => setOtro('RESUMEN')}
                >
                  Resumen bancario
                </Button>
                <BotonesAjuste onElegir={setOtro} />
              </Group>
            ) : null}
            <Button
              className="no-imprimir"
              variant="default"
              leftSection={<IconPlus size={18} />}
              onClick={() => setNuevo(true)}
            >
              Nuevo proveedor
            </Button>
            <Select
              className="no-imprimir"
              placeholder="Ir a un proveedor"
              searchable
              w={280}
              data={(proveedores.data ?? [])
                .filter((p) => p.activo)
                .map((p) => ({ value: p.id, label: p.razon_social }))}
              value={elegido}
              onChange={(id) => abrir(id)}
            />
          </Group>
        }
      />
      <ModalComprobante abierto={cargar} onCerrar={() => setCargar(false)} />
      {otro === 'RESUMEN' ? (
        <ModalResumenBancario onCerrar={() => setOtro(null)} />
      ) : otro ? (
        <ModalAjuste tipo={otro} onCerrar={() => setOtro(null)} />
      ) : null}
      {/* Alta de proveedor: queda sin dictamen hasta que Dirección Técnica lo apruebe. */}
      <Modal
        opened={nuevo}
        onClose={() => setNuevo(false)}
        title="Nuevo proveedor"
        centered
        size="lg"
      >
        <Text size="sm" c="dimmed" mb="sm">
          Queda «sin dictamen» hasta que Dirección Técnica lo apruebe. Mientras tanto
          podés pagarle y cargarle comprobantes.
        </Text>
        <FormularioProveedor onListo={() => setNuevo(false)} />
      </Modal>
      <Modal
        opened={enEdicion !== undefined}
        onClose={() => setEditando(null)}
        title="Editar proveedor"
        centered
        size="lg"
      >
        {enEdicion ? (
          <FormularioProveedor
            key={enEdicion.id}
            proveedor={enEdicion}
            onListo={() => setEditando(null)}
          />
        ) : null}
      </Modal>
      <Stack gap="lg">
        <Group gap="sm" className="no-imprimir">
          <Text size="sm" fw={600}>
            Ordenar
          </Text>
          <SegmentedControl
            size="md"
            aria-label="Ordenar proveedores"
            value={orden}
            onChange={(v) => setOrden(v as 'SALDO' | 'AZ')}
            data={[
              { value: 'SALDO', label: 'Mayor deuda' },
              { value: 'AZ', label: 'De la A a la Z' },
            ]}
          />
        </Group>
        {saldos.isLoading ? (
          <Skeleton h={200} />
        ) : saldos.isError ? (
          <ErrorDeCarga error={saldos.error} />
        ) : filas.length === 0 ? (
          <Paper withBorder style={{ borderColor: 'var(--superficie-borde)' }}>
            <Vacio
              icono={IconUsersGroup}
              titulo="Sin movimientos con proveedores"
              descripcion="Tocá «Cargar factura» para cargar la primera."
            />
          </Paper>
        ) : (
          <Paper
            className="cuentas-listado"
            withBorder
            style={{ borderColor: 'var(--superficie-borde)', overflow: 'hidden' }}
          >
            <Table.ScrollContainer minWidth={1080}>
              <Table verticalSpacing="sm" highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Proveedor</Table.Th>
                    {columnas.encabezado}
                    <Table.Th ta="right">Vencido</Table.Th>
                    <Table.Th>Próximo vencimiento</Table.Th>
                    <Table.Th>Conciliación</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {filas.map((f, i) => (
                    <Table.Tr
                      key={f.proveedor_id}
                      onClick={() => abrir(f.proveedor_id)}
                      style={{ cursor: 'pointer' }}
                    >
                      <Table.Td fw={600}>
                        <Group gap={4} wrap="nowrap">
                          {f.proveedor_id && !eliminados.has(f.proveedor_id) ? (
                            <Group gap={0} wrap="nowrap" className="no-imprimir">
                              {puedeEditar ? (
                                <ActionIcon
                                  variant="subtle"
                                  size={44}
                                  title="Editar proveedor"
                                  aria-label={`Editar ${f.razon_social ?? ''}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditando(f.proveedor_id);
                                  }}
                                >
                                  <IconPencil size={20} />
                                </ActionIcon>
                              ) : null}
                              <EliminarProveedor
                                id={f.proveedor_id}
                                nombre={f.razon_social ?? ''}
                              />
                            </Group>
                          ) : null}
                          <span>
                            {f.razon_social}
                            {eliminados.has(f.proveedor_id ?? '') ? ' (eliminado)' : ''}
                          </span>
                        </Group>
                      </Table.Td>
                      {columnas.celdas(i, f.razon_social ?? '', (e) =>
                        abrir(f.proveedor_id, e),
                      )}
                      <Table.Td ta="right" ff="monospace">
                        {Number(f.vencido) > 0 ? (
                          <Badge color="red" variant="light" size="lg">
                            {pesos(f.vencido)}
                          </Badge>
                        ) : (
                          '—'
                        )}
                      </Table.Td>
                      <Table.Td>{fecha(f.proximo_vencimiento)}</Table.Td>
                      <Table.Td>
                        <EstadoConciliacion
                          porEmpresa={f.por_empresa}
                          conciliaciones={f.conciliaciones}
                        />
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
                <Table.Tfoot>
                  <Table.Tr>
                    <Table.Th>Total</Table.Th>
                    {columnas.pie}
                    <Table.Th colSpan={3} />
                  </Table.Tr>
                </Table.Tfoot>
              </Table>
            </Table.ScrollContainer>
          </Paper>
        )}
      </Stack>

      <Modal
        opened={elegido !== null}
        onClose={() => setElegido(null)}
        title={nombre(elegido)}
        size="xl"
        centered
      >
        {elegido ? (
          <FichaProveedor
            key={`${elegido}-${cual}`}
            proveedorId={elegido}
            nombre={nombre(elegido)}
            empresaInicial={cual}
          />
        ) : null}
      </Modal>
    </>
  );
}

function BotonesAjuste({ onElegir }: { onElegir: (tipo: TipoAjuste) => void }) {
  return (
    <>
      <Button
        variant="default"
        leftSection={<IconArrowUp size={18} />}
        onClick={() => onElegir('ACREEDOR')}
      >
        Ajuste acreedor
      </Button>
      <Button
        variant="default"
        leftSection={<IconArrowDown size={18} />}
        onClick={() => onElegir('DEUDOR')}
      >
        Ajuste deudor
      </Button>
    </>
  );
}

function FichaProveedor({
  proveedorId,
  nombre,
  empresaInicial,
}: {
  proveedorId: string;
  nombre: string;
  empresaInicial: string | null;
}) {
  const empresas = useEmpresas();
  const [empresa, setEmpresa] = useState(empresaInicial);
  const cc = useCuentaCorrienteProveedor(proveedorId);
  const [modal, setModal] = useState<
    'pago' | 'comprobante' | 'conciliar' | 'inicial' | TipoAjuste | null
  >(null);
  const puedeAnular = useTieneRol('ADMINISTRACION', 'GERENCIA');
  const veHistorial = useTieneRol(
    'DIRECCION_TECNICA',
    'GERENCIA',
    'ADMINISTRADOR_SISTEMA',
  );
  const comprobantes = useComprobantesProveedor({ proveedorId });
  const adjuntos = new Map(
    (comprobantes.data ?? []).flatMap((c) =>
      c.adjunto_ruta ? [[c.id, c.adjunto_ruta] as const] : [],
    ),
  );
  const resumenes = new Map(
    (comprobantes.data ?? []).flatMap((c) =>
      c.detalle ? [[c.id, textoResumen(c.detalle as RenglonResumen[])] as const] : [],
    ),
  );
  const [documento, setDocumento] = useState<{ ruta: string; ref: string } | null>(null);
  const [historial, setHistorial] = useState<{ id: string; ref: string } | null>(null);
  const anularPago = useAnularPagoProveedor();
  const anularComp = useAnularComprobante();
  const anularAjuste = useAnularAjusteProveedor();
  const [anulando, setAnulando] = useState<{
    tipo: 'pago' | 'comprobante' | 'ajuste';
    id: string;
    ref: string;
  } | null>(null);
  const elegidos = (cc.data ?? []).filter(
    (m) => empresa === null || (m.empresa ?? '') === empresa,
  );
  const filas = saldoCorrido(elegidos);
  const [desdeCc, setDesdeCc] = useState<string | null>(null);
  const [hastaCc, setHastaCc] = useState<string | null>(null);
  const periodo = periodoCuenta(filas, desdeCc, hastaCc);

  return (
    <Stack gap="md">
      <Group gap="sm">
        <Button leftSection={<IconCash size={18} />} onClick={() => setModal('pago')}>
          Registrar pago
        </Button>
        <Button
          variant="default"
          leftSection={<IconFileInvoice size={18} />}
          onClick={() => setModal('comprobante')}
        >
          Cargar comprobante
        </Button>
        {puedeAnular ? <BotonesAjuste onElegir={setModal} /> : null}
        <Button
          variant="default"
          leftSection={<IconScale size={18} />}
          disabled={!cc.isSuccess}
          onClick={() => setModal('conciliar')}
        >
          Conciliar
        </Button>
        {puedeAnular ? (
          <Button
            variant="default"
            leftSection={<IconFlag size={18} />}
            onClick={() => setModal('inicial')}
          >
            Saldo inicial
          </Button>
        ) : null}
      </Group>
      {modal === 'ACREEDOR' || modal === 'DEUDOR' ? (
        <ModalAjuste
          tipo={modal}
          proveedorId={proveedorId}
          nombre={nombre}
          onCerrar={() => setModal(null)}
        />
      ) : null}
      {modal === 'inicial' ? (
        <ModalSaldoInicial
          quien={{ proveedorId }}
          nombre={nombre}
          onCerrar={() => setModal(null)}
        />
      ) : null}
      <SaldoPorEmpresa
        movimientos={cc.data ?? []}
        lados={LADOS_PROVEEDOR}
        elegida={empresa}
        onElegir={setEmpresa}
      />
      <DesgloseSaldo movimientos={elegidos} />

      <FiltroPeriodo
        desde={desdeCc}
        hasta={hastaCc}
        onDesde={setDesdeCc}
        onHasta={setHastaCc}
        anterior={periodo.anterior}
        aFecha={periodo.aFecha}
      />
      {cc.isLoading ? (
        <Skeleton h={160} />
      ) : cc.isError ? (
        <ErrorDeCarga error={cc.error} />
      ) : filas.length === 0 ? (
        <Text size="sm" c="dimmed">
          Sin movimientos.
        </Text>
      ) : (
        <Table.ScrollContainer minWidth={680}>
          <Table verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Fecha</Table.Th>
                <Table.Th>Movimiento</Table.Th>
                <Table.Th>Vence</Table.Th>
                <Table.Th ta="right">Aumenta la deuda</Table.Th>
                <Table.Th ta="right">Baja la deuda</Table.Th>
                <Table.Th ta="right">Saldo</Table.Th>
                {puedeAnular ? <Table.Th /> : null}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {desdeCc ? (
                <Table.Tr>
                  <Table.Td>{fecha(desdeCc)}</Table.Td>
                  <Table.Td colSpan={4}>
                    <Text size="sm" fw={600}>
                      Saldo anterior
                    </Text>
                  </Table.Td>
                  <Table.Td ta="right" ff="monospace" fw={600}>
                    {saldoTexto(periodo.anterior)}
                  </Table.Td>
                </Table.Tr>
              ) : null}
              {periodo.visibles.map((m, i) => (
                <Table.Tr key={i}>
                  <Table.Td>{fecha(m.fecha)}</Table.Td>
                  <Table.Td>
                    <Text size="sm">
                      {m.movimiento === 'SALDO_INICIAL'
                        ? 'Saldo inicial'
                        : (m.detalle_tipo ?? '').replace(/_/g, ' ').toLowerCase()}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {empresas.nombre(m.empresa)}
                      {m.referencia ? ` · ${m.referencia}` : ''}
                    </Text>
                    {m.comprobante_id && resumenes.has(m.comprobante_id) ? (
                      <Text size="xs" c="dimmed">
                        {resumenes.get(m.comprobante_id)}
                      </Text>
                    ) : null}
                    {m.comprobante_id && adjuntos.has(m.comprobante_id) ? (
                      <Anchor
                        size="sm"
                        mr="sm"
                        component="button"
                        onClick={() =>
                          setDocumento({
                            ruta: adjuntos.get(m.comprobante_id!)!,
                            ref: m.referencia ?? '',
                          })
                        }
                      >
                        Ver documento
                      </Anchor>
                    ) : null}
                    {veHistorial && (m.pago_id ?? m.comprobante_id ?? m.ajuste_id) ? (
                      <Anchor
                        size="xs"
                        component="button"
                        onClick={() =>
                          setHistorial({
                            id: m.pago_id ?? m.comprobante_id ?? m.ajuste_id ?? '',
                            ref: m.referencia ?? '',
                          })
                        }
                      >
                        Historial
                      </Anchor>
                    ) : null}
                  </Table.Td>
                  <Table.Td>{fecha(m.vencimiento_pago)}</Table.Td>
                  <Table.Td ta="right" ff="monospace">
                    {Number(m.debe) ? pesos(m.debe) : ''}
                  </Table.Td>
                  <Table.Td ta="right" ff="monospace">
                    {Number(m.haber) ? pesos(m.haber) : ''}
                  </Table.Td>
                  <Table.Td ta="right" ff="monospace" fw={600}>
                    {saldoTexto(m.saldo)}
                  </Table.Td>
                  {puedeAnular ? (
                    <Table.Td>
                      {m.pago_id || m.comprobante_id || m.ajuste_id ? (
                        <Button
                          size="compact-xs"
                          variant="subtle"
                          color="gray"
                          onClick={() =>
                            setAnulando({
                              tipo: m.pago_id
                                ? 'pago'
                                : m.ajuste_id
                                  ? 'ajuste'
                                  : 'comprobante',
                              id: m.pago_id ?? m.ajuste_id ?? m.comprobante_id ?? '',
                              ref: m.referencia ?? '',
                            })
                          }
                        >
                          Anular
                        </Button>
                      ) : null}
                    </Table.Td>
                  ) : null}
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      <ModalDocumento
        ruta={documento?.ruta ?? null}
        titulo={`Comprobante ${documento?.ref ?? ''}`}
        onCerrar={() => setDocumento(null)}
      />
      <ModalHistorial
        registroId={historial?.id ?? null}
        titulo={`Historial ${historial?.ref ?? ''}`}
        onCerrar={() => setHistorial(null)}
      />
      {anulando === null ? null : (
        <ModalAnular
          abierto
          titulo={`Anular el ${anulando.tipo} ${anulando.ref}`}
          explicacion={
            {
              pago: 'Se revierte el egreso de la caja o el banco y la deuda vuelve a la cuenta corriente.',
              comprobante:
                'Si tiene pagos, notas de crédito o ajustes vigentes, anulalos primero.',
              ajuste: 'El saldo vuelve a como estaba antes del ajuste.',
            }[anulando.tipo]
          }
          cargando={
            anularPago.isPending || anularComp.isPending || anularAjuste.isPending
          }
          onCerrar={() => setAnulando(null)}
          onAnular={(motivo) =>
            ({ pago: anularPago, comprobante: anularComp, ajuste: anularAjuste })[
              anulando.tipo
            ].mutate({ id: anulando.id, motivo }, { onSuccess: () => setAnulando(null) })
          }
        />
      )}

      <ModalPagoProveedor
        proveedorId={proveedorId}
        proveedor={nombre}
        abierto={modal === 'pago'}
        onCerrar={() => setModal(null)}
      />
      <ModalComprobante
        proveedorId={proveedorId}
        abierto={modal === 'comprobante'}
        onCerrar={() => setModal(null)}
      />
      {modal === 'conciliar' ? (
        <ModalConciliar
          quien={{ proveedorId }}
          nombre={nombre}
          movimientos={cc.data ?? []}
          onCerrar={() => setModal(null)}
        />
      ) : null}
    </Stack>
  );
}

const TIPOS: { value: TipoComprobanteProveedor; label: string }[] = [
  { value: 'FACTURA_A', label: 'Factura A' },
  { value: 'FACTURA_B', label: 'Factura B' },
  { value: 'FACTURA_C', label: 'Factura C' },
  { value: 'NOTA_CREDITO_A', label: 'NC A' },
  { value: 'NOTA_CREDITO_B', label: 'NC B' },
  { value: 'NOTA_CREDITO_C', label: 'NC C' },
  { value: 'SIN_FACTURA', label: 'Sin factura' },
];

/**
 * Comprobante que llega aparte de la recepción: servicio, factura tardía, NC.
 * Con `recepcionId` queda vinculado a esa recepción («Facturas por cargar»).
 * Sin `proveedorId` se elige acá («Cargar factura»).
 *
 * Los campos en `null` (o `undefined`) no se tocaron: muestran lo sugerido
 * según la última factura del proveedor, y cambian solos si cambia de proveedor.
 */
export function ModalComprobante({
  proveedorId,
  recepcionId = null,
  abierto,
  onCerrar,
}: {
  proveedorId?: string;
  recepcionId?: string | null;
  abierto: boolean;
  onCerrar: () => void;
}) {
  const registrar = useRegistrarComprobanteProveedor();
  const [elegido, setElegido] = useState<string | null>(null);
  const prov = proveedorId ?? elegido ?? '';
  const comprobantes = useComprobantesProveedor({ proveedorId: prov });
  const sugerido = prov ? sugerirComprobante(comprobantes.data ?? []) : null;
  const [tipoPuesto, setTipo] = useState<TipoComprobanteProveedor | null>(null);
  const [pvPuesto, setPv] = useState<number | string | null>(null);
  const [num, setNum] = useState<number | string>('');
  const [dia, setDia] = useState<Date | null>(new Date());
  const [vencePuesto, setVence] = useState<Date | null | undefined>(undefined);
  const [neto, setNeto] = useState<number | string>('');
  const [ivaPuesto, setIva] = useState<number | string | null>(null);
  const [alicuotaPuesta, setAlicuota] = useState<string | null>(null);
  const [otros, setOtros] = useState<number | string>('');
  const [total, setTotal] = useState<number | string>('');
  const [asociada, setAsociada] = useState<string | null>(null);
  const [obsPuesta, setObs] = useState<string | null>(null);
  const [empresaPuesta, setEmpresa] = useState<string | null>(null);
  const empresas = useEmpresas();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [leido, setLeido] = useState<DocumentoLeido | null>(null);
  const [errorDoc, setErrorDoc] = useState<string | null>(null);
  // Si se cambia el archivo mientras se lee, vale solo la última lectura.
  const lectura = useRef(0);
  const proveedores = useProveedores();
  const cuit = proveedores.data?.find((p) => p.id === prov)?.cuit ?? null;
  const elegirProveedor = (id: string | null) => {
    setElegido(id);
    setAsociada(null);
  };

  const tipo = tipoPuesto ?? sugerido?.tipo ?? 'FACTURA_A';
  const pv = pvPuesto ?? sugerido?.punto_venta ?? '';
  const empresa =
    empresaPuesta ?? empresas.ids.find((id) => id === sugerido?.empresa) ?? null;
  const obs = obsPuesta ?? sugerido?.observacion ?? '';
  const plazo = sugerido?.plazo ?? null;
  const vence =
    vencePuesto !== undefined
      ? vencePuesto
      : dia && plazo !== null
        ? new Date(dia.getFullYear(), dia.getMonth(), dia.getDate() + plazo)
        : null;
  // Con el IVA escrito (o leído del documento) la alícuota es «a mano».
  const alicuota =
    ivaPuesto !== null
      ? 'mano'
      : (alicuotaPuesta ?? String(sugerido?.alicuota ?? 'mano'));
  const iva =
    ivaPuesto ??
    (alicuota === 'mano' || neto === ''
      ? ''
      : r2((aNumero(neto) * Number(alicuota)) / 100));

  const adjuntar = async (nuevo: File | null) => {
    const turno = ++lectura.current;
    setArchivo(null);
    setLeido(null);
    setErrorDoc(null);
    setLeyendo(nuevo !== null);
    if (!nuevo) return;
    try {
      const doc = await leerDocumento(nuevo, true);
      if (turno !== lectura.current) return;
      setArchivo(nuevo);
      setLeido(doc);
      const q = doc.qr;
      const delQr = proveedores.data?.find(
        (p) => p.activo && p.cuit?.replace(/\D/g, '') === q?.cuit,
      );
      if (!proveedorId && delQr) setElegido((antes) => antes ?? delQr.id);
      if (!q?.tipo) return;
      setTipo(q.tipo);
      setAsociada(null);
      if (q.receptor && empresas.ids.includes(q.receptor)) setEmpresa(q.receptor);
      setPv(q.punto_venta);
      setNum(q.numero);
      setDia(desdeCalendario(q.fecha));
      // Lo que no se leyó queda vacío: nunca un importe de otra factura.
      setTotal(q.enPesos && !discriminaIva(q.tipo) ? q.total : '');
      setNeto(q.enPesos ? (doc.importes?.neto ?? '') : '');
      setIva(q.enPesos ? (doc.importes?.iva ?? null) : null);
      setOtros(q.enPesos ? doc.importes?.otros || '' : '');
    } catch (e) {
      if (turno !== lectura.current) return;
      setErrorDoc(
        e instanceof Error && e.message ? e.message : 'No se pudo abrir el archivo.',
      );
    } finally {
      if (turno === lectura.current) setLeyendo(false);
    }
  };
  const conIva = discriminaIva(tipo);
  const esNc = tipo.startsWith('NOTA_CREDITO');
  const sinFactura = tipo === 'SIN_FACTURA';
  const importe = r2(
    conIva ? aNumero(neto) + aNumero(iva) + aNumero(otros) : aNumero(total),
  );
  const facturasMismaClase = (comprobantes.data ?? []).filter(
    (c) => !c.anulado_en && c.tipo === `FACTURA_${tipo.slice(-1)}`,
  );
  const totalQr = leido?.qr?.enPesos ? leido.qr.total : null;
  const noCierra = totalQr !== null && importe > 0 && Math.abs(importe - totalQr) >= 0.01;
  const valido =
    prov !== '' &&
    !leyendo &&
    (esNc || empresa !== null) &&
    (sinFactura || (aNumero(pv) > 0 && aNumero(num) > 0 && importe > 0)) &&
    (!conIva || (neto !== '' && iva !== '')) &&
    (!esNc || asociada !== null);

  return (
    <Modal
      opened={abierto}
      onClose={onCerrar}
      title={proveedorId ? 'Cargar comprobante' : 'Cargar factura'}
      size="lg"
      centered
    >
      <Stack gap="md">
        {proveedorId ? null : (
          <SelectorProveedor value={elegido} onChange={elegirProveedor} />
        )}
        {sugerido ? (
          <Text size="sm" c="dimmed" role="status">
            Sugerido según la última factura: revisalo.
          </Text>
        ) : null}
        <AdjuntarComprobante
          archivo={archivo}
          leyendo={leyendo}
          leido={leido}
          error={errorDoc}
          proveedorCuit={cuit}
          onArchivo={(a) => void adjuntar(a)}
        />
        <SegmentedControl
          fullWidth
          value={tipo}
          onChange={(v) => {
            setTipo(v as TipoComprobanteProveedor);
            // La factura que corrige es de la misma letra: al cambiar de letra ya no vale.
            setAsociada(null);
          }}
          data={TIPOS}
        />
        {esNc ? null : (
          <SelectorEmpresa
            titulo="¿A nombre de quién está?"
            value={empresa}
            onChange={setEmpresa}
          />
        )}
        {sinFactura ? null : (
          <Group grow>
            <NumberInput
              label="Punto de venta"
              min={1}
              allowDecimal={false}
              value={pv}
              onChange={setPv}
            />
            <NumberInput
              label="Número"
              min={1}
              allowDecimal={false}
              value={num}
              onChange={setNum}
            />
          </Group>
        )}
        <Group grow>
          <DateInput
            label="Fecha"
            valueFormat="DD/MM/YYYY"
            value={dia}
            onChange={(v) => setDia(desdeCalendario(v))}
          />
          <DateInput
            label="Vence el pago"
            valueFormat="DD/MM/YYYY"
            clearable
            value={vence}
            onChange={(v) => setVence(desdeCalendario(v))}
          />
        </Group>
        {conIva ? (
          <Group grow align="flex-end">
            <NumberInput
              label="Neto gravado"
              {...MONEDA}
              value={neto}
              onChange={setNeto}
            />
            <Select
              label="Alícuota"
              allowDeselect={false}
              data={[
                { value: '21', label: '21 %' },
                { value: '10.5', label: '10,5 %' },
                { value: '27', label: '27 %' },
                { value: 'mano', label: 'A mano' },
              ]}
              value={alicuota}
              onChange={(v) => {
                setAlicuota(v);
                // «A mano» arranca con lo que se ve.
                setIva(v === 'mano' ? iva : null);
              }}
            />
            <NumberInput label="IVA" {...MONEDA} value={iva} onChange={setIva} />
            <NumberInput label="Otros" {...MONEDA} value={otros} onChange={setOtros} />
          </Group>
        ) : (
          <NumberInput label="Total" {...MONEDA} value={total} onChange={setTotal} />
        )}
        {esNc ? (
          <Select
            label="Corrige la factura"
            withAsterisk
            data={facturasMismaClase.map((c) => ({
              value: c.id,
              label: `${numeroComprobante(c)} · ${fecha(c.fecha)} · ${pesos(c.importe_total)}`,
            }))}
            value={asociada}
            onChange={setAsociada}
          />
        ) : null}
        <TextInput
          label="Concepto / observación"
          value={obs}
          onChange={(e) => setObs(e.currentTarget.value)}
        />
        {noCierra ? (
          <Text size="sm" c="red" role="status">
            La factura dice {pesos(totalQr)} y acá suma {pesos(importe)}: revisá los
            importes.
          </Text>
        ) : null}
        <Group justify="space-between">
          <Text fw={600}>Total {pesos(importe)}</Text>
          <Button
            loading={registrar.isPending}
            disabled={!valido}
            onClick={() => {
              const f = fechaISO(dia);
              const v = fechaISO(vence);
              registrar.mutate(
                {
                  proveedor_id: prov,
                  recepcion_id: recepcionId,
                  tipo,
                  // La nota de crédito toma la empresa de la factura que corrige.
                  empresa: esNc ? null : empresa,
                  punto_venta: sinFactura ? null : aNumero(pv),
                  numero: sinFactura ? null : aNumero(num),
                  ...(f ? { fecha: f } : {}),
                  vencimiento_pago: v,
                  importe_neto: conIva ? aNumero(neto) : null,
                  importe_iva: conIva ? aNumero(iva) : null,
                  importe_otros: conIva ? aNumero(otros) : null,
                  importe_total: total === '' && !conIva ? null : importe,
                  comprobante_asociado_id: esNc ? asociada : null,
                  observacion: obs.trim() || null,
                  adjunto: archivo,
                },
                {
                  onSuccess: () => {
                    void adjuntar(null);
                    // El modal queda montado: sin limpiar, el próximo comprobante
                    // arranca con los datos de este.
                    setElegido(null);
                    setTipo(null);
                    setPv(null);
                    setNum('');
                    setNeto('');
                    setIva(null);
                    setAlicuota(null);
                    setOtros('');
                    setTotal('');
                    setVence(undefined);
                    setAsociada(null);
                    setEmpresa(null);
                    setObs(null);
                    onCerrar();
                  },
                },
              );
            }}
          >
            Cargar
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
