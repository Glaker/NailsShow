import {
  Alert,
  Checkbox,
  Paper,
  Skeleton,
  Stack,
  Table,
  Text,
  Tooltip,
} from '@mantine/core';
import { IconInfoCircle } from '@tabler/icons-react';
import { EncabezadoPagina } from '@/components/EncabezadoPagina';
import { FINANZAS, useTieneRol, type Rol } from '@/features/auth/sesion';
import { NOMBRE_ROL } from '@/app/ayuda/BotonAyuda';
import { useFijarVisibilidad, useVisibilidad } from '@/lib/consultasVisibilidad';
import {
  NAVEGACION,
  PESTANIAS,
  ROLES_CONFIGURABLES,
  veRol,
  visiblePorDefecto,
} from '@/app/navegacion';

/** Quién lo usa hoy, para que la matriz se lea con nombres. */
const QUIEN: Partial<Record<Rol, string>> = {
  GERENCIA_PRODUCCION: 'Nazarena',
  VENTAS: 'Mati',
  ENCARGADA_STOCK: 'Silveira',
  ADMINISTRACION: 'Diego',
  DIRECCION_TECNICA: 'DT',
  [FINANZAS]: 'Gaby',
};

/**
 * «Quién ve qué»: cada pantalla y pestaña contra cada rol. Tildado = la ve.
 * El borde azul marca lo que se cambió respecto del valor del código. El
 * Administrador del sistema ve todo.
 *
 * Es visibilidad del menú, no permiso: una pantalla que se le muestra a un rol
 * que la base no autoriza aparece vacía o da error (CLAUDE.md §6).
 */
export function PaginaVisibilidad() {
  const excepciones = useVisibilidad();
  const fijar = useFijarVisibilidad();
  const esAdmin = useTieneRol('ADMINISTRADOR_SISTEMA');
  const filas = [
    ...NAVEGACION.map((n) => ({
      ruta: n.ruta,
      etiqueta: n.etiqueta,
      roles: n.roles,
      pestania: false,
    })),
    ...PESTANIAS.map((p) => ({
      ruta: p.ruta,
      etiqueta: p.etiqueta,
      roles: p.roles,
      pestania: true,
    })),
  ];
  const lista = excepciones.data ?? [];

  return (
    <>
      <EncabezadoPagina
        titulo="Quién ve qué"
        descripcion="Tildá las pantallas que cada rol ve en su menú."
      />
      <Stack gap="md">
        <Alert color="gray" variant="light" icon={<IconInfoCircle size={18} />}>
          Cambia el menú, no los permisos: un rol sin permiso ve la pantalla vacía. El
          borde azul marca lo que se cambió del valor original.
        </Alert>
        {excepciones.isLoading ? (
          <Skeleton h={400} />
        ) : excepciones.isError ? (
          <Alert color="red">No se pudo cargar qué ve cada rol. Recargá la página.</Alert>
        ) : (
          <Paper
            withBorder
            style={{ borderColor: 'var(--superficie-borde)', overflow: 'hidden' }}
          >
            <Table.ScrollContainer minWidth={980}>
              <Table verticalSpacing={6} highlightOnHover stickyHeader>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Pantalla</Table.Th>
                    {ROLES_CONFIGURABLES.map((r) => (
                      <Table.Th key={r} ta="center">
                        <Text size="xs" fw={700}>
                          {NOMBRE_ROL[r]}
                        </Text>
                        {QUIEN[r] ? (
                          <Text size="xs" c="dimmed">
                            {QUIEN[r]}
                          </Text>
                        ) : null}
                      </Table.Th>
                    ))}
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {filas.map((f) => (
                    <Table.Tr key={f.ruta}>
                      <Table.Td>
                        <Text
                          size="sm"
                          fw={f.pestania ? 400 : 600}
                          pl={f.pestania ? 'md' : 0}
                        >
                          {f.etiqueta}
                        </Text>
                        <Text size="xs" c="dimmed" ff="monospace">
                          {f.ruta}
                        </Text>
                      </Table.Td>
                      {ROLES_CONFIGURABLES.map((r) => {
                        const visto = veRol(f.ruta, f.roles, r, lista);
                        const cambiado = visto !== visiblePorDefecto(f.roles, r);
                        return (
                          <Table.Td key={r} ta="center">
                            <Tooltip
                              label={cambiado ? 'Cambiado' : 'Valor original'}
                              openDelay={400}
                            >
                              <Checkbox
                                size="md"
                                aria-label={`${f.etiqueta} para ${NOMBRE_ROL[r]}`}
                                checked={visto}
                                disabled={!esAdmin || fijar.isPending}
                                color={cambiado ? 'azul' : 'gray'}
                                styles={
                                  cambiado
                                    ? {
                                        input: {
                                          borderColor: 'var(--mantine-color-azul-6)',
                                          borderWidth: 2,
                                        },
                                      }
                                    : {}
                                }
                                onChange={(e) =>
                                  fijar.mutate({
                                    pantalla: f.ruta,
                                    rol: r,
                                    visible: e.currentTarget.checked,
                                  })
                                }
                                style={{ display: 'inline-block' }}
                              />
                            </Tooltip>
                          </Table.Td>
                        );
                      })}
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Paper>
        )}
        <Text size="xs" c="dimmed">
          El administrador del sistema ve todo, pero no carga ni firma como otros roles.
        </Text>
      </Stack>
    </>
  );
}
