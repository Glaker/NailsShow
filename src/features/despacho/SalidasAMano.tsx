import { Alert, Button, Group, Stack, Text } from '@mantine/core';
import { useTieneRol } from '@/features/auth/sesion';
import { useDepositos } from '@/lib/consultas';
import { useAnularMovimientoPt, useSalidasAMano } from '@/lib/consultasComercial';
import { fecha, numero } from '@/lib/formato';

/**
 * Antes de facturar: lo de estos productos que ya se sacó a mano en el último
 * mes. La factura baja el stock, así que la misma mercadería bajaría dos veces.
 */
export function SalidasAMano({
  productos,
  codigoDe,
}: {
  productos: string[];
  codigoDe: (id: string) => string;
}) {
  const salidas = useSalidasAMano(productos);
  const depositos = useDepositos();
  const anular = useAnularMovimientoPt();
  const puede = useTieneRol(
    'ENCARGADA_STOCK',
    'GERENCIA_PRODUCCION',
    'GERENCIA',
    'ADMINISTRACION',
    'VENTAS',
  );
  if (!salidas.data?.length) return null;
  return (
    <Alert
      color="estadoEnAnalisis"
      variant="light"
      title="Ya se dio salida a mano de estos productos"
    >
      <Stack gap="xs">
        <Text size="sm">
          Si es la mercadería de esta factura, anulá esa salida antes de emitir: la
          factura ya baja el stock y si no, baja dos veces. Si era para otra venta, seguí.
        </Text>
        {salidas.data.map((m) => (
          <Group key={m.id} justify="space-between" gap="xs">
            <Text size="sm">
              <b>{codigoDe(m.producto_id)}</b> · {numero(Math.abs(Number(m.cantidad)), 0)}{' '}
              u · {fecha(m.ocurrido_en)} ·{' '}
              {depositos.data?.find((d) => d.id === m.deposito_id)?.nombre ?? 'depósito'}
              {m.motivo ? ` · «${m.motivo}»` : ''}
            </Text>
            {puede ? (
              <Button
                size="sm"
                variant="light"
                loading={anular.isPending && anular.variables?.m.id === m.id}
                onClick={() =>
                  anular.mutate({
                    m,
                    motivo:
                      'Es la mercadería de una factura, que baja el stock al emitirse',
                  })
                }
              >
                Es de esta factura: anular salida
              </Button>
            ) : null}
          </Group>
        ))}
      </Stack>
    </Alert>
  );
}
