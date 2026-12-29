import { Alert, Button, Group, Select, Stack, Text } from '@mantine/core';
import { IconPlus, IconX } from '@tabler/icons-react';
import { useTieneRol } from '@/features/auth/sesion';
import { mensajeError, useProductos } from '@/lib/consultas';
import { useHabilitarProducto, useProductosHabilitados } from '@/lib/consultasCambio';

/** Qué productos puede facturar la empresa, si no son todos (D-cambio-cliente-1). */
export function ProductosDelEmisor({ cuit }: { cuit: string }) {
  const habilitados = useProductosHabilitados();
  const productos = useProductos();
  const cambiar = useHabilitarProducto();
  const puede = useTieneRol('ADMINISTRACION', 'GERENCIA', 'ADMINISTRADOR_SISTEMA');
  if (habilitados.isError)
    return (
      <Alert color="red" variant="light">
        No se pudieron leer los productos: {mensajeError(habilitados.error)}
      </Alert>
    );
  const lista = habilitados.data?.get(cuit);
  if (!lista) return null;
  const ya = new Set(lista.map((p) => p.id));
  return (
    <Stack gap="xs">
      <Text size="sm">Solo factura estos productos:</Text>
      <Group gap={6}>
        {lista.map((p) =>
          puede ? (
            <Button
              key={p.id}
              size="sm"
              variant="default"
              title={p.nombre}
              aria-label={`Quitar ${p.codigo}`}
              rightSection={<IconX size={14} />}
              disabled={cambiar.isPending}
              onClick={() =>
                cambiar.mutate({ cuit, productoId: p.id, habilitado: false })
              }
            >
              {p.codigo}
            </Button>
          ) : (
            <Text key={p.id} size="sm" fw={600} title={p.nombre}>
              {p.codigo}
            </Text>
          ),
        )}
      </Group>
      {puede ? (
        <Select
          size="md"
          aria-label="Habilitar producto"
          placeholder="Habilitar otro producto"
          searchable
          limit={50}
          leftSection={<IconPlus size={18} />}
          value={null}
          disabled={cambiar.isPending}
          data={(productos.data ?? [])
            .filter((p) => !p.tercero_id && !ya.has(p.id))
            .map((p) => ({ value: p.id, label: `${p.codigo_interno} · ${p.nombre}` }))}
          onChange={(id) =>
            id && cambiar.mutate({ cuit, productoId: id, habilitado: true })
          }
        />
      ) : null}
    </Stack>
  );
}
