import { useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Drawer,
  Indicator,
  Loader,
  Paper,
  Stack,
  Text,
} from '@mantine/core';
import { IconBell } from '@tabler/icons-react';
import {
  useAvisosStock,
  useMarcarAvisosLeidos,
  useVeAvisosStock,
} from '@/lib/consultasAvisos';
import { mensajeError } from '@/lib/consultas';
import { fecha, fechaHora } from '@/lib/formato';
import { textoAviso } from './textoAviso';

/**
 * Campanita (pedido del 2026-12-29): los avisos de poco stock en Berna quedan
 * guardados acá. El número cuenta los abiertos que esta persona no leyó.
 */
export function Campana({ compacto = false }: { compacto?: boolean }) {
  const ve = useVeAvisosStock();
  const avisos = useAvisosStock();
  const marcar = useMarcarAvisosLeidos();
  const [abierta, setAbierta] = useState(false);
  if (!ve) return null;

  const lista = avisos.data ?? [];
  const sinLeer = lista.filter((a) => !a.leido && !a.resuelto_en);
  const etiqueta = sinLeer.length ? `Avisos: ${sinLeer.length} sin leer` : 'Avisos';

  return (
    <>
      {compacto ? (
        <Indicator
          label={sinLeer.length}
          disabled={sinLeer.length === 0}
          size={18}
          color="estadoRechazado"
        >
          <ActionIcon
            variant="light"
            size="lg"
            aria-label={etiqueta}
            onClick={() => setAbierta(true)}
          >
            <IconBell size={20} />
          </ActionIcon>
        </Indicator>
      ) : (
        <Button
          fullWidth
          variant="light"
          leftSection={<IconBell size={18} />}
          rightSection={
            sinLeer.length ? (
              <Badge color="estadoRechazado" variant="filled" size="sm">
                {sinLeer.length}
              </Badge>
            ) : null
          }
          aria-label={etiqueta}
          onClick={() => setAbierta(true)}
        >
          Avisos
        </Button>
      )}
      <Drawer
        opened={abierta}
        onClose={() => setAbierta(false)}
        position="right"
        size="md"
        transitionProps={{ duration: 0 }}
        title={
          <Text fw={700} fz="lg">
            Avisos de stock
          </Text>
        }
      >
        <Stack gap="sm">
          {sinLeer.length ? (
            <Button
              size="md"
              variant="light"
              loading={marcar.isPending}
              onClick={() => marcar.mutate(sinLeer.flatMap((a) => a.id ?? []))}
            >
              Marcar todas como leídas
            </Button>
          ) : null}
          {avisos.isError ? (
            <Alert color="red" title="No se pudieron revisar los avisos">
              {mensajeError(avisos.error)}
              <Button
                mt="sm"
                size="md"
                variant="light"
                loading={avisos.isFetching}
                onClick={() => void avisos.refetch()}
              >
                Reintentar
              </Button>
            </Alert>
          ) : null}
          {avisos.isPending ? <Loader mx="auto" /> : null}
          {avisos.isSuccess && lista.length === 0 ? (
            <Text c="dimmed">
              Sin avisos: de lo que más se vende hay para 15 días o más en Casiopea.
            </Text>
          ) : null}
          {lista.map((a) => {
            const { titulo, detalle } = textoAviso(a);
            const nuevo = !a.leido && !a.resuelto_en;
            return (
              <Paper
                key={a.id}
                withBorder
                p="sm"
                {...(a.resuelto_en ? { bg: 'transparent' } : {})}
              >
                <Text
                  fw={nuevo ? 700 : 500}
                  {...(a.resuelto_en ? { c: 'dimmed' } : {})}
                  style={{ overflowWrap: 'anywhere' }}
                >
                  {titulo}
                </Text>
                <Text size="sm" {...(a.resuelto_en ? { c: 'dimmed' } : {})}>
                  {detalle}
                </Text>
                <Text size="xs" c="dimmed" mt={4}>
                  {nuevo ? 'Sin leer · ' : ''}
                  {fechaHora(a.creado_en)}
                  {a.resuelto_en ? ` · Resuelto el ${fecha(a.resuelto_en)}` : ''}
                </Text>
              </Paper>
            );
          })}
        </Stack>
      </Drawer>
    </>
  );
}
