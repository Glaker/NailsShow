import { useState } from 'react';
import {
  Button,
  Group,
  NumberInput,
  Paper,
  Select,
  Skeleton,
  Stack,
  Text,
} from '@mantine/core';
import {
  useActualizarFormula,
  useDensidadEstimadaFormula,
  useFormulasFabricacion,
  useProductos,
} from '@/lib/consultas';
import {
  UNIDADES_GRANEL,
  aContenido,
  deContenido,
  useCargarContenidoNeto,
  type UnidadGranel,
} from '@/lib/consultasCostos';
import { numero } from '@/lib/formato';

/**
 * Cuánto granel lleva cada unidad (pedido del 2026-10-27), tenga fórmula
 * propia o se compre el granel. La fórmula está en % p/p: si se carga en
 * volumen hace falta la densidad del granel, y si la fórmula no tiene una
 * medida ni el sistema la puede estimar, se la pide acá (calcular_lote).
 */
export function GranelPorUnidad({ productoId }: { productoId: string }) {
  const productos = useProductos();
  const formulas = useFormulasFabricacion();
  if (productos.isLoading || formulas.isLoading) return <Skeleton h={90} />;
  const producto = (productos.data ?? []).find((p) => p.id === productoId);
  // La misma que usa el costeo: la vigente primero (useFormulasFabricacion ordena así).
  const formula = (formulas.data ?? []).find(
    (f) => f.producto_id === productoId && f.estado !== 'DADO_DE_BAJA',
  );
  return (
    <Formulario
      key={productoId}
      productoId={productoId}
      producto={producto}
      formula={formula}
    />
  );
}

function Formulario({
  productoId,
  producto,
  formula,
}: {
  productoId: string;
  producto:
    { contenido_neto: number | null; unidad_contenido: string | null } | undefined;
  formula:
    | { id: string; densidad_producto: number | null; base_porcentaje: 'PP' | 'VV' }
    | undefined;
}) {
  const guardar = useCargarContenidoNeto();
  const actualizarFormula = useActualizarFormula();
  const enVV = formula?.base_porcentaje === 'VV';
  // El modelo de mezcla lee los % como masa: para una V/V no vale.
  const estimada = useDensidadEstimadaFormula(
    formula && !enVV && formula.densidad_producto == null ? formula.id : undefined,
  );

  // 1000 mL se muestra como 1 L, y 1000 g como 1 kg.
  const inicial = deContenido(
    producto?.contenido_neto ?? null,
    producto?.unidad_contenido ?? null,
  );
  const [cantidad, setCantidad] = useState<number | string>(inicial.cantidad);
  const [unidad, setUnidad] = useState<UnidadGranel>(inicial.unidad);
  const [densidad, setDensidad] = useState<number | string>('');

  const enVolumen = unidad === 'L' || unidad === 'ml';
  // P/P se calcula en masa y V/V en volumen: la densidad hace falta al cruzar.
  const cruza = enVV ? !enVolumen : enVolumen;
  const densidadConocida =
    formula?.densidad_producto ?? estimada.data?.densidad_real ?? null;
  const pideDensidad =
    cruza && formula != null && densidadConocida == null && !estimada.isLoading;
  const listo =
    typeof cantidad === 'number' &&
    cantidad > 0 &&
    (!pideDensidad || (typeof densidad === 'number' && densidad > 0));

  const enviar = async () => {
    // Si falla alguno de los dos pasos, el hook ya avisó el error: no se sigue
    // al segundo y no queda una promesa rechazada sin atrapar.
    try {
      if (pideDensidad && formula)
        await actualizarFormula.mutateAsync({
          id: formula.id,
          cambios: { densidad_producto: Number(densidad), densidad_temp_c: 20 },
        });
    } catch {
      return;
    }
    guardar.mutate({ producto_id: productoId, ...aContenido(Number(cantidad), unidad) });
  };

  return (
    <Paper
      withBorder
      p="sm"
      radius="md"
      style={{ borderColor: 'var(--superficie-borde)' }}
    >
      <Stack gap="xs">
        {producto?.contenido_neto ? (
          <Text size="sm">
            Lleva{' '}
            <b>
              {numero(Number(inicial.cantidad), 3)} {inicial.unidad}
            </b>{' '}
            de granel por unidad.
          </Text>
        ) : (
          <Text size="sm">¿Cuánto granel lleva cada unidad?</Text>
        )}
        <Group gap="xs" align="flex-end" wrap="wrap">
          <NumberInput
            label="Cantidad"
            w={140}
            min={0}
            decimalSeparator=","
            value={cantidad}
            onChange={setCantidad}
            size="md"
          />
          <Select
            label="Unidad"
            w={100}
            data={UNIDADES_GRANEL.map((u) => u.value)}
            value={unidad}
            onChange={(u) => u && setUnidad(u as UnidadGranel)}
            allowDeselect={false}
            size="md"
          />
          {pideDensidad ? (
            <NumberInput
              label="Densidad del granel (g/mL)"
              description={`Hace falta para pasar a ${enVV ? 'litros' : 'kg'}: la fórmula no tiene densidad.`}
              w={220}
              min={0}
              decimalSeparator=","
              decimalScale={4}
              value={densidad}
              onChange={setDensidad}
              size="md"
            />
          ) : null}
          <Button
            size="md"
            disabled={!listo}
            loading={guardar.isPending || actualizarFormula.isPending}
            onClick={() => void enviar()}
          >
            Guardar
          </Button>
        </Group>
        {cruza && densidadConocida != null ? (
          <Text size="xs" c="dimmed">
            Densidad del granel: {numero(densidadConocida, 4)} g/mL
            {formula?.densidad_producto == null ? ' (estimada con la fórmula)' : ''}.
          </Text>
        ) : null}
      </Stack>
    </Paper>
  );
}
