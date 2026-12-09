import { Alert, Button } from '@mantine/core';

/** Falla de lectura: sin esto una consulta caída se ve como «no hay datos». */
export function ErrorCarga({ onReintentar }: { onReintentar: () => void }) {
  return (
    <Alert color="red" title="No se pudieron cargar los datos">
      Revisá la conexión y volvé a intentar.{' '}
      <Button size="xs" variant="light" color="red" ml="xs" onClick={onReintentar}>
        Reintentar
      </Button>
    </Alert>
  );
}
