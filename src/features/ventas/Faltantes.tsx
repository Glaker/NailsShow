import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { notifications } from '@mantine/notifications';
import { useTieneRol } from '@/features/auth/sesion';
import { Alert, Anchor, Badge, Button, Group, Paper, Table, Text } from '@mantine/core';
import { IconPackageImport } from '@tabler/icons-react';
import { fecha, numero } from '@/lib/formato';
import {
  estadoStock,
  useFaltantesPedido,
  useResolverFaltantes,
  type Faltante,
} from '@/lib/consultasFaltantes';

/**
 * «Descartar», sin motivo (pedido de Ventas, 2026-12-02): un toque arma el
 * botón y el segundo descarta, para que un roce en la tablet no lo pierda.
 * Lo saca de la lista; queda quién y cuándo.
 */
export function BotonDescartar({ faltantes }: { faltantes: Faltante[] }) {
  const resolver = useResolverFaltantes();
  const [seguro, setSeguro] = useState(false);
  return (
    <Button
      size="sm"
      variant={seguro ? 'filled' : 'default'}
      {...(seguro ? { color: 'estadoRechazado' } : {})}
      loading={resolver.isPending}
      onBlur={() => setSeguro(false)}
      onClick={() =>
        seguro ? resolver.mutate({ faltantes, accion: 'DESCARTADO' }) : setSeguro(true)
      }
    >
      {seguro ? '¿Descartar? Tocá de nuevo' : 'Descartar'}
    </Button>
  );
}

// Los faltantes ya avisados en esta sesión: al recargar se vuelve a avisar.
const avisados = new Set<string>();

/**
 * Pop-up (pedido de Ventas, 2026-12-02): cuando un faltante de un pedido
 * despachado pasa a tener stock para completarse, avisa en cualquier pantalla
 * a quien vende. Se revisa cada 5 minutos; tocándolo lleva a Ventas › Faltantes.
 */
export function AvisoFaltantes() {
  const vende = useTieneRol('VENTAS', 'ADMINISTRACION', 'GERENCIA', 'DESPACHO');
  const navigate = useNavigate();
  const faltantes = useFaltantesPedido({ enabled: vende, refetchInterval: 5 * 60_000 });
  useEffect(() => {
    const nuevos = (faltantes.data ?? []).filter(
      (f) =>
        f.disponible_total >= f.faltante &&
        !avisados.has(`${f.pedido_id}|${f.producto_id}`),
    );
    if (nuevos.length === 0) return;
    for (const f of nuevos) avisados.add(`${f.pedido_id}|${f.producto_id}`);
    notifications.show({
      color: 'estadoAprobado',
      autoClose: false,
      title:
        nuevos.length === 1
          ? 'Un faltante se podría completar'
          : `${nuevos.length} faltantes se podrían completar`,
      message: `${nuevos
        .slice(0, 4)
        .map(
          (f) => `${numero(f.faltante, 0)} × ${f.producto} (${f.cliente}, ${f.numero})`,
        )
        .join(
          '; ',
        )}${nuevos.length > 4 ? '…' : ''}. El sistema dice que hay stock: confirmalo en el depósito y consultale al cliente. Tocá para verlos.`,
      style: { cursor: 'pointer' },
      onClick: () => void navigate('/ventas?vista=faltantes'),
    });
  }, [faltantes.data, navigate]);
  return null;
}

/**
 * Lo que los pedidos despachados no llevaron (pedido de Ventas, 2026-12-02).
 * Ventas: por pedido, primero lo que ya se puede completar. Producción: por
 * producto, para saber qué falta producir.
 */
export function PanelFaltantes({ vista }: { vista: 'ventas' | 'produccion' }) {
  const faltantes = useFaltantesPedido();
  const filas = faltantes.data ?? [];
  if (faltantes.isError && vista === 'ventas')
    return (
      <Alert color="red" variant="light" title="No se pudieron cargar los faltantes">
        Recargá la página. Si sigue igual, avisale a Administración.
      </Alert>
    );
  if (filas.length === 0)
    return vista === 'ventas' && faltantes.isSuccess ? (
      <Paper withBorder radius="lg" p="md">
        <Text size="sm" c="dimmed">
          No hay faltantes pendientes: todo lo pedido se entregó, se agregó a otro pedido
          o se descartó.
        </Text>
      </Paper>
    ) : null;

  if (vista === 'produccion') {
    const porProducto = new Map<
      string,
      { codigo: string; producto: string; faltan: number; hay: number; pedidos: string[] }
    >();
    for (const f of filas) {
      const p = porProducto.get(f.producto_id) ?? {
        codigo: f.codigo,
        producto: f.producto,
        faltan: 0,
        hay: f.disponible_total,
        pedidos: [],
      };
      p.faltan += f.faltante;
      p.pedidos.push(f.numero);
      porProducto.set(f.producto_id, p);
    }
    return (
      <Paper withBorder radius="lg" p="md" mb="lg">
        <Text fw={700} mb={4}>
          Faltantes de pedidos despachados
        </Text>
        <Text size="sm" c="dimmed" mb="sm">
          Lo que los clientes pidieron y no se les pudo entregar. Ventas decide si se lo
          vuelve a ofrecer; acá se ve qué falta producir.
        </Text>
        <Table verticalSpacing="xs" striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Código</Table.Th>
              <Table.Th>Producto</Table.Th>
              <Table.Th ta="right">Faltan</Table.Th>
              <Table.Th ta="right">Disponible</Table.Th>
              <Table.Th>Pedidos</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {[...porProducto.values()]
              .sort((a, b) => b.faltan - b.hay - (a.faltan - a.hay))
              .map((p) => (
                <Table.Tr key={p.codigo + p.producto}>
                  <Table.Td>{p.codigo}</Table.Td>
                  <Table.Td>{p.producto}</Table.Td>
                  <Table.Td ta="right" fw={700}>
                    {numero(p.faltan, 0)}
                  </Table.Td>
                  <Table.Td ta="right" {...(p.hay < p.faltan ? { c: 'red.8' } : {})}>
                    {numero(p.hay, 0)}
                  </Table.Td>
                  <Table.Td>{p.pedidos.join(', ')}</Table.Td>
                </Table.Tr>
              ))}
          </Table.Tbody>
        </Table>
      </Paper>
    );
  }

  const completables = filas.filter((f) => f.disponible_total >= f.faltante).length;
  const orden = [...filas].sort(
    (a, b) =>
      Number(b.disponible_total >= b.faltante) - Number(a.disponible_total >= a.faltante),
  );
  return (
    <Paper withBorder radius="lg" p="md" mb="lg">
      <Group gap="xs" mb={4}>
        <IconPackageImport size={20} />
        <Text fw={700}>Faltantes de pedidos despachados</Text>
      </Group>
      {completables > 0 ? (
        <Alert color="estadoAprobado" variant="light" mb="sm">
          Según el sistema hay stock para completar {completables}{' '}
          {completables === 1 ? 'faltante' : 'faltantes'}: confirmalo en el depósito (lo
          armado sin reservar no se descuenta) y consultale al cliente si lo quiere.
          Cuando cargues su próximo pedido, la app te ofrece agregarlo.
        </Alert>
      ) : (
        <Text size="sm" c="dimmed" mb="sm">
          Lo que el cliente pidió y no se le pudo entregar. Cuando cargues su próximo
          pedido, la app te ofrece agregarlo.
        </Text>
      )}
      <Table verticalSpacing="xs" striped>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Cliente</Table.Th>
            <Table.Th>Pedido</Table.Th>
            <Table.Th>Producto</Table.Th>
            <Table.Th ta="right">Faltan</Table.Th>
            <Table.Th>Stock</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {orden.map((f) => {
            const e = estadoStock(f);
            return (
              <Table.Tr key={`${f.pedido_id}-${f.producto_id}`}>
                <Table.Td>{f.cliente}</Table.Td>
                <Table.Td>
                  <Anchor component={Link} to={`/ventas/${f.pedido_id}`}>
                    {f.numero}
                  </Anchor>
                  {f.despachado_en ? (
                    <Text size="xs" c="dimmed">
                      despachado {fecha(f.despachado_en)}
                    </Text>
                  ) : null}
                </Table.Td>
                <Table.Td>
                  {f.producto}
                  <Text size="xs" c="dimmed">
                    {f.codigo}
                  </Text>
                </Table.Td>
                <Table.Td ta="right" fw={700}>
                  {numero(f.faltante, 0)}
                </Table.Td>
                <Table.Td>
                  <Badge color={e.color} variant="light">
                    {e.texto}
                  </Badge>
                </Table.Td>
                <Table.Td>
                  <BotonDescartar faltantes={[f]} />
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
    </Paper>
  );
}
