import { useState } from 'react';
import { Button, Group, List, Modal, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconBulb } from '@tabler/icons-react';
import { comoSolucionar } from '@/lib/comoSolucionar';

/**
 * Contenido de la notificación de error: el texto y un botón chico
 * «Cómo solucionarlo» que abre los pasos en un modal propio.
 * La notificación no se cierra sola (autoClose false): si no, se desmontaría con el
 * modal adentro. Al cerrar el modal se quita.
 */
export function ErrorConAyuda({
  mensaje,
  code,
  notificacionId,
}: {
  mensaje: string;
  code?: string | undefined;
  notificacionId: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const { pasos } = comoSolucionar(mensaje, code);

  return (
    <Stack gap={6}>
      <Text size="sm">{mensaje}</Text>
      <Group>
        <Button
          size="compact-sm"
          variant="subtle"
          color="gray"
          leftSection={<IconBulb size={16} />}
          onClick={() => {
            setAbierto(true);
          }}
        >
          Cómo solucionarlo
        </Button>
      </Group>
      <Modal
        opened={abierto}
        onClose={() => {
          setAbierto(false);
          notifications.hide(notificacionId);
        }}
        title="Cómo solucionarlo"
        size="lg"
        centered
        zIndex={1000}
      >
        <Stack gap="md">
          <Text size="md" fw={600}>
            {mensaje}
          </Text>
          <List type="ordered" spacing="sm" size="md">
            {pasos.map((p) => (
              <List.Item key={p}>{p}</List.Item>
            ))}
          </List>
          <Button
            size="md"
            onClick={() => {
              setAbierto(false);
              notifications.hide(notificacionId);
            }}
          >
            Entendido
          </Button>
        </Stack>
      </Modal>
    </Stack>
  );
}
