import { ActionIcon, Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconTrash } from '@tabler/icons-react';
import { useTieneRol } from '@/features/auth/sesion';
import { useActualizarProveedor } from '@/lib/consultas';
import { conSaldo, useSaldosProveedores } from '@/lib/consultasAdministracion';

/**
 * El tacho de un proveedor. No se borra la fila (tiene recepciones, facturas y
 * auditoría detrás, y la base lo prohíbe): queda inactivo, no se ofrece más y
 * se recupera desde Catálogo › Proveedores. Con saldo no se elimina: la deuda
 * desaparecería de la lista.
 */
export function EliminarProveedor({ id, nombre }: { id: string; nombre: string }) {
  const administra = useTieneRol('ADMINISTRACION', 'GERENCIA');
  const saldos = useSaldosProveedores();
  const actualizar = useActualizarProveedor();
  if (!administra) return null;

  const preguntar = () => {
    const title = <Text fw={700}>Eliminar proveedor</Text>;
    const cuenta = saldos.data?.find((s) => s.proveedor_id === id);
    if (cuenta && conSaldo(cuenta.por_empresa)) {
      modals.open({
        title,
        centered: true,
        children: (
          <Text>
            {nombre} todavía tiene saldo, así que no se puede eliminar. Registrá el pago o
            hacé un ajuste para dejarlo en cero en cada empresa, y probá de nuevo.
          </Text>
        ),
      });
      return;
    }
    modals.openConfirmModal({
      title,
      centered: true,
      children: (
        <Text>
          {nombre} deja de aparecer en las listas y no se puede elegir más. Sus facturas,
          pagos y recepciones quedan guardados. Se recupera en Catálogo, Proveedores, «Ver
          eliminados».
        </Text>
      ),
      labels: { confirm: 'Eliminar', cancel: 'Cancelar' },
      confirmProps: { color: 'red' },
      onConfirm: () => actualizar.mutate({ id, cambios: { activo: false } }),
    });
  };

  return (
    <ActionIcon
      variant="subtle"
      color="red"
      size={44}
      aria-label={`Eliminar ${nombre}`}
      title="Eliminar proveedor"
      // Sin los saldos no se sabe si se puede: se espera a tenerlos.
      disabled={!saldos.isSuccess}
      loading={actualizar.isPending}
      onClick={(e) => {
        e.stopPropagation();
        preguntar();
      }}
    >
      <IconTrash size={20} />
    </ActionIcon>
  );
}
