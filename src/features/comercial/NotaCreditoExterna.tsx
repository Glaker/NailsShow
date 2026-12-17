import { useState } from 'react';
import { useForm } from '@mantine/form';
import { zod4Resolver } from 'mantine-form-zod-resolver';
import { z } from 'zod';
import {
  Alert,
  Button,
  Group,
  Modal,
  NumberInput,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { IconAlertTriangle, IconReceiptRefund } from '@tabler/icons-react';
import {
  TEXTO_DOCUMENTO,
  formatearCuit,
  useClientes,
  useEmisores,
  useEmitirNotaExterna,
  type ResultadoEmision,
} from '@/lib/consultasFacturacion';

/* La base y ARCA deciden; acá solo lo que se puede decir antes de consultar. */
const esquema = z.object({
  emisor_id: z.string().min(1, 'Elegí a nombre de quién se emitió.'),
  cliente_id: z.string().min(1, 'Elegí el cliente.'),
  tipo: z.enum(['A', 'B', 'C']),
  punto_venta: z.number('Falta el punto de venta.').int().min(1).max(99_999),
  numero: z.number('Falta el número.').int().min(1).max(99_999_999),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Falta la fecha de la factura.'),
  importe: z.number('Falta el importe.').positive('El importe tiene que ser mayor a 0.'),
  motivo: z.string().trim().min(1, 'Escribí el motivo.').max(500),
});

/** Botón y formulario de la nota de crédito sobre una factura hecha en Holistor. */
export function NotaCreditoExterna() {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <Button
        size="md"
        variant="light"
        leftSection={<IconReceiptRefund size={18} />}
        onClick={() => setAbierto(true)}
      >
        Nota de crédito sobre factura de Holistor
      </Button>
      <Modal
        opened={abierto}
        onClose={() => setAbierto(false)}
        size="lg"
        title="Nota de crédito sobre factura de Holistor"
      >
        <Formulario onListo={() => setAbierto(false)} />
      </Modal>
    </>
  );
}

function Formulario({ onListo }: { onListo: () => void }) {
  const emisores = useEmisores();
  const clientes = useClientes();
  const emitir = useEmitirNotaExterna();
  const [resultado, setResultado] = useState<ResultadoEmision | null>(null);
  const form = useForm({
    initialValues: {
      emisor_id: '',
      cliente_id: '',
      tipo: 'A',
      punto_venta: '',
      numero: '',
      fecha: '',
      importe: '',
      motivo: '',
    },
    validate: zod4Resolver(esquema),
  });
  const vigentes = emisores.data ?? [];
  const emisor =
    vigentes.length === 1
      ? vigentes[0]
      : vigentes.find((e) => e.id === form.values.emisor_id);
  const clases =
    emisor && emisor.condicion_iva !== 'RESPONSABLE_INSCRIPTO' ? ['C'] : ['A', 'B'];
  const tipo = clases.includes(form.values.tipo) ? form.values.tipo : clases[0]!;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setResultado(null);
        const valores = { ...form.values, emisor_id: emisor?.id ?? '', tipo };
        form.setValues(valores);
        if (form.validate().hasErrors) return;
        const { motivo, ...datos } = esquema.parse(valores);
        emitir.mutate(
          { datos, motivo },
          {
            onSuccess: (x) => {
              setResultado(x);
              if (x.estado === 'AUTORIZADA') onListo();
            },
          },
        );
      }}
    >
      <Stack gap="md">
        <Text size="sm">
          Copiá los datos de la factura original. Antes de emitir se verifica en ARCA que
          exista, que esté autorizada y que sea de ese cliente. La nota sale con el punto
          de venta de la app.
        </Text>
        {vigentes.length > 1 ? (
          <Select
            label="Quién emitió la factura"
            withAsterisk
            data={vigentes.map((e) => ({
              value: e.id,
              label: `${e.razon_social ?? ''} · ${formatearCuit(e.cuit_emisor)}`,
            }))}
            {...form.getInputProps('emisor_id')}
          />
        ) : null}
        <Select
          label="Cliente"
          withAsterisk
          searchable
          nothingFoundMessage="No está: dalo de alta en Clientes"
          data={(clientes.data ?? []).map((c) => ({
            value: c.id,
            label: `${c.razon_social} · ${TEXTO_DOCUMENTO[c.tipo_documento]} ${c.numero_documento}`,
          }))}
          {...form.getInputProps('cliente_id')}
        />
        <div>
          <Text size="sm" fw={500} mb={4}>
            Tipo de la factura original
          </Text>
          <SegmentedControl
            size="md"
            aria-label="Tipo de la factura original"
            value={tipo}
            onChange={(v) => form.setFieldValue('tipo', v)}
            data={clases.map((c) => ({ value: c, label: `Factura ${c}` }))}
          />
        </div>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <NumberInput
            label="Punto de venta"
            withAsterisk
            min={1}
            max={99999}
            allowDecimal={false}
            hideControls
            {...form.getInputProps('punto_venta')}
          />
          <NumberInput
            label="Número"
            withAsterisk
            min={1}
            max={99999999}
            allowDecimal={false}
            hideControls
            {...form.getInputProps('numero')}
          />
          <TextInput
            type="date"
            label="Fecha de la factura"
            withAsterisk
            {...form.getInputProps('fecha')}
          />
          <NumberInput
            label="Importe a acreditar"
            description="Con IVA incluido. El total de la factura, o una parte."
            withAsterisk
            prefix="$ "
            min={0}
            decimalScale={2}
            thousandSeparator="."
            decimalSeparator=","
            hideControls
            {...form.getInputProps('importe')}
          />
        </SimpleGrid>
        <Textarea
          label="Motivo"
          withAsterisk
          autosize
          minRows={2}
          {...form.getInputProps('motivo')}
        />
        <Alert
          color="yellow"
          variant="light"
          radius="md"
          icon={<IconAlertTriangle size={18} />}
          title="La cuenta corriente no cambia"
        >
          La factura de Holistor no está en la cuenta corriente de la app, así que esta
          nota tampoco se descuenta ahí: registrala donde llevás esa deuda. Si ya hiciste
          una nota de crédito en Holistor por la misma factura, la app no la ve.
        </Alert>
        {resultado && resultado.estado !== 'AUTORIZADA' ? (
          <Alert
            color={
              resultado.estado === 'RECHAZADA' ? 'estadoRechazado' : 'estadoEnAnalisis'
            }
            variant="light"
            radius="md"
            title={
              resultado.estado === 'RECHAZADA'
                ? 'ARCA rechazó la nota de crédito'
                : 'No se supo qué contestó ARCA'
            }
          >
            {resultado.motivo}
            {resultado.estado === 'PENDIENTE'
              ? ' Reintentala desde la lista de facturas.'
              : ''}
          </Alert>
        ) : null}
        <Group justify="flex-end">
          <Button variant="default" onClick={onListo}>
            Volver
          </Button>
          <Button
            type="submit"
            loading={emitir.isPending}
            disabled={resultado?.estado === 'PENDIENTE'}
          >
            Verificar y emitir
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
