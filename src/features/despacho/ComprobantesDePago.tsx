import { useState } from 'react';
import { Alert, Badge, Button, Group, Paper, Skeleton, Table, Text } from '@mantine/core';
import { IconCashBanknote } from '@tabler/icons-react';
import { Vacio } from '@/components/Vacio';
import { ModalDocumento } from '@/features/administracion/DocumentoComprobante';
import { mensajeError } from '@/lib/consultas';
import {
  ALMACEN_PAGOS,
  DESTINOS,
  useComprobantesPago,
  type ComprobantePago,
} from '@/lib/consultasComprobantesPago';
import { fecha, numero } from '@/lib/formato';

/** Los comprobantes cargados, con lo que se hizo por cada uno. */
export function ComprobantesDePago({
  buscar,
  alSeguir,
}: {
  buscar: string;
  alSeguir: (c: ComprobantePago) => void;
}) {
  const lista = useComprobantesPago();
  const [viendo, setViendo] = useState<ComprobantePago | null>(null);
  if (lista.isError)
    return (
      <Alert color="red" variant="light">
        No se pudieron leer los comprobantes: {mensajeError(lista.error)}
      </Alert>
    );
  if (!lista.data) return <Skeleton h={240} />;
  const filas = lista.data.filter(
    (c) =>
      !buscar ||
      [c.cliente, c.pagador, c.pedido_numero, c.operacion].some((t) =>
        (t ?? '').toLowerCase().includes(buscar),
      ),
  );
  if (filas.length === 0)
    return (
      <Paper withBorder>
        <Vacio
          icono={IconCashBanknote}
          titulo={buscar ? 'Ninguno coincide' : 'Todavía no hay comprobantes'}
          descripcion="Se cargan con «Cargar comprobante», arriba."
        />
      </Paper>
    );
  return (
    <Paper withBorder>
      <Table.ScrollContainer minWidth={760}>
        <Table verticalSpacing="sm" highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Fecha</Table.Th>
              <Table.Th>Cliente</Table.Th>
              <Table.Th>Pedido</Table.Th>
              <Table.Th>Entró en</Table.Th>
              <Table.Th ta="right">Importe</Table.Th>
              <Table.Th>Se hizo</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {filas.map((c) => (
              <Table.Tr key={c.id}>
                <Table.Td>{fecha(c.fecha)}</Table.Td>
                <Table.Td>
                  {c.cliente}
                  {c.pagador ? (
                    <Text size="xs" c="dimmed">
                      Pagó {c.pagador}
                    </Text>
                  ) : null}
                </Table.Td>
                <Table.Td>{c.pedido_numero}</Table.Td>
                <Table.Td>{DESTINOS[c.destino].nombre}</Table.Td>
                <Table.Td ta="right">$ {numero(Number(c.importe), 2)}</Table.Td>
                <Table.Td>
                  {!c.tiene_documento ? (
                    <Badge color="yellow" variant="light">
                      {c.factura_id || c.cobro_id ? 'Se anuló' : 'Falta emitir'}
                    </Badge>
                  ) : c.cobro_id ? (
                    'Recibo'
                  ) : (
                    `Factura ${c.factura_tipo} ${c.factura_punto_venta}-${c.factura_numero}`
                  )}
                </Table.Td>
                <Table.Td>
                  <Group gap="xs" justify="flex-end" wrap="nowrap">
                    <Button size="sm" variant="default" onClick={() => setViendo(c)}>
                      Ver
                    </Button>
                    {c.tiene_documento ? null : (
                      <Button size="sm" onClick={() => alSeguir(c)}>
                        Seguir
                      </Button>
                    )}
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <ModalDocumento
        ruta={viendo?.adjunto_ruta ?? null}
        titulo={viendo ? `Pago de ${viendo.cliente}` : ''}
        almacen={ALMACEN_PAGOS}
        onCerrar={() => setViendo(null)}
      />
    </Paper>
  );
}
