import { Link, useParams } from 'react-router-dom';
import { Alert, Anchor, Button, Group, Skeleton } from '@mantine/core';
import { IconPrinter } from '@tabler/icons-react';
import { mensajeError } from '@/lib/consultas';
import { useFacturaXParaImprimir } from '@/lib/consultasDespacho';
import { HojasFacturaX } from './VerFacturaX';

/**
 * La X, o su nota de crédito o débito, que emitió la app (D-factura-x-app-1), con lo guardado al emitirla. Como la de
 * Holistor (D-factura-x-impresa-1): datos fiscales, depósito, y la bonificación general al pie, aparte de la de cada
 * producto. Es interna: sin CAE ni QR, y dice que no es válida como factura.
 */
export function PaginaFacturaXImprimir() {
  const { id } = useParams();
  const factura = useFacturaXParaImprimir(id);
  if (factura.isLoading) return <Skeleton h={600} />;
  if (factura.isError)
    return (
      <Alert color="red" variant="light" radius="md">
        No se pudo leer la factura: {mensajeError(factura.error)}
      </Alert>
    );
  const volver = (
    <Anchor component={Link} to="/despacho" size="sm">
      Volver a Despacho
    </Anchor>
  );
  const f = factura.data;
  if (!f || f.emitida.factura_id)
    return (
      <>
        {volver}
        <Alert color="estadoEnAnalisis" variant="light" radius="md" mt="md">
          No es una factura X emitida por la app.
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
          onClick={() => window.print()}
        >
          Imprimir o guardar como PDF
        </Button>
      </Group>
      <HojasFacturaX factura={f} />
    </>
  );
}
