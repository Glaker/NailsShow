import { useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  NumberInput,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { Recibo } from '@/features/comercial/Recibo';
import { VerFactura } from '@/features/comercial/VerFactura';
import { AvisoTope } from '@/features/comercial/Emisores';
import { mensajeError } from '@/lib/consultas';
import { pesos, saldoTexto, useSaldosClientes } from '@/lib/consultasAdministracion';
import {
  claseFactura,
  formatearCuit,
  useClientes,
  useEmisores,
  useEmitirFactura,
  useFacturaDePagoEnCurso,
  useFacturadoEmisores,
  useGuardarCliente,
} from '@/lib/consultasFacturacion';
import { useEmitirFacturaX, type EmisionFacturaX } from '@/lib/consultasDespacho';
import { fecha as textoFecha, fechaISO } from '@/lib/formato';
import { ConteoNegativos } from './ConteoNegativos';
import { Lineas } from './LineasFactura';
import { ElegirDeposito, useDepositoSalida } from './OpcionesSalida';

/** Athene factura por concepto; lo decide la base (D-factura-concepto-1). */
const CUIT_ATHENE = '30717978575';
/** Lo que acepta ARCA para productos; la base valida lo mismo. */
const DIAS_ATRAS = 5;
const RECIBO = 'RECIBO';
/** El consumidor final sin identificar: si no está en el padrón, se da de alta al emitir. */
const ANONIMO = 'ANONIMO';

/**
 * Un pago que no es de un pedido (D-pago-sin-pedido-1): el cliente paga de más o
 * antes de pedir. Va a su cuenta con factura por el importe o con recibo.
 * Con «Consumidor final» es una venta de mostrador: además de la factura de
 * Athene sale la X, que baja el stock, y ninguna de las dos mueve la cuenta.
 */
export function PagoSinPedido({ alTerminar }: { alTerminar: () => void }) {
  const clientes = useClientes();
  const emisores = useEmisores();
  const facturado = useFacturadoEmisores();
  const saldos = useSaldosClientes();
  const emitir = useEmitirFactura();
  const emitirX = useEmitirFacturaX();
  const guardar = useGuardarCliente();
  const [elegido, setElegido] = useState<string | null>(null);
  const [empresa, setEmpresa] = useState<string | null>(null);
  const [mostrador, setMostrador] = useState(false);
  const [xHecha, setXHecha] = useState(false);
  const [deposito, setDeposito] = useState<string | null>(null);
  const salida = useDepositoSalida(deposito, 'BER');
  const [importe, setImporte] = useState<number | string>('');
  const [otroPago, setOtroPago] = useState(false);
  const dia = new Date();
  const hoy = fechaISO(dia)!;
  dia.setDate(dia.getDate() - DIAS_ATRAS);
  const desde = fechaISO(dia)!;
  const [fecha, setFecha] = useState(hoy);
  const enCurso = useFacturaDePagoEnCurso(elegido === ANONIMO ? null : elegido);

  const error = clientes.error ?? emisores.error;
  if (error)
    return (
      <Alert color="red" variant="light">
        No se pudieron leer los clientes: {mensajeError(error)}
      </Alert>
    );
  if (!clientes.data || !emisores.data) return <Skeleton h={240} />;

  const x = emitirX.data;
  const r = emitir.data;
  if (r?.estado === 'AUTORIZADA')
    return (
      <Stack gap="md">
        {x ? (
          <Alert color="estadoAprobado" variant="light">
            Factura X {x.numero}: el stock ya bajó.
          </Alert>
        ) : null}
        <VerFactura emitida={r} alTerminar={alTerminar} />
        {x?.negativos.length || x?.sin_catalogo ? (
          <ConteoNegativos resultado={x} alTerminar={alTerminar} />
        ) : null}
      </Stack>
    );

  const activos = clientes.data.filter((c) => c.activo);
  const anonimo = activos.find(
    (c) =>
      c.tipo_documento === 'SIN_IDENTIFICAR' &&
      c.razon_social.trim().toUpperCase() === 'CONSUMIDOR FINAL',
  );
  const cliente = activos.find((c) => c.id === elegido);
  const emisor = emisores.data.find((e) => e.id === empresa);
  const athene = emisor?.cuit_emisor === CUIT_ATHENE;
  const final = athene && mostrador;
  const conStock = final && !xHecha;
  const pendiente = conStock ? null : (enCurso.data ?? null);
  const pago = pendiente ? Number(pendiente.importe_total) : Number(importe) || 0;
  const debe = Number(saldos.data?.find((s) => s.cliente_id === elegido)?.saldo_x ?? 0);
  // Las demás empresas facturan por producto: sin pedido solo puede ser un anticipo.
  const noEsAnticipo = emisor && !athene && debe > 0;
  const clase = cliente
    ? claseFactura(cliente.condicion_iva, emisor?.condicion_iva)
    : 'B';
  const ocupado = emitir.isPending || emitirX.isPending || guardar.isPending;
  const falloPorRepetida =
    emitir.isError && mensajeError(emitir.error).includes('Si es otro pago');
  const quien = cliente?.razon_social ?? 'Consumidor final';

  const facturar = (clienteId: string, total: number, deposito = salida.id) =>
    emitir.mutate({
      clienteId,
      depositoId: deposito,
      emisorId:
        (pendiente &&
          emisores.data.find((e) => e.cuit_emisor === pendiente.cuit_emisor)?.id) ??
        emisor!.id,
      importe: total,
      fecha,
      ...(otroPago && { otroPago: true }),
      ...(final && { consumidorFinal: true }),
    });
  /** La X primero: si el stock no se puede mover, no sale una factura real. */
  const vender = async (e: EmisionFacturaX, clienteId: string | null) => {
    try {
      const id =
        clienteId ??
        anonimo?.id ??
        (
          await guardar.mutateAsync({
            id: null,
            datos: {
              razon_social: 'CONSUMIDOR FINAL',
              condicion_iva: 'CONSUMIDOR_FINAL',
              tipo_documento: 'SIN_IDENTIFICAR',
              numero_documento: '0',
              domicilio: null,
              localidad: null,
              provincia: null,
              email: null,
              activo: true,
            },
          })
        ).id;
      setElegido(id);
      const hecha = await emitirX.mutateAsync({ ...e, clienteId: id });
      // El mismo depósito de la X, también si hay que reintentar.
      setDeposito(e.depositoId ?? null);
      facturar(id, hecha.total, e.depositoId ?? null);
    } catch {
      /* El aviso ya lo dio la consulta que falló. */
    }
  };
  const confirmar = (total: number, seguir: () => void) =>
    modals.openConfirmModal({
      title:
        emisor?.ambiente === 'PRODUCCION'
          ? '¿Mandar esta factura a ARCA?'
          : '¿Emitir la factura de prueba?',
      children: (
        <Text size="sm">
          Factura {clase} a <b>{quien}</b> por <b>{pesos(total)}</b>, a nombre de{' '}
          <b>{emisor?.razon_social}</b>, con fecha {textoFecha(fecha)}.
          {conStock ? ' También baja el stock.' : ''}
          {emisor?.ambiente === 'PRODUCCION'
            ? ' Es real: después solo se corrige con nota de crédito.'
            : ''}
        </Text>
      ),
      labels: { confirm: 'Sí, emitir', cancel: 'Volver' },
      confirmProps: { color: 'azul' },
      onConfirm: seguir,
    });

  const falta = !cliente
    ? 'Elegí el cliente.'
    : !emisor
      ? 'Elegí a nombre de quién.'
      : noEsAnticipo
        ? 'Elegí otra opción para este pago.'
        : pago <= 0
          ? 'Poné cuánto pagó el cliente.'
          : fecha < desde || fecha > hoy
            ? `La fecha va del ${textoFecha(desde)} a hoy.`
            : null;
  const resultado =
    r || falloPorRepetida ? (
      <Alert
        color={r?.estado === 'RECHAZADA' ? 'estadoRechazado' : 'estadoEnAnalisis'}
        variant="light"
        title={
          !r
            ? 'Ya hay una factura por ese importe'
            : r.estado === 'RECHAZADA'
              ? 'ARCA rechazó el comprobante'
              : 'No se supo qué contestó ARCA'
        }
      >
        {r ? (
          r.motivo
        ) : (
          <Checkbox
            size="md"
            label="Es otro pago por el mismo importe"
            checked={otroPago}
            onChange={(e) => setOtroPago(e.currentTarget.checked)}
          />
        )}
      </Alert>
    ) : null;
  // La X ya salió: lo que falta es solo la factura, por ese mismo total.
  if (x && emisor && elegido)
    return (
      <Stack gap="md">
        <Alert
          color="estadoEnAnalisis"
          variant="light"
          title={`El stock ya bajó con la X ${x.numero}`}
        >
          Falta la factura de {emisor.razon_social} por {pesos(x.total)}. No cargues los
          productos de nuevo.
        </Alert>
        {resultado}
        <Group justify="flex-end">
          <Button size="md" variant="default" disabled={ocupado} onClick={alTerminar}>
            Dejarla para después
          </Button>
          <Button size="md" loading={ocupado} onClick={() => facturar(elegido, x.total)}>
            Emitir la factura
          </Button>
        </Group>
      </Stack>
    );

  return (
    <Stack gap="md">
      <Stack gap={6} role="group" aria-label="A nombre de">
        <Text size="sm" fw={600}>
          A nombre de
        </Text>
        <SimpleGrid cols={{ base: 1, xs: emisores.data.length + 1 }} spacing="xs">
          {[
            ...emisores.data.map((e) => ({
              id: e.id,
              nombre: e.razon_social ?? formatearCuit(e.cuit_emisor),
            })),
            { id: RECIBO, nombre: 'Recibo' },
          ].map((e) => (
            <Button
              key={e.id}
              size="md"
              variant={empresa === e.id ? 'filled' : 'default'}
              aria-pressed={empresa === e.id}
              disabled={ocupado}
              onClick={() => setEmpresa(e.id)}
            >
              {e.nombre}
            </Button>
          ))}
        </SimpleGrid>
      </Stack>
      {athene ? (
        <Checkbox
          size="md"
          label="Consumidor final (descuenta stock)"
          description="Venta de mostrador: elegís los productos y sale todo junto."
          checked={mostrador}
          disabled={ocupado}
          onChange={(e) => {
            setMostrador(e.currentTarget.checked);
            if (elegido === ANONIMO) setElegido(null);
          }}
        />
      ) : null}
      {final ? (
        <Checkbox
          size="md"
          label="La X ya está hecha: falta solo la factura"
          checked={xHecha}
          disabled={ocupado}
          onChange={(e) => setXHecha(e.currentTarget.checked)}
        />
      ) : null}
      <Select
        size="md"
        label="Cliente"
        placeholder="Buscalo por nombre"
        searchable
        limit={50}
        nothingFoundMessage="No está en el padrón: dalo de alta en Clientes."
        data={[
          ...(conStock && !anonimo
            ? [{ value: ANONIMO, label: 'CONSUMIDOR FINAL (sin identificar)' }]
            : []),
          ...activos.map((c) => ({ value: c.id, label: c.razon_social })),
        ]}
        value={elegido}
        disabled={ocupado}
        onChange={(v) => {
          setElegido(v);
          setOtroPago(false);
          emitir.reset();
        }}
      />
      {empresa === RECIBO ? (
        cliente ? (
          <Recibo
            key={cliente.id}
            pedido={{ id: null, cliente: cliente.razon_social, cliente_id: cliente.id }}
            alTerminar={alTerminar}
          />
        ) : (
          <Text size="sm" c="dimmed">
            Elegí el cliente.
          </Text>
        )
      ) : (
        <>
          {emisor ? (
            <AvisoTope
              facturado={(facturado.data ?? []).find((f) => f.emisor_id === emisor.id)}
            />
          ) : null}
          {emisor && !pendiente ? (
            <TextInput
              type="date"
              label="Fecha de la factura"
              size="md"
              min={desde}
              max={hoy}
              value={fecha}
              onChange={(e) => setFecha(e.currentTarget.value)}
            />
          ) : null}
          {conStock && elegido ? (
            <Lineas
              para={{ id: cliente?.id ?? '', nombre: quien }}
              inicial={{ canal: 'MINORISTA', cliente: '', condicion: null, lineas: [] }}
              enviando={ocupado}
              nota="Baja el stock y sale la factura por el total. No toca la cuenta del cliente."
              texto={`Emitir factura ${clase} y descontar stock`}
              enviar={(e, total) =>
                confirmar(total, () => void vender(e, cliente?.id ?? null))
              }
            />
          ) : conStock ? (
            <Text size="sm" c="dimmed">
              Elegí el cliente.
            </Text>
          ) : (
            <>
              {pendiente ? (
                <Alert
                  color="estadoEnAnalisis"
                  variant="light"
                  title="Hay una factura en curso"
                >
                  Es por {pesos(pago)}. «Reintentar» consulta si salió, y si no, la emite:
                  no se duplica.
                </Alert>
              ) : (
                <NumberInput
                  size="lg"
                  label="¿Cuánto pagó el cliente?"
                  description="Con IVA. Es el total de la factura."
                  withAsterisk
                  min={0}
                  decimalScale={2}
                  thousandSeparator="."
                  decimalSeparator=","
                  prefix="$ "
                  hideControls
                  allowNegative={false}
                  disabled={ocupado}
                  value={importe}
                  onChange={setImporte}
                />
              )}
              {emisor && !pendiente ? (
                <ElegirDeposito
                  salida={salida}
                  alElegir={setDeposito}
                  deshabilitado={ocupado}
                  detalle="Sale en la factura. El stock lo baja la X."
                />
              ) : null}
              {cliente && saldos.isSuccess && !final ? (
                <Text size="sm">
                  Deuda de {cliente.razon_social}: <b>{saldoTexto(debe)}</b>
                  {pago > 0 ? (
                    <>
                      {' '}
                      → queda <b>{saldoTexto(Math.round((debe - pago) * 100) / 100)}</b>
                    </>
                  ) : null}
                </Text>
              ) : null}
              {noEsAnticipo ? (
                <Alert
                  color="yellow"
                  variant="light"
                  title="Este cliente tiene deuda: no es un anticipo"
                >
                  {emisor.razon_social} factura por producto. Lo que ya se entregó se
                  factura desde el pedido, o se carga con «Recibo». Acá va solo lo que
                  paga por adelantado.
                </Alert>
              ) : emisor ? (
                <Text size="sm" c="dimmed">
                  La factura lleva un solo concepto,{' '}
                  {athene
                    ? 'PRODUCTOS DE BELLEZA PARA UÑAS'
                    : 'ANTICIPO A CUENTA DE MERCADERÍA'}
                  .{' '}
                  {final
                    ? 'Es a consumidor final: no toca la cuenta del cliente ni el stock.'
                    : 'Baja la deuda o deja saldo a favor, y no mueve stock.'}{' '}
                  Por el mismo pago no hagas además otra factura ni un recibo.
                </Text>
              ) : null}
              {resultado}
              <Group justify="space-between" wrap="wrap">
                <Text size="sm" c="dimmed">
                  {pendiente ? null : falta}
                </Text>
                <Button
                  size="md"
                  loading={ocupado}
                  disabled={
                    pendiente ? false : falta !== null || (falloPorRepetida && !otroPago)
                  }
                  onClick={() =>
                    pendiente
                      ? facturar(elegido!, pago)
                      : confirmar(pago, () => facturar(elegido!, pago))
                  }
                >
                  {pendiente ? 'Reintentar' : `Emitir factura ${clase}`}
                </Button>
              </Group>
            </>
          )}
        </>
      )}
    </Stack>
  );
}
