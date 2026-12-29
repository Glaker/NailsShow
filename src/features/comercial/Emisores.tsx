import { useState } from 'react';
import { useForm } from '@mantine/form';
import { zod4Resolver } from 'mantine-form-zod-resolver';
import { z } from 'zod';
import {
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  NumberInput,
  Paper,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconAlertTriangle, IconPlus } from '@tabler/icons-react';
import { useTieneRol } from '@/features/auth/sesion';
import { mensajeError } from '@/lib/consultas';
import { numero } from '@/lib/formato';
import {
  TEXTO_CONDICION,
  cuitValido,
  formatearCuit,
  nivelTope,
  useEmisoresTodos,
  useFacturadoEmisores,
  useGuardarEmisor,
  usePuntosVenta,
  useVigenciaEmisor,
  type CanalPunto,
  type Emisor,
  type FacturadoEmisor,
} from '@/lib/consultasFacturacion';
import { ProductosDelEmisor } from './ProductosDelEmisor';
import { BadgeAmbiente } from './FacturacionPedido';

const pesos = (n: number) => `$ ${numero(n, 2)}`;

/** Lo facturado en 12 meses contra el tope del monotributo. Avisa, no bloquea. */
export function AvisoTope({ facturado }: { facturado: FacturadoEmisor | undefined }) {
  if (!facturado?.tope_anual) return null;
  const total = Number(facturado.facturado_12_meses);
  const tope = Number(facturado.tope_anual);
  const nivel = nivelTope(total, tope);
  return (
    <Alert
      color={nivel === 'rojo' ? 'red' : nivel === 'amarillo' ? 'yellow' : 'gray'}
      variant="light"
      radius="md"
      icon={nivel ? <IconAlertTriangle size={18} /> : undefined}
      title={`Tope del monotributo: ${numero((total / tope) * 100, 1)} % usado`}
    >
      {pesos(total)} de {pesos(tope)} en los últimos 12 meses. Solo cuenta lo emitido
      desde la app.
    </Alert>
  );
}

/** Emisores de factura: datos que se imprimen, punto de venta por canal y tope. */
export function Emisores() {
  const emisores = useEmisoresTodos();
  const puntos = usePuntosVenta();
  const facturado = useFacturadoEmisores();
  const vigencia = useVigenciaEmisor();
  // §3.3 «Configurar parámetros fiscales y puntos de venta»: la misma regla que la política.
  const puede = useTieneRol('ADMINISTRADOR_SISTEMA', 'GERENCIA');
  const [editando, setEditando] = useState<Emisor | 'nuevo' | null>(null);

  if (emisores.isLoading || puntos.isLoading) return <Skeleton h={200} />;
  const error: unknown = emisores.error ?? puntos.error;
  if (error)
    return (
      <Alert color="red" variant="light" radius="md">
        No se pudieron leer los emisores: {mensajeError(error)}
      </Alert>
    );

  const puntoDe = (e: Emisor, canal: CanalPunto) =>
    (puntos.data ?? []).find((p) => p.emisor_id === e.id && p.canal === canal)
      ?.punto_venta ?? null;

  function cambiarVigencia(e: Emisor) {
    const activar = !e.vigente;
    modals.openConfirmModal({
      title: activar ? 'Empezar a facturar a su nombre' : 'Dejar de facturar a su nombre',
      children: (
        <Text size="sm">
          {!activar
            ? `${e.razon_social} deja de aparecer en «A nombre de». Las facturas emitidas quedan.`
            : e.ambiente === 'PRODUCCION'
              ? `${e.razon_social} va a emitir facturas REALES, con validez fiscal. Activalo solo si su certificado ya está cargado y el estudio contable habilitó el punto de venta.`
              : `${e.razon_social} va a emitir comprobantes de prueba, sin validez fiscal.`}
        </Text>
      ),
      labels: { confirm: activar ? 'Activar' : 'Dar de baja', cancel: 'Volver' },
      onConfirm: () => vigencia.mutate({ id: e.id, vigente: activar }),
    });
  }

  return (
    <Stack gap="md">
      {puede ? (
        <Button
          leftSection={<IconPlus size={16} />}
          onClick={() => setEditando('nuevo')}
          style={{ alignSelf: 'flex-start' }}
        >
          Nuevo emisor
        </Button>
      ) : (
        <Text size="sm" c="dimmed">
          Los cambia Gerencia o el Administrador del sistema.
        </Text>
      )}
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        {(emisores.data ?? []).map((e) => (
          <Paper
            key={e.id}
            withBorder
            p="md"
            style={{ borderColor: 'var(--superficie-borde)' }}
          >
            <Stack gap="sm">
              <Group justify="space-between" wrap="wrap" gap="xs">
                <Text fw={600}>{e.razon_social ?? formatearCuit(e.cuit_emisor)}</Text>
                <Group gap={6}>
                  <BadgeAmbiente ambiente={e.ambiente} />
                  <Badge
                    color={e.vigente ? 'estadoAprobado' : 'gray'}
                    variant="light"
                    radius="sm"
                  >
                    {e.vigente ? 'Factura' : 'Sin activar'}
                  </Badge>
                </Group>
              </Group>
              <Text size="sm" c="dimmed">
                CUIT {formatearCuit(e.cuit_emisor)} · {TEXTO_CONDICION[e.condicion_iva]}
              </Text>
              <Text size="sm">
                Punto de venta: Mayorista <b>{puntoDe(e, 'MAYORISTA') ?? 'sin cargar'}</b>{' '}
                · Minorista y educadores{' '}
                <b>{puntoDe(e, 'MINORISTA_EDUCADORES') ?? 'sin cargar'}</b>
              </Text>
              <AvisoTope
                facturado={(facturado.data ?? []).find((f) => f.emisor_id === e.id)}
              />
              <ProductosDelEmisor cuit={e.cuit_emisor} />
              {puede ? (
                <Group gap="sm">
                  <Button variant="light" onClick={() => setEditando(e)}>
                    Editar
                  </Button>
                  <Button
                    variant="default"
                    loading={vigencia.isPending}
                    onClick={() => cambiarVigencia(e)}
                  >
                    {e.vigente ? 'Dar de baja' : 'Activar'}
                  </Button>
                </Group>
              ) : null}
            </Stack>
          </Paper>
        ))}
      </SimpleGrid>
      {editando ? (
        <Modal
          opened
          size="lg"
          onClose={() => setEditando(null)}
          title={editando === 'nuevo' ? 'Nuevo emisor' : 'Editar emisor'}
        >
          <FormularioEmisor
            emisor={editando === 'nuevo' ? null : editando}
            mayorista={editando === 'nuevo' ? null : puntoDe(editando, 'MAYORISTA')}
            minorista={
              editando === 'nuevo' ? null : puntoDe(editando, 'MINORISTA_EDUCADORES')
            }
            onListo={() => setEditando(null)}
          />
        </Modal>
      ) : null}
    </Stack>
  );
}

/* Derivado de comercial.configuracion_fiscal y comercial.puntos_venta (20261217130000). */
const punto = z.union([z.literal(''), z.number().int().min(1).max(99998)]);
const esquema = z
  .object({
    ambiente: z.enum(['HOMOLOGACION', 'PRODUCCION']),
    cuit_emisor: z
      .string()
      .refine((v) => cuitValido(v.replace(/\D/g, '')), 'Revisá los 11 dígitos del CUIT.'),
    condicion_iva: z.enum(['RESPONSABLE_INSCRIPTO', 'MONOTRIBUTO', 'EXENTO']),
    razon_social: z.string().trim().min(1, 'Poné la razón social.'),
    nombre_fantasia: z.string(),
    domicilio: z.string(),
    localidad: z.string(),
    codigo_postal: z.string(),
    provincia: z.string(),
    email: z.string(),
    iibb: z.string(),
    inicio_actividades: z.string(),
    logo: z
      .string()
      .regex(
        /^(\/[A-Za-z0-9._/-]+)?$/,
        'Empieza con /, por ejemplo /marca-nailshow.png.',
      ),
    tope_anual: z.union([z.literal(''), z.number().positive()]),
    mayorista: punto,
    minorista: punto,
  })
  .refine((v) => v.tope_anual === '' || v.condicion_iva === 'MONOTRIBUTO', {
    path: ['tope_anual'],
    message: 'El tope es solo del monotributo.',
  });
type Valores = z.infer<typeof esquema>;

function FormularioEmisor({
  emisor,
  mayorista,
  minorista,
  onListo,
}: {
  emisor: Emisor | null;
  mayorista: number | null;
  minorista: number | null;
  onListo: () => void;
}) {
  const guardar = useGuardarEmisor();
  const form = useForm<Valores>({
    initialValues: {
      ambiente: emisor?.ambiente ?? 'PRODUCCION',
      cuit_emisor: emisor ? formatearCuit(emisor.cuit_emisor) : '',
      condicion_iva: (emisor?.condicion_iva ??
        'RESPONSABLE_INSCRIPTO') as Valores['condicion_iva'],
      razon_social: emisor?.razon_social ?? '',
      nombre_fantasia: emisor?.nombre_fantasia ?? '',
      domicilio: emisor?.domicilio ?? '',
      localidad: emisor?.localidad ?? '',
      codigo_postal: emisor?.codigo_postal ?? '',
      provincia: emisor?.provincia ?? '',
      email: emisor?.email ?? '',
      iibb: emisor?.iibb ?? '',
      inicio_actividades: emisor?.inicio_actividades ?? '',
      logo: emisor?.logo ?? '',
      tope_anual: emisor?.tope_anual ? Number(emisor.tope_anual) : '',
      mayorista: mayorista ?? '',
      minorista: minorista ?? '',
    },
    validate: zod4Resolver(esquema),
  });
  const texto = (v: string) => v.trim() || null;

  return (
    <form
      onSubmit={form.onSubmit((v) =>
        guardar.mutate(
          {
            id: emisor?.id ?? null,
            ambiente: v.ambiente,
            cuit_emisor: v.cuit_emisor.replace(/\D/g, ''),
            datos: {
              condicion_iva: v.condicion_iva,
              razon_social: v.razon_social.trim(),
              nombre_fantasia: texto(v.nombre_fantasia),
              domicilio: texto(v.domicilio),
              localidad: texto(v.localidad),
              codigo_postal: texto(v.codigo_postal),
              provincia: texto(v.provincia),
              email: texto(v.email),
              iibb: texto(v.iibb),
              inicio_actividades: texto(v.inicio_actividades),
              logo: texto(v.logo),
              tope_anual: v.tope_anual === '' ? null : v.tope_anual,
            },
            puntos: {
              MAYORISTA: v.mayorista === '' ? null : v.mayorista,
              MINORISTA_EDUCADORES: v.minorista === '' ? null : v.minorista,
            },
          },
          { onSuccess: onListo },
        ),
      )}
    >
      <Stack gap="md">
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          <TextInput
            label="CUIT"
            withAsterisk
            disabled={emisor !== null}
            {...form.getInputProps('cuit_emisor')}
          />
          <Select
            label="Ambiente de ARCA"
            withAsterisk
            allowDeselect={false}
            disabled={emisor !== null}
            data={[
              { value: 'PRODUCCION', label: 'Producción (facturas reales)' },
              { value: 'HOMOLOGACION', label: 'Homologación (pruebas)' },
            ]}
            {...form.getInputProps('ambiente')}
          />
          <TextInput
            label="Razón social"
            withAsterisk
            {...form.getInputProps('razon_social')}
          />
          <Select
            label="Condición frente al IVA"
            withAsterisk
            allowDeselect={false}
            data={(['RESPONSABLE_INSCRIPTO', 'MONOTRIBUTO', 'EXENTO'] as const).map(
              (c) => ({ value: c, label: TEXTO_CONDICION[c] }),
            )}
            {...form.getInputProps('condicion_iva')}
          />
          <NumberInput
            label="Punto de venta: Mayorista"
            min={1}
            hideControls
            allowDecimal={false}
            {...form.getInputProps('mayorista')}
          />
          <NumberInput
            label="Punto de venta: Minorista y educadores"
            min={1}
            hideControls
            allowDecimal={false}
            {...form.getInputProps('minorista')}
          />
          <TextInput label="Domicilio" {...form.getInputProps('domicilio')} />
          <TextInput label="Localidad" {...form.getInputProps('localidad')} />
          <TextInput label="Código postal" {...form.getInputProps('codigo_postal')} />
          <TextInput label="Provincia" {...form.getInputProps('provincia')} />
          <TextInput label="Ingresos Brutos" {...form.getInputProps('iibb')} />
          <TextInput
            label="Inicio de actividades"
            type="date"
            {...form.getInputProps('inicio_actividades')}
          />
          <TextInput label="Correo" type="email" {...form.getInputProps('email')} />
          <TextInput
            label="Nombre de fantasía (opcional)"
            {...form.getInputProps('nombre_fantasia')}
          />
          <TextInput
            label="Logo (opcional)"
            placeholder="/marca-nailshow.png"
            {...form.getInputProps('logo')}
          />
          {form.values.condicion_iva === 'MONOTRIBUTO' ? (
            <NumberInput
              label="Tope anual de la categoría"
              prefix="$ "
              decimalScale={2}
              decimalSeparator=","
              thousandSeparator="."
              hideControls
              {...form.getInputProps('tope_anual')}
            />
          ) : null}
        </SimpleGrid>
        {emisor ? null : (
          <Text size="sm" c="dimmed">
            Se guarda sin activar: activalo para facturar a su nombre.
          </Text>
        )}
        <Group justify="flex-end">
          <Button type="submit" loading={guardar.isPending}>
            Guardar
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
