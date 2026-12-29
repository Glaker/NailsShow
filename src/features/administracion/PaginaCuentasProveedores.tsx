import { useRef, useState } from 'react';
import {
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
  IconCash,
  IconFileInvoice,
  IconFlag,
  IconPlus,
  IconScale,
  IconUsersGroup,
} from '@tabler/icons-react';
import { EncabezadoPagina } from '@/components/EncabezadoPagina';
import { FormularioProveedor } from '@/features/maestros/PaginaProveedores';
import { Vacio } from '@/components/Vacio';
import { useProveedores } from '@/lib/consultas';
import { fecha, fechaISO, desdeCalendario } from '@/lib/formato';
import {
  discriminaIva,
  numeroComprobante,
  sugerirComprobante,
  useComprobantesProveedor,
  useRegistrarComprobanteProveedor,
  type TipoComprobanteProveedor,
} from '@/lib/consultasCompras';
import {
  pesos,
  periodoCuenta,
  saldoCorrido,
  saldoTexto,
  useAnularComprobante,
  useAnularPagoProveedor,
  useCuentaCorrienteProveedor,
  useSaldosProveedores,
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
import { LADOS_PROVEEDOR, SaldoPorEmpresa, useColumnasSaldo } from './SaldosEmpresa';
import { AdjuntarComprobante, ModalDocumento } from './DocumentoComprobante';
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
  const filas = saldos.data ?? [];
  const columnas = useColumnasSaldo(filas, LADOS_PROVEEDOR);
  const nombre = (id: string | null) =>
    (proveedores.data ?? []).find((p) => p.id === id)?.razon_social ?? '';

  return (
    <>
      <EncabezadoPagina
        titulo="Cuentas corrientes de proveedores"
        acciones={
          <Group gap="sm" wrap="wrap">
            <Button
              leftSection={<IconFileInvoice size={18} />}
              onClick={() => setCargar(true)}
            >
              Cargar factura
            </Button>
            <Button
              variant="default"
              leftSection={<IconPlus size={18} />}
              onClick={() => setNuevo(true)}
            >
              Nuevo proveedor
            </Button>
            <Select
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
      <Stack gap="lg">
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
                      <Table.Td fw={600}>{f.razon_social}</Table.Td>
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
    'pago' | 'comprobante' | 'conciliar' | 'inicial' | null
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
  const [documento, setDocumento] = useState<{ ruta: string; ref: string } | null>(null);
  const [historial, setHistorial] = useState<{ id: string; ref: string } | null>(null);
  const anularPago = useAnularPagoProveedor();
  const anularComp = useAnularComprobante();
  const [anulando, setAnulando] = useState<{
    tipo: 'pago' | 'comprobante';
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
                    {veHistorial && (m.pago_id ?? m.comprobante_id) ? (
                      <Anchor
                        size="xs"
                        component="button"
                        onClick={() =>
                          setHistorial({
                            id: m.pago_id ?? m.comprobante_id ?? '',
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
                      {m.pago_id || m.comprobante_id ? (
                        <Button
                          size="compact-xs"
                          variant="subtle"
                          color="gray"
                          onClick={() =>
                            setAnulando(
                              m.pago_id
                                ? { tipo: 'pago', id: m.pago_id, ref: m.referencia ?? '' }
                                : {
                                    tipo: 'comprobante',
                                    id: m.comprobante_id ?? '',
                                    ref: m.referencia ?? '',
                                  },
                            )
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
          titulo={
            anulando.tipo === 'pago'
              ? `Anular el pago ${anulando.ref}`
              : `Anular el comprobante ${anulando.ref}`
          }
          explicacion={
            anulando.tipo === 'pago'
              ? 'Se revierte el egreso de la caja o el banco y la deuda vuelve a la cuenta corriente.'
              : 'Si tiene pagos o notas de crédito vigentes, anulalos primero.'
          }
          cargando={anularPago.isPending || anularComp.isPending}
          onCerrar={() => setAnulando(null)}
          onAnular={(motivo) =>
            (anulando.tipo === 'pago' ? anularPago : anularComp).mutate(
              { id: anulando.id, motivo },
              { onSuccess: () => setAnulando(null) },
            )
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
  const [alta, setAlta] = useState(false);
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
        {proveedorId ? null : alta ? (
          <FormularioProveedor
            onListo={(creado) => {
              if (creado) elegirProveedor(creado.id);
              setAlta(false);
            }}
          />
        ) : (
          <Group gap="sm" align="flex-end">
            <Select
              label="Proveedor"
              withAsterisk
              searchable
              size="md"
              style={{ flex: 1, minWidth: 220 }}
              data={(proveedores.data ?? [])
                .filter((p) => p.activo)
                .map((p) => ({ value: p.id, label: p.razon_social }))}
              value={elegido}
              onChange={elegirProveedor}
            />
            <Button
              size="md"
              variant="default"
              leftSection={<IconPlus size={18} />}
              onClick={() => setAlta(true)}
            >
              Nuevo proveedor
            </Button>
          </Group>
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
