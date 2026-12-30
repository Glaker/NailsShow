import { useState } from 'react';
import {
  Badge,
  Button,
  Checkbox,
  Grid,
  Group,
  Modal,
  Paper,
  Skeleton,
  Stack,
  Table,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { modals } from '@mantine/modals';
import { useForm } from '@mantine/form';
import { zod4Resolver } from 'mantine-form-zod-resolver';
import { z } from 'zod';
import {
  IconAddressBook,
  IconCircleCheck,
  IconCircleX,
  IconPencil,
  IconPlus,
  IconSearch,
} from '@tabler/icons-react';
import { EncabezadoPagina } from '@/components/EncabezadoPagina';
import { Vacio } from '@/components/Vacio';
import {
  useActualizarProveedor,
  useCrearProveedor,
  useDictaminarProveedor,
  ROLES_CATALOGO,
  useProveedores,
  type Proveedor,
} from '@/lib/consultas';
import { fechaHora } from '@/lib/formato';
import { useTieneRol } from '@/features/auth/sesion';
import { EliminarProveedor } from './EliminarProveedor';

const esquema = z.object({
  razon_social: z.string().trim().min(2, 'Falta la razón social'),
  /* El CHECK de la base exige 11 dígitos exactos, sin guiones. */
  cuit: z
    .string()
    .trim()
    .regex(/^$|^[0-9]{2}-?[0-9]{8}-?[0-9]$/, 'El CUIT son 11 dígitos'),
  contacto_nombre: z.string(),
  contacto_telefono: z.string(),
  contacto_email: z
    .string()
    .trim()
    .refine(
      (v) => v === '' || z.string().email().safeParse(v).success,
      'Correo inválido',
    ),
  domicilio: z.string(),
});

const COLOR_ESTADO = {
  PENDIENTE: 'gray',
  APROBADO: 'estadoAprobado',
  RECHAZADO: 'estadoRechazado',
} as const;

/**
 * Alta y edición de proveedor (todos menos operarios, D-catalogo-1). El
 * dictamen sigue siendo de la DT. `proveedor` presente = edición.
 */
export function FormularioProveedor({
  proveedor,
  onListo,
  razonSocialInicial = '',
}: {
  proveedor?: Proveedor | undefined;
  /** Al dar de alta recibe el proveedor creado (la recepción lo deja elegido). */
  onListo: (creado?: Proveedor) => void;
  /** Lo que se buscó y no estaba: arranca escrito (alta desde la recepción). */
  razonSocialInicial?: string;
}) {
  const crear = useCrearProveedor();
  const actualizar = useActualizarProveedor();
  const form = useForm({
    mode: 'controlled',
    initialValues: {
      razon_social: proveedor?.razon_social ?? razonSocialInicial,
      cuit: proveedor?.cuit ?? '',
      contacto_nombre: proveedor?.contacto_nombre ?? '',
      contacto_telefono: proveedor?.contacto_telefono ?? '',
      contacto_email: proveedor?.contacto_email ?? '',
      domicilio: proveedor?.domicilio ?? '',
    },
    validate: zod4Resolver(esquema),
  });

  return (
    <form
      onSubmit={form.onSubmit(async (v) => {
        const campos = {
          razon_social: v.razon_social.trim(),
          cuit: v.cuit.replace(/-/g, '').trim() || null,
          contacto_nombre: v.contacto_nombre.trim() || null,
          contacto_telefono: v.contacto_telefono.trim() || null,
          contacto_email: v.contacto_email.trim() || null,
          domicilio: v.domicilio.trim() || null,
        };
        if (proveedor) {
          await actualizar.mutateAsync({ id: proveedor.id, cambios: campos });
          onListo();
        } else onListo(await crear.mutateAsync(campos));
      })}
    >
      <Stack gap="md">
        <Grid gutter="md">
          <Grid.Col span={{ base: 12, sm: 8 }}>
            <TextInput label="Razón social" {...form.getInputProps('razon_social')} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 4 }}>
            <TextInput
              label="CUIT"
              placeholder="30712345678"
              {...form.getInputProps('cuit')}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <TextInput label="Contacto" {...form.getInputProps('contacto_nombre')} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <TextInput label="Teléfono" {...form.getInputProps('contacto_telefono')} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <TextInput label="Correo" {...form.getInputProps('contacto_email')} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <TextInput label="Domicilio" {...form.getInputProps('domicilio')} />
          </Grid.Col>
        </Grid>

        {proveedor ? null : (
          <Text size="xs" c="dimmed">
            Queda pendiente hasta que lo apruebe o rechace Dirección Técnica.
          </Text>
        )}

        <Group justify="flex-end">
          <Button variant="subtle" color="gray" onClick={() => onListo()}>
            Cancelar
          </Button>
          <Button type="submit" loading={crear.isPending || actualizar.isPending}>
            {proveedor ? 'Guardar cambios' : 'Dar de alta'}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export function PaginaProveedores() {
  const proveedores = useProveedores();
  const dictaminar = useDictaminarProveedor();
  const [abierto, modal] = useDisclosure(false);
  /* `undefined` = alta; con una ficha = edición, como en insumos. */
  const [enEdicion, setEnEdicion] = useState<Proveedor | undefined>();
  const [busqueda, setBusqueda] = useState('');
  const [verEliminados, setVerEliminados] = useState(false);
  const actualizar = useActualizarProveedor();
  const administra = useTieneRol('ADMINISTRACION', 'GERENCIA');
  const puedeAlta = useTieneRol(...ROLES_CATALOGO);
  const puedeDictaminar = useTieneRol('DIRECCION_TECNICA');
  const abrirAlta = () => {
    setEnEdicion(undefined);
    modal.open();
  };
  const q = busqueda.trim().toLowerCase();
  const filas = (proveedores.data ?? []).filter(
    (p) =>
      p.activo !== verEliminados &&
      (!q ||
        [p.razon_social, p.cuit, p.contacto_nombre].some((x) =>
          x?.toLowerCase().includes(q),
        )),
  );

  const confirmar = (id: string, razon: string, estado: 'APROBADO' | 'RECHAZADO') => {
    let observaciones = '';
    modals.openConfirmModal({
      title: (
        <Text fw={700}>{estado === 'APROBADO' ? 'Aprobar' : 'Rechazar'} proveedor</Text>
      ),
      children: (
        <Stack gap="sm">
          <Text size="sm">
            {razon} queda {estado === 'APROBADO' ? 'aprobado' : 'rechazado'} con tu firma
            y la fecha de hoy.
          </Text>
          <Textarea
            label="Observaciones"
            placeholder="Fundamento del dictamen"
            autosize
            minRows={2}
            onChange={(e) => {
              observaciones = e.currentTarget.value;
            }}
          />
        </Stack>
      ),
      labels: {
        confirm: estado === 'APROBADO' ? 'Aprobar' : 'Rechazar',
        cancel: 'Cancelar',
      },
      confirmProps: { color: estado === 'APROBADO' ? 'azul' : 'estadoRechazado' },
      onConfirm: () =>
        dictaminar.mutate({ id, estado, observaciones: observaciones || null }),
    });
  };

  return (
    <>
      <EncabezadoPagina
        titulo="Proveedores"
        descripcion="Solo Dirección Técnica los aprueba o rechaza."
        acciones={
          puedeAlta ? (
            <Button leftSection={<IconPlus size={18} />} onClick={abrirAlta}>
              Nuevo proveedor
            </Button>
          ) : null
        }
      />

      <Paper
        withBorder
        style={{ borderColor: 'var(--superficie-borde)', overflow: 'hidden' }}
      >
        {proveedores.isLoading ? (
          <Skeleton h={240} />
        ) : proveedores.isError ? (
          <Text c="red" p="md">
            No se pudo cargar la lista de proveedores. Recargá la página.
          </Text>
        ) : (proveedores.data ?? []).length === 0 ? (
          <Vacio
            icono={IconAddressBook}
            titulo="No hay proveedores cargados"
            descripcion="Hace falta uno para registrar una recepción."
            accion={
              puedeAlta ? (
                <Button
                  variant="light"
                  leftSection={<IconPlus size={16} />}
                  onClick={abrirAlta}
                >
                  Nuevo proveedor
                </Button>
              ) : null
            }
          />
        ) : (
          <>
            <TextInput
              placeholder="Buscar por razón social, CUIT o contacto"
              leftSection={<IconSearch size={16} />}
              value={busqueda}
              onChange={(e) => setBusqueda(e.currentTarget.value)}
              styles={{ input: { border: 'none' } }}
            />
            <Checkbox
              label="Ver eliminados"
              px="md"
              py="sm"
              checked={verEliminados}
              onChange={(e) => setVerEliminados(e.currentTarget.checked)}
            />
            <Table.ScrollContainer minWidth={820}>
              <Table verticalSpacing="sm" highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Razón social</Table.Th>
                    <Table.Th>CUIT</Table.Th>
                    <Table.Th>Contacto</Table.Th>
                    <Table.Th>Aprobación</Table.Th>
                    <Table.Th />
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {filas.map((p) => (
                    <Table.Tr key={p.id}>
                      <Table.Td>
                        <Text size="sm" fw={600}>
                          {p.razon_social}
                        </Text>
                        {p.domicilio ? (
                          <Text size="xs" c="dimmed">
                            {p.domicilio}
                          </Text>
                        ) : null}
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm" ff="monospace">
                          {p.cuit ?? '—'}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">{p.contacto_nombre ?? '—'}</Text>
                        <Text size="xs" c="dimmed">
                          {p.contacto_telefono ?? p.contacto_email ?? ''}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Badge
                          variant="light"
                          radius="sm"
                          color={COLOR_ESTADO[p.estado_aprobacion]}
                        >
                          {p.estado_aprobacion.toLowerCase()}
                        </Badge>
                        {p.aprobado_en ? (
                          <Text size="xs" c="dimmed">
                            {fechaHora(p.aprobado_en)}
                          </Text>
                        ) : null}
                      </Table.Td>
                      <Table.Td>
                        <Group gap="xs" wrap="nowrap">
                          {puedeAlta ? (
                            <Button
                              size="compact-md"
                              variant="light"
                              leftSection={<IconPencil size={15} />}
                              onClick={() => {
                                setEnEdicion(p);
                                modal.open();
                              }}
                            >
                              Editar
                            </Button>
                          ) : null}
                          {p.activo ? (
                            <EliminarProveedor id={p.id} nombre={p.razon_social} />
                          ) : administra ? (
                            <Button
                              size="compact-md"
                              variant="light"
                              loading={
                                actualizar.isPending && actualizar.variables.id === p.id
                              }
                              onClick={() =>
                                actualizar.mutate({ id: p.id, cambios: { activo: true } })
                              }
                            >
                              Recuperar
                            </Button>
                          ) : null}
                          {puedeDictaminar && p.estado_aprobacion === 'PENDIENTE' ? (
                            <>
                              <Button
                                size="compact-md"
                                variant="light"
                                color="estadoAprobado"
                                leftSection={<IconCircleCheck size={15} />}
                                onClick={() =>
                                  confirmar(p.id, p.razon_social, 'APROBADO')
                                }
                              >
                                Aprobar
                              </Button>
                              <Button
                                size="compact-md"
                                variant="subtle"
                                color="estadoRechazado"
                                leftSection={<IconCircleX size={15} />}
                                onClick={() =>
                                  confirmar(p.id, p.razon_social, 'RECHAZADO')
                                }
                              >
                                Rechazar
                              </Button>
                            </>
                          ) : null}
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
            {filas.length === 0 ? (
              <Text size="sm" c="dimmed" ta="center" py="xl">
                {q
                  ? `Ningún proveedor coincide con «${busqueda.trim()}».`
                  : 'No hay proveedores eliminados.'}
              </Text>
            ) : null}
          </>
        )}
      </Paper>

      <Modal
        opened={abierto}
        onClose={modal.close}
        title={
          <Text fw={700}>{enEdicion ? enEdicion.razon_social : 'Nuevo proveedor'}</Text>
        }
        size="lg"
      >
        <FormularioProveedor
          key={enEdicion?.id ?? 'alta'}
          proveedor={enEdicion}
          onListo={() => modal.close()}
        />
      </Modal>
    </>
  );
}
