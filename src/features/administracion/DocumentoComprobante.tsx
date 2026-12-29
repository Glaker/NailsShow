import {
  Alert,
  Button,
  FileButton,
  Group,
  Image,
  Loader,
  Modal,
  Stack,
  Text,
} from '@mantine/core';
import { IconAlertTriangle, IconCircleCheck, IconPaperclip } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { leerDocumento, type DocumentoLeido } from '@/lib/comprobanteCompra';
import { useAdjunto } from '@/lib/consultasCompras';
import { fecha } from '@/lib/formato';
import { pesos } from '@/lib/consultasAdministracion';
import { ErrorDeCarga } from './compartidos';

/** Páginas del documento, una debajo de la otra, con desplazamiento propio. */
function Paginas({ paginas }: { paginas: string[] }) {
  return (
    <Stack
      gap="xs"
      mah={460}
      style={{ overflow: 'auto', border: '1px solid var(--superficie-borde)' }}
      tabIndex={0}
      aria-label="Documento adjunto"
    >
      {paginas.map((p, i) => (
        <Image key={p.slice(-40) + i} src={p} alt={`Página ${i + 1} del documento`} />
      ))}
    </Stack>
  );
}

/**
 * Adjuntar el PDF o la foto de la factura: lo muestra y avisa qué datos leyó.
 * Quien lo usa los pasa al formulario, y la persona los revisa antes de cargar.
 */
export function AdjuntarComprobante({
  archivo,
  leyendo,
  leido,
  error,
  proveedorCuit,
  resumen = false,
  onArchivo,
}: {
  archivo: File | null;
  leyendo: boolean;
  leido: DocumentoLeido | null;
  error: string | null;
  proveedorCuit: string | null;
  /** Un resumen bancario no lleva QR de ARCA: solo se guarda y se ve. */
  resumen?: boolean;
  onArchivo: (archivo: File | null) => void;
}) {
  const qr = leido?.qr ?? null;
  const otroCuit =
    qr && proveedorCuit && qr.cuit !== proveedorCuit.replace(/\D/g, '') ? qr.cuit : null;
  return (
    <Stack gap="sm">
      <Group gap="sm">
        <FileButton
          accept="application/pdf,image/jpeg,image/png,image/webp"
          onChange={onArchivo}
        >
          {(props) => (
            <Button
              {...props}
              size="md"
              variant="light"
              loading={leyendo}
              leftSection={<IconPaperclip size={18} />}
            >
              {archivo
                ? 'Cambiar documento'
                : `Adjuntar ${resumen ? 'resumen' : 'factura'} (PDF o foto)`}
            </Button>
          )}
        </FileButton>
        {archivo ? (
          <Button size="md" variant="subtle" color="gray" onClick={() => onArchivo(null)}>
            Quitar
          </Button>
        ) : null}
      </Group>
      {error ? (
        <Alert color="red" variant="light" icon={<IconAlertTriangle size={18} />}>
          {error}
        </Alert>
      ) : null}
      {leido && !qr && !resumen ? (
        <Alert color="yellow" variant="light" icon={<IconAlertTriangle size={18} />}>
          No se pudo leer el QR de ARCA. Completá los datos a mano o probá con una foto
          más nítida.
        </Alert>
      ) : null}
      {qr ? (
        <Alert color="teal" variant="light" icon={<IconCircleCheck size={18} />}>
          Datos leídos del QR de ARCA: comprobante del {fecha(qr.fecha)} por{' '}
          {qr.enPesos ? pesos(qr.total) : 'un importe en otra moneda'}. Revisalos antes de
          cargar.
          {qr.tipo?.endsWith('_A') && !leido?.importes
            ? ' El neto y el IVA no están en el QR: completalos a mano.'
            : ''}
        </Alert>
      ) : null}
      {qr && !qr.tipo ? (
        <Alert color="yellow" variant="light" icon={<IconAlertTriangle size={18} />}>
          No es una factura ni una nota de crédito A, B o C: no se puede cargar.
        </Alert>
      ) : null}
      {qr && !qr.enPesos ? (
        <Alert color="yellow" variant="light" icon={<IconAlertTriangle size={18} />}>
          La factura está en otra moneda: poné los importes en pesos.
        </Alert>
      ) : null}
      {otroCuit ? (
        <Alert color="red" variant="light" icon={<IconAlertTriangle size={18} />}>
          La factura es del CUIT {otroCuit} y este proveedor tiene {proveedorCuit}. Revisá
          el proveedor.
        </Alert>
      ) : null}
      {leido ? <Paginas paginas={leido.paginas} /> : null}
    </Stack>
  );
}

/** El documento de un comprobante ya cargado. */
export function ModalDocumento({
  ruta,
  titulo,
  almacen,
  onCerrar,
}: {
  ruta: string | null;
  titulo: string;
  /** Por defecto, el de proveedores. */
  almacen?: string;
  onCerrar: () => void;
}) {
  return (
    <Modal opened={ruta !== null} onClose={onCerrar} title={titulo} size="xl" centered>
      <Documento ruta={ruta} titulo={titulo} almacen={almacen} />
    </Modal>
  );
}

export function Documento({
  ruta,
  titulo,
  almacen,
}: {
  ruta: string | null;
  titulo: string;
  almacen?: string | undefined;
}) {
  const archivo = useAdjunto(ruta, almacen);
  const dibujo = useQuery({
    queryKey: ['adjunto-dibujado', ruta],
    enabled: archivo.data !== undefined,
    staleTime: Infinity,
    queryFn: () => leerDocumento(archivo.data!, false),
  });
  const error = archivo.error ?? dibujo.error;
  return (
    <>
      {error ? (
        <ErrorDeCarga error={error} />
      ) : dibujo.data ? (
        <Stack gap="sm">
          <Paginas paginas={dibujo.data.paginas} />
          <Group justify="flex-end">
            <Button
              variant="default"
              onClick={() => {
                const url = URL.createObjectURL(archivo.data!);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${titulo}.${ruta!.split('.').pop()}`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 10_000);
              }}
            >
              Descargar
            </Button>
          </Group>
        </Stack>
      ) : (
        <Group gap="sm">
          <Loader size="sm" />
          <Text size="sm">Abriendo el documento…</Text>
        </Group>
      )}
    </>
  );
}
