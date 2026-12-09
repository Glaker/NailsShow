import HoldButton from '@/vendor/reactbits/HoldButton';
import { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Grid,
  Group,
  Modal,
  NumberInput,
  Paper,
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { useDisclosure, useDebouncedState } from '@mantine/hooks';
import { useForm } from '@mantine/form';
import { zod4Resolver } from 'mantine-form-zod-resolver';
import { z } from 'zod';
import {
  IconFileCheck,
  IconFlame,
  IconFlask,
  IconPencil,
  IconPlus,
  IconScale,
  IconSearch,
} from '@tabler/icons-react';
import { EncabezadoPagina } from '@/components/EncabezadoPagina';
import { Vacio } from '@/components/Vacio';
import {
  useActualizarInsumo,
  useCrearInsumo,
  useDepositos,
  useInsumos,
  ROLES_CATALOGO,
  type Insumo,
} from '@/lib/consultas';
import { etiquetaEnum, etiquetaUnidad } from '@/lib/formato';
import { UNIDADES_COSTO } from '@/lib/consultasCostos';
import { FINANZAS, useTieneRol } from '@/features/auth/sesion';
import { CostoAprox } from '@/features/costos/CostoAprox';

const TIPOS = [
  'MATERIA_PRIMA',
  'MATERIAL_ENVASE',
  'MATERIAL_EMPAQUE',
  'ETIQUETA',
  'SEMIELABORADO',
] as const;

const esquema = z.object({
  codigo_interno: z.string().trim().min(1, 'Falta el código interno'),
  nombre: z.string().trim().min(2, 'Falta el nombre'),
  tipo: z.enum(TIPOS, { error: 'Elegí el tipo: materia prima, envase, etiqueta…' }),
  /* Puede quedar vacía: significa «pendiente de confirmación en planta», y
     mientras lo esté la base rechaza recepcionar este insumo. Un valor
     inventado sería peor que el hueco. */
  unidad_medida: z.string().trim(),
  /* Solo envases (CHECK insumos_catalogo_capacidad_solo_envase). Vacía en
     lo que no contiene producto: tapas, pinceles. */
  capacidad: z.number().positive('La capacidad tiene que ser mayor que cero').nullable(),
  unidad_capacidad: z.enum(['mL', 'g']),
  es_inflamable: z.boolean(),
  requiere_protocolo: z.boolean(),
  requiere_pesada_recepcion: z.boolean(),
  deposito_cuarentena_id: z.string().nullable(),
  deposito_aprobado_id: z.string().nullable(),
  activo: z.boolean(),
});

type ValoresInsumo = z.infer<typeof esquema>;

/** Se pesan o miden: la unidad se elige. Lo demás (envases, etiquetas) se
    cuenta por unidad, como el resto del catálogo. */
const CON_UNIDAD: readonly string[] = ['MATERIA_PRIMA', 'SEMIELABORADO'];

/* Pedido del 2026-11-04: el alta proponía «Materia prima» en kg y unas tapas
   cargadas desde la recepción quedaron así. En el alta no se propone nada:
   el tipo se elige y, si se pesa o mide, la unidad también. */
const esquemaAlta = esquema.refine(
  (v) => !CON_UNIDAD.includes(v.tipo) || v.unidad_medida !== '',
  { message: 'Elegí la unidad', path: ['unidad_medida'] },
);

/**
 * Alta y edición de la ficha, en el mismo formulario.
 *
 * `insumo` ausente = alta. Presente = edición de esa ficha. Son el mismo
 * conjunto de campos y las mismas reglas, así que separarlos en dos
 * componentes sería duplicar para que después se desincronicen.
 */
export function FormularioInsumo({
  insumo,
  nombreInicial = '',
  tipoInicial,
  onListo,
}: {
  insumo?: Insumo | undefined;
  /** Lo que se buscó en la recepción y no estaba: arranca como nombre. */
  nombreInicial?: string;
  /** Desde «Tareas pendientes de carga»: envase, etiqueta o extra. */
  tipoInicial?: (typeof TIPOS)[number];
  /** En el alta recibe la ficha creada (la recepción la elige en el lote). */
  onListo: (creado?: Insumo) => void;
}) {
  const crear = useCrearInsumo();
  const actualizar = useActualizarInsumo();
  const depositos = useDepositos();
  const editando = Boolean(insumo);
  const cargaCosto = useTieneRol('GERENCIA_PRODUCCION', FINANZAS);

  const form = useForm<ValoresInsumo>({
    mode: 'controlled',
    initialValues: {
      codigo_interno: insumo?.codigo_interno ?? '',
      nombre: insumo?.nombre ?? nombreInicial,
      // Vacío a propósito en el alta: lo valida esquemaAlta.
      tipo: insumo?.tipo ?? tipoInicial ?? ('' as ValoresInsumo['tipo']),
      unidad_medida: insumo?.unidad_medida ?? '',
      capacidad: insumo?.capacidad ?? null,
      unidad_capacidad: insumo?.unidad_capacidad === 'g' ? 'g' : 'mL',
      es_inflamable: insumo?.es_inflamable ?? false,
      /* I.20.1 paso 5 exige protocolo en materia prima: se propone marcado y se
         puede desmarcar, no al revés. */
      requiere_protocolo: insumo?.requiere_protocolo ?? tipoInicial === 'MATERIA_PRIMA',
      requiere_pesada_recepcion: insumo?.requiere_pesada_recepcion ?? false,
      deposito_cuarentena_id: insumo?.deposito_cuarentena_id ?? null,
      deposito_aprobado_id: insumo?.deposito_aprobado_id ?? null,
      activo: insumo?.activo ?? true,
    },
    validate: zod4Resolver(insumo ? esquema : esquemaAlta),
  });

  const conUnidad = CON_UNIDAD.includes(form.values.tipo);

  const opcionesDeposito = (depositos.data ?? []).map((d) => ({
    value: d.id,
    label: `${d.numero} — ${d.nombre}`,
  }));

  return (
    <form
      onSubmit={(e) => {
        /* Abierto desde la recepción, el modal está dentro de otro formulario:
           en React el submit atraviesa el portal y dispararía el de afuera. */
        e.stopPropagation();
        form.onSubmit(async (v) => {
          /* La unidad vacía va como null: '' en la base no es «sin unidad»,
             es ruido que después hay que limpiar. Lo que se cuenta va en
             UNIDAD; una ficha que ya tenía unidad la conserva, porque sus
             lotes están en esa unidad. */
          const unidad = CON_UNIDAD.includes(v.tipo)
            ? v.unidad_medida || null
            : (insumo?.unidad_medida ?? 'UNIDAD');
          const capacidad = v.tipo === 'MATERIAL_ENVASE' ? v.capacidad : null;
          const campos = {
            ...v,
            unidad_medida: unidad,
            capacidad,
            unidad_capacidad: capacidad === null ? null : v.unidad_capacidad,
          };
          if (insumo) {
            await actualizar.mutateAsync({ id: insumo.id, cambios: campos });
            onListo();
          } else {
            onListo(await crear.mutateAsync(campos));
          }
        })(e);
      }}
    >
      <Stack gap="md">
        <Grid gutter="md">
          <Grid.Col span={{ base: 12, sm: 4 }}>
            <TextInput
              label="Código interno"
              placeholder="MP-0001"
              description={
                editando
                  ? 'Si tiene lotes o stock, el cambio pasa solo a sus lotes y al stock.'
                  : undefined
              }
              {...form.getInputProps('codigo_interno')}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 8 }}>
            <TextInput
              label="Nombre"
              placeholder="Nitrocelulosa E 1/2 s"
              {...form.getInputProps('nombre')}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: conUnidad ? 8 : 12 }}>
            <Select
              label="Tipo"
              data={TIPOS.map((t) => ({ value: t, label: etiquetaEnum(t) }))}
              allowDeselect={false}
              placeholder="Elegí el tipo"
              {...form.getInputProps('tipo')}
              onChange={(t) => {
                form.setFieldValue('tipo', t as ValoresInsumo['tipo']);
                // I.20.1 paso 5: en el alta, materia prima propone protocolo.
                if (!insumo)
                  form.setFieldValue('requiere_protocolo', t === 'MATERIA_PRIMA');
              }}
            />
          </Grid.Col>
          {conUnidad ? (
            <Grid.Col span={{ base: 12, sm: 4 }}>
              {/* Lista cerrada: el stock compara unidades letra por letra y
                  «Kg» o «unidades» tipeados a mano no coinciden con nada. Una
                  ficha vieja con otro valor lo muestra hasta que se corrija. */}
              <Select
                label="Unidad de medida"
                placeholder="Pendiente"
                description="Sin unidad no se puede recepcionar."
                data={[
                  ...UNIDADES_COSTO.map((u) => ({ value: u, label: etiquetaUnidad(u) })),
                  ...(form.values.unidad_medida &&
                  !UNIDADES_COSTO.includes(form.values.unidad_medida)
                    ? [
                        {
                          value: form.values.unidad_medida,
                          label: `${form.values.unidad_medida} (corregir)`,
                        },
                      ]
                    : []),
                ]}
                clearable
                {...form.getInputProps('unidad_medida')}
                onChange={(u) => form.setFieldValue('unidad_medida', u ?? '')}
              />
            </Grid.Col>
          ) : null}
          {form.values.tipo === 'MATERIAL_ENVASE' ? (
            <>
              <Grid.Col span={{ base: 7, sm: 8 }}>
                <NumberInput
                  label="Capacidad del envase"
                  placeholder="15"
                  description="Cuánto producto entra. Vacía si no contiene (tapas, pinceles)."
                  min={0}
                  decimalScale={3}
                  decimalSeparator=","
                  {...form.getInputProps('capacidad')}
                  onChange={(n) =>
                    form.setFieldValue('capacidad', typeof n === 'number' ? n : null)
                  }
                />
              </Grid.Col>
              <Grid.Col span={{ base: 5, sm: 4 }}>
                <Text size="sm" fw={500} mb={6}>
                  En
                </Text>
                <SegmentedControl
                  fullWidth
                  data={['mL', 'g']}
                  {...form.getInputProps('unidad_capacidad')}
                />
              </Grid.Col>
            </>
          ) : null}
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <Select
              label="Depósito de cuarentena"
              placeholder="Sin asignar"
              data={opcionesDeposito}
              clearable
              searchable
              {...form.getInputProps('deposito_cuarentena_id')}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <Select
              label="Depósito de aprobados"
              placeholder="Sin asignar"
              data={opcionesDeposito}
              clearable
              searchable
              {...form.getInputProps('deposito_aprobado_id')}
            />
          </Grid.Col>
        </Grid>

        <Stack gap="sm">
          <Switch
            label="Exige protocolo de análisis del fabricante"
            description="Sin protocolo cargado, no se puede recepcionar este insumo."
            {...form.getInputProps('requiere_protocolo', { type: 'checkbox' })}
          />
          <Switch
            label="Es pigmento: se pesa al recibirlo"
            description="Solo pigmentos. No tiene que ver con la unidad: un aceite o un extracto va sin tildar."
            {...form.getInputProps('requiere_pesada_recepcion', { type: 'checkbox' })}
          />
          <Switch
            label="Inflamable"
            description="Va al depósito exterior certificado."
            {...form.getInputProps('es_inflamable', { type: 'checkbox' })}
          />
          {/* Dar de baja manteniendo apretado (2026-11-06): no se hace de un toque.
              Un insumo no se borra, se desactiva (invariante 9, RLS sin DELETE). */}
          {insumo?.activo ? (
            <Stack gap={4}>
              <HoldButton
                size="lg"
                holdTime={1100}
                releaseTime={150}
                backgroundColor="#fdecec"
                textColor="#c92a2a"
                fillColor="#e03131"
                fillTextColor="#ffffff"
                doneLabel="Dado de baja"
                resetAfter={0}
                disabled={actualizar.isPending}
                onHold={() =>
                  actualizar.mutate(
                    { id: insumo.id, cambios: { activo: false } },
                    { onSuccess: () => onListo() },
                  )
                }
              >
                Mantené apretado para dar de baja
              </HoldButton>
              <Text size="xs" c="dimmed">
                No se borra: queda inactivo y los registros que lo citan quedan intactos.
              </Text>
            </Stack>
          ) : editando ? (
            <Switch
              label="Activo"
              description="Un insumo no se borra, se desactiva. Los registros que lo citan quedan intactos."
              {...form.getInputProps('activo', { type: 'checkbox' })}
            />
          ) : null}
        </Stack>

        {/* El costo también desde la ficha (pedido del 2026-10-29), con la
            unidad en que se compra. Se guarda aparte, al tocar su «Guardar». */}
        {insumo && cargaCosto ? (
          <Stack gap={4}>
            <Text fw={600}>Costo</Text>
            <CostoAprox insumoId={insumo.id} unidad={insumo.unidad_medida ?? null} />
          </Stack>
        ) : null}

        <Group justify="flex-end">
          <Button variant="subtle" color="gray" onClick={() => onListo()}>
            Cancelar
          </Button>
          <Button type="submit" loading={crear.isPending || actualizar.isPending}>
            {editando ? 'Guardar cambios' : 'Agregar al catálogo'}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

/**
 * Catálogo de insumos.
 *
 * Los tres interruptores de cada ficha —protocolo, pesada, inflamable— no son
 * atributos descriptivos: son los que activan RN-01, RN-03 y RN-48 en la
 * recepción. Por eso se muestran como distintivos en la tabla y no escondidos
 * en el detalle.
 */
export function PaginaInsumos() {
  const insumos = useInsumos();
  const [abierto, modal] = useDisclosure(false);
  /* `undefined` = el modal está dando de alta. Con una ficha = la está
     editando. Un solo estado para los dos casos, que son el mismo formulario. */
  const [enEdicion, setEnEdicion] = useState<Insumo | undefined>();
  const [busqueda, setBusqueda] = useDebouncedState('', 200);
  // insumos_catalogo_insert/update_tecnicos (D-catalogo-1).
  const puedeEditar = useTieneRol(...ROLES_CATALOGO);
  const puedeCrear = puedeEditar;

  const abrirAlta = () => {
    setEnEdicion(undefined);
    modal.open();
  };

  const abrirEdicion = (insumo: Insumo) => {
    if (!puedeEditar) return;
    setEnEdicion(insumo);
    modal.open();
  };

  /* El catálogo pasa los 300 ítems: sin buscador la tabla es una pared y la
     edición por fila queda inservible. */
  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const todos = insumos.data ?? [];
    if (!q) return todos;
    return todos.filter(
      (i) =>
        i.nombre.toLowerCase().includes(q) || i.codigo_interno.toLowerCase().includes(q),
    );
  }, [insumos.data, busqueda]);

  return (
    <>
      <EncabezadoPagina
        titulo="Catálogo de insumos"
        descripcion="Cada ficha define el circuito del material: qué exige al recibirlo y a qué depósito va."
        acciones={
          puedeCrear ? (
            <Button leftSection={<IconPlus size={18} />} onClick={abrirAlta}>
              Nuevo insumo
            </Button>
          ) : null
        }
      />

      <Paper
        withBorder
        style={{ borderColor: 'var(--superficie-borde)', overflow: 'hidden' }}
      >
        {insumos.isLoading ? (
          <Skeleton h={260} />
        ) : insumos.isError ? (
          <Text c="red" p="md">
            No se pudo cargar el catálogo. Recargá la página.
          </Text>
        ) : (insumos.data ?? []).length === 0 ? (
          <Vacio
            icono={IconFlask}
            titulo="El catálogo está vacío"
            descripcion="Cargá los insumos que la planta recibe. Sin catálogo no se puede registrar una recepción."
            accion={
              puedeCrear ? (
                <Button
                  variant="light"
                  leftSection={<IconPlus size={16} />}
                  onClick={abrirAlta}
                >
                  Nuevo insumo
                </Button>
              ) : null
            }
          />
        ) : (
          <>
            <TextInput
              placeholder="Buscar por nombre o código"
              leftSection={<IconSearch size={16} />}
              defaultValue={busqueda}
              onChange={(e) => setBusqueda(e.currentTarget.value)}
              styles={{ input: { border: 'none' } }}
            />
            <Table.ScrollContainer minWidth={760}>
              <Table verticalSpacing="sm" highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Código</Table.Th>
                    <Table.Th>Nombre</Table.Th>
                    <Table.Th>Tipo</Table.Th>
                    <Table.Th>Unidad</Table.Th>
                    <Table.Th>Circuito</Table.Th>
                    <Table.Th>Estado</Table.Th>
                    {puedeEditar ? <Table.Th /> : null}
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {filtrados.map((i) => (
                    <Table.Tr
                      key={i.id}
                      onClick={() => abrirEdicion(i)}
                      style={puedeEditar ? { cursor: 'pointer' } : undefined}
                    >
                      <Table.Td>
                        <Text size="sm" ff="monospace" fw={600}>
                          {i.codigo_interno}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">{i.nombre}</Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">{etiquetaEnum(i.tipo)}</Text>
                      </Table.Td>
                      <Table.Td>
                        {i.unidad_medida ? (
                          <Text size="sm">
                            {i.unidad_medida}
                            {i.capacidad !== null
                              ? ` · ${Number(i.capacidad).toLocaleString('es-AR')} ${i.unidad_capacidad}`
                              : ''}
                          </Text>
                        ) : (
                          <Tooltip label="Pendiente de confirmación en planta. Sin unidad no se puede recepcionar este insumo.">
                            <Text size="sm" c="dimmed">
                              sin definir
                            </Text>
                          </Tooltip>
                        )}
                      </Table.Td>
                      <Table.Td>
                        <Group gap={6}>
                          {i.requiere_protocolo ? (
                            <Tooltip label="Exige protocolo de análisis">
                              <IconFileCheck
                                size={17}
                                color="var(--mantine-color-azul-6)"
                              />
                            </Tooltip>
                          ) : null}
                          {i.requiere_pesada_recepcion ? (
                            <Tooltip label="Se pesa en la recepción">
                              <IconScale size={17} color="var(--mantine-color-azul-6)" />
                            </Tooltip>
                          ) : null}
                          {i.es_inflamable ? (
                            <Tooltip label="Inflamable: depósito exterior">
                              <IconFlame
                                size={17}
                                color="var(--mantine-color-estadoRechazado-6)"
                              />
                            </Tooltip>
                          ) : null}
                        </Group>
                      </Table.Td>
                      <Table.Td>
                        <Badge
                          variant="light"
                          radius="sm"
                          color={i.activo ? 'estadoAprobado' : 'gray'}
                        >
                          {i.activo ? 'Activo' : 'Inactivo'}
                        </Badge>
                      </Table.Td>
                      {puedeEditar ? (
                        <Table.Td>
                          <Button
                            size="compact-md"
                            variant="light"
                            leftSection={<IconPencil size={15} />}
                            onClick={(e) => {
                              e.stopPropagation();
                              abrirEdicion(i);
                            }}
                          >
                            Editar
                          </Button>
                        </Table.Td>
                      ) : null}
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
            {filtrados.length === 0 ? (
              <Text size="sm" c="dimmed" ta="center" py="xl">
                Ningún insumo coincide con «{busqueda}».
              </Text>
            ) : null}
          </>
        )}
      </Paper>

      <Modal
        opened={abierto}
        onClose={modal.close}
        title={
          <Text fw={700}>
            {enEdicion
              ? `${enEdicion.codigo_interno} — ${enEdicion.nombre}`
              : 'Nuevo insumo'}
          </Text>
        }
        size="lg"
      >
        {/* `key` fuerza a remontar el formulario al cambiar de ficha: sin eso
            Mantine conserva los valores iniciales de la ficha anterior. */}
        <FormularioInsumo
          key={enEdicion?.id ?? 'alta'}
          insumo={enEdicion}
          onListo={modal.close}
        />
      </Modal>
    </>
  );
}
