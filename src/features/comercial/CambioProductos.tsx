import { useMemo, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Button,
  Group,
  NumberInput,
  Select,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import { IconCheck, IconPlus, IconTrash, IconX } from '@tabler/icons-react';
import { fechaHora, numero } from '@/lib/formato';
import {
  useProponerCambio,
  useResolverCambio,
  type DatosCambio,
} from '@/lib/consultasCambio';
import { ajustar, sugerir, totalPedido, type Cantidades } from '@/lib/sugerirCambio';

const pesos = (n: number) => `$ ${numero(n, 2)}`;

/** Lo que el cliente aceptó y va en la A o B: si ya salió con la X, eso. */
// eslint-disable-next-line react-refresh/only-export-components
export const confirmadoParaFacturar = (d: DatosCambio) => {
  const ok = d.cambios.filter((c) => c.estado === 'CONFIRMADO');
  return (
    (d.entregado.length > 0 ? ok.find((c) => c.desde_x) : undefined) ??
    ok.find((c) => !c.desde_x)
  );
};

/** Si antes de la A o B hace falta la respuesta del cliente. */
// eslint-disable-next-line react-refresh/only-export-components
export function faltaCliente(d: DatosCambio): boolean {
  if (d.cambios.some((c) => c.estado === 'PROPUESTO')) return true;
  const ok = confirmadoParaFacturar(d);
  if (d.x_distinta && !ok) return true;
  if (!d.restringido && !ok) return false;
  if (ok && d.entregado.length > 0)
    // La X salió con otra cosa que lo confirmado.
    return (
      ok.renglones.length !== d.entregado.length ||
      ok.renglones.some(
        (r) =>
          d.entregado.find((e) => e.producto_id === r.producto_id)?.cantidad !==
          r.cantidad,
      )
    );
  if (ok) return false;
  return d.pedido.some((r) => !r.habilitado);
}

/**
 * Productos que se le ofrecen al cliente cuando la empresa no puede facturar
 * todo el pedido (D-cambio-cliente-1). La A o B recién se habilita con
 * «Confirmado por el cliente»; lo confirmado es también lo que se entrega.
 */
export function CambioProductos({
  datos,
  pedidoId,
  emisorId,
  empresa,
}: {
  datos: DatosCambio;
  pedidoId: string;
  emisorId: string;
  empresa: string;
}) {
  const resolver = useResolverCambio();
  const propuesto = datos.cambios.find((c) => c.estado === 'PROPUESTO');
  if (!propuesto)
    return datos.entregado.length > 0 ? (
      <SegunX datos={datos} pedidoId={pedidoId} emisorId={emisorId} empresa={empresa} />
    ) : (
      <Armar
        // Tras un rechazo arranca con otra combinación.
        key={datos.cambios.length}
        datos={datos}
        pedidoId={pedidoId}
        emisorId={emisorId}
        empresa={empresa}
      />
    );
  return (
    <Stack gap="md">
      <Alert color="yellow" variant="light" title="Falta la respuesta del cliente">
        Propuesta del {fechaHora(propuesto.creado_en)} por {pesos(propuesto.total)}, el
        mismo importe.
      </Alert>
      <Table verticalSpacing="xs">
        <Table.Tbody>
          {propuesto.renglones.map((r) => (
            <Table.Tr key={r.producto_id}>
              <Table.Td>
                <Producto codigo={r.codigo} descripcion={r.descripcion} />
              </Table.Td>
              <Table.Td ta="right">{numero(r.cantidad)}</Table.Td>
              <Table.Td ta="right">{pesos(r.subtotal)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Group grow>
        <Button
          size="md"
          variant="light"
          color="estadoRechazado"
          leftSection={<IconX size={18} />}
          disabled={resolver.isPending}
          onClick={() => resolver.mutate({ id: propuesto.id, confirma: false })}
        >
          Rechazado por el cliente
        </Button>
        <Button
          size="md"
          color="estadoAprobado"
          leftSection={<IconCheck size={18} />}
          loading={resolver.isPending}
          onClick={() => resolver.mutate({ id: propuesto.id, confirma: true })}
        >
          Confirmado por el cliente
        </Button>
      </Group>
    </Stack>
  );
}

function Producto({ codigo, descripcion }: { codigo: string; descripcion: string }) {
  return (
    <>
      <Text size="sm" fw={600}>
        {codigo}
      </Text>
      <Text size="xs" c="dimmed">
        {descripcion}
      </Text>
    </>
  );
}

interface Partes {
  datos: DatosCambio;
  pedidoId: string;
  emisorId: string;
  empresa: string;
}

/** La mercadería ya salió: la factura lleva eso, no otra cosa. */
function SegunX({ datos, pedidoId, emisorId, empresa }: Partes) {
  const proponer = useProponerCambio();
  const no = datos.entregado.filter((r) => !r.habilitado);
  if (no.length > 0)
    return (
      <Alert
        color="yellow"
        variant="light"
        title="La factura X ya entregó otros productos"
      >
        {empresa} no puede facturar {no.map((r) => r.codigo).join(', ')}. Si todavía no
        salieron, tocá «Corregir» en la X (Despacho) y después proponé el cambio. Si ya
        salieron, cargá el pago en «Recibo»: baja la deuda y le das su comprobante.
      </Alert>
    );
  return (
    <Stack gap="md">
      <Text size="sm">La factura X entregó esto. La A o B va por lo mismo:</Text>
      <Table verticalSpacing="xs">
        <Table.Tbody>
          {datos.entregado.map((r) => (
            <Table.Tr key={r.producto_id}>
              <Table.Td>
                <Producto codigo={r.codigo} descripcion={r.descripcion} />
              </Table.Td>
              <Table.Td ta="right">{numero(r.cantidad)}</Table.Td>
              <Table.Td ta="right">{pesos(r.importe)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Button
        size="md"
        style={{ alignSelf: 'flex-end' }}
        loading={proponer.isPending}
        onClick={() => proponer.mutate({ pedidoId, emisorId })}
      >
        Consultar al cliente
      </Button>
    </Stack>
  );
}

function Armar({ datos, pedidoId, emisorId, empresa }: Partes) {
  const proponer = useProponerCambio();
  const sugerida = useMemo(
    () =>
      sugerir(
        datos.pedido,
        datos.ofrecibles,
        datos.cambios
          .filter((c) => c.estado === 'RECHAZADO')
          .map((c) =>
            Object.fromEntries(c.renglones.map((r) => [r.producto_id, r.cantidad])),
          ),
      ),
    [datos],
  );
  const [cambios, setCambios] = useState<Record<string, number | string> | null>(null);
  const van: Record<string, number | string> =
    cambios ??
    sugerida?.cantidades ??
    Object.fromEntries(
      datos.pedido.filter((r) => r.habilitado).map((r) => [r.producto_id, r.cantidad]),
    );
  const cantidades: Cantidades = Object.fromEntries(
    Object.entries(van).map(([id, n]) => [id, Number(n) || 0]),
  );
  const cuenta = ajustar(cantidades, datos.pedido, datos.ofrecibles);
  const lineas = 'lineas' in cuenta ? cuenta.lineas : null;
  const nombre = new Map(
    [...datos.pedido, ...datos.ofrecibles].map((r) => [r.producto_id, r]),
  );
  const stock = new Map(datos.ofrecibles.map((o) => [o.producto_id, o]));
  const salen = datos.pedido.filter((r) => !r.habilitado);
  const rechazos = datos.cambios.filter((c) => c.estado === 'RECHAZADO').length;

  return (
    <Stack gap="md">
      <Alert color="blue" variant="light">
        {empresa} no puede facturar {salen.map((r) => r.codigo).join(', ')}.{' '}
        {sugerida
          ? `${rechazos ? 'Otra opción' : 'Una opción'} para ofrecerle al cliente por el mismo importe. Podés cambiar productos y cantidades.`
          : 'No encontramos una combinación con el stock que hay: armala a mano.'}
      </Alert>
      <Table.ScrollContainer minWidth={560}>
        <Table verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Producto</Table.Th>
              <Table.Th>Cantidad</Table.Th>
              <Table.Th ta="right">Hay en {datos.deposito ?? 'el depósito'}</Table.Th>
              <Table.Th ta="right">Importe</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {Object.entries(van).map(([id, n]) => {
              const p = nombre.get(id);
              const l = lineas?.find((x) => x.producto_id === id);
              const s = stock.get(id);
              const falta = (s?.en_deposito ?? 0) < Number(n);
              return (
                <Table.Tr key={id}>
                  <Table.Td>
                    <Producto
                      codigo={p?.codigo ?? ''}
                      descripcion={p?.descripcion ?? ''}
                    />
                  </Table.Td>
                  <Table.Td>
                    <NumberInput
                      size="md"
                      w={110}
                      min={0}
                      allowDecimal={false}
                      allowNegative={false}
                      aria-label={`Cantidad de ${p?.codigo}`}
                      value={n}
                      onChange={(v) => {
                        // Mantine también avisa al montarse: solo cuenta un cambio.
                        if (Number(v) !== Number(n)) setCambios({ ...van, [id]: v });
                      }}
                    />
                  </Table.Td>
                  <Table.Td ta="right">
                    <Text size="sm" c={falta ? 'estadoEnAnalisis' : 'inherit'}>
                      {numero(s?.en_deposito ?? 0)}
                      {falta && s && s.en_total > s.en_deposito
                        ? ` (${numero(s.en_total)} en total)`
                        : ''}
                    </Text>
                  </Table.Td>
                  <Table.Td ta="right">{l ? pesos(l.subtotal) : '—'}</Table.Td>
                  <Table.Td>
                    <ActionIcon
                      size="lg"
                      variant="subtle"
                      color="red"
                      aria-label={`Quitar ${p?.codigo}`}
                      onClick={() =>
                        setCambios(
                          Object.fromEntries(
                            Object.entries(van).filter(([k]) => k !== id),
                          ),
                        )
                      }
                    >
                      <IconTrash size={18} />
                    </ActionIcon>
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Select
        size="md"
        label="Agregar producto"
        placeholder="Los que puede facturar esta empresa"
        searchable
        leftSection={<IconPlus size={18} />}
        value={null}
        data={datos.ofrecibles
          .filter((o) => !(o.producto_id in van))
          .map((o) => ({
            value: o.producto_id,
            label: `${o.codigo} · ${o.descripcion} · ${pesos(o.precio)}`,
          }))}
        onChange={(id) => id && setCambios({ ...van, [id]: 1 })}
      />
      {sugerida?.traer && !cambios ? (
        <Text size="sm" c="estadoEnAnalisis">
          En {datos.deposito} no alcanza: hay que traer de otro depósito.
        </Text>
      ) : null}
      <Group justify="space-between" wrap="wrap">
        <Text size="sm" c={lineas ? 'dimmed' : 'estadoEnAnalisis'}>
          {'diferencia' in cuenta
            ? cuenta.diferencia > 0
              ? `Faltan ${pesos(cuenta.diferencia)} para llegar al importe del pedido.`
              : `Sobran ${pesos(-cuenta.diferencia)}: es más de un 10 % de descuento.`
            : `Total ${pesos(totalPedido(datos.pedido))}, igual que el pedido.`}
        </Text>
        <Button
          size="md"
          disabled={!lineas}
          loading={proponer.isPending}
          onClick={() =>
            lineas && proponer.mutate({ pedidoId, emisorId, renglones: lineas })
          }
        >
          Consultar al cliente
        </Button>
      </Group>
    </Stack>
  );
}
