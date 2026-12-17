import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alert, Anchor, Button, Group, Skeleton } from '@mantine/core';
import { IconPrinter } from '@tabler/icons-react';
import { mensajeError } from '@/lib/consultas';
import { useFacturaParaImprimir } from '@/lib/consultasFacturacion';
import { FacturaImpresa } from './FacturaImpresa';

/**
 * Factura o nota de crédito para imprimir o guardar como PDF. Solo las
 * autorizadas (RN-58): tampoco entrando por la dirección.
 */
export function PaginaFacturaImprimir() {
  const { id } = useParams();
  const factura = useFacturaParaImprimir(id);
  const [listo, setListo] = useState(false);
  const alListo = useCallback(() => setListo(true), []);

  if (factura.isLoading) return <Skeleton h={600} />;
  if (factura.isError)
    return (
      <Alert color="red" variant="light" radius="md">
        No se pudo leer la factura: {mensajeError(factura.error)}
      </Alert>
    );
  const f = factura.data;
  const volver = (
    <Anchor component={Link} to="/facturas" size="sm">
      Volver a Facturas
    </Anchor>
  );
  if (!f || f.estado !== 'AUTORIZADA')
    return (
      <>
        {volver}
        <Alert color="estadoEnAnalisis" variant="light" radius="md" mt="md">
          {f
            ? 'Esta factura no está autorizada por ARCA: no se imprime ni se entrega.'
            : 'No existe esa factura.'}
        </Alert>
      </>
    );
  return (
    <>
      <Group justify="space-between" mb="md" className="no-imprimir">
        {volver}
        <Button
          size="md"
          leftSection={<IconPrinter size={18} />}
          disabled={!listo}
          onClick={() => window.print()}
        >
          Imprimir o guardar como PDF
        </Button>
      </Group>
      <FacturaImpresa factura={f} alListo={alListo} />
    </>
  );
}
