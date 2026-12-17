import { useForm } from '@mantine/form';
import { zod4Resolver } from 'mantine-form-zod-resolver';
import { z } from 'zod';
import { useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
} from '@mantine/core';
import { IconAlertTriangle, IconInfoCircle } from '@tabler/icons-react';
import {
  TEXTO_CONDICION,
  TEXTO_DOCUMENTO,
  claseFactura,
  clientesRepetidos,
  cuitValido,
  useClientes,
  useGuardarCliente,
  type Cliente,
  type CondicionIva,
  type TipoDocumento,
} from '@/lib/consultasFacturacion';

/*
 * Derivado de las restricciones de comercial.clientes (20260924130000):
 * - A (Responsable Inscripto, Monotributo) exige CUIT (clientes_a_con_cuit).
 * - CUIT/CUIL con dígito verificador válido (clientes_cuit_valido).
 * - «Sin identificar» solo para Consumidor Final, con número 0.
 */
const esquema = z
  .object({
    razon_social: z.string().trim().min(1, 'Poné la razón social o el nombre.'),
    condicion_iva: z.enum([
      'RESPONSABLE_INSCRIPTO',
      'MONOTRIBUTO',
      'EXENTO',
      'CONSUMIDOR_FINAL',
      'NO_ALCANZADO',
      'NO_CATEGORIZADO',
    ]),
    tipo_documento: z.enum(['CUIT', 'CUIL', 'DNI', 'SIN_IDENTIFICAR']),
    numero_documento: z.string().trim(),
    domicilio: z.string().trim(),
    localidad: z.string().trim(),
    provincia: z.string().trim(),
    email: z
      .string()
      .trim()
      .refine(
        (e) => e === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e),
        'El correo no parece válido.',
      ),
    activo: z.boolean(),
  })
  .superRefine((v, ctx) => {
    const numero = v.numero_documento.replace(/[^0-9]/g, '');
    if (claseFactura(v.condicion_iva) === 'A' && v.tipo_documento !== 'CUIT') {
      ctx.addIssue({
        code: 'custom',
        path: ['tipo_documento'],
        message:
          'A un Responsable Inscripto o Monotributo se le factura A: hace falta el CUIT.',
      });
    }
    if (v.tipo_documento === 'SIN_IDENTIFICAR') {
      if (v.condicion_iva !== 'CONSUMIDOR_FINAL') {
        ctx.addIssue({
          code: 'custom',
          path: ['tipo_documento'],
          message: 'Solo un Consumidor Final puede quedar sin identificar.',
        });
      }
      return;
    }
    if (!numero) {
      ctx.addIssue({
        code: 'custom',
        path: ['numero_documento'],
        message: 'Falta el número.',
      });
    } else if (
      (v.tipo_documento === 'CUIT' || v.tipo_documento === 'CUIL') &&
      !cuitValido(numero)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['numero_documento'],
        message: 'El CUIT no es válido: revisá los 11 dígitos.',
      });
    }
  });

type Valores = z.infer<typeof esquema>;

const CONDICIONES = (Object.keys(TEXTO_CONDICION) as CondicionIva[]).map((c) => ({
  value: c,
  label: TEXTO_CONDICION[c],
}));
const DOCUMENTOS = (Object.keys(TEXTO_DOCUMENTO) as TipoDocumento[]).map((d) => ({
  value: d,
  label: TEXTO_DOCUMENTO[d],
}));

/**
 * Alta y edición de cliente. Muestra, antes de guardar, qué factura le va a
 * corresponder (RN-57): es lo que el usuario necesita saber de la condición
 * frente al IVA.
 */
export function FormularioCliente({
  cliente,
  onListo,
}: {
  cliente: Cliente | null;
  onListo: (c: Cliente) => void;
}) {
  const guardar = useGuardarCliente();
  const clientes = useClientes();
  /* «Es otro cliente»: confirmado para estos parecidos (D-clientes-duplicados-1). */
  const [esOtro, setEsOtro] = useState(false);
  const form = useForm<Valores>({
    initialValues: {
      razon_social: cliente?.razon_social ?? '',
      condicion_iva: cliente?.condicion_iva ?? 'CONSUMIDOR_FINAL',
      tipo_documento: cliente?.tipo_documento ?? 'DNI',
      numero_documento:
        cliente && cliente.numero_documento !== '0' ? cliente.numero_documento : '',
      domicilio: cliente?.domicilio ?? '',
      localidad: cliente?.localidad ?? '',
      provincia: cliente?.provincia ?? '',
      email: cliente?.email ?? '',
      activo: cliente?.activo ?? true,
    },
    validate: zod4Resolver(esquema),
  });

  const clase = claseFactura(form.values.condicion_iva);
  const { mismoDocumento, parecidos } = clientesRepetidos(clientes.data ?? [], {
    id: cliente?.id ?? null,
    razon_social: form.values.razon_social,
    numero_documento:
      form.values.tipo_documento === 'SIN_IDENTIFICAR'
        ? ''
        : form.values.numero_documento,
  });
  const frena = !!mismoDocumento || (parecidos.length > 0 && !esOtro);

  return (
    <form
      onSubmit={form.onSubmit((v) =>
        guardar.mutate(
          {
            id: cliente?.id ?? null,
            datos: {
              razon_social: v.razon_social.trim(),
              condicion_iva: v.condicion_iva,
              tipo_documento: v.tipo_documento,
              numero_documento:
                v.tipo_documento === 'SIN_IDENTIFICAR'
                  ? '0'
                  : v.numero_documento.replace(/[^0-9]/g, ''),
              domicilio: v.domicilio.trim() || null,
              localidad: v.localidad.trim() || null,
              provincia: v.provincia.trim() || null,
              email: v.email.trim() || null,
              activo: v.activo,
            },
          },
          { onSuccess: onListo },
        ),
      )}
    >
      <Stack gap="md">
        <TextInput
          label="Razón social o nombre"
          withAsterisk
          {...form.getInputProps('razon_social')}
          onChange={(e) => {
            form.setFieldValue('razon_social', e.currentTarget.value);
            setEsOtro(false);
          }}
        />
        <Select
          label="Condición frente al IVA"
          withAsterisk
          data={CONDICIONES}
          allowDeselect={false}
          {...form.getInputProps('condicion_iva')}
          onChange={(v) => {
            const c = (v ?? 'CONSUMIDOR_FINAL') as CondicionIva;
            form.setFieldValue('condicion_iva', c);
            if (claseFactura(c) === 'A') form.setFieldValue('tipo_documento', 'CUIT');
          }}
        />
        <Group grow align="flex-start" wrap="wrap">
          <Select
            label="Documento"
            withAsterisk
            data={DOCUMENTOS}
            allowDeselect={false}
            style={{ minWidth: 160 }}
            {...form.getInputProps('tipo_documento')}
          />
          <TextInput
            label="Número"
            withAsterisk={form.values.tipo_documento !== 'SIN_IDENTIFICAR'}
            disabled={form.values.tipo_documento === 'SIN_IDENTIFICAR'}
            placeholder={form.values.tipo_documento === 'CUIT' ? '20-12345678-9' : ''}
            style={{ minWidth: 180 }}
            {...form.getInputProps('numero_documento')}
            onChange={(e) => {
              form.setFieldValue('numero_documento', e.currentTarget.value);
              setEsOtro(false);
            }}
            error={
              form.errors.numero_documento ??
              (mismoDocumento
                ? `Ya está cargado: ${mismoDocumento.razon_social}. No se carga dos veces.`
                : null)
            }
          />
        </Group>
        {parecidos.length > 0 && !mismoDocumento ? (
          <Alert
            color="estadoCuarentena"
            variant="light"
            radius="md"
            icon={<IconAlertTriangle size={18} />}
            title="¿Ya existe?"
          >
            <Stack gap="xs">
              <Text size="sm">
                Se parece a {parecidos.length === 1 ? 'este cliente' : 'estos clientes'}:{' '}
                {parecidos
                  .slice(0, 5)
                  .map(
                    (c) =>
                      `${c.razon_social} (${TEXTO_DOCUMENTO[c.tipo_documento]} ${c.numero_documento})`,
                  )
                  .join(', ')}
                {parecidos.length > 5 ? '…' : '.'}
              </Text>
              <Checkbox
                label="Lo revisé: es otro cliente, cargarlo igual"
                checked={esOtro}
                onChange={(e) => setEsOtro(e.currentTarget.checked)}
              />
            </Stack>
          </Alert>
        ) : null}
        <TextInput label="Domicilio" {...form.getInputProps('domicilio')} />
        <Group grow align="flex-start" wrap="wrap">
          <TextInput
            label="Localidad"
            style={{ minWidth: 160 }}
            {...form.getInputProps('localidad')}
          />
          <TextInput
            label="Provincia"
            style={{ minWidth: 160 }}
            {...form.getInputProps('provincia')}
          />
        </Group>
        <TextInput label="Correo" type="email" {...form.getInputProps('email')} />
        {cliente ? (
          <Switch
            label="Activo"
            {...form.getInputProps('activo', { type: 'checkbox' })}
          />
        ) : null}
        <Alert
          color="azul"
          variant="light"
          radius="md"
          icon={<IconInfoCircle size={18} />}
        >
          Se le va a emitir <b>Factura {clase}</b>.
          {form.values.condicion_iva === 'MONOTRIBUTO'
            ? ' ARCA no acepta Factura B a un monotributista.'
            : ''}
        </Alert>
        <Group justify="flex-end">
          <Button
            type="submit"
            loading={guardar.isPending}
            disabled={frena || clientes.isLoading}
          >
            {cliente ? 'Guardar' : 'Dar de alta'}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
