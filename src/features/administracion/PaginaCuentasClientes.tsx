import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Modal,
  NumberInput,
  Paper,
  Select,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import {
  IconCash,
  IconFlag,
  IconInfoCircle,
  IconScale,
  IconUsers,
} from '@tabler/icons-react';
import { EncabezadoPagina } from '@/components/EncabezadoPagina';
import { useTieneRol } from '@/features/auth/sesion';
import { Vacio } from '@/components/Vacio';
import { fecha } from '@/lib/formato';
import {
  NOMBRE_COMPROBANTE,
  useClientes,
  type Factura,
} from '@/lib/consultasFacturacion';
import {
  MEDIOS_PAGO,
  nombreTipoCobro,
  pesos,
  periodoCuenta,
  saldoCorrido,
  saldoTexto,
  useAnularCobroCliente,
  useCuentaCorrienteCliente,
  useFacturasXSinCliente,
  useFacturasPendientes,
  useRegistrarCobro,
  useSaldosClientes,
  type MedioPago,
} from '@/lib/consultasAdministracion';
import {
  MONEDA,
  SelectCuenta,
  aNumero,
  ModalAnular,
  FiltroPeriodo,
  SelectorEmpresa,
  useEmpresas,
  ModalHistorial,
  ErrorDeCarga,
  r2,
} from './compartidos';
import { EstadoConciliacion, ModalConciliar } from './Conciliar';
import { DesgloseSaldo, ModalSaldoInicial } from './SaldoInicial';
import {
  ExportarCuentas,
  LADOS_CLIENTE,
  SaldoPorEmpresa,
  useColumnasSaldo,
} from './SaldosEmpresa';

/**
 * Cuenta corriente de clientes (§3 del documento de Administración):
 * facturación, cobranzas, deuda y antigüedad de saldos. Los cobros se imputan
 * a facturas; lo cobrado sin imputar queda a la vista como «cobrado sin
 * facturar» (§2.3). Lo que se debe por facturas X va aparte (D-notas-y-saldos-1).
 */
export function PaginaCuentasClientes() {
  const saldos = useSaldosClientes();
  const clientes = useClientes();
  const [elegido, setElegido] = useState<string | null>(null);
  // Qué saldo se tocó: la ficha abre desagregando ese.
  const [cual, setCual] = useState<string | null>(null);
  const abrir = (id: string | null, empresa: string | null = null) => {
    setCual(empresa);
    setElegido(id);
  };
  const filas = saldos.data ?? [];
  const sinCliente = useFacturasXSinCliente().data ?? [];
  const columnas = useColumnasSaldo(filas, LADOS_CLIENTE);
  const homologacion = filas.some((f) => Number(f.pendiente_homologacion) > 0);
  const nombre = (id: string | null) =>
    (clientes.data ?? []).find((c) => c.id === id)?.razon_social ?? '';

  return (
    <>
      <EncabezadoPagina
        titulo="Cuentas corrientes de clientes"
        acciones={
          <Group gap="sm">
            <ExportarCuentas
              de="clientes"
              encabezados={[
                'Cliente',
                ...columnas.excel.encabezados,
                'A/B hasta 30 días',
                'A/B 31 a 60',
                'A/B 61 a 90',
                'A/B más de 90',
                'Cobrado sin imputar',
              ]}
              filas={
                filas.length === 0
                  ? []
                  : [
                      ...filas.map((f, i) => [
                        f.razon_social,
                        ...columnas.excel.celdas(i),
                        Number(f.a_30 ?? 0),
                        Number(f.a_60 ?? 0),
                        Number(f.a_90 ?? 0),
                        Number(f.mas_90 ?? 0),
                        Number(f.cobrado_sin_imputar ?? 0),
                      ]),
                      ['Total', ...columnas.excel.total],
                    ]
              }
            />
            <Select
              className="no-imprimir"
              placeholder="Ir a un cliente"
              searchable
              w={280}
              data={(clientes.data ?? []).map((c) => ({
                value: c.id,
                label: c.razon_social,
              }))}
              value={elegido}
              onChange={(id) => abrir(id)}
            />
          </Group>
        }
      />
      <Stack gap="md">
        {homologacion ? (
          <Alert color="gray" variant="light" icon={<IconInfoCircle size={18} />}>
            Las facturas de homologación no son fiscales: no cuentan en los saldos.
          </Alert>
        ) : null}
        <Text size="sm" c="dimmed" className="no-imprimir">
          Tocá un saldo para ver de dónde sale. Lo de antes del 24/12/2026 entra como
          «Saldo inicial»; desde ese día suman las facturas, las notas y los cobros.
        </Text>
        {sinCliente.length > 0 ? (
          <Alert
            color="yellow"
            variant="light"
            icon={<IconInfoCircle size={18} />}
            title={`Facturas X sin cliente del padrón: ${sinCliente.length}`}
          >
            Suman{' '}
            {pesos(
              sinCliente.reduce(
                (a, f) =>
                  a +
                  // Una A o B que es un pago resta; su nota, suma.
                  ((f.comprobante === 'NOTA_CREDITO') !== (f.es_pago === true) ? -1 : 1) *
                    Number(f.total),
                0,
              ),
            )}{' '}
            y no están en ningún saldo:{' '}
            {[...new Set(sinCliente.map((f) => f.cliente ?? 'sin nombre'))]
              .slice(0, 8)
              .join(', ')}
            . Si alguno debe, dalo de alta en Clientes con ese mismo nombre.
          </Alert>
        ) : null}
        {saldos.isLoading ? (
          <Skeleton h={200} />
        ) : saldos.isError ? (
          <ErrorDeCarga error={saldos.error} />
        ) : filas.length === 0 ? (
          <Paper withBorder style={{ borderColor: 'var(--superficie-borde)' }}>
            <Vacio
              icono={IconUsers}
              titulo="Sin facturas ni cobros"
              descripcion="Se completa con las facturas autorizadas y los cobros."
            />
          </Paper>
        ) : (
          <Paper
            className="cuentas-listado"
            withBorder
            style={{ borderColor: 'var(--superficie-borde)', overflow: 'hidden' }}
          >
            <Table.ScrollContainer minWidth={1440}>
              <Table verticalSpacing="sm" highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Cliente</Table.Th>
                    {columnas.encabezado}
                    <Table.Th ta="right">A/B hasta 30 días</Table.Th>
                    <Table.Th ta="right">31 a 60</Table.Th>
                    <Table.Th ta="right">61 a 90</Table.Th>
                    <Table.Th ta="right">Más de 90</Table.Th>
                    <Table.Th ta="right">Cobrado sin imputar</Table.Th>
                    <Table.Th>Conciliación</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {filas.map((f, i) => (
                    <Table.Tr
                      key={f.cliente_id}
                      onClick={() => abrir(f.cliente_id)}
                      style={{ cursor: 'pointer' }}
                    >
                      <Table.Td fw={600}>{f.razon_social}</Table.Td>
                      {columnas.celdas(i, f.razon_social ?? '', (e) =>
                        abrir(f.cliente_id, e),
                      )}
                      <Table.Td ta="right" ff="monospace">
                        {pesos(f.a_30)}
                      </Table.Td>
                      <Table.Td ta="right" ff="monospace">
                        {pesos(f.a_60)}
                      </Table.Td>
                      <Table.Td ta="right" ff="monospace">
                        {pesos(f.a_90)}
                      </Table.Td>
                      <Table.Td ta="right" ff="monospace">
                        {Number(f.mas_90) > 0 ? (
                          <Badge color="red" variant="light" size="lg">
                            {pesos(f.mas_90)}
                          </Badge>
                        ) : (
                          pesos(0)
                        )}
                      </Table.Td>
                      <Table.Td ta="right" ff="monospace">
                        {Number(f.cobrado_sin_imputar) > 0
                          ? pesos(f.cobrado_sin_imputar)
                          : '—'}
                      </Table.Td>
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
                    <Table.Th colSpan={6} />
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
          <FichaCliente
            key={`${elegido}-${cual}`}
            clienteId={elegido}
            nombre={nombre(elegido)}
            empresaInicial={cual}
          />
        ) : null}
      </Modal>
    </>
  );
}

function FichaCliente({
  clienteId,
  nombre,
  empresaInicial,
}: {
  clienteId: string;
  nombre: string;
  empresaInicial: string | null;
}) {
  const empresas = useEmpresas();
  const cc = useCuentaCorrienteCliente(clienteId);
  // Cobran y anulan Administración, Gerencia y Ventas (D-clientes-cc-1).
  const puedeAnular = useTieneRol('ADMINISTRACION', 'GERENCIA', 'VENTAS');
  const veHistorial = useTieneRol(
    'DIRECCION_TECNICA',
    'GERENCIA',
    'ADMINISTRADOR_SISTEMA',
  );
  const [historial, setHistorial] = useState<{ id: string; ref: string } | null>(null);
  const anularCobro = useAnularCobroCliente();
  const [anulando, setAnulando] = useState<{ id: string; ref: string } | null>(null);
  const [cobrando, setCobrando] = useState(false);
  const cargaSaldo = useTieneRol('ADMINISTRACION', 'GERENCIA');
  const [inicial, setInicial] = useState(false);
  // Con clientes concilia solo Administración (pedido del 2026-12-28).
  const concilia = useTieneRol('ADMINISTRACION');
  const [conciliando, setConciliando] = useState(false);
  const [empresa, setEmpresa] = useState(empresaInicial);
  const movimientos = (cc.data ?? []).filter((m) => m.ambiente !== 'HOMOLOGACION');
  const elegidos = movimientos.filter(
    (m) => empresa === null || (m.empresa ?? '') === empresa,
  );
  const filas = saldoCorrido(elegidos);
  const [desdeCc, setDesdeCc] = useState<string | null>(null);
  const [hastaCc, setHastaCc] = useState<string | null>(null);
  const periodo = periodoCuenta(filas, desdeCc, hastaCc);
  return (
    <Stack gap="md">
      {puedeAnular ? (
        <Group>
          <Button leftSection={<IconCash size={18} />} onClick={() => setCobrando(true)}>
            Registrar cobro
          </Button>
          {concilia ? (
            <Button
              variant="default"
              leftSection={<IconScale size={18} />}
              disabled={!cc.isSuccess}
              onClick={() => setConciliando(true)}
            >
              Conciliar
            </Button>
          ) : null}
          {cargaSaldo ? (
            <Button
              variant="default"
              leftSection={<IconFlag size={18} />}
              onClick={() => setInicial(true)}
            >
              Saldo inicial
            </Button>
          ) : null}
        </Group>
      ) : null}
      <SaldoPorEmpresa
        movimientos={movimientos}
        lados={LADOS_CLIENTE}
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
        <Table.ScrollContainer minWidth={600}>
          <Table verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Fecha</Table.Th>
                <Table.Th>Movimiento</Table.Th>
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
                  <Table.Td colSpan={3}>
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
                      {m.movimiento === 'COBRO'
                        ? `Cobro · ${(m.detalle_tipo ?? '').toLowerCase()}`
                        : m.movimiento === 'RECIBO'
                          ? ['Recibo', nombreTipoCobro(m.detalle_tipo)]
                              .filter(Boolean)
                              .join(' · ')
                          : m.movimiento === 'SALDO_INICIAL'
                            ? 'Saldo inicial'
                            : m.movimiento === 'PASO_A_ARCA'
                              ? 'Factura X que pasó a ARCA'
                              : `${NOMBRE_COMPROBANTE[m.movimiento as Factura['comprobante']]} ${m.detalle_tipo}`}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {empresas.nombre(m.empresa)}
                      {m.referencia ? ` · ${m.referencia}` : ''}
                    </Text>
                    {m.movimiento === 'RECIBO' && m.cobro_id ? (
                      <Anchor
                        size="xs"
                        mr="sm"
                        component={Link}
                        to={`/recibos/${m.cobro_id}/imprimir`}
                        target="_blank"
                      >
                        Ver / imprimir
                      </Anchor>
                    ) : null}
                    {veHistorial && (m.cobro_id ?? m.factura_id) ? (
                      <Anchor
                        size="xs"
                        component="button"
                        onClick={() =>
                          setHistorial({
                            id: m.cobro_id ?? m.factura_id ?? '',
                            ref: m.referencia ?? '',
                          })
                        }
                      >
                        Historial
                      </Anchor>
                    ) : null}
                  </Table.Td>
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
                      {m.cobro_id ? (
                        <Button
                          size="compact-xs"
                          variant="subtle"
                          color="gray"
                          onClick={() =>
                            setAnulando({ id: m.cobro_id ?? '', ref: m.referencia ?? '' })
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
      <ModalHistorial
        registroId={historial?.id ?? null}
        titulo={`Historial ${historial?.ref ?? ''}`}
        onCerrar={() => setHistorial(null)}
      />
      {anulando === null ? null : (
        <ModalAnular
          abierto
          titulo={`Anular el cobro ${anulando.ref}`}
          explicacion="Se revierte el ingreso en la caja o el banco y la factura vuelve a quedar pendiente."
          cargando={anularCobro.isPending}
          onCerrar={() => setAnulando(null)}
          onAnular={(motivo) =>
            anularCobro.mutate(
              { id: anulando.id, motivo },
              { onSuccess: () => setAnulando(null) },
            )
          }
        />
      )}
      <ModalCobro
        clienteId={clienteId}
        cliente={nombre}
        abierto={cobrando}
        onCerrar={() => setCobrando(false)}
      />
      {conciliando ? (
        <ModalConciliar
          quien={{ clienteId }}
          nombre={nombre}
          movimientos={movimientos}
          onCerrar={() => setConciliando(false)}
        />
      ) : null}
      {inicial ? (
        <ModalSaldoInicial
          quien={{ clienteId }}
          nombre={nombre}
          onCerrar={() => setInicial(false)}
        />
      ) : null}
    </Stack>
  );
}

function ModalCobro({
  clienteId,
  cliente,
  abierto,
  onCerrar,
}: {
  clienteId: string;
  cliente: string;
  abierto: boolean;
  onCerrar: () => void;
}) {
  const facturas = useFacturasPendientes(abierto ? clienteId : null);
  const cobrar = useRegistrarCobro();
  const [cuenta, setCuenta] = useState<string | null>(null);
  const [medio, setMedio] = useState<MedioPago>('TRANSFERENCIA');
  const [importe, setImporte] = useState<number | string>('');
  const [referencia, setReferencia] = useState('');
  const [imputar, setImputar] = useState<Record<string, number | string>>({});
  // Sin nada elegido: que un cobro no caiga en la cuenta equivocada por costumbre.
  const [empresa, setEmpresa] = useState<string | null>(null);
  const filas = (facturas.data ?? []).filter(
    (f) => f.ambiente === 'PRODUCCION' && f.empresa === empresa,
  );
  const total = r2(aNumero(importe));
  // Solo lo imputado a facturas que se ven: una factura que ya no está pendiente no suma.
  const imputado = r2(
    filas.reduce((a, f) => a + aNumero(imputar[f.factura_id ?? ''] ?? 0), 0),
  );
  const excedido = filas.some(
    (f) => r2(aNumero(imputar[f.factura_id ?? ''] ?? 0)) > r2(Number(f.pendiente)),
  );

  return (
    <Modal
      opened={abierto}
      onClose={onCerrar}
      title={`Cobro a ${cliente}`}
      size="lg"
      centered
    >
      <Stack gap="md">
        <SelectorEmpresa
          titulo="¿A quién le paga?"
          value={empresa}
          onChange={setEmpresa}
        />
        <Group grow>
          <SelectCuenta value={cuenta} onChange={setCuenta} label="Entra a" />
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
            value={referencia}
            onChange={(e) => setReferencia(e.currentTarget.value)}
          />
        </Group>
        {filas.length > 0 ? (
          <Stack gap={4}>
            <Text fw={600} size="sm">
              ¿Qué facturas cancela?
            </Text>
            <Table verticalSpacing={4}>
              <Table.Tbody>
                {filas.map((f) => (
                  <Table.Tr key={f.factura_id}>
                    <Table.Td>
                      <Text size="sm">
                        {NOMBRE_COMPROBANTE[f.comprobante as Factura['comprobante']]}{' '}
                        {f.tipo} {String(f.punto_venta).padStart(4, '0')}-
                        {String(f.numero ?? 0).padStart(8, '0')}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {fecha(f.fecha)} ·{' '}
                        {f.dias === 1 ? 'hace 1 día' : `hace ${f.dias} días`} · debe{' '}
                        {pesos(f.pendiente)}
                      </Text>
                    </Table.Td>
                    <Table.Td w={160}>
                      <NumberInput
                        aria-label="Importe imputado"
                        {...MONEDA}
                        max={Number(f.pendiente)}
                        value={imputar[f.factura_id ?? ''] ?? ''}
                        onChange={(v) =>
                          setImputar({ ...imputar, [f.factura_id ?? '']: v })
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
              ? 'Elegí a quién le paga.'
              : empresa === 'X'
                ? 'Baja lo que debe en X, a cuenta.'
                : 'No hay facturas pendientes: el cobro queda sin imputar.'}
          </Text>
        )}
        {imputado > total ? (
          <Alert color="red" variant="light">
            Imputás {pesos(imputado)} y el cobro es de {pesos(total)}.
          </Alert>
        ) : total > imputado && total > 0 && filas.length > 0 ? (
          <Text size="xs" c="dimmed">
            {pesos(total - imputado)} quedan sin imputar.
          </Text>
        ) : null}
        <Group justify="flex-end">
          <Button
            loading={cobrar.isPending}
            disabled={!empresa || !cuenta || total <= 0 || imputado > total || excedido}
            onClick={() =>
              cuenta &&
              empresa &&
              cobrar.mutate(
                {
                  empresa,
                  clienteId,
                  cuentaId: cuenta,
                  importe: total,
                  medio,
                  imputaciones: filas
                    .map((f) => ({
                      facturaId: f.factura_id ?? '',
                      importe: aNumero(imputar[f.factura_id ?? ''] ?? 0),
                    }))
                    .filter((i) => i.facturaId && i.importe > 0),
                  referencia: referencia.trim() || null,
                },
                {
                  onSuccess: () => {
                    setImputar({});
                    setImporte('');
                    setReferencia('');
                    setEmpresa(null);
                    onCerrar();
                  },
                },
              )
            }
          >
            Registrar cobro
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
