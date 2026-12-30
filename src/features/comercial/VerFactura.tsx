import { Link } from 'react-router-dom';
import { Alert, Button, Group, Skeleton } from '@mantine/core';
import { IconPrinter } from '@tabler/icons-react';
import { mensajeError } from '@/lib/consultas';
import {
  useFacturaParaImprimir,
  type ResultadoEmision,
} from '@/lib/consultasFacturacion';
import { FacturaImpresa } from './FacturaImpresa';

/** La factura recién autorizada, a la vista sin salir de la ventana. */
export function VerFactura({
  emitida: r,
  alTerminar,
}: {
  emitida: ResultadoEmision;
  alTerminar: () => void;
}) {
  const f = useFacturaParaImprimir(r.factura_id);
  return (
    <>
      <Alert
        color="estadoAprobado"
        variant="light"
        title={`Factura ${r.tipo} autorizada`}
      >
        CAE {r.cae}.
      </Alert>
      {f.isLoading ? <Skeleton h={300} /> : null}
      {f.isError ? (
        <Alert color="yellow" variant="light">
          La factura salió, pero no se pudo mostrar: {mensajeError(f.error)}
        </Alert>
      ) : null}
      {f.data ? (
        <div className="vista-comprobante">
          <FacturaImpresa factura={f.data} />
        </div>
      ) : null}
      <Group justify="flex-end">
        <Button
          component={Link}
          to={`/facturas/${r.factura_id}/imprimir`}
          target="_blank"
          size="md"
          variant="light"
          leftSection={<IconPrinter size={18} />}
        >
          Ver / imprimir
        </Button>
        <Button size="md" onClick={alTerminar}>
          Listo
        </Button>
      </Group>
    </>
  );
}
