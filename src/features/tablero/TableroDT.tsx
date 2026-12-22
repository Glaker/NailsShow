import { Link } from 'react-router-dom';
import {
  Alert,
  Anchor,
  Badge,
  Group,
  Paper,
  Skeleton,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { IconFlask, IconRosetteDiscountCheck } from '@tabler/icons-react';
import { BotonAyuda } from '@/app/ayuda/BotonAyuda';
import { InsigniaEstado } from '@/components/InsigniaEstado';
import { Vacio } from '@/components/Vacio';
import { BentoIndicadores } from '@/components/BentoIndicadores';
import { useSesion } from '@/features/auth/sesion';
import { useLotes, useProductos } from '@/lib/consultas';
import { useOrdenes } from '@/lib/consultasOrdenes';
import { fecha, numero } from '@/lib/formato';
import { useAnalisisPendientes } from '@/lib/consultasAnalisis';
import { MiJornada } from '@/features/sueldos/MiJornada';
import { OrdenesSinEspecificacion } from './OrdenesSinEspecificacion';

/**
 * Tablero de Dirección Técnica (pedido del 2026-10-01): cuánto y qué espera su
 * aprobación, y nada más. Insumos en cuarentena o en análisis, y producto
 * terminado esperando liberación.
 */
export function TableroDT() {
  const { claims } = useSesion();
  const cuarentena = useLotes({ estado: 'CUARENTENA' });
  const analisis = useLotes({ estado: 'EN_ANALISIS' });
  const ordenes = useOrdenes();
  const pendientes = useAnalisisPendientes();
  const productos = useProductos();
  const insumos = [...(cuarentena.data ?? []), ...(analisis.data ?? [])];
  const porLiberar = (ordenes.data ?? []).filter((o) => o.estado === 'TERMINADA');
  const nombreProducto = (id: string) =>
    (productos.data ?? []).find((p) => p.id === id)?.nombre ?? '';
  const nombre = claims?.nombre?.split(' ')[0] ?? '';
  const cargando = cuarentena.isLoading || analisis.isLoading || ordenes.isLoading;
  /* Sin esto, una consulta caída se lee como «no hay nada esperando». */
  const fallo = cuarentena.isError || analisis.isError || ordenes.isError;

  return (
    <Stack gap="lg">
      <div className="saludo">
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <Title order={1}>Hola{nombre ? `, ${nombre}` : ''}</Title>
          <BotonAyuda titulo="Tablero" />
        </Group>
        <Text c="dimmed" size="lg">
          {cargando
            ? 'Mirando qué espera tu aprobación…'
            : fallo
              ? 'No se pudo cargar lo que espera tu aprobación.'
              : insumos.length + porLiberar.length === 0
                ? 'No hay nada esperando tu aprobación.'
                : 'Esto es lo que espera tu aprobación.'}
        </Text>
      </div>

      <MiJornada />

      <BentoIndicadores
        columnas={2}
        indicadores={[
          {
            etiqueta: 'Insumos sin aprobar',
            valor: cargando ? '…' : fallo ? '—' : insumos.length,
            icono: IconFlask,
            color: 'estadoCuarentena',
            detalle: 'En cuarentena o en análisis',
            a: '/lotes?estado=CUARENTENA',
          },
          {
            etiqueta: 'Lotes de producto por liberar',
            valor: cargando ? '…' : fallo ? '—' : porLiberar.length,
            icono: IconRosetteDiscountCheck,
            color: 'estadoEnAnalisis',
            detalle: 'Órdenes terminadas',
            a: '/liberacion',
          },
        ]}
      />

      <OrdenesSinEspecificacion />

      {cargando ? (
        <Skeleton h={260} radius="lg" />
      ) : fallo ? (
        <Alert color="red">
          No se pudieron cargar los lotes y las órdenes. Recargá la página; si sigue
          igual, avisale al administrador.
        </Alert>
      ) : (
        <>
          <Paper
            withBorder
            p="lg"
            radius="lg"
            className="entrada"
            style={{ borderColor: 'var(--superficie-borde)' }}
          >
            <Title order={3}>
              Análisis pendientes · {(pendientes.data ?? []).length}
            </Title>
            <Text size="sm" c="dimmed" mb="sm">
              Producción puede envasar igual; sin el registro aprobado el lote no se
              libera.
            </Text>
            {pendientes.isError ? (
              <Text c="red">No se pudieron cargar los análisis. Recargá la página.</Text>
            ) : (pendientes.data ?? []).length === 0 ? (
              <Vacio icono={IconFlask} titulo="No hay análisis pendientes" />
            ) : (
              <Stack gap={0}>
                {(pendientes.data ?? []).map((x, i) => (
                  <Group
                    key={(x.lote_insumo_id ?? x.orden_id) + String(i)}
                    justify="space-between"
                    wrap="nowrap"
                    className="fila-resumen"
                    style={{ '--i': i }}
                  >
                    <Text size="sm" truncate>
                      <Anchor
                        component={Link}
                        to={
                          x.orden_id
                            ? `/ordenes/${x.orden_id}`
                            : `/lotes/${x.lote_insumo_id}`
                        }
                        fw={700}
                      >
                        {x.descripcion}
                      </Anchor>{' '}
                      · {x.referencia}
                    </Text>
                    <Badge variant="light" color="estadoEnAnalisis">
                      {x.tipo === 'GRANEL' ? 'granel' : 'lote'} · {x.registro}
                    </Badge>
                  </Group>
                ))}
              </Stack>
            )}
          </Paper>

          <Paper
            withBorder
            p="lg"
            radius="lg"
            className="entrada"
            style={{ borderColor: 'var(--superficie-borde)' }}
          >
            <Title order={3} mb="sm">
              Insumos en cuarentena o en análisis
            </Title>
            {insumos.length === 0 ? (
              <Vacio icono={IconFlask} titulo="Ningún insumo espera aprobación" />
            ) : (
              <Table.ScrollContainer minWidth={560}>
                <Table verticalSpacing="sm" highlightOnHover>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Insumo</Table.Th>
                      <Table.Th ta="right">Cantidad</Table.Th>
                      <Table.Th>Proveedor</Table.Th>
                      <Table.Th>Recibido</Table.Th>
                      <Table.Th>Estado</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {insumos.map((l) => (
                      <Table.Tr key={l.id}>
                        <Table.Td>
                          <Anchor
                            component={Link}
                            to={`/lotes/${l.id}`}
                            fw={600}
                            size="sm"
                          >
                            {l.insumo_nombre}
                          </Anchor>
                          <Text size="xs" c="dimmed" ff="monospace">
                            {l.numero_registro_interno} · lote{' '}
                            {l.lote_proveedor ?? 's/lote'}
                          </Text>
                        </Table.Td>
                        <Table.Td ta="right" ff="monospace">
                          {numero(Number(l.cantidad_unidades ?? 0), 2)} {l.unidad ?? ''}
                        </Table.Td>
                        <Table.Td>{l.proveedor}</Table.Td>
                        <Table.Td>{fecha(l.recepcion_fecha)}</Table.Td>
                        <Table.Td>
                          {l.estado ? (
                            <InsigniaEstado estado={l.estado} size="sm" />
                          ) : null}
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            )}
          </Paper>

          <Paper
            withBorder
            p="lg"
            radius="lg"
            className="entrada"
            style={{ borderColor: 'var(--superficie-borde)' }}
          >
            <Group justify="space-between" mb="sm">
              <Title order={3}>Producto terminado esperando liberación</Title>
              <Anchor component={Link} to="/liberacion" size="sm">
                Ir a liberación
              </Anchor>
            </Group>
            {porLiberar.length === 0 ? (
              <Vacio
                icono={IconRosetteDiscountCheck}
                titulo="Ningún lote espera liberación"
              />
            ) : (
              <Stack gap={0}>
                {porLiberar.map((o, i) => (
                  <Group
                    key={o.id}
                    justify="space-between"
                    wrap="nowrap"
                    className="fila-resumen"
                    style={{ '--i': i }}
                  >
                    <Text size="sm" truncate>
                      <Anchor
                        component={Link}
                        to={`/ordenes/${o.id}`}
                        fw={700}
                        ff="monospace"
                      >
                        {o.numero_lote}
                      </Anchor>{' '}
                      · {nombreProducto(o.producto_id)}
                    </Text>
                    <Badge variant="light" color="estadoEnAnalisis">
                      {numero(Number(o.cantidad_teorica), 0)} {o.unidad}
                    </Badge>
                  </Group>
                ))}
              </Stack>
            )}
          </Paper>
        </>
      )}
    </Stack>
  );
}
